import { describe, expect, it } from "vitest";
import { handle } from "../../../../packages/sync-cloud/src/core";
import { testDb } from "../../../../packages/sync-cloud/src/testDb";
import { isLinkedKey, type LinkStorage } from "./deviceLink";
import type { FetchFn } from "./firestoreRest";
import { baselineOf, flattenAll } from "./deviceSync";
import { CF_BASE_KEY, cfCreate, cfJoin, cfSeed, loadCfState, runCfRound } from "./cfSync";

// 🔎 His Dec 15 2026 report: an operation recorded on one phone ("✓ متزامن") never reached the others - it entered the agreed
// copy (cfBase) without being sent. Fake data only. These tests reproduce each way that could happen.
const URL_ = "https://sync-test.example.workers.dev";
const SEED_AT = new Date("2026-12-15T08:00:00Z");
const LEDGER = "starnet_customer_ledger_v1";
const entry = (id: string, amount: number) => ({ id, amount, currency: "SIFA", note: `fake ${id}` });
const ledgerOf = (s: LinkStorage) => JSON.parse(s.read(LEDGER) ?? "{}") as Record<string, { id: string; amount: number }[]>;
const ids = (s: LinkStorage, dev = "d1") => (ledgerOf(s)[dev] ?? []).map((e) => e.id);

async function fakeCloudflare() {
  const db = await testDb();
  const stats = { pushes: 0, pulls: 0 };
  const fetchFn: FetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.pathname === "/v1/push") stats.pushes += 1;
    if (u.pathname === "/v1/pull") stats.pulls += 1;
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

const at = (minute: number) => new Date(`2026-12-15T10:${String(minute).padStart(2, "0")}:00Z`);

/** YAHYA 1 + two joined phones (YOUBE and a rep), all agreed. */
async function team() {
  const cf = await fakeCloudflare();
  const yahya = memory({ [LEDGER]: JSON.stringify({ d1: [entry("e1", 100), entry("e2", 200)], d2: [entry("e3", 300)] }) });
  const created = await cfCreate(yahya, URL_, "YAHYA 1", cf.fetchFn);
  const code = (created as { code: string }).code;
  await cfSeed(yahya, cf.fetchFn, SEED_AT);
  const yoube = memory();
  await cfJoin(yoube, code, "YOUBE", cf.fetchFn, SEED_AT);
  return { cf, yahya, yoube };
}

const add = (s: LinkStorage, dev: string, e: { id: string; amount: number }) => {
  const l = ledgerOf(s);
  (l[dev] ??= []).push(e);
  s.write(LEDGER, JSON.stringify(l));
};

describe("🕳️ an operation that entered the agreed copy without being sent", () => {
  it("a record written while a round runs (that also brings changes to the same store) is sent by a following round", async () => {
    const { cf, yahya, yoube } = await team();
    // YAHYA 1 records something in the ledger, so YOUBE's next round has a change to apply to the same store
    add(yahya, "d2", entry("e-yahya", 50));
    await runCfRound(yahya, cf.fetchFn, at(1));
    // YOUBE's round is running (waiting on the network) when the operator records the 13,500
    let wrote = false;
    const slow: FetchFn = async (url, init) => {
      const res = await cf.fetchFn(url, init);
      if (!wrote && url.includes("/v1/pull")) {
        wrote = true;
        add(yoube, "d1", entry("e-13500", -13500));
      }
      return res;
    };
    const first = await runCfRound(yoube, slow, at(2));
    expect(first.ok).toBe(true);
    expect(ids(yoube)).toContain("e-13500");
    // the next rounds (a full scan each, as «مزامنة الآن» does) must send it
    await runCfRound(yoube, cf.fetchFn, at(3));
    await runCfRound(yoube, cf.fetchFn, at(4));
    await runCfRound(yahya, cf.fetchFn, at(5));
    expect(ids(yahya)).toContain("e-13500");
  });

  it("a store written without being marked (a write that bypassed the tracking) is not swallowed by a round that only looked at other stores", async () => {
    const { cf, yahya, yoube } = await team();
    add(yahya, "d2", entry("e-yahya", 50));
    await runCfRound(yahya, cf.fetchFn, at(1));
    // YOUBE wrote the ledger but nobody marked it: the round was told to look at nothing (keys: [])
    add(yoube, "d1", entry("e-13500", -13500));
    const scoped = await runCfRound(yoube, cf.fetchFn, at(2), { keys: [] });
    expect(scoped.ok).toBe(true);
    expect(scoped.applied).toBe(1); // YAHYA 1's change came down into that same store
    await runCfRound(yoube, cf.fetchFn, at(3));
    await runCfRound(yahya, cf.fetchFn, at(4));
    expect(ids(yahya)).toContain("e-13500");
  });
});

/** What the old build did: the record is in the agreed copy (cfBase) but the server never got it. */
function absorb(s: LinkStorage) {
  s.setSetting(CF_BASE_KEY, JSON.stringify(baselineOf(flattenAll(s.readAll()))));
}

describe("🔎 «مزامنة الآن» compares every record with the server", () => {
  it("sends a record the server lacks even though the agreed copy says «متفق», and says how many", async () => {
    const { cf, yahya, yoube } = await team();
    add(yoube, "d1", entry("e-13500", -13500));
    add(yoube, "d2", entry("e-other", -7));
    absorb(yoube); // the state the old build left behind: «agreed», never sent
    // an ordinary round sees nothing to do (this is the bug)
    const plain = await runCfRound(yoube, cf.fetchFn, at(2));
    expect(plain.sent).toBe(0);
    await runCfRound(yahya, cf.fetchFn, at(3));
    expect(ids(yahya)).not.toContain("e-13500");
    // the self-check finds both and sends them
    const audited = await runCfRound(yoube, cf.fetchFn, at(4), { audit: true });
    expect(audited.ok).toBe(true);
    expect(audited.sent).toBe(2);
    expect(audited.audit).toMatchObject({ sent: 2, refused: 0, pulled: 0, unresolved: 0 });
    expect(audited.message).toContain("⚠️ 2 سجل كان ناقصًا عند الخادم وأُرسل الآن");
    expect(loadCfState(yoube).audit?.sent).toBe(2);
    await runCfRound(yahya, cf.fetchFn, at(5));
    expect(ids(yahya)).toContain("e-13500");
    expect(ids(yahya, "d2")).toContain("e-other");
    // and the second time everything matches
    const again = await runCfRound(yoube, cf.fetchFn, at(6), { audit: true });
    expect(again.audit).toMatchObject({ sent: 0, pulled: 0, unresolved: 0 });
    expect(again.message).toContain("✓ تطابق");
  });

  it("a healthy phone sends nothing and changes nothing", async () => {
    const { cf, yoube } = await team();
    const before = JSON.stringify(ledgerOf(yoube));
    const pushes = cf.stats.pushes;
    const r = await runCfRound(yoube, cf.fetchFn, at(2), { audit: true });
    expect(r.audit).toMatchObject({ sent: 0, pulled: 0, unresolved: 0, refused: 0 });
    expect(r.audit!.local).toBe(r.audit!.server);
    expect(cf.stats.pushes).toBe(pushes);
    expect(JSON.stringify(ledgerOf(yoube))).toBe(before);
  });

  it("a record the team has and this phone knows nothing of comes in, and is never deleted from the team; a deletion made here is not undone", async () => {
    const { cf, yahya, yoube } = await team();
    const without = () => {
      const l = ledgerOf(yoube);
      l.d1 = l.d1!.filter((e) => e.id !== "e2");
      yoube.write(LEDGER, JSON.stringify(l));
    };
    without();
    absorb(yoube); // the agreed copy lost it too: this phone was killed right after it read it
    const r = await runCfRound(yoube, cf.fetchFn, at(2), { audit: true });
    expect(r.audit).toMatchObject({ sent: 0, pulled: 1, serverOnly: 0 });
    expect(ids(yoube)).toContain("e2");
    await runCfRound(yahya, cf.fetchFn, at(3));
    expect(ids(yahya)).toContain("e2");
    // he deletes it, and presses «مزامنة الآن»
    without();
    expect((await runCfRound(yoube, cf.fetchFn, at(4), { audit: true })).audit).toMatchObject({ pulled: 0 });
    expect(ids(yoube)).not.toContain("e2");
    await runCfRound(yahya, cf.fetchFn, at(5));
    expect(ids(yahya)).not.toContain("e2");
  });
});

describe("⛔ the server refuses a version older than its own", () => {
  it("is not left different for good: it is told once, and the next full round takes the server's version", async () => {
    const { cf, yahya, yoube } = await team();
    // YAHYA 1 edits e1 at 10:10; YOUBE (its clock behind) pulls it, then edits the same record «at 10:05»
    const a = ledgerOf(yahya);
    a.d1![0]!.amount = 111;
    yahya.write(LEDGER, JSON.stringify(a));
    await runCfRound(yahya, cf.fetchFn, at(10));
    await runCfRound(yoube, cf.fetchFn, at(11));
    expect(ledgerOf(yoube).d1![0]!.amount).toBe(111);
    const b = ledgerOf(yoube);
    b.d1![0]!.amount = 222;
    yoube.write(LEDGER, JSON.stringify(b));
    const refused = await runCfRound(yoube, cf.fetchFn, at(5));
    expect(refused.conflicts).toBe(1);
    expect(loadCfState(yoube).rejected).toHaveLength(1);
    // before the fix the two phones stayed different for good; now the next full round settles it on the server's version
    const settle = await runCfRound(yoube, cf.fetchFn, at(12));
    expect(settle.audit).toMatchObject({ pulled: 1 });
    expect(ledgerOf(yoube).d1![0]!.amount).toBe(111);
    expect(loadCfState(yoube).rejected).toEqual([]);
    await runCfRound(yahya, cf.fetchFn, at(13));
    expect(ledgerOf(yahya)).toEqual(ledgerOf(yoube));
    // and it was told only once (no new line each round)
    expect(settle.conflicts).toBe(0);
  });
});
