import { describe, expect, it } from "vitest";
import type { LedgerByAccount, LedgerEntry } from "./ledgerStore";
import { accountDeltas, conservationProblems, totalsByCurrency } from "./transferConservation";

const entry = (over: Partial<LedgerEntry>): LedgerEntry =>
  ({ id: "x", kind: "debit", amount: 100, currency: "USD", note: "", email: "", date: "2026-12-01", createdAt: "2026-12-01T00:00:00.000Z", ...over }) as LedgerEntry;

const store: LedgerByAccount = {
  A: [entry({ id: "s1", amount: 120 }), entry({ id: "p1", kind: "credit", amount: 30 })],
  B: [entry({ id: "s2", amount: 50, currency: "MRU" }), entry({ id: "p2", kind: "credit", amount: 20 })],
};

/** A test-only move: take the entry out of `from` and put the same record, unchanged, into `to`. */
function moveEntry(s: LedgerByAccount, id: string, from: string, to: string): LedgerByAccount {
  const moving = s[from].find((e) => e.id === id)!;
  return {
    ...s,
    [from]: s[from].filter((e) => e.id !== id),
    [to]: [...(s[to] ?? []), moving],
  };
}

describe("⚖️ حفظ المجموع: a transfer only moves the money", () => {
  it("totals per currency never mix currencies", () => {
    const t = totalsByCurrency(store);
    expect(t.USD).toEqual({ owed: 120 - 30 - 20, sales: 120, count: 3 });
    expect(t.MRU).toEqual({ owed: 50, sales: 50, count: 1 });
  });

  it("moving a shipment from A to B keeps every total and count", () => {
    const after = moveEntry(store, "s1", "A", "B");
    expect(conservationProblems(store, after)).toEqual([]);
  });

  it("only the two accounts change, each by exactly the shipment amount", () => {
    const after = moveEntry(store, "s1", "A", "B");
    expect(accountDeltas(store, after)).toEqual({ A: { USD: -120 }, B: { USD: 120 } });
  });

  it("a shipment that disappears in the move is reported", () => {
    const lost: LedgerByAccount = { ...store, A: store.A.filter((e) => e.id !== "s1") };
    expect(conservationProblems(store, lost).join(" | ")).toContain("USD: المجموع المستحق تغيّر");
  });

  it("a shipment copied instead of moved (left in A too) is reported", () => {
    const copied: LedgerByAccount = { ...store, B: [...store.B, store.A[0]] };
    const problems = conservationProblems(store, copied);
    expect(problems.join(" | ")).toContain("USD: المجموع المستحق تغيّر");
    expect(problems.join(" | ")).toContain("الحركة s1 موجودة أكثر من مرة");
  });

  it("a copy that changes currency is reported in both currencies", () => {
    const changed = moveEntry(store, "s1", "A", "B");
    changed.B = changed.B.map((e) => (e.id === "s1" ? { ...e, currency: "MRU" } : e));
    const problems = conservationProblems(store, changed).join(" | ");
    expect(problems).toContain("USD:");
    expect(problems).toContain("MRU:");
  });

  it("a changed amount is reported, even when the id stays", () => {
    const edited = moveEntry(store, "s1", "A", "B");
    edited.B = edited.B.map((e) => (e.id === "s1" ? { ...e, amount: 110 } : e));
    expect(conservationProblems(store, edited).length).toBeGreaterThan(0);
  });

  it("no change at all conserves the money", () => {
    expect(conservationProblems(store, store)).toEqual([]);
  });
});
