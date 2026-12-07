import { describe, expect, it } from "vitest";
import type { LedgerEntry } from "./ledgerStore";
import { operationFacts } from "./operationDetails";

const shipment = (over: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({
    id: "s1",
    kind: "debit",
    amount: 120,
    currency: "USD",
    note: "",
    email: "demo-a@outlook.sa",
    date: "2026-12-01",
    createdAt: "2026-12-01T10:00:00.000Z",
    starlinkCost: { status: "pending" },
    ...over,
  }) as LedgerEntry;

describe("🔎 تفاصيل العملية (read-only)", () => {
  it("a payment in USD: its value is the amount, no suggestion", () => {
    const f = operationFacts({ ...shipment(), id: "p1", kind: "credit", amount: 50 });
    expect(f).toEqual({ kind: "payment", amount: 50, currency: "USD", usd: 50, suggestions: [] });
  });

  it("a non-USD payment without its locked rate: no USD value, and he is told why", () => {
    const f = operationFacts({ ...shipment(), kind: "credit", amount: 5000, currency: "MRU" });
    expect(f.kind).toBe("payment");
    if (f.kind !== "payment") return;
    expect(f.usd).toBeUndefined();
    expect(f.suggestions[0]).toContain("بلا سعر محفوظ");
  });

  it("an unpaid D: expected profit only, and a suggestion to pay it from «تسديد D»", () => {
    const f = operationFacts(shipment({ starlinkCost: { status: "pending", currencyCode: "USD", amount: 80 } }));
    expect(f.kind).toBe("shipment");
    if (f.kind !== "shipment") return;
    expect(f.starlink.state).toBe("unpaid");
    expect(f.profitUsd).toBeUndefined();
    expect(f.expectedProfitUsd).toBe(40);
    expect(f.suggestions.join(" ")).toContain("تسديد D لستارلينك");
  });

  it("a paid D: the real profit, and no suggestion", () => {
    const f = operationFacts(shipment({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 80, paidAt: "2026-12-02" } }));
    if (f.kind !== "shipment") throw new Error("expected a shipment");
    expect(f.starlink).toMatchObject({ state: "paid", amount: 80, currency: "USD", usd: 80, paidAt: "2026-12-02" });
    expect(f.profitUsd).toBe(40);
    expect(f.suggestions).toEqual([]);
  });

  it("a dropped D and a burned device say what happens to the profit", () => {
    const dropped = operationFacts(shipment({ starlinkCost: { status: "settled", dropped: { at: "2026-12-03T00:00:00.000Z" } } }));
    const waived = operationFacts(shipment({ starlinkCost: { status: "settled", waived: { at: "2026-12-03T00:00:00.000Z" } } }));
    if (dropped.kind !== "shipment" || waived.kind !== "shipment") throw new Error("expected shipments");
    expect(dropped.starlink.state).toBe("dropped");
    expect(dropped.suggestions.join(" ")).toContain("الربح صفر");
    expect(waived.starlink.state).toBe("waived");
    expect(waived.suggestions.join(" ")).toContain("البيع كله ربح");
  });

  it("an old operation with no Starlink cost recorded: unknown, and no profit is claimed", () => {
    const f = operationFacts(shipment({ starlinkCost: undefined }));
    if (f.kind !== "shipment") throw new Error("expected a shipment");
    expect(f.starlink.state).toBe("unknown");
    expect(f.profitUsd).toBeUndefined();
    expect(f.expectedProfitUsd).toBeUndefined();
    expect(f.suggestions[0]).toContain("عملية قديمة");
  });
});
