import { describe, expect, it } from "vitest";
import { baselineOf, canonical, combineSingle, datedOps, detectShape, diff, flattenAll, flattenKey, forgetChangeTimes, merge, nextBaseline, LEDGER_KEY, overlayDecided, preferPaidD, stampOf, trimStamps, unflattenKey, type FlatData, type FlatKey, type SyncOp } from "./deviceSync";

const T1 = "2026-10-24T10:00:00.000Z";
const T2 = "2026-10-24T10:00:30.000Z";

describe("flatten / unflatten", () => {
  it("cuts each store shape into records and puts it back exactly", () => {
    const stores = {
      starnet_demo_accounts_v1: JSON.stringify([{ id: "a", name: "x" }, { id: "b", name: "y" }]),
      starnet_clients_v1: JSON.stringify({ c1: { id: "c1", name: "n" } }),
      starnet_customer_ledger_v1: JSON.stringify({ dev1: [{ id: "e1", amount: 5 }], dev2: [] }),
      starnet_other_v1: JSON.stringify({ version: 3, list: [1, 2] }),
      starnet_text_v1: "not json",
    };
    const flat = flattenAll(stores);
    expect(flat.starnet_demo_accounts_v1!.shape).toBe("array");
    expect(flat.starnet_clients_v1!.shape).toBe("map");
    expect(flat.starnet_customer_ledger_v1!.shape).toBe("map2");
    expect(flat.starnet_other_v1!.shape).toBe("single");
    expect(flat.starnet_text_v1!.shape).toBe("single");
    expect(unflattenKey(flat.starnet_text_v1!)).toBe("not json");
    for (const [k, raw] of Object.entries(stores)) if (k !== "starnet_text_v1") expect(JSON.parse(unflattenKey(flat[k]!)!)).toEqual(JSON.parse(raw));
  });

  it("the same record in another key order is no change (no ping-pong between the two)", () => {
    const base = baselineOf(flattenAll({ k: JSON.stringify([{ id: "a", x: 1, y: 2 }]) }));
    const again = flattenAll({ k: JSON.stringify([{ y: 2, id: "a", x: 1 }]) }, base);
    expect(diff(base, again, T1).ops).toEqual([]);
  });

  it("keeps the shape it had when a store is emptied", () => {
    expect(detectShape({}, "map2")).toBe("map2");
    expect(detectShape([], "array")).toBe("array");
    expect(detectShape({ a: [1] }, "map2")).toBe("single");
  });
});

describe("diff", () => {
  it("sends only what changed, and deletions", () => {
    const before = flattenAll({ k: JSON.stringify([{ id: "a", v: 1 }, { id: "b", v: 1 }]) });
    const base = baselineOf(before);
    const now = flattenAll({ k: JSON.stringify([{ id: "a", v: 2 }, { id: "c", v: 1 }]) }, base);
    const { ops, held } = diff(base, now, T1);
    expect(held).toEqual([]);
    expect(ops.map((o) => [o.r, o.v === null ? null : JSON.parse(o.v).v])).toEqual([
      ["a", 2],
      ["c", 1],
      ["b", null],
    ]);
  });

  it("holds a mass deletion until he confirms it", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `r${i}` }));
    const base = baselineOf(flattenAll({ k: JSON.stringify(many) }));
    const now = flattenAll({ k: JSON.stringify(many.slice(0, 5)) }, base);
    const held = diff(base, now, T1);
    expect(held.ops).toEqual([]);
    expect(held.held).toEqual([{ k: "k", count: 35, total: 40 }]);
    expect(diff(base, now, T1, new Set(["k"])).ops).toHaveLength(35);
    // held rows stay in the baseline, so they are noticed again next round
    expect(Object.keys(nextBaseline(now, base, held.held).k!.hashes)).toHaveLength(40);
  });
});

describe("merge", () => {
  const start = () => flattenAll({ ledger: JSON.stringify({ d1: [{ id: "e1", amount: 1 }] }) });
  const op = (r: string, v: unknown, at: string): SyncOp => ({ k: "ledger", s: "map2", r, v: v === null ? null : JSON.stringify(v), at });

  it("two new operations on the same device, one per side, both stay", () => {
    const here = flattenAll({ ledger: JSON.stringify({ d1: [{ id: "e1", amount: 1 }, { id: "e2", amount: 2 }] }) });
    const mine = [op("d1\u001fe2", { id: "e2", amount: 2 }, T1)];
    const theirs = [op("d1\u001fe3", { id: "e3", amount: 3 }, T1)];
    const result = merge(here, mine, theirs);
    expect(JSON.parse(unflattenKey(result.data.ledger!)!)).toEqual({ d1: [{ id: "e1", amount: 1 }, { id: "e2", amount: 2 }, { id: "e3", amount: 3 }] });
    expect(result.outgoing).toEqual(mine);
    expect(result.conflicts).toEqual([]);
    expect(result.changedKeys).toEqual(["ledger"]);
  });

  it("the same record changed on both sides: the later wins, the other is kept as a conflict", () => {
    const mine = [op("d1\u001fe1", { id: "e1", amount: 10 }, T1)];
    const later = [op("d1\u001fe1", { id: "e1", amount: 20 }, T2)];
    const lost = merge(start(), mine, later);
    expect(JSON.parse(lost.data.ledger!.records["d1\u001fe1"]!).amount).toBe(20);
    expect(lost.outgoing).toEqual([]);
    expect(lost.conflicts).toEqual([{ k: "ledger", r: "d1\u001fe1", kept: "remote", lost: mine[0]!.v, at: T1 }]);

    const won = merge(start(), [op("d1\u001fe1", { id: "e1", amount: 10 }, T2)], [op("d1\u001fe1", { id: "e1", amount: 20 }, T1)]);
    expect(JSON.parse(won.data.ledger!.records["d1\u001fe1"]!).amount).toBe(1);
    expect(won.outgoing).toHaveLength(1);
    expect(won.conflicts[0]!.kept).toBe("local");
  });

  it("a deletion from the other side removes it; a store new to this side is created", () => {
    const result = merge(start(), [], [op("d1\u001fe1", null, T1), { k: "fresh", s: "array", r: "x", v: JSON.stringify({ id: "x" }), at: T1 }]);
    expect(unflattenKey(result.data.ledger!)).toBe("{}");
    expect(unflattenKey(result.data.fresh!)).toBe('[{"id":"x"}]');
    expect(result.changedKeys.sort()).toEqual(["fresh", "ledger"]);
  });

  it("the very same change on both sides is no conflict", () => {
    const same = op("d1\u001fe1", { id: "e1", amount: 5 }, T1);
    const result = merge(start(), [same], [{ ...same, at: T2 }]);
    expect(result.conflicts).toEqual([]);
    expect(result.outgoing).toEqual([]);
  });

  it("flattenKey of an empty ledger list survives", () => {
    expect(unflattenKey(flattenKey(JSON.stringify({ d: [] })))).toBe('{"d":[]}');
  });
});

describe("⚡ rounds don't redo unchanged stores (his Nov 10 2026 «بطء شديد»)", () => {
  it("an unchanged store keeps its records object; a changed one is cut again", async () => {
    const { flattenAll, hashesOf, merge, diff, baselineOf } = await import("./deviceSync");
    const a = flattenAll({ starnet_x_v1: JSON.stringify([{ id: "1", n: 1 }]), starnet_y_v1: "{}" });
    const b = flattenAll({ starnet_x_v1: JSON.stringify([{ id: "1", n: 1 }]), starnet_y_v1: "{}" });
    expect(b.starnet_x_v1).toBe(a.starnet_x_v1);
    const c = flattenAll({ starnet_x_v1: JSON.stringify([{ id: "1", n: 2 }]), starnet_y_v1: "{}" });
    expect(c.starnet_x_v1).not.toBe(a.starnet_x_v1);
    expect(JSON.parse(c.starnet_x_v1!.records["1"]!)).toEqual({ id: "1", n: 2 });
    // a merge never changes the shared records: the touched store is a copy, the others are the same objects
    const before = JSON.stringify(c);
    const m = merge(c, [], [{ k: "starnet_x_v1", s: "array", r: "2", v: '{"id":"2"}', at: "2026-11-10T10:00:00Z" }]);
    expect(JSON.stringify(c)).toBe(before);
    expect(m.data.starnet_y_v1).toBe(c.starnet_y_v1);
    expect(Object.keys(m.data.starnet_x_v1!.records)).toEqual(["1", "2"]);
    expect(Object.keys(hashesOf(m.data.starnet_x_v1!))).toEqual(["1", "2"]);
    // nothing changed since the baseline → nothing to send
    expect(diff(baselineOf(c), flattenAll({ starnet_x_v1: JSON.stringify([{ id: "1", n: 2 }]), starnet_y_v1: "{}" }), "t").ops).toEqual([]);
  });
});

describe("⏪ an older copy from another phone is not applied (his Dec 12 2026)", () => {
  const E = "d1\u001fe1";
  const mk = (v: unknown, key = "ledger") => flattenAll({ [key]: JSON.stringify({ d1: v === undefined ? [] : [v] }) });
  const op = (v: unknown, at: string, r = E): SyncOp => ({ k: "ledger", s: "map2", r, v: v === null ? null : JSON.stringify(v), at });
  const A = "2026-12-10T10:00:00.000Z";
  const B = "2026-12-11T10:00:00.000Z";
  const C = "2026-12-12T10:00:00.000Z";

  it("refuses a copy older than the version here and lists it as a conflict", () => {
    const stamps = { ledger: { [E]: stampOf(C) } };
    const r = merge(mk({ id: "e1", amount: 9 }), [], [op({ id: "e1", amount: 1 }, B)], { stamps });
    expect(JSON.parse(r.data.ledger!.records[E]!).amount).toBe(9);
    expect(r.changedKeys).toEqual([]);
    expect(r.stale).toHaveLength(1);
    expect(r.conflicts).toEqual([{ k: "ledger", r: E, kept: "local", lost: JSON.stringify({ id: "e1", amount: 1 }), at: B, stale: true }]);
  });

  it("applies a newer copy, and moves the time on", () => {
    const stamps = { ledger: { [E]: stampOf(A) } };
    const r = merge(mk({ id: "e1", amount: 1 }), [], [op({ id: "e1", amount: 2 }, C)], { stamps });
    expect(JSON.parse(r.data.ledger!.records[E]!).amount).toBe(2);
    expect(r.stale).toEqual([]);
    expect(r.stamps.ledger![E]).toBe(stampOf(C));
  });

  it("an old deletion does not remove a record changed after it; an old copy does not bring back a deleted one", () => {
    const keep = merge(mk({ id: "e1", amount: 9 }), [], [op(null, A)], { stamps: { ledger: { [E]: stampOf(C) } } });
    expect(keep.data.ledger!.records[E]).toBeDefined();
    expect(keep.stale).toHaveLength(1);
    // here it was deleted at C: the copy from B must not bring it back
    const gone = merge(mk(undefined), [], [op({ id: "e1", amount: 1 }, B)], { stamps: { ledger: { [E]: stampOf(C) } } });
    expect(gone.data.ledger!.records[E]).toBeUndefined();
    expect(gone.stale).toHaveLength(1);
  });

  it("the whole history replayed: only the newest refused copy of a record is listed", () => {
    const r = merge(mk({ id: "e1", amount: 9 }), [], [op({ id: "e1", amount: 1 }, A), op({ id: "e1", amount: 2 }, B)], { stamps: { ledger: { [E]: stampOf(C) } } });
    expect(r.stale).toHaveLength(2);
    expect(r.conflicts).toHaveLength(1);
    expect(r.conflicts[0]!.at).toBe(B);
  });

  it("a local change in the same round still decides by the old rules (the stamps only know earlier rounds)", () => {
    const stamps = { ledger: { [E]: stampOf(A) } };
    const r = merge(mk({ id: "e1", amount: 5 }), [op({ id: "e1", amount: 5 }, B)], [op({ id: "e1", amount: 6 }, C)], { stamps });
    expect(JSON.parse(r.data.ledger!.records[E]!).amount).toBe(6);
    expect(r.stale).toEqual([]);
  });

  it("this phone's own sent changes are stamped, so an older copy of them is refused next round", () => {
    const first = merge(mk({ id: "e1", amount: 5 }), [op({ id: "e1", amount: 5 }, C)], [], { stamps: {} });
    expect(first.stamps.ledger![E]).toBe(stampOf(C));
    const next = merge(mk({ id: "e1", amount: 5 }), [], [op({ id: "e1", amount: 1 }, B)], { stamps: first.stamps });
    expect(next.stale).toHaveLength(1);
  });

  it("a record with no known time applies as before; no stamps at all = old behaviour", () => {
    expect(merge(mk({ id: "e1", amount: 1 }), [], [op({ id: "e1", amount: 2 }, A)], { stamps: {} }).stale).toEqual([]);
    expect(merge(mk({ id: "e1", amount: 1 }), [], [op({ id: "e1", amount: 2 }, A)]).stale).toEqual([]);
  });

  it("a paid D still wins over a newer unpaid version here", () => {
    const paid = { id: "e1", starlinkCost: { status: "settled", settledAt: B } };
    const unpaid = { id: "e1", starlinkCost: { status: "pending" } };
    const K = LEDGER_KEY;
    const here = mk(unpaid, K);
    const r = merge(here, [], [{ k: K, s: "map2", r: E, v: JSON.stringify(paid), at: B }], { stamps: { [K]: { [E]: stampOf(C) } }, prefer: preferPaidD });
    expect(r.stale).toEqual([]);
    expect(JSON.parse(r.data[K]!.records[E]!).starlinkCost.status).toBe("settled");
    // ...but an old unpaid copy never undoes a paid one here
    const back = merge(mk(paid, K), [], [{ k: K, s: "map2", r: E, v: JSON.stringify(unpaid), at: B }], { stamps: { [K]: { [E]: stampOf(C) } }, prefer: preferPaidD });
    expect(JSON.parse(back.data[K]!.records[E]!).starlinkCost.status).toBe("settled");
  });

  it("trimStamps keeps the newest", () => {
    const t = trimStamps({ k: { a: 1, b: 3, c: 2 } }, 2);
    expect(t).toEqual({ k: { b: 3, c: 2 } });
  });
});

describe("🧯 the Dec 21 2026 audit: sync data-loss fixes (pure parts)", () => {
  const book = (transfers: string[], extra: Record<string, unknown> = {}) => JSON.stringify({ accounts: [{ id: "a1" }], transfers: transfers.map((id) => ({ id, amount: 1 })), seeded: true, ...extra });
  const ids = (text: string | null) => (JSON.parse(text!) as { transfers: { id: string }[] }).transfers.map((t) => t.id).sort();

  it("combineSingle keeps both sides' additions and the deletions made against the agreed copy", () => {
    const base = book(["t0", "t1"]);
    expect(ids(combineSingle(base, book(["t0", "t1", "m"]), book(["t1", "y"]), true))).toEqual(["m", "t1", "y"]);
    // without the agreed copy nothing is removed
    expect(ids(combineSingle(undefined, book(["t0", "m"]), book(["y"]), true))).toEqual(["m", "t0", "y"]);
    // the same item changed on both sides: the later change
    const a = JSON.stringify({ transfers: [{ id: "t0", amount: 2 }] });
    const b = JSON.stringify({ transfers: [{ id: "t0", amount: 3 }] });
    expect(JSON.parse(combineSingle(JSON.stringify({ transfers: [{ id: "t0", amount: 1 }] }), a, b, false)!).transfers[0].amount).toBe(3);
    expect(JSON.parse(combineSingle(JSON.stringify({ transfers: [{ id: "t0", amount: 1 }] }), a, b, true)!).transfers[0].amount).toBe(2);
    // a flag changed on one side only is kept
    expect(JSON.parse(combineSingle(book([]), book([], { seeded: false }), book(["y"]), false)!).seeded).toBe(false);
    // lists without ids (moved operations) and lists keyed by `key` (used payment references)
    expect(JSON.parse(combineSingle("[]", JSON.stringify([{ op: "x" }]), JSON.stringify([{ op: "y" }]), true)!)).toEqual([{ op: "x" }, { op: "y" }]);
    expect(JSON.parse(combineSingle(JSON.stringify([{ key: "r1" }]), JSON.stringify([{ key: "r1" }, { key: "r2" }]), JSON.stringify([{ key: "r3" }]), true)!)).toEqual([{ key: "r2" }, { key: "r3" }]);
    expect(combineSingle(undefined, "not json", "{}", true)).toBeNull();
  });

  it("merge puts one-record changes together and sends the combined copy as the newest", () => {
    const local: SyncOp = { k: "starnet_money_accounts_v1", s: "single", r: "*", v: canonical(JSON.parse(book(["t0", "m"]))), at: "2026-12-15T10:02:00.000Z" };
    const remote: SyncOp = { k: "starnet_money_accounts_v1", s: "single", r: "*", v: canonical(JSON.parse(book(["t0", "y"]))), at: "2026-12-15T10:03:00.000Z" };
    const flat: FlatData = { [local.k]: { shape: "single", records: { "*": local.v! }, order: ["*"] } };
    const base = canonical(JSON.parse(book(["t0"])));
    const r = merge(flat, [local], [remote], { now: "2026-12-15T10:02:30.000Z", combine: (m, t) => combineSingle(base, m.v!, t.v!, m.at >= t.at) });
    expect(ids(r.data[local.k]!.records["*"]!)).toEqual(["m", "t0", "y"]);
    expect(r.outgoing).toHaveLength(1);
    expect(ids(r.outgoing[0]!.v)).toEqual(["m", "t0", "y"]);
    expect(r.outgoing[0]!.at).toBe(remote.at);
    expect(r.conflicts).toHaveLength(0);
  });

  it("datedOps keeps the time a change was first seen while its text stays the same", () => {
    const op = (v: string, at: string): SyncOp => ({ k: "L", s: "map2", r: "d1\u001fe1", v, at });
    const first = datedOps([op("a", "2026-12-15T10:00:00.000Z")], {}, ["L"]);
    expect(first.changed).toBe(true);
    const again = datedOps([op("a", "2026-12-15T11:00:00.000Z")], first.times, ["L"]);
    expect(again.ops[0]!.at).toBe("2026-12-15T10:00:00.000Z");
    const edited = datedOps([op("b", "2026-12-15T11:00:00.000Z")], first.times, ["L"]);
    expect(edited.ops[0]!.at).toBe("2026-12-15T11:00:00.000Z");
    // in step again: the note goes; a one-record store is never dated
    expect(datedOps([], first.times, ["L"]).times).toEqual({});
    expect(datedOps([{ k: "S", s: "single", r: "*", v: "x", at: "t" }], {}, ["S"]).times).toEqual({});
    expect(forgetChangeTimes(first.times, [{ k: "L", r: "d1\u001fe1" }]).times).toEqual({});
  });

  it("overlayDecided moves only what the round decided, and keeps a record written meanwhile", () => {
    const fk = (records: Record<string, string>): FlatKey => ({ shape: "map", records, order: Object.keys(records) });
    const before = fk({ a: "1", b: "1", c: "1" });
    const decided = fk({ a: "2", c: "1", d: "1" }); // theirs: a changed, b deleted, d added
    const fresh = fk({ a: "1", b: "1", c: "9", e: "1" }); // here meanwhile: c changed, e added
    expect(overlayDecided(before, decided, fresh).records).toEqual({ a: "2", c: "9", d: "1", e: "1" });
    // a record changed here meanwhile keeps the newer text even when theirs changed it too
    expect(overlayDecided(before, fk({ a: "2", b: "1", c: "1" }), fk({ a: "5", b: "1", c: "1" })).records.a).toBe("5");
  });
});
