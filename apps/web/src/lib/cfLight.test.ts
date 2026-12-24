import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../../../../packages/sync-cloud/src/core";
import { testDb } from "../../../../packages/sync-cloud/src/testDb";
import { isLinkedKey, type LinkStorage } from "./deviceLink";
import type { FetchFn } from "./firestoreRest";
import { cfCreate, cfJoin, cfSeed, runCfRound, saveCfConfig, scanSliced, SLICE_MS } from "./cfSync";
import { baselineOf, diff, flattenAll } from "./deviceSync";
import { FULL_SCAN_EVERY_MS, forgetDirty, markAllDirty, markDirty, putBack, resetDirty, takeDirty } from "./linkDirty";
import { RUNNER_GAP_MS, RUNNER_START_MS } from "./backgroundParts";

/**
 * ⚡ His Dec 12 2026 «التطبيق يعلّق جدًا»: the round read, cut into records and hashed ALL the data every 8 seconds
 * (5,749 records). Now a round looks only at the stores written here since the last one, and with nothing written and
 * nothing new from the server it never touches the data.
 */

const URL_ = "https://sync-test.example.workers.dev";
const SEED_AT = new Date("2026-12-12T08:00:00Z");
const LEDGER = "starnet_customer_ledger_v1";
const ACCOUNTS = "starnet_demo_accounts_v1";
const CASH = "starnet_cash_entries_v1";
const entry = (id: string, amount: number) => ({ id, amount, currency: "MRU", note: `fake ${id}` });

interface Spy extends LinkStorage {
  data: Map<string, string>;
  calls: { readAll: number; read: string[]; baseWrites: number; writes: string[] };
}

function memory(initial: Record<string, string> = {}): Spy {
  const data = new Map(Object.entries(initial));
  const calls: Spy["calls"] = { readAll: 0, read: [], baseWrites: 0, writes: [] };
  return {
    data,
    calls,
    readAll: () => {
      calls.readAll += 1;
      return Object.fromEntries([...data].filter(([k]) => isLinkedKey(k)));
    },
    read: (k) => {
      calls.read.push(k);
      return data.get(k) ?? null;
    },
    write: (k, v) => {
      calls.writes.push(k);
      return v === null ? data.delete(k) : data.set(k, v);
    },
    getSetting: (k) => data.get(k) ?? null,
    setSetting: (k, v) => {
      if (k === "starnet.cfBase") calls.baseWrites += 1;
      return v === null ? data.delete(k) : data.set(k, v);
    },
  };
}
const reset = (s: Spy) => {
  s.calls.readAll = 0;
  s.calls.read = [];
  s.calls.baseWrites = 0;
  s.calls.writes = [];
};

/** The REAL Worker logic over sqlite. */
async function fakeCloudflare() {
  const db = await testDb();
  const stats = { calls: 0 };
  const fetchFn: FetchFn = async (url, init) => {
    stats.calls += 1;
    const u = new URL(url);
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const out = await handle(db, { method: init?.method ?? "GET", path: u.pathname, query: Object.fromEntries(u.searchParams), bearer: auth.startsWith("Bearer ") ? auth.slice(7) : null, body, size: String(init?.body ?? "").length }, new Date());
    return new Response(JSON.stringify(out.json), { status: out.status });
  };
  return { fetchFn, stats };
}

async function team() {
  const cf = await fakeCloudflare();
  const yahya = memory({
    [ACCOUNTS]: JSON.stringify([{ id: "d1", name: "Demo 1" }, { id: "d2", name: "Demo 2" }]),
    [LEDGER]: JSON.stringify({ d1: [entry("e1", 100), entry("e2", 200)], d2: [entry("e3", 300)] }),
    [CASH]: JSON.stringify([{ id: "c1", amount: 5 }, { id: "c2", amount: 6 }, { id: "c3", amount: 7 }]),
  });
  const created = await cfCreate(yahya, URL_, "YAHYA 1", cf.fetchFn);
  expect(created.ok).toBe(true);
  await cfSeed(yahya, cf.fetchFn, SEED_AT);
  const rep = memory();
  await cfJoin(rep, (created as { code: string }).code, "Rep", cf.fetchFn);
  reset(yahya);
  reset(rep);
  return { cf, yahya, rep };
}
const ledgerOf = (s: LinkStorage) => JSON.parse(s.read(LEDGER) ?? "{}") as Record<string, { id: string }[]>;
const at = (m: number) => new Date(Date.UTC(2026, 11, 12, 9, m, 0));

describe("⚡ a light round", () => {
  it("nothing written here and nothing new from the server: the round never touches the data", async () => {
    const { cf, yahya } = await team();
    const before = new Map(yahya.data);
    for (let i = 1; i <= 3; i++) {
      const r = await runCfRound(yahya, cf.fetchFn, at(i), { keys: [] });
      expect(r).toMatchObject({ ok: true, sent: 0, applied: 0, changedKeys: [] });
    }
    expect(yahya.calls.readAll).toBe(0);
    expect(yahya.calls.read).toEqual([]);
    expect(yahya.calls.writes).toEqual([]);
    expect(yahya.calls.baseWrites).toBe(0);
    // only the small round state moved (the cursor and the time)
    const changed = [...yahya.data].filter(([k, v]) => before.get(k) !== v).map(([k]) => k);
    expect(changed.every((k) => k === "starnet.cfState")).toBe(true);
  });

  it("a store written here is the only one read, and it goes out", async () => {
    const { cf, yahya, rep } = await team();
    const l = ledgerOf(yahya);
    l.d1!.push(entry("e9", 13500));
    yahya.write(LEDGER, JSON.stringify(l));
    reset(yahya);
    const r = await runCfRound(yahya, cf.fetchFn, at(1), { keys: [LEDGER] });
    expect(r).toMatchObject({ ok: true, sent: 1 });
    expect(yahya.calls.readAll).toBe(0);
    expect(new Set(yahya.calls.read)).toEqual(new Set([LEDGER]));
    // and the next quiet round has nothing left to send
    expect(await runCfRound(yahya, cf.fetchFn, at(2), { keys: [] })).toMatchObject({ sent: 0 });
    // the other phone gets exactly that one record
    const got = await runCfRound(rep, cf.fetchFn, at(3), { keys: [] });
    expect(got.applied).toBe(1);
    expect(ledgerOf(rep).d1!.map((e) => e.id)).toContain("e9");
    expect(ledgerOf(rep)).toEqual(ledgerOf(yahya));
  });

  it("a change from the server in a store not written here is merged into that store (the rest of it stays)", async () => {
    const { cf, yahya, rep } = await team();
    const cash = JSON.parse(rep.read(CASH)!) as { id: string; amount: number }[];
    cash.push({ id: "c9", amount: 99 });
    rep.write(CASH, JSON.stringify(cash));
    expect(await runCfRound(rep, cf.fetchFn, at(1), { keys: [CASH] })).toMatchObject({ sent: 1 });
    reset(yahya);
    const got = await runCfRound(yahya, cf.fetchFn, at(2), { keys: [] });
    expect(got.changedKeys).toEqual([CASH]);
    expect((JSON.parse(yahya.read(CASH)!) as { id: string }[]).map((e) => e.id).sort()).toEqual(["c1", "c2", "c3", "c9"]);
    expect(yahya.calls.readAll).toBe(0);
    expect(new Set(yahya.calls.read)).toEqual(new Set([CASH]));
    // what it wrote is agreed: nothing goes back
    expect(await runCfRound(yahya, cf.fetchFn, at(3), { keys: [] })).toMatchObject({ sent: 0 });
    expect(await runCfRound(yahya, cf.fetchFn, at(4))).toMatchObject({ sent: 0 });
  });

  it("two stores changed here and one by the server at once: each as it should be, nothing re-sent", async () => {
    const { cf, yahya, rep } = await team();
    const accounts = JSON.parse(rep.read(ACCOUNTS)!) as { id: string; name: string }[];
    accounts.push({ id: "d3", name: "Demo 3" });
    rep.write(ACCOUNTS, JSON.stringify(accounts));
    await runCfRound(rep, cf.fetchFn, at(1), { keys: [ACCOUNTS] });
    const l = ledgerOf(yahya);
    l.d2!.push(entry("e7", 70));
    yahya.write(LEDGER, JSON.stringify(l));
    const r = await runCfRound(yahya, cf.fetchFn, at(2), { keys: [LEDGER] });
    expect(r).toMatchObject({ ok: true, sent: 1, changedKeys: [ACCOUNTS] });
    expect((JSON.parse(yahya.read(ACCOUNTS)!) as { id: string }[]).map((a) => a.id)).toEqual(["d1", "d2", "d3"]);
    expect(await runCfRound(yahya, cf.fetchFn, at(3))).toMatchObject({ sent: 0 });
  });

  it("a write that bypassed the mark is found by the full scan (and only then)", async () => {
    const { cf, yahya } = await team();
    const l = ledgerOf(yahya);
    l.d1!.push(entry("e11", 11));
    yahya.write(LEDGER, JSON.stringify(l));
    expect(await runCfRound(yahya, cf.fetchFn, at(1), { keys: [] })).toMatchObject({ sent: 0 });
    expect(await runCfRound(yahya, cf.fetchFn, at(2))).toMatchObject({ sent: 1 });
  });

  it("a store removed here is seen as a change (sent or held for approval, never ignored)", async () => {
    const { cf, yahya } = await team();
    yahya.write(CASH, null);
    const r = await runCfRound(yahya, cf.fetchFn, at(1), { keys: [CASH] });
    expect(r.sent + r.held.length).toBeGreaterThan(0);
  });

  it("busy: nothing written means no call to the server and no data read", async () => {
    const { cf, yahya } = await team();
    const calls = cf.stats.calls;
    const r = await runCfRound(yahya, cf.fetchFn, at(1), { sendOnly: true, keys: [] });
    expect(r.ok).toBe(true);
    expect(cf.stats.calls).toBe(calls);
    expect(yahya.calls.readAll + yahya.calls.read.length).toBe(0);
  });
});

describe("⏱️ 6,000 records", () => {
  /** An empty server: a pull returns nothing, a push accepts everything. */
  const emptyServer: FetchFn = async (url, init) => {
    if (url.includes("/v1/pull")) return new Response(JSON.stringify({ ok: true, rows: [], cursor: 0, maxSeq: 0, more: false, epoch: 1, state: "open" }), { status: 200 });
    if (url.includes("/v1/push")) {
      const b = JSON.parse(String(init?.body)) as { ops: unknown[] };
      return new Response(JSON.stringify({ ok: true, applied: b.ops.map(() => true), maxSeq: 1, epoch: 1 }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, day: "d", reads: 0, writes: 0, requests: 0, readLimit: 5e6, writeLimit: 1e5 }), { status: 200 });
  };
  const timed = async (f: () => Promise<unknown>) => {
    const t = performance.now();
    await f();
    return performance.now() - t;
  };

  it("a quiet round costs next to nothing, a round after one edit only the edited store", async () => {
    const ledger: Record<string, unknown[]> = {};
    for (let d = 0; d < 60; d++) ledger[`d${d}`] = Array.from({ length: 100 }, (_, i) => ({ id: `e${d}-${i}`, amount: i * 10 + d, currency: "MRU", note: `fake ${d} ${i} lorem ipsum dolor sit amet`, date: "2026-12-01" }));
    const s = memory({ [LEDGER]: JSON.stringify(ledger), [ACCOUNTS]: JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ id: `d${i}`, name: `Demo ${i}` }))) });
    saveCfConfig(s, { url: URL_, secret: "a".repeat(64), role: "member", key: "ab".repeat(32), memberId: "m1", name: "T", epoch: 1, ready: true, enabled: true });
    let t = 1;
    // the first round has everything new (a full scan, as at the start of the app)
    await runCfRound(s, emptyServer, at(t++));
    reset(s);
    const quiet: number[] = [];
    for (let i = 0; i < 5; i++) quiet.push(await timed(() => runCfRound(s, emptyServer, at(t++), { keys: [] })));
    expect(s.calls.readAll + s.calls.read.length).toBe(0);
    expect(s.calls.baseWrites).toBe(0);
    // (measured on the dev machine: ~0.3 ms; the old full round ~35 ms - the bound is generous for a slow CI)
    expect(Math.max(...quiet)).toBeLessThan(30);
    // one new entry: only that store is read, and only one record goes out
    const l = JSON.parse(s.read(LEDGER)!) as Record<string, unknown[]>;
    l.d1!.push({ id: "new", amount: 5 });
    s.write(LEDGER, JSON.stringify(l));
    reset(s);
    const r = await runCfRound(s, emptyServer, at(t++), { keys: [LEDGER] });
    expect(r).toMatchObject({ ok: true, sent: 1 });
    expect(s.calls.readAll).toBe(0);
    expect(new Set(s.calls.read)).toEqual(new Set([LEDGER]));
  }, 60_000);
});

describe("📒 the dirty list", () => {
  beforeEach(() => resetDirty());

  it("the first look is everything; then only what was marked, once", () => {
    expect(takeDirty(1000)).toEqual({ all: true, keys: [] });
    markDirty("a");
    markDirty("a");
    markDirty("b");
    expect(takeDirty(2000)).toEqual({ all: false, keys: ["a", "b"] });
    expect(takeDirty(3000)).toEqual({ all: false, keys: [] });
  });

  it("everything again after a long time, on demand, or when something unknown changed", () => {
    takeDirty(1000);
    expect(takeDirty(1000 + FULL_SCAN_EVERY_MS - 1).all).toBe(false);
    expect(takeDirty(1000 + FULL_SCAN_EVERY_MS).all).toBe(true);
    expect(takeDirty(1000 + FULL_SCAN_EVERY_MS + 1).all).toBe(false);
    expect(takeDirty(1000 + FULL_SCAN_EVERY_MS + 2, true).all).toBe(true);
    markAllDirty();
    expect(takeDirty(1000 + FULL_SCAN_EVERY_MS + 3).all).toBe(true);
  });

  it("a store the round wrote itself is forgotten; a round that failed puts its list back", () => {
    takeDirty(0);
    markDirty("a");
    markDirty("b");
    forgetDirty("a");
    const scan = takeDirty(10);
    expect(scan.keys).toEqual(["b"]);
    putBack(scan);
    expect(takeDirty(20).keys).toEqual(["b"]);
    const first = { all: true, keys: [] as string[] };
    putBack(first);
    expect(takeDirty(30).all).toBe(true);
  });
});

describe("⏱️ the background runners start one after the other", () => {
  it("every runner has its own start, at least RUNNER_GAP_MS after the one before, the link first", () => {
    const times = Object.values(RUNNER_START_MS).sort((a, b) => a - b);
    expect(new Set(times).size).toBe(times.length);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(RUNNER_GAP_MS);
    expect(RUNNER_START_MS.deviceLink).toBe(times[0]);
  });
});

describe("🍰 the full scan, store by store", () => {
  const stores = () => {
    const out: Record<string, string> = {};
    for (let i = 0; i < 12; i++) out[`starnet_store${i}_v1`] = JSON.stringify(Array.from({ length: 30 }, (_, j) => ({ id: `r${i}-${j}`, v: j })));
    return out;
  };

  it("gives the screen a turn after every SLICE_MS of work, and finds exactly what a single pass finds", async () => {
    const data = stores();
    const baseline = baselineOf(flattenAll(data));
    // one store changed, one removed, one new
    const next = { ...data };
    next.starnet_store3_v1 = JSON.stringify([...JSON.parse(data.starnet_store3_v1!), { id: "new", v: 1 }]);
    delete next.starnet_store5_v1;
    next.starnet_storeNew_v1 = JSON.stringify([{ id: "n1" }]);
    let t = 0;
    let pauses = 0;
    const sliced = await scanSliced(next, baseline, "2026-12-12T09:00:00.000Z", new Set(), () => (t += SLICE_MS / 2), async () => void (pauses += 1));
    const whole = diff(baseline, flattenAll(next, baseline), "2026-12-12T09:00:00.000Z", new Set());
    const key = (o: { k: string; r: string }) => `${o.k}|${o.r}`;
    expect(sliced.ops.map(key).sort()).toEqual(whole.ops.map(key).sort());
    expect(sliced.held).toEqual(whole.held);
    expect(Object.keys(sliced.flat).sort()).toEqual(Object.keys(next).sort());
    // 14 stores looked at, the clock moves half a slice per reading: the screen gets a turn many times, not once at the end
    expect(pauses).toBeGreaterThanOrEqual(4);
    // a fast phone (the clock never moves): no pause at all
    let none = 0;
    await scanSliced(next, baseline, "2026-12-12T09:00:00.000Z", new Set(), () => 0, async () => void (none += 1));
    expect(none).toBe(0);
  });

  it("a mass deletion in one store is still held, not sent", async () => {
    const data = stores();
    const baseline = baselineOf(flattenAll(data));
    const next = { ...data, starnet_store1_v1: JSON.stringify([{ id: "r1-0", v: 0 }]) };
    const r = await scanSliced(next, baseline, "2026-12-12T09:00:00.000Z", new Set(), () => 0, async () => undefined);
    expect(r.held.map((h) => h.k)).toEqual(["starnet_store1_v1"]);
    expect(r.ops.some((o) => o.k === "starnet_store1_v1" && o.v === null)).toBe(false);
  });
});
