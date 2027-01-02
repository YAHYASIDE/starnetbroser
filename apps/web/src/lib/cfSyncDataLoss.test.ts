import { describe, expect, it } from "vitest";
import { handle } from "../../../../packages/sync-cloud/src/core";
import { testDb } from "../../../../packages/sync-cloud/src/testDb";
import { isLinkedKey, type LinkStorage } from "./deviceLink";
import type { FetchFn } from "./firestoreRest";
import { cfCreate, cfJoin, cfSeed, runCfRound } from "./cfSync";

// 🧯 The Dec 21 2026 audit: team-sync paths that lost money records. Fake data only.
const URL_ = "https://sync-test.example.workers.dev";
const SEED_AT = new Date("2026-12-15T08:00:00Z");
const LEDGER = "starnet_customer_ledger_v1";
const BOOK = "starnet_money_accounts_v1";
type E = { id: string; amount: number; currency: string; note: string; starlinkCost?: { status: string } };
const entry = (id: string, amount: number): E => ({ id, amount, currency: "SIFA", note: `fake ${id}` });
const ledgerOf = (s: LinkStorage) => JSON.parse(s.read(LEDGER) ?? "{}") as Record<string, E[]>;
const ids = (s: LinkStorage, dev = "d1") => (ledgerOf(s)[dev] ?? []).map((e) => e.id).sort();
const at = (h: number, m: number) => new Date(`2026-12-15T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);

async function fakeCloudflare() {
  const db = await testDb();
  let down = false;
  const fetchFn: FetchFn = async (url, init) => {
    if (down) throw new Error("offline");
    const u = new URL(url);
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const out = await handle(db, { method: init?.method ?? "GET", path: u.pathname, query: Object.fromEntries(u.searchParams), bearer: auth.startsWith("Bearer ") ? auth.slice(7) : null, body, size: String(init?.body ?? "").length }, new Date());
    return new Response(JSON.stringify(out.json), { status: out.status });
  };
  return { fetchFn, setDown: (v: boolean) => (down = v) };
}

function memory(initial: Record<string, string> = {}): LinkStorage {
  const data = new Map(Object.entries(initial));
  return {
    readAll: () => Object.fromEntries([...data].filter(([k]) => isLinkedKey(k))),
    read: (k) => data.get(k) ?? null,
    write: (k, v) => (v === null ? data.delete(k) : data.set(k, v)),
    getSetting: (k) => data.get(k) ?? null,
    setSetting: (k, v) => (v === null ? data.delete(k) : data.set(k, v)),
  };
}

async function team(initial: Record<string, string>) {
  const cf = await fakeCloudflare();
  const yahya = memory(initial);
  const created = await cfCreate(yahya, URL_, "YAHYA 1", cf.fetchFn);
  await cfSeed(yahya, cf.fetchFn, SEED_AT);
  const yoube = memory();
  await cfJoin(yoube, (created as { code: string }).code, "YOUBE", cf.fetchFn, SEED_AT);
  return { cf, yahya, yoube };
}

function edit<T>(s: LinkStorage, key: string, fn: (v: T) => void): void {
  const v = JSON.parse(s.read(key) ?? "{}") as T;
  fn(v);
  s.write(key, JSON.stringify(v));
}
const editLedger = (s: LinkStorage, fn: (l: Record<string, E[]>) => void) => edit(s, LEDGER, fn);

/** A fetch that writes to the ledger while the round's read of the server is on the network (another screen saving). */
function writesDuringPull(fetchFn: FetchFn, write: () => void): FetchFn {
  let done = false;
  return async (url, init) => {
    const res = await fetchFn(url, init);
    if (!done && url.includes("/v1/pull")) {
      done = true;
      write();
    }
    return res;
  };
}

describe("D1: a store written during the round keeps the round's own decision", () => {
  it("an edit that won the conflict is not overwritten by the deletion it beat", async () => {
    const { cf, yahya, yoube } = await team({ [LEDGER]: JSON.stringify({ d1: [entry("e1", 14000), entry("e2", 200)], d2: [entry("e3", 300)] }) });
    editLedger(yahya, (l) => {
      l.d1 = l.d1!.filter((e) => e.id !== "e1");
      l.d2!.push(entry("e-yahya", 50)); // another change of the same store, applied on YOUBE in the same round
    });
    await runCfRound(yahya, cf.fetchFn, at(10, 1));
    // YOUBE edits e1 later (10:02) - the later change wins - and the ledger is saved again while its round reads the server
    editLedger(yoube, (l) => (l.d1![0]!.note = "yoube edit"));
    await runCfRound(yoube, writesDuringPull(cf.fetchFn, () => editLedger(yoube, (l) => l.d2!.push(entry("e-new", 13500)))), at(10, 2));
    expect(ids(yoube)).toContain("e1");
    expect(ids(yoube, "d2")).toContain("e-new");
    for (let m = 3; m <= 6; m++) await runCfRound(m % 2 ? yahya : yoube, cf.fetchFn, at(10, m));
    expect(ids(yahya)).toEqual(ids(yoube));
    expect(ids(yahya)).toContain("e1");
    expect(ids(yahya, "d2")).toContain("e-new");
  });

  it("a paid D stays paid on the phone that paid it, and on the others", async () => {
    const { cf, yahya, yoube } = await team({ [LEDGER]: JSON.stringify({ d1: [{ ...entry("e1", 14000), starlinkCost: { status: "pending" } }], d2: [entry("e3", 300)] }) });
    await runCfRound(yoube, cf.fetchFn, at(10, 0));
    // YAHYA changes e1's note (still unpaid there) at 10:03
    editLedger(yahya, (l) => {
      l.d1![0]!.note = "yahya note";
      l.d2!.push(entry("e-yahya", 50));
    });
    await runCfRound(yahya, cf.fetchFn, at(10, 3));
    // YOUBE pays the D (an older round time than nothing - the paid copy wins anyway), the ledger saved again during its pull
    editLedger(yoube, (l) => (l.d1![0]!.starlinkCost = { status: "settled" }));
    await runCfRound(yoube, writesDuringPull(cf.fetchFn, () => editLedger(yoube, (l) => l.d2!.push(entry("e-new", 13500)))), at(10, 4));
    expect(ledgerOf(yoube).d1![0]!.starlinkCost?.status).toBe("settled");
    await runCfRound(yahya, cf.fetchFn, at(10, 5));
    await runCfRound(yoube, cf.fetchFn, at(10, 6), { audit: true });
    await runCfRound(yahya, cf.fetchFn, at(10, 7));
    expect(ledgerOf(yahya).d1![0]!.starlinkCost?.status).toBe("settled");
    expect(ledgerOf(yoube).d1![0]!.starlinkCost?.status).toBe("settled");
  });
});

describe("D2: a change carries the time it was made, not the time it could be sent", () => {
  it("an edit made offline at 10:00 does not beat a correction made on another phone at 10:05", async () => {
    const { cf, yahya, yoube } = await team({ [LEDGER]: JSON.stringify({ d1: [entry("e1", 14000)] }) });
    editLedger(yoube, (l) => (l.d1![0]!.note = "yoube note 10:00"));
    cf.setDown(true);
    expect((await runCfRound(yoube, cf.fetchFn, at(10, 0))).ok).toBe(false);
    cf.setDown(false);
    editLedger(yahya, (l) => (l.d1![0]!.amount = 13500));
    await runCfRound(yahya, cf.fetchFn, at(10, 5));
    await runCfRound(yoube, cf.fetchFn, at(11, 0));
    await runCfRound(yahya, cf.fetchFn, at(11, 1));
    await runCfRound(yoube, cf.fetchFn, at(11, 2));
    expect(ledgerOf(yahya).d1![0]!.amount).toBe(13500);
    expect(ledgerOf(yoube).d1![0]!.amount).toBe(13500);
  });

  it("a deletion made at 10:05 is not undone by an edit made offline at 10:00", async () => {
    const { cf, yahya, yoube } = await team({ [LEDGER]: JSON.stringify({ d1: [entry("e1", 14000), entry("e2", 1)] }) });
    editLedger(yoube, (l) => (l.d1![0]!.note = "yoube note 10:00"));
    cf.setDown(true);
    await runCfRound(yoube, cf.fetchFn, at(10, 0));
    cf.setDown(false);
    editLedger(yahya, (l) => (l.d1 = l.d1!.filter((e) => e.id !== "e1")));
    await runCfRound(yahya, cf.fetchFn, at(10, 5));
    await runCfRound(yoube, cf.fetchFn, at(11, 0));
    await runCfRound(yahya, cf.fetchFn, at(11, 1));
    await runCfRound(yoube, cf.fetchFn, at(11, 2));
    expect(ids(yahya)).toEqual(["e2"]);
    expect(ids(yoube)).toEqual(["e2"]);
  });

  it("an edit nobody else touched still goes out after being offline", async () => {
    const { cf, yahya, yoube } = await team({ [LEDGER]: JSON.stringify({ d1: [entry("e1", 14000)] }) });
    editLedger(yoube, (l) => (l.d1![0]!.note = "yoube note"));
    cf.setDown(true);
    await runCfRound(yoube, cf.fetchFn, at(10, 0));
    cf.setDown(false);
    await runCfRound(yoube, cf.fetchFn, at(11, 0));
    await runCfRound(yahya, cf.fetchFn, at(11, 1));
    expect(ledgerOf(yahya).d1![0]!.note).toBe("yoube note");
  });
});

type Book = { accounts: { id: string; name: string }[]; adjustments: { id: string; amount: number }[]; transfers: { id: string; amount: number }[]; seeded: boolean; seededCashSifa: boolean };
const bookOf = (s: LinkStorage) => JSON.parse(s.read(BOOK) ?? "{}") as Book;
const transfers = (s: LinkStorage) => bookOf(s).transfers.map((t) => t.id).sort();

describe("D3: a store kept as one record (the money places book) keeps both phones' additions", () => {
  const start: Book = { accounts: [{ id: "a1", name: "cash" }, { id: "a2", name: "bank" }], adjustments: [], transfers: [{ id: "t0", amount: 5 }], seeded: true, seededCashSifa: true };

  it("two phones each record a transfer between two rounds: both stay everywhere", async () => {
    const { cf, yahya, yoube } = await team({ [BOOK]: JSON.stringify(start) });
    await runCfRound(yoube, cf.fetchFn, at(10, 0));
    edit<Book>(yahya, BOOK, (b) => b.transfers.push({ id: "t-yahya", amount: 13500 }));
    edit<Book>(yoube, BOOK, (b) => b.transfers.push({ id: "t-yoube", amount: 14000 }));
    await runCfRound(yahya, cf.fetchFn, at(10, 1));
    await runCfRound(yoube, cf.fetchFn, at(10, 2));
    await runCfRound(yahya, cf.fetchFn, at(10, 3));
    expect(transfers(yahya)).toEqual(["t-yahya", "t-yoube", "t0"]);
    expect(transfers(yoube)).toEqual(["t-yahya", "t-yoube", "t0"]);
  });

  it("an offline phone's transfer is kept, and a deletion made on the other phone stays deleted", async () => {
    const { cf, yahya, yoube } = await team({ [BOOK]: JSON.stringify(start) });
    await runCfRound(yoube, cf.fetchFn, at(10, 0));
    edit<Book>(yoube, BOOK, (b) => b.transfers.push({ id: "t-yoube", amount: 14000 }));
    cf.setDown(true);
    await runCfRound(yoube, cf.fetchFn, at(10, 1));
    cf.setDown(false);
    edit<Book>(yahya, BOOK, (b) => {
      b.transfers = b.transfers.filter((t) => t.id !== "t0");
      b.transfers.push({ id: "t-yahya", amount: 13500 });
    });
    await runCfRound(yahya, cf.fetchFn, at(10, 5));
    await runCfRound(yoube, cf.fetchFn, at(11, 0));
    await runCfRound(yahya, cf.fetchFn, at(11, 1));
    await runCfRound(yoube, cf.fetchFn, at(11, 2));
    expect(transfers(yahya)).toEqual(["t-yahya", "t-yoube"]);
    expect(transfers(yoube)).toEqual(["t-yahya", "t-yoube"]);
    expect(bookOf(yahya).seeded).toBe(true);
  });

  it("the server refusing one phone's copy (the other sent a newer one meanwhile) still keeps both", async () => {
    const { cf, yahya, yoube } = await team({ [BOOK]: JSON.stringify(start) });
    await runCfRound(yoube, cf.fetchFn, at(10, 0));
    edit<Book>(yahya, BOOK, (b) => b.transfers.push({ id: "t-yahya", amount: 13500 }));
    edit<Book>(yoube, BOOK, (b) => b.transfers.push({ id: "t-yoube", amount: 14000 }));
    // YOUBE reads the server (nothing new), then YAHYA sends a newer copy before YOUBE's own arrives → the server refuses YOUBE's
    let raced = false;
    const race: FetchFn = async (url, init) => {
      const res = await cf.fetchFn(url, init);
      if (!raced && url.includes("/v1/pull")) {
        raced = true;
        await runCfRound(yahya, cf.fetchFn, at(10, 3));
      }
      return res;
    };
    await runCfRound(yoube, race, at(10, 2));
    for (let m = 4; m <= 7; m++) await runCfRound(m % 2 ? yahya : yoube, cf.fetchFn, at(10, m));
    expect(transfers(yahya)).toEqual(["t-yahya", "t-yoube", "t0"]);
    expect(transfers(yoube)).toEqual(["t-yahya", "t-yoube", "t0"]);
  });
});
