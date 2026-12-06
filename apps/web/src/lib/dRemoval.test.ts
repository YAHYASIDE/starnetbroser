import { describe, expect, it } from "vitest";
import type { LedgerByAccount, LedgerEntry } from "./ledgerStore";
import { acceptRemoval, canRemoveD, droppedEntry, editRemoval, pendingRemovals, rejectRemoval, requestRemoval } from "./dRemoval";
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

describe("🗑️ removing a D without profit waits for the operator (his Dec 6 2026 ask)", () => {
  it("only an open D can be removed: not settled, not waived, not already removed", () => {
    expect(canRemoveD(shipment())).toBe(true);
    expect(canRemoveD(shipment({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 40 } as LedgerEntry["starlinkCost"] }))).toBe(false);
    expect(canRemoveD(shipment({ kind: "credit" }))).toBe(false);
  });

  it("a request waits: the ledger is untouched until he accepts; one open request per D", () => {
    const entry = shipment();
    const made = requestRemoval([], entry, "dev1", "rep1", "2026-12-06", "تنازل", NOW);
    expect(made.removal).toMatchObject({ status: "pending", accountId: "dev1", repId: "rep1", date: "2026-12-06", note: "تنازل" });
    expect(pendingRemovals(made.list, "rep1")).toHaveLength(1);
    expect(pendingRemovals(made.list, "rep2")).toHaveLength(0);
    expect(requestRemoval(made.list, entry, "dev1", "rep1", "2026-12-06", undefined, NOW).list).toHaveLength(1);
    // the entry itself is not changed by asking
    expect(entry.starlinkCost?.status).toBe("pending");
  });

  it("accept: the D is settled at 0 and the shipment earns nothing - the sale itself stays", () => {
    const entry = shipment();
    const { list, removal } = requestRemoval([], entry, "dev1", "rep1", "2026-12-06", undefined, NOW);
    const store: LedgerByAccount = { dev1: [entry] };
    const done = acceptRemoval(store, removal!, list, NOW);
    expect(done.applied).toBe(true);
    expect(done.list[0]!.status).toBe("accepted");
    const after = done.store.dev1![0]!;
    expect(after.amount).toBe(6000); // the sale stays
    expect(after.starlinkCost).toMatchObject({ status: "settled", amount: 0, dropped: { at: "2026-12-06" } });
    expect(computeShipmentProfit(after)).toMatchObject({ status: "computed", profitUsd: 0 });
  });

  it("reject: nothing changes on the ledger and the D stays open", () => {
    const entry = shipment();
    const { list } = requestRemoval([], entry, "dev1", "rep1", "2026-12-06", undefined, NOW);
    const rejected = rejectRemoval(list, list[0]!.id, NOW);
    expect(rejected[0]!.status).toBe("rejected");
    expect(pendingRemovals(rejected)).toHaveLength(0);
  });

  it("edit: the day and the note change while it waits; an accepted one cannot be edited", () => {
    const entry = shipment();
    const { list } = requestRemoval([], entry, "dev1", "rep1", "2026-12-06", undefined, NOW);
    const edited = editRemoval(list, list[0]!.id, { date: "2026-12-05", note: "  خطأ في الجهاز  " });
    expect(edited[0]).toMatchObject({ date: "2026-12-05", note: "خطأ في الجهاز" });
    const accepted = acceptRemoval({ dev1: [entry] }, edited[0]!, edited, NOW);
    expect(editRemoval(accepted.list, edited[0]!.id, { date: "2026-11-01" })[0]!.date).toBe("2026-12-05");
  });

  it("a D paid meanwhile: the request closes itself as rejected and the ledger is not touched", () => {
    const entry = shipment();
    const { list, removal } = requestRemoval([], entry, "dev1", "rep1", "2026-12-06", undefined, NOW);
    const paid = shipment({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 40 } as LedgerEntry["starlinkCost"] });
    const result = acceptRemoval({ dev1: [paid] }, removal!, list, NOW);
    expect(result.applied).toBe(false);
    expect(result.list[0]!.status).toBe("rejected");
    expect(result.store.dev1![0]).toBe(paid);
  });

  it("droppedEntry keeps the sale and drops the cost", () => {
    const dropped = droppedEntry(shipment(), "2026-12-06", NOW);
    expect(dropped.amount).toBe(6000);
    expect(dropped.starlinkCost?.dropped).toEqual({ at: "2026-12-06" });
  });
});
