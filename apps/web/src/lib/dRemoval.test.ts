import { describe, expect, it } from "vitest";
import type { LedgerByAccount, LedgerEntry } from "./ledgerStore";
import { canRemoveD, confirmRemoval, editRemoval, pendingRemovals, rejectRemoval, removeD } from "./dRemoval";
import { computeShipmentProfit } from "./accountingStore";

// Fake shipment: a sale of 6,000 MRU with an open D of 40 USD (made-up numbers).
const shipment = (over: Partial<LedgerEntry> = {}) =>
  ({
    id: "e1",
    kind: "debit",
    amount: 6000,
    currency: "MRU",
    date: "2026-12-05",
    createdAt: "2026-12-05T08:00:00.000Z",
    starlinkCost: { status: "pending", currencyCode: "USD", amount: 40 },
    saleRate: { usdValue: 120 },
    ...over,
  }) as unknown as LedgerEntry;
const NOW = new Date("2026-12-06T09:00:00.000Z");

describe("🗑️ removing a D: gone from the card at once, reviewed above the rep's profit (his Dec 6 2026 rule)", () => {
  it("only an open D can be removed", () => {
    expect(canRemoveD(shipment())).toBe(true);
    expect(canRemoveD(shipment({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 40 } as LedgerEntry["starlinkCost"] }))).toBe(false);
    expect(canRemoveD(shipment({ kind: "credit" }))).toBe(false);
  });

  it("the D leaves the card at once, the shipment earns nothing, and a review waits for him", () => {
    const store: LedgerByAccount = { dev1: [shipment()] };
    const done = removeD(store, [], shipment(), "dev1", "rep1", "2026-12-06", "تنازل", NOW);
    const after = done.store.dev1![0]!;
    expect(after.starlinkCost).toMatchObject({ status: "settled", amount: 0, dropped: { at: "2026-12-06" } });
    expect(after.amount).toBe(6000); // the sale stays
    expect(computeShipmentProfit(after)).toMatchObject({ status: "computed", profitUsd: 0 });
    expect(pendingRemovals(done.list, "rep1")).toHaveLength(1);
    expect(pendingRemovals(done.list, "rep2")).toHaveLength(0);
  });

  it("«صحيح»: the removal stands and the review closes", () => {
    const done = removeD({ dev1: [shipment()] }, [], shipment(), "dev1", "rep1", "2026-12-06", undefined, NOW);
    const confirmed = confirmRemoval(done.list, done.removal!.id, NOW);
    expect(confirmed[0]!.status).toBe("accepted");
    expect(done.store.dev1![0]!.starlinkCost?.dropped).toBeDefined();
  });

  it("«رفض»: the D comes back on the card exactly as it was", () => {
    const original = shipment();
    const done = removeD({ dev1: [original] }, [], original, "dev1", "rep1", "2026-12-06", undefined, NOW);
    const back = rejectRemoval(done.store, done.list, done.removal!.id, NOW);
    expect(back.list[0]!.status).toBe("rejected");
    expect(back.store.dev1![0]!.starlinkCost).toEqual(original.starlinkCost);
    expect(canRemoveD(back.store.dev1![0]!)).toBe(true);
  });

  it("«تعديل»: the day and the note change while it waits", () => {
    const done = removeD({ dev1: [shipment()] }, [], shipment(), "dev1", "rep1", "2026-12-06", undefined, NOW);
    const edited = editRemoval(done.list, done.removal!.id, { date: "2026-12-05", note: "  خطأ في الجهاز  " });
    expect(edited[0]).toMatchObject({ date: "2026-12-05", note: "خطأ في الجهاز" });
    expect(editRemoval(confirmRemoval(edited, edited[0]!.id, NOW), edited[0]!.id, { date: "2026-11-01" })[0]!.date).toBe("2026-12-05");
  });

  it("a D that is no longer open cannot be removed again", () => {
    const done = removeD({ dev1: [shipment()] }, [], shipment(), "dev1", "rep1", "2026-12-06", undefined, NOW);
    const again = removeD(done.store, done.list, done.store.dev1![0]!, "dev1", "rep1", "2026-12-06", undefined, NOW);
    expect(again.removal).toBeUndefined();
    expect(again.list).toHaveLength(1);
  });
});
