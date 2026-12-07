import { describe, expect, it } from "vitest";
import type { ClientMove } from "./clientMoves";
import type { LedgerByAccount, LedgerEntry } from "./ledgerStore";
import type { AllocationsByAccount } from "./paymentAllocationStore";
import { owedByOwner, planTransfer, transferConservation, type TransferInput } from "./transferOperation";

const entry = (over: Partial<LedgerEntry>): LedgerEntry =>
  ({ id: "x", kind: "debit", amount: 100, currency: "USD", note: "", email: "", date: "2026-12-01", createdAt: "2026-12-01T09:00:00.000Z", ...over }) as LedgerEntry;

const devices = [{ id: "D1", clientId: "A" }, { id: "D2", clientId: "C" }];
const ledger: LedgerByAccount = {
  D1: [
    entry({ id: "s1", amount: 120, createdAt: "2026-12-01T09:00:00.000Z" }),
    entry({ id: "s2", amount: 50, createdAt: "2026-12-02T09:00:00.000Z" }),
    entry({ id: "p1", kind: "credit", amount: 120, createdAt: "2026-12-03T09:00:00.000Z" }),
    entry({ id: "p2", kind: "credit", amount: 10, createdAt: "2026-12-04T09:00:00.000Z" }),
  ],
  D2: [entry({ id: "t1", amount: 70, currency: "MRU" })],
};
const allocations: AllocationsByAccount = {
  D1: [
    { id: "a1", paymentEntryId: "p1", shipmentEntryId: "s1", amount: 120, currency: "USD", createdAt: "" },
    { id: "a2", paymentEntryId: "p2", shipmentEntryId: "s1", amount: 5, currency: "USD", createdAt: "" },
    { id: "a3", paymentEntryId: "p2", shipmentEntryId: "s2", amount: 5, currency: "USD", createdAt: "" },
  ],
};

const base = (over: Partial<TransferInput>): TransferInput => ({
  ledger,
  allocations,
  moves: [],
  devices,
  deviceId: "D1",
  entryId: "s1",
  fromClientId: "A",
  toClientId: "B",
  option: "operation",
  at: "2026-12-07T10:00:00.000Z",
  repOwned: false,
  ...over,
});

describe("🔀 transfer an operation (decided Dec 7 2026)", () => {
  it("refuses the same customer, a rep's customer, a missing operation, and a payment as the operation", () => {
    expect(planTransfer(base({ toClientId: "A" })).ok).toBe(false);
    expect(planTransfer(base({ repOwned: true })).ok).toBe(false);
    expect(planTransfer(base({ entryId: "zz" })).ok).toBe(false);
    expect(planTransfer(base({ entryId: "p1" }))).toMatchObject({ ok: false });
  });

  it("refuses an operation that is not his now", () => {
    const plan = planTransfer(base({ fromClientId: "C" }));
    expect(plan).toMatchObject({ ok: false, reason: "هذه العملية ليست لهذا الزبون الآن." });
  });

  it("«العملية فقط»: the shipment and its own payments move; the shared payment blocks the move", () => {
    const blocked = planTransfer(base({ entryId: "s1" }));
    expect(blocked.ok).toBe(false); // p2 pays s1 and s2 - shared

    // p2 pays only s2 in this case, so it moves with s2
    const plan = planTransfer(base({ entryId: "s2", allocations: { D1: [{ id: "a3", paymentEntryId: "p2", shipmentEntryId: "s2", amount: 5, currency: "USD", createdAt: "" }] } }));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.movedEntryIds.sort()).toEqual(["p2", "s2"]);
    expect(plan.moves[0]).toMatchObject({ accountId: "D1", entryId: "s2", from: "A", to: "B", at: "2026-12-07T10:00:00.000Z" });
  });

  it("«العملية فقط» moves a payment that paid only this shipment", () => {
    const alone: AllocationsByAccount = { D1: [{ id: "a1", paymentEntryId: "p1", shipmentEntryId: "s1", amount: 120, currency: "USD", createdAt: "" }] };
    const plan = planTransfer(base({ entryId: "s1", allocations: alone }));
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.movedEntryIds.sort()).toEqual(["p1", "s1"]);
  });

  it("«العملية مع الجهاز»: all of his operations on the device move and the device goes to the new customer", () => {
    const plan = planTransfer(base({ option: "device" }));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.deviceClientId).toBe("B");
    expect(plan.movedEntryIds.sort()).toEqual(["p1", "p2", "s1", "s2"]);
  });

  it("the money is conserved: what each customer owes changes by exactly the moved operation", () => {
    const plan = planTransfer(base({ entryId: "s2", allocations: {} }));
    if (!plan.ok) throw new Error(plan.reason);
    const after = { ledger, devices, moves: [...plan.moves] };
    const before = { ledger, devices, moves: [] as ClientMove[] };
    expect(transferConservation(before, after, plan.movedEntryIds)).toEqual([]);
    const owed = owedByOwner(ledger, devices, after.moves);
    expect(owed.A.USD).toBe(120 - 120 - 10); // A keeps s1, p1, p2
    expect(owed.B.USD).toBe(50);
    expect(owed.C.MRU).toBe(70); // another customer, another currency, untouched
  });

  it("a silent change of owner is reported as a break", () => {
    const sneaky: ClientMove[] = [{ accountId: "D1", entryId: "s1", from: "A", to: "B", at: "2026-12-07T10:00:00.000Z" }];
    expect(transferConservation({ ledger, devices, moves: [] }, { ledger, devices, moves: sneaky }, []).join(" ")).toContain("تغيّر صاحبها");
  });

  it("a shipment that moves to a customer's view is theirs from the move on, not before", () => {
    const moves: ClientMove[] = [{ accountId: "D1", entryId: "s2", from: "A", to: "B", at: "2026-12-07T10:00:00.000Z" }];
    const owed = owedByOwner(ledger, devices, moves);
    expect(owed.B?.USD ?? 0).toBe(50);
  });
});
