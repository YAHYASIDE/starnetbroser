import { describe, expect, it } from "vitest";
import { mergeList, mergeMap, mergeRecord, removedLinks } from "./storeMerge";

type Dev = { id: string; name: string; clientId?: string; renewalDate?: string; balance?: number };

describe("🔗 saving without overwriting", () => {
  it("an older copy saved later never takes off a customer link made meanwhile", () => {
    const loaded: Dev[] = [{ id: "d1", name: "أ" }, { id: "d2", name: "ب" }];
    // the link was saved (by the edit dialog) after the other screen loaded its copy
    const stored: Dev[] = [{ id: "d1", name: "أ", clientId: "c1" }, { id: "d2", name: "ب" }];
    // that screen now saves its copy with a Starlink read on d1 and d2
    const next: Dev[] = [{ id: "d1", name: "أ", renewalDate: "2026-10-16" }, { id: "d2", name: "ب", balance: 5 }];
    expect(mergeList(stored, loaded, next)).toEqual([
      { id: "d1", name: "أ", clientId: "c1", renewalDate: "2026-10-16" },
      { id: "d2", name: "ب", balance: 5 },
    ]);
  });

  it("what this screen changed is saved: a link, an unlink, a removed field", () => {
    const base: Dev[] = [{ id: "d1", name: "أ", clientId: "c1", balance: 3 }];
    expect(mergeList(base, base, [{ id: "d1", name: "أ", balance: 3 }])).toEqual([{ id: "d1", name: "أ", balance: 3 }]);
    expect(mergeList(base, base, [{ id: "d1", name: "أ", clientId: "c2" }])).toEqual([{ id: "d1", name: "أ", clientId: "c2" }]);
  });

  it("devices added elsewhere stay; a removed one goes; a new one goes first when put first", () => {
    const base: Dev[] = [{ id: "d1", name: "أ" }, { id: "d2", name: "ب" }];
    const stored: Dev[] = [{ id: "d9", name: "من البوت" }, ...base];
    const next: Dev[] = [{ id: "new", name: "جديد" }, { id: "d1", name: "أ" }];
    expect(mergeList(stored, base, next).map((d) => d.id)).toEqual(["new", "d9", "d1"]);
    expect(mergeList(stored, base, [...base, { id: "end", name: "آخر" }]).map((d) => d.id)).toEqual(["d9", "d1", "d2", "end"]);
  });

  it("customers: a customer added elsewhere is not dropped by an older copy", () => {
    const base = { c1: { name: "أ" } };
    const stored = { c1: { name: "أ" }, c2: { name: "ب" } };
    expect(mergeMap(stored, base, { c1: { name: "أ" }, c3: { name: "ج" } })).toEqual({ c1: { name: "أ" }, c2: { name: "ب" }, c3: { name: "ج" } });
    expect(mergeMap(stored, base, {})).toEqual({ c2: { name: "ب" } });
    expect(mergeMap(stored, base, { c1: { name: "أ أ" } })).toEqual({ c1: { name: "أ أ" }, c2: { name: "ب" } });
  });

  it("a field set to undefined is removed", () => {
    expect(mergeRecord<Dev>({ id: "d1", name: "أ", clientId: "c1" }, { id: "d1", name: "أ", clientId: "c1" }, { id: "d1", name: "أ", clientId: undefined })).toEqual({ id: "d1", name: "أ" });
  });

  it("finds the links a save takes off", () => {
    expect(removedLinks<Dev>([{ id: "d1", name: "أ", clientId: "c1" }, { id: "d2", name: "ب" }], [{ id: "d1", name: "أ" }, { id: "d2", name: "ب" }])).toEqual([{ id: "d1", name: "أ", clientId: "c1" }]);
  });
});

describe("🛡️ safeMerge (a stale copy never writes over what arrived)", () => {
  type E = { id: string; amount: number };
  const raw = (v: unknown) => JSON.stringify(v);

  it("keeps operations added after the screen loaded, applies its own edit and its own deletion", async () => {
    const { rememberBase, safeMerge } = await import("./storeMerge");
    const loaded: Record<string, E[]> = { a1: [{ id: "e1", amount: 1 }, { id: "e2", amount: 2 }], a2: [{ id: "e3", amount: 3 }] };
    rememberBase(loaded, raw(loaded));
    // meanwhile the team link added 24 operations on a1 and one on a new device
    const added = Array.from({ length: 24 }, (_, i) => ({ id: `n${i}`, amount: 100 + i }));
    const fresh = { a1: [...loaded.a1!, ...added], a2: loaded.a2!, a9: [{ id: "x", amount: 9 }] };
    // the stale screen edits e1, deletes e2, leaves a2 untouched (same array)
    const next = { ...loaded, a1: [{ id: "e1", amount: 10 }] };
    const out = safeMerge(raw(fresh), next) as Record<string, E[]>;
    expect(out.a1!.map((e) => e.id)).toEqual(["e1", ...added.map((e) => e.id)]);
    expect(out.a1![0]!.amount).toBe(10);
    expect(out.a2).toEqual(loaded.a2);
    expect(out.a9).toEqual([{ id: "x", amount: 9 }]);
    // a one-device ledger: deleting from it (a filter, a new store object) still deletes
    const one: Record<string, E[]> = { a1: [{ id: "k1", amount: 1 }, { id: "k2", amount: 2 }] };
    rememberBase(one, raw(one));
    const del = safeMerge(raw({ a1: [...one.a1!, { id: "k3", amount: 3 }] }), { a1: one.a1!.filter((e) => e.id !== "k1") }) as Record<string, E[]>;
    expect(del.a1!.map((e) => e.id)).toEqual(["k2", "k3"]);
  });

  it("an array store (the cash) keeps what another screen added", async () => {
    const { rememberBase, safeMerge } = await import("./storeMerge");
    const loaded: E[] = [{ id: "c1", amount: 1 }];
    rememberBase(loaded, raw(loaded));
    const fresh = [{ id: "c1", amount: 1 }, { id: "c2", amount: 12000 }];
    const out = safeMerge(raw(fresh), [...loaded, { id: "c3", amount: 5 }]) as E[];
    expect(out.map((e) => e.id).sort()).toEqual(["c1", "c2", "c3"]);
    // a deletion from the loaded list (a filter: a new array, the same records) still deletes
    const two: E[] = [{ id: "d1", amount: 1 }, { id: "d2", amount: 2 }, { id: "d3", amount: 3 }];
    rememberBase(two, raw(two));
    const after = safeMerge(raw([...two, { id: "d4", amount: 4 }]), two.filter((e) => e.id !== "d2")) as E[];
    expect(after.map((e) => e.id)).toEqual(["d1", "d3", "d4"]);
  });

  it("unknown base: nothing stored is removed, the screen's version wins", async () => {
    const { safeMerge } = await import("./storeMerge");
    const out = safeMerge(raw({ a1: [{ id: "e1", amount: 1 }, { id: "e2", amount: 2 }] }), { a1: [{ id: "e1", amount: 5 }] }) as Record<string, E[]>;
    expect(out.a1).toEqual([{ id: "e1", amount: 5 }, { id: "e2", amount: 2 }]);
  });
});
