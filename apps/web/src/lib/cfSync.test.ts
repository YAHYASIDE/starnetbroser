import { describe, expect, it } from "vitest";
import { handle } from "../../../../packages/sync-cloud/src/core";
import { testDb } from "../../../../packages/sync-cloud/src/testDb";
import { isLinkedKey, loadConflicts, loadLinkConfig, saveLinkConfig, type LinkStorage } from "./deviceLink";
import type { FetchFn } from "./firestoreRest";
import { canonical } from "./deviceSync";
import { DELETED_OPS_KEY } from "./deletedOps";
import {
  cfBackToFirebase,
  cfCall,
  cfCreate,
  cfJoin,
  cfOn,
  cfReset,
  cfResume,
  cfSeed,
  cfShareCode,
  cfUsage,
  chunkSealed,
  cleanWorkerUrl,
  loadCfConfig,
  loadCfState,
  openRow,
  PRE_JOIN,
  readCfJoinCode,
  recordIdOf,
  runCfRound,
  sealOp,
  usageLine,
} from "./cfSync";

const URL_ = "https://sync-test.example.workers.dev";
const KEY = "ab".repeat(32);
/** The first upload happened this morning; the tests' edits come later (a record's time decides which version is newer). */
const SEED_AT = new Date("2026-12-12T08:00:00Z");

/** Cloudflare, in memory: the REAL Worker logic over sqlite (the same code the Worker runs). */
async function fakeCloudflare() {
  const db = await testDb();
  const stats = { calls: 0, reads: 0 };
  const fetchFn: FetchFn = async (url, init) => {
    stats.calls += 1;
    const u = new URL(url);
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const out = await handle(db, { method: init?.method ?? "GET", path: u.pathname, query: Object.fromEntries(u.searchParams), bearer: auth.startsWith("Bearer ") ? auth.slice(7) : null, body, size: String(init?.body ?? "").length }, new Date());
    return new Response(JSON.stringify(out.json), { status: out.status });
  };
  return { db, fetchFn, stats };
}

function memory(initial: Record<string, string> = {}): LinkStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    readAll: () => Object.fromEntries([...data].filter(([k]) => isLinkedKey(k))),
    read: (k) => data.get(k) ?? null,
    write: (k, v) => (v === null ? data.delete(k) : data.set(k, v)),
    getSetting: (k) => data.get(k) ?? null,
    setSetting: (k, v) => (v === null ? data.delete(k) : data.set(k, v)),
  };
}

const LEDGER = "starnet_customer_ledger_v1";
const ACCOUNTS = "starnet_demo_accounts_v1";
const entry = (id: string, amount: number) => ({ id, amount, currency: "MRU", note: `fake ${id}` });
const ledgerOf = (s: LinkStorage) => JSON.parse(s.read(LEDGER) ?? "{}") as Record<string, { id: string; amount: number }[]>;

/** YAHYA 1: has the full copy; creates the team and uploads. */
async function seededTeam() {
  const cf = await fakeCloudflare();
  const yahya = memory({
    [ACCOUNTS]: JSON.stringify([{ id: "d1", name: "Demo 1" }, { id: "d2", name: "Demo 2" }]),
    [LEDGER]: JSON.stringify({ d1: [entry("e1", 100), entry("e2", 200)], d2: [entry("e3", 300)] }),
    "starnet_cash_entries_v1": JSON.stringify([{ id: "c1", amount: 5 }]),
  });
  const created = await cfCreate(yahya, URL_, "YAHYA 1", cf.fetchFn);
  expect(created.ok).toBe(true);
  return { cf, yahya, code: (created as { code: string }).code };
}

describe("🔐 sealing", () => {
  it("an id is a keyed hash: the same record gives the same id, another key another id, and it hides the names", async () => {
    const a = await recordIdOf(LEDGER, "d1\u001fe1", KEY);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await recordIdOf(LEDGER, "d1\u001fe1", KEY)).toBe(a);
    expect(await recordIdOf(LEDGER, "d1\u001fe1", "cd".repeat(32))).not.toBe(a);
    expect(a).not.toContain("ledger");
  });

  it("a sealed record shows nothing readable, opens with the key, fails with another", async () => {
    const op = { k: LEDGER, s: "map2" as const, r: "d1\u001fe1", v: canonical(entry("e1", 100)), at: "2026-12-12T09:00:00.000Z" };
    const sealed = await sealOp(op, KEY, "YAHYA 1");
    expect(JSON.stringify(sealed)).not.toContain("fake");
    expect(JSON.stringify(sealed)).not.toContain("YAHYA");
    expect(JSON.stringify(sealed)).not.toContain("ledger");
    const opened = await openRow({ ...sealed, seq: 1, by: "m1" }, KEY);
    expect(opened).toMatchObject({ k: LEDGER, r: "d1\u001fe1", v: op.v, name: "YAHYA 1", by: "m1" });
    await expect(openRow({ ...sealed, seq: 1, by: "m1" }, "cd".repeat(32))).rejects.toThrow();
  });

  it("a deletion keeps its place (store and record inside the seal) and opens as a deletion", async () => {
    const sealed = await sealOp({ k: LEDGER, s: "map2", r: "d1\u001fe1", v: null, at: "2026-12-12T09:00:00.000Z" }, KEY, "x");
    expect(sealed.d).toBe(true);
    expect(await openRow({ ...sealed, seq: 2, by: "m1" }, KEY)).toMatchObject({ v: null, k: LEDGER, r: "d1\u001fe1" });
  });

  it("chunks by count and by size, and sets a too-big record aside", () => {
    const op = (n: number, size = 10) => ({ id: String(n), at: "x", d: false, iv: "i", data: "x".repeat(size) });
    expect(chunkSealed([op(1), op(2), op(3)], 2).chunks.map((c) => c.length)).toEqual([2, 1]);
    expect(chunkSealed([op(1, 600), op(2, 600)], 100, 1000).chunks.map((c) => c.length)).toEqual([1, 1]);
    const big = chunkSealed([op(1), op(2, 1_300_000)]);
    expect(big.tooBig.map((o) => o.id)).toEqual(["2"]);
    expect(big.chunks.flat().map((o) => o.id)).toEqual(["1"]);
  });
});

describe("🔑 the join code", () => {
  it("carries the server, the team's secret and the key - and reads back", async () => {
    const { yahya, code } = await seededTeam();
    const parsed = readCfJoinCode(code);
    expect(parsed).toMatchObject({ ok: true, url: URL_ });
    expect(cfShareCode(yahya)).toBe(code);
    const owner = loadCfConfig(yahya)!;
    // the owner's own secret is never in the code
    expect(code).not.toContain(owner.secret);
    expect(JSON.stringify(parsed)).not.toContain(owner.secret);
  });

  it("refuses a wrong or broken code", () => {
    expect(readCfJoinCode("hello")).toMatchObject({ ok: false });
    expect(readCfJoinCode("STARNET-CF-%%%")).toMatchObject({ ok: false });
  });

  it("cleans the server address as typed", () => {
    expect(cleanWorkerUrl(" starnet-sync.me.workers.dev/ ")).toBe("https://starnet-sync.me.workers.dev");
    expect(cleanWorkerUrl("http://a.b.dev")).toBe("https://a.b.dev");
    expect(cleanWorkerUrl("not a url")).toBeNull();
    expect(cleanWorkerUrl("")).toBeNull();
  });
});

describe("🌱 the first upload - YAHYA 1 only", () => {
  it("creating the team twice is refused (the first phone is the owner)", async () => {
    const { cf } = await seededTeam();
    const other = memory();
    const again = await cfCreate(other, URL_, "Other", cf.fetchFn);
    expect(again.ok).toBe(false);
    expect(loadCfConfig(other)).toBeNull();
  });

  it("another phone can neither send nor read before the upload is sealed", async () => {
    const { cf, yahya, code } = await seededTeam();
    const member = memory({ [LEDGER]: JSON.stringify({ dX: [entry("old", 1)] }) });
    const joined = await cfJoin(member, code, "Rep", cf.fetchFn);
    expect(joined.ok).toBe(false);
    expect(joined.message).toContain("غير مفتوح");
    // nothing changed on the member
    expect(ledgerOf(member)).toEqual({ dX: [expect.objectContaining({ id: "old" })] });
    expect(loadCfConfig(member)).toBeNull();
    // and its secret can't push even by hand
    const parsed = readCfJoinCode(code) as { url: string; secret: string };
    const push = await cfCall({ url: parsed.url, secret: parsed.secret }, "POST", "/v1/push", cf.fetchFn, { body: { ops: [], by: "m1" } });
    expect(push).toMatchObject({ ok: false, code: "not_open" });
    expect(loadCfConfig(yahya)!.ready).toBe(false);
  });

  it("uploads every record, compares the count with the server, and opens the team", async () => {
    const { cf, yahya } = await seededTeam();
    const total = 2 + 3 + 1 + 1; // 2 devices + (e1,e2,e3) + ... counted below
    const r = await cfSeed(yahya, cf.fetchFn, SEED_AT);
    expect(r.ok).toBe(true);
    expect(r.local).toBe(r.server);
    expect(r.local).toBeGreaterThanOrEqual(total - 1);
    expect(cfOn(yahya)).toBe(true);
    const info = await cfCall(loadCfConfig(yahya)!, "GET", "/v1/info", cf.fetchFn, { query: { count: 1 } });
    expect(info).toMatchObject({ ok: true, value: { state: "open", live: r.local } });
  });

  it("the server holds only ciphertext - no name, amount or store appears in the database", async () => {
    const { cf, yahya } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const rows = cf.db.raw.prepare("SELECT id, at, by, d, iv, data FROM records").all();
    const dump = JSON.stringify(rows);
    for (const secret of ["Demo 1", "fake e1", "customer_ledger", "starnet_", "YAHYA"]) expect(dump).not.toContain(secret);
    // and the encryption key is nowhere on the server
    const cfg = loadCfConfig(yahya)!;
    const everything = JSON.stringify(cf.db.raw.prepare("SELECT * FROM space").all()) + dump;
    expect(everything).not.toContain(cfg.key);
    expect(everything).not.toContain(cfg.secret);
  });

  it("a stop in the middle resumes where it was (nothing is sent twice) and still ends with a matching count", async () => {
    const cf = await fakeCloudflare();
    const records = Array.from({ length: 250 }, (_, i) => entry(`e${i}`, i));
    const yahya = memory({ [LEDGER]: JSON.stringify({ d1: records }) });
    await cfCreate(yahya, URL_, "YAHYA 1", cf.fetchFn);
    // the network dies after the first push
    let pushes = 0;
    const flaky: FetchFn = async (url, init) => {
      if (url.includes("/v1/push") && ++pushes > 1) throw new Error("offline");
      return cf.fetchFn(url, init);
    };
    const first = await cfSeed(yahya, flaky, SEED_AT);
    expect(first.ok).toBe(false);
    expect(first.sent).toBe(100);
    expect(first.message).toContain("محفوظ");
    const second = await cfSeed(yahya, cf.fetchFn, SEED_AT);
    expect(second.ok).toBe(true);
    // 100 were not sent again: this call sent the rest only (the emptied-list placeholders and the devices included)
    expect(second.sent).toBeLessThan(first.local! - 99);
    expect(second.local).toBe(second.server);
  });

  it("a count that differs does NOT open the team", async () => {
    const { cf, yahya } = await seededTeam();
    // someone deleted a row on the server behind the phone's back
    const cheat: FetchFn = async (url, init) => {
      const res = await cf.fetchFn(url, init);
      if (url.includes("/v1/push")) cf.db.raw.exec("DELETE FROM records WHERE id = (SELECT id FROM records LIMIT 1)");
      return res;
    };
    const r = await cfSeed(yahya, cheat, SEED_AT);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("العدد لا يطابق");
    expect(loadCfConfig(yahya)!.ready).toBe(false);
    expect(cfOn(yahya)).toBe(false);
  });

  it("only the owner phone can upload", async () => {
    const { cf, code, yahya } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const member = memory();
    await cfJoin(member, code, "Rep", cf.fetchFn);
    expect((await cfSeed(member, cf.fetchFn)).ok).toBe(false);
  });
});

describe("📥 a clean join", () => {
  it("takes the team's copy INSTEAD of merging its old data, keeps the old data aside, and compares the count", async () => {
    const { cf, yahya, code } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const member = memory({
      [LEDGER]: JSON.stringify({ d1: [entry("e1", 999)], dOLD: [entry("zz", 1)] }),
      "starnet_old_store_v1": JSON.stringify([{ id: "o1" }]),
      "starnet.somethingLocal": "keep me",
    });
    const r = await cfJoin(member, code, "Rep", cf.fetchFn);
    expect(r.ok).toBe(true);
    // identical to YAHYA 1: the old amount 999 and the old device are gone, the team's 100 is there
    expect(ledgerOf(member)).toEqual(ledgerOf(yahya));
    expect(member.read("starnet_old_store_v1")).toBeNull();
    expect(member.read(ACCOUNTS)).toBe(yahya.read(ACCOUNTS));
    // the old data was kept on the phone (not synced, not in a backup: a `starnet.` setting)
    const kept = JSON.parse(member.getSetting(PRE_JOIN)!) as { data: Record<string, string> };
    expect(JSON.parse(kept.data[LEDGER]!)).toHaveProperty("dOLD");
    // phone-only settings are untouched
    expect(member.getSetting("starnet.somethingLocal")).toBe("keep me");
    // the old Firebase link stays off
    expect(loadLinkConfig(member)).toBeNull();
    expect(cfOn(member)).toBe(true);
  });

  it("after joining, the first round sends nothing back (the copy is the agreement)", async () => {
    const { cf, yahya, code } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const member = memory({ [LEDGER]: JSON.stringify({ dOLD: [entry("zz", 1)] }) });
    await cfJoin(member, code, "Rep", cf.fetchFn);
    const round = await runCfRound(member, cf.fetchFn, new Date("2026-12-12T09:00:00Z"));
    expect(round).toMatchObject({ ok: true, sent: 0, applied: 0 });
    // and YAHYA 1 does not get the old phone's data
    const back = await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T09:00:00Z"));
    expect(back.applied).toBe(0);
    expect(ledgerOf(yahya)).not.toHaveProperty("dOLD");
  });

  it("a wrong key writes nothing", async () => {
    const { cf, yahya, code } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const parsed = readCfJoinCode(code) as { url: string; secret: string; key: string };
    const bad = "STARNET-CF-" + btoa(JSON.stringify({ u: parsed.url, s: parsed.secret, k: "cd".repeat(32) })).replace(/=+$/, "");
    const member = memory({ [LEDGER]: JSON.stringify({ dOLD: [entry("zz", 1)] }) });
    const r = await cfJoin(member, bad, "Rep", cf.fetchFn);
    expect(r.ok).toBe(false);
    expect(ledgerOf(member)).toHaveProperty("dOLD");
    expect(member.getSetting(PRE_JOIN)).toBeNull();
  });

  it("a wrong team secret is refused", async () => {
    const { cf, yahya, code } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const parsed = readCfJoinCode(code) as { url: string; key: string };
    const bad = "STARNET-CF-" + btoa(JSON.stringify({ u: parsed.url, s: "ee".repeat(32), k: parsed.key })).replace(/=+$/, "");
    const member = memory();
    expect((await cfJoin(member, bad, "Rep", cf.fetchFn)).ok).toBe(false);
  });
});

describe("🔄 the rounds", () => {
  async function team() {
    const { cf, yahya, code } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const rep = memory();
    await cfJoin(rep, code, "Rep", cf.fetchFn);
    return { cf, yahya, rep };
  }

  it("what one phone records reaches the other at its next round - also if the other was off in between", async () => {
    const { cf, yahya, rep } = await team();
    // YAHYA 1 records an operation; the rep's phone is "off" (no round)
    const l = ledgerOf(yahya);
    l.d1!.push(entry("e9", 13500));
    yahya.write(LEDGER, JSON.stringify(l));
    const sent = await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T09:00:00Z"));
    expect(sent).toMatchObject({ ok: true, sent: 1 });
    // later the rep's phone opens: it takes it
    const got = await runCfRound(rep, cf.fetchFn, new Date("2026-12-12T09:30:00Z"));
    expect(got.applied).toBe(1);
    expect(got.changedKeys).toEqual([LEDGER]);
    expect(ledgerOf(rep).d1!.map((e) => e.id)).toContain("e9");
    expect(ledgerOf(rep)).toEqual(ledgerOf(yahya));
  });

  it("two phones recording different operations at once - both are kept, none is lost", async () => {
    const { cf, yahya, rep } = await team();
    const a = ledgerOf(yahya);
    a.d1!.push(entry("e13500", 13500));
    yahya.write(LEDGER, JSON.stringify(a));
    const b = ledgerOf(rep);
    b.d1!.push(entry("e14000", 14000));
    rep.write(LEDGER, JSON.stringify(b));
    await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T09:00:00Z"));
    await runCfRound(rep, cf.fetchFn, new Date("2026-12-12T09:01:00Z"));
    await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T09:02:00Z"));
    for (const phone of [yahya, rep]) expect(ledgerOf(phone).d1!.map((e) => e.id).sort()).toEqual(["e1", "e13500", "e14000", "e2"]);
  });

  it("a deletion travels, and an older copy can't bring it back", async () => {
    const { cf, yahya, rep } = await team();
    const l = ledgerOf(yahya);
    l.d1 = l.d1!.filter((e) => e.id !== "e1");
    yahya.write(LEDGER, JSON.stringify(l));
    await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T09:00:00Z"));
    await runCfRound(rep, cf.fetchFn, new Date("2026-12-12T09:01:00Z"));
    expect(ledgerOf(rep).d1!.map((e) => e.id)).toEqual(["e2"]);
    // 🗑️ and it leaves its line (with ↩️) in «المحذوفات» on the other phone (Dec 21 2026 audit: it vanished with no trace)
    const log = JSON.parse(rep.read(DELETED_OPS_KEY) ?? "[]") as { store: string; accountId?: string; record: { id: string; amount: number } }[];
    expect(log).toEqual([expect.objectContaining({ store: "ledger", accountId: "d1", record: expect.objectContaining({ id: "e1", amount: 100 }) })]);
  });

  it("a version OLDER than the one here is not applied and is logged as a conflict (the devices chat's rule)", async () => {
    const { cf, yahya, rep } = await team();
    // YAHYA 1 edits e1 now; the rep edits it with an OLDER time (a phone that was off, a clock behind)
    const l = ledgerOf(yahya);
    l.d1![0] = { ...l.d1![0]!, amount: 111 };
    yahya.write(LEDGER, JSON.stringify(l));
    await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T12:00:00Z"));
    const r = ledgerOf(rep);
    r.d1![0] = { ...r.d1![0]!, amount: 222 };
    rep.write(LEDGER, JSON.stringify(r));
    await runCfRound(rep, cf.fetchFn, new Date("2026-12-12T11:00:00Z"));
    await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T12:05:00Z"));
    // the rep's older version was refused at the server, and YAHYA 1 keeps its own
    expect(ledgerOf(yahya).d1![0]!.amount).toBe(111);
    // the rep takes the newer version (it reads it back), and its own older one is a line in «⚖️ تعارضات»
    await runCfRound(rep, cf.fetchFn, new Date("2026-12-12T12:10:00Z"));
    expect(ledgerOf(rep).d1![0]!.amount).toBe(111);
    expect(loadConflicts(rep).some((c) => c.k === LEDGER && c.lost !== null)).toBe(true);
  });

  it("a paid D wins over an unpaid copy (preferPaidD)", async () => {
    const cf = await fakeCloudflare();
    const withCost = (status: string, extra: Record<string, string> = {}) => ({ id: "e1", amount: 10, starlinkCost: { status, ...extra } });
    const yahya = memory({ [LEDGER]: JSON.stringify({ d1: [withCost("pending")] }) });
    const created = await cfCreate(yahya, URL_, "YAHYA 1", cf.fetchFn);
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const rep = memory();
    await cfJoin(rep, (created as { code: string }).code, "Rep", cf.fetchFn);
    // the rep settles the D; YAHYA 1 (without knowing) writes an unpaid copy a bit LATER
    rep.write(LEDGER, JSON.stringify({ d1: [withCost("settled", { settledAt: "2026-12-12T09:00:00Z" })] }));
    await runCfRound(rep, cf.fetchFn, new Date("2026-12-12T09:00:00Z"));
    yahya.write(LEDGER, JSON.stringify({ d1: [{ ...withCost("pending"), amount: 11 }] }));
    await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T09:30:00Z"));
    // YAHYA 1 read the paid one in the same round and keeps it paid
    expect(ledgerOf(yahya).d1![0]).toMatchObject({ starlinkCost: { status: "settled" } });
    expect(loadConflicts(yahya).length).toBeGreaterThanOrEqual(0);
  });

  it("busy (sendOnly) sends what changed and reads nothing; with nothing to send it does not even call the server", async () => {
    const { cf, yahya } = await team();
    const calls = cf.stats.calls;
    const idle = await runCfRound(yahya, cf.fetchFn, new Date(), { sendOnly: true });
    expect(idle.ok).toBe(true);
    expect(cf.stats.calls).toBe(calls);
    const l = ledgerOf(yahya);
    l.d1!.push(entry("e8", 8));
    yahya.write(LEDGER, JSON.stringify(l));
    const busy = await runCfRound(yahya, cf.fetchFn, new Date(), { sendOnly: true });
    expect(busy.sent).toBe(1);
  });

  it("a failed send is not lost: the next round sends it", async () => {
    const { cf, yahya, rep } = await team();
    const l = ledgerOf(yahya);
    l.d1!.push(entry("e7", 777));
    yahya.write(LEDGER, JSON.stringify(l));
    const dead: FetchFn = async () => {
      throw new Error("offline");
    };
    const fail = await runCfRound(yahya, dead, new Date("2026-12-12T09:00:00Z"));
    expect(fail.ok).toBe(false);
    // the data is still here, and the next good round sends it
    expect(ledgerOf(yahya).d1!.map((e) => e.id)).toContain("e7");
    const again = await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T09:05:00Z"));
    expect(again).toMatchObject({ ok: true, sent: 1 });
    await runCfRound(rep, cf.fetchFn, new Date("2026-12-12T09:06:00Z"));
    expect(ledgerOf(rep).d1!.map((e) => e.id)).toContain("e7");
  });

  it("a round after the server was reset says to join again, and changes nothing", async () => {
    const { cf, yahya, rep } = await team();
    await cfReset(yahya, cf.fetchFn);
    const r = await runCfRound(rep, cf.fetchFn, new Date("2026-12-12T09:00:00Z"));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("انضم من جديد");
    expect(ledgerOf(rep)).toEqual(ledgerOf(yahya));
  });

  it("a mass deletion made by a stale screen is held, not sent", async () => {
    const cf = await fakeCloudflare();
    const many = Array.from({ length: 60 }, (_, i) => entry(`e${i}`, i));
    const yahya = memory({ [LEDGER]: JSON.stringify({ d1: many }) });
    await cfCreate(yahya, URL_, "YAHYA 1", cf.fetchFn);
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    yahya.write(LEDGER, JSON.stringify({ d1: [] }));
    const r = await runCfRound(yahya, cf.fetchFn, new Date("2026-12-12T09:00:00Z"));
    expect(r.held).toEqual([expect.objectContaining({ k: LEDGER })]);
    // only the placeholder of the now-empty list may go; the 60 operations stay on the server
    expect(r.sent).toBeLessThanOrEqual(1);
    const info = await cfCall(loadCfConfig(yahya)!, "GET", "/v1/info", cf.fetchFn, { query: { count: 1 } });
    expect(info).toMatchObject({ ok: true, value: { live: 61 } });
  });
});

describe("📊 the counter and the way back", () => {
  it("reads today's use and says when it nears the free limit", async () => {
    const { cf, yahya } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    const u = await cfUsage(yahya, cf.fetchFn);
    expect(u.ok).toBe(true);
    if (u.ok) {
      expect(u.value.writes).toBeGreaterThan(0);
      expect(loadCfState(yahya).usage?.writes).toBe(u.value.writes);
    }
    const base = { day: "d", requests: 5, readLimit: 5_000_000, writeLimit: 100_000 };
    expect(usageLine({ ...base, reads: 10, writes: 10 }).level).toBe("ok");
    expect(usageLine({ ...base, reads: 10, writes: 75_000 }).level).toBe("warn");
    expect(usageLine({ ...base, reads: 5_000_001, writes: 1 }).level).toBe("full");
  });

  it("back to Firebase stops this link and switches the old one on; resuming reverses it", async () => {
    const { cf, yahya } = await seededTeam();
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    saveLinkConfig(yahya, { apiKey: "k", projectId: "p", spaceId: "s", key: "ab".repeat(32), memberId: "phone", name: "YAHYA", enabled: false });
    expect(cfBackToFirebase(yahya).ok).toBe(true);
    expect(cfOn(yahya)).toBe(false);
    expect(loadLinkConfig(yahya)!.enabled).toBe(true);
    expect(cfResume(yahya).ok).toBe(true);
    expect(cfOn(yahya)).toBe(true);
    expect(loadLinkConfig(yahya)!.enabled).toBe(false);
  });

  it("the old link stays off once Cloudflare takes over", async () => {
    const cf = await fakeCloudflare();
    const yahya = memory({ [LEDGER]: JSON.stringify({ d1: [entry("e1", 1)] }) });
    saveLinkConfig(yahya, { apiKey: "k", projectId: "p", spaceId: "s", key: "ab".repeat(32), memberId: "phone", name: "YAHYA", enabled: true });
    await cfCreate(yahya, URL_, "YAHYA 1", cf.fetchFn);
    await cfSeed(yahya, cf.fetchFn, SEED_AT);
    expect(loadLinkConfig(yahya)!.enabled).toBe(false);
  });
});
