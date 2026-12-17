import { describe, expect, it } from "vitest";
import { computeShipmentProfit } from "./accountingStore";
import { createLedgerEntry, type LedgerEntry } from "./ledgerStore";
import { priceBelowCost, shipmentTax, taxInRange } from "./repPrice";
import { buildRepEarningsAudit } from "./repShareRules";
import { listRepDeviceCommissions, totalRepDeviceCommissions } from "./repStore";

// Fake data only. 💼 His Dec 17 2026 «السعر للمندوب» / 🧾 «الضريبة».
function shipment(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: "e1",
    kind: "debit",
    amount: 101.74,
    currency: "USD",
    note: "",
    email: "",
    date: "2026-12-17",
    createdAt: "2026-12-17T10:00:00.000Z",
    starlinkCost: { status: "settled", currencyCode: "USD", amount: 25, paidAt: "2026-12-17" },
    representativeId: "r1",
    representativeCommissionPercent: 50,
    representativePriceUsd: 80,
    ...overrides,
  };
}
const row = (e: LedgerEntry) => listRepDeviceCommissions("r1", { d1: [e] })[0]!;

describe("💼 السعر للمندوب - his mandatory example", () => {
  it("sale 101.74, real 25, for the rep 80, 50% → his share 10.87, tax 55, mine 65.87, the shipment's total profit 76.74", () => {
    const r = row(shipment());
    expect(computeShipmentProfit(shipment()).profitUsd).toBeCloseTo(76.74, 6);
    expect(r.repShareUsd).toBeCloseTo(10.87, 6);
    expect(r.ourShareUsd).toBeCloseTo(65.87, 6);
    expect(r.taxUsd).toBeCloseTo(55, 6);
    // my part of the shared profit is unchanged (10.87) and the tax is on top of it
    expect(r.ourShareUsd! - r.taxUsd!).toBeCloseTo(10.87, 6);
    expect(r.repShareUsd! + r.ourShareUsd!).toBeCloseTo(76.74, 6);
  });

  it("his statement's profit is HIS (sale − the price), his cost is the price", () => {
    const r = row(shipment());
    expect(r.profit.profitUsd).toBeCloseTo(21.74, 6);
    expect(r.profit.starlinkCostUsd).toBe(80);
  });

  it("no price = exactly as before: the real cost, no tax", () => {
    const e = shipment({ representativePriceUsd: undefined });
    const r = row(e);
    expect(r.repShareUsd).toBeCloseTo(38.37, 6); // 50% × (101.74 − 25)
    expect(r.taxUsd).toBeUndefined();
    expect(shipmentTax(e).status).toBe("none");
  });

  it("the customer's debt and the sale are the same with or without a price", () => {
    const priced = shipment();
    const plain = shipment({ representativePriceUsd: undefined });
    expect(priced.amount).toBe(plain.amount);
  });
});

describe("💼 the price replaces the cost for the rep, not our rule for losses or burned devices", () => {
  it("a price over the sale: no share (no loss-sharing), the tax stays ours", () => {
    const r = row(shipment({ amount: 60, representativePriceUsd: 80 }));
    expect(r.repShareUsd).toBe(0);
    expect(r.taxUsd).toBeCloseTo(55, 6);
  });

  it("a price over the sale with loss-sharing: he carries 50% of (sale − price), never of the tax", () => {
    const r = row(shipment({ amount: 60, representativePriceUsd: 80, representativeSharesLosses: true }));
    expect(r.repShareUsd).toBeCloseTo(-10, 6); // 50% × (60 − 80)
    expect(r.taxUsd).toBeCloseTo(55, 6);
  });

  it("a pending D: the share is expected, the tax is only expected - confirmed at settlement with the REAL cost", () => {
    const pending = shipment({ starlinkCost: { status: "pending", currencyCode: "USD", amount: 25 } });
    const r = row(pending);
    expect(r.repShareUsd).toBeUndefined();
    expect(r.expectedRepShareUsd).toBeCloseTo(10.87, 6);
    expect(r.taxUsd).toBeUndefined();
    expect(r.expectedTaxUsd).toBeCloseTo(55, 6);
    // settled for 27 instead: the tax follows the real cost, the price stays locked
    const settled = shipment({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 27, paidAt: "2026-12-18" } });
    expect(shipmentTax(settled)).toEqual({ status: "confirmed", usd: 53, date: "2026-12-18" });
    expect(row(settled).repShareUsd).toBeCloseTo(10.87, 6);
  });

  it("a burned device («لن أدفع D»): his share from (sale − price), and no tax", () => {
    const burned = shipment({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 0, paidAt: "2026-12-17", waived: { currencyCode: "USD", amount: 25, at: "2026-12-17" } } });
    const r = row(burned);
    expect(r.repShareUsd).toBeCloseTo(10.87, 6);
    expect(r.taxUsd).toBeUndefined();
    expect(shipmentTax(burned).status).toBe("none");
  });

  it("a removed D earns nothing for anyone, no tax", () => {
    const dropped = shipment({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 0, paidAt: "2026-12-17", dropped: { at: "2026-12-17" } } });
    const r = row(dropped);
    expect(r.repShareUsd).toBe(0);
    expect(shipmentTax(dropped).status).toBe("none");
  });

  it("a price over a sale in another currency counts at the sale's locked rate", () => {
    const e = shipment({ amount: 40000, currency: "MRU", saleRate: { rateFromUsd: 400, usdValue: 100, snapshotAt: "2026-12-17" } as never });
    const r = row(e);
    expect(r.profit.profitUsd).toBeCloseTo(20, 6); // 100 − 80
    expect(r.repShareUsd).toBeCloseTo(10, 6);
    expect(r.taxUsd).toBeCloseTo(55, 6);
  });
});

describe("🧾 the tax totals and the warning", () => {
  it("totals the confirmed tax of a period by the day the D was paid", () => {
    const a = shipment({ id: "a" });
    const b = shipment({ id: "b", starlinkCost: { status: "settled", currencyCode: "USD", amount: 30, paidAt: "2026-12-20" }, representativePriceUsd: 70 });
    const pending = shipment({ id: "c", starlinkCost: { status: "pending", currencyCode: "USD", amount: 25 } });
    expect(taxInRange([a, b, pending], "2026-12-01", "2026-12-31")).toBeCloseTo(55 + 40, 6);
    expect(taxInRange([a, b], "2026-12-18", "2026-12-31")).toBeCloseTo(40, 6);
    const totals = totalRepDeviceCommissions(listRepDeviceCommissions("r1", { d1: [a, b] }));
    expect(totals.taxUsd).toBeCloseTo(95, 6);
  });

  it("warns when the price is under the real cost, only when the cost is known", () => {
    expect(priceBelowCost(20, 25)).toBe(true);
    expect(priceBelowCost(25, 25)).toBe(false);
    expect(priceBelowCost(80, 25)).toBe(false);
    expect(priceBelowCost(20, undefined)).toBe(false);
    expect(priceBelowCost(undefined, 25)).toBe(false);
  });

  it("is locked on a new shipment only with a rep and a positive price", () => {
    const base = { kind: "debit" as const, amount: 100, currency: "USD" as const, note: "", email: "", date: "2026-12-17" };
    expect(createLedgerEntry({ ...base, representative: { id: "r1", commissionPercent: 50 }, representativePriceUsd: 80 }).representativePriceUsd).toBe(80);
    expect(createLedgerEntry({ ...base, representativePriceUsd: 80 }).representativePriceUsd).toBeUndefined();
    expect(createLedgerEntry({ ...base, representative: { id: "r1", commissionPercent: 50 }, representativePriceUsd: 0 }).representativePriceUsd).toBeUndefined();
    expect(createLedgerEntry({ ...base, representative: { id: "r1", commissionPercent: 50 } }).representativePriceUsd).toBeUndefined();
  });
});

describe("🔎 «فحص أرباح المندوبين» understands a price", () => {
  it("a priced shipment is not a difference (no «تكلفة أقل من المعتاد», no error) and its line shows the price, never the real cost", () => {
    const rows = listRepDeviceCommissions("r1", { d1: [shipment()] });
    const audit = buildRepEarningsAudit(rows, 0.01, 50);
    expect(audit.lines).toHaveLength(0);
  });
});

// ---- 🔒 nothing real reaches the rep ----
import { buildRepCopy } from "./repCopy";
import { repProfitBreakdown } from "./repAccount";
import { shareMakeup } from "./repProfitAudit";
import { earningsReportText } from "./repShareRules";
import { entryForRep } from "./repPrice";

describe("🔒 the rep sees only «السعر للمندوب» - the real cost and the tax never leave", () => {
  // real cost 23.57 → tax 56.43, real profit 78.17; HIS profit 21.74, his share 10.87
  const real = () =>
    shipment({
      starlinkCost: { status: "settled", currencyCode: "USD", amount: 23.57, paidAt: "2026-12-17", note: "real-cost-note" },
    });
  const leaks = (text: string) => ["23.57", "56.43", "78.17", "real-cost-note"].filter((s) => text.includes(s));

  it("entryForRep shows the price as the cost and drops every real trace", () => {
    const out = entryForRep(real());
    expect(out.starlinkCost?.amount).toBe(80);
    expect(out.starlinkCost?.currencyCode).toBe("USD");
    expect(out.starlinkCost?.rate).toBeUndefined();
    expect(out).not.toHaveProperty("representativePriceUsd");
    expect(leaks(JSON.stringify(out))).toEqual([]);
    // his own phone computes the same profit from it: sale − price
    expect(computeShipmentProfit(out).profitUsd).toBeCloseTo(21.74, 6);
  });

  it("a burned (waived) priced shipment hides the original cost too", () => {
    const e = shipment({
      starlinkCost: { status: "settled", currencyCode: "USD", amount: 0, paidAt: "2026-12-17", waived: { currencyCode: "EUR", amount: 23.57, at: "2026-12-17T10:00:00.000Z", rate: { rateFromUsd: 0.9, usdValue: 23.57 } } },
    });
    expect(leaks(JSON.stringify(entryForRep(e)))).toEqual([]);
  });

  it("a shipment without a price is left exactly as it is", () => {
    const plain = shipment({ representativePriceUsd: undefined });
    expect(entryForRep(plain)).toBe(plain);
  });

  it("the rep's copy file carries no real cost, no tax and no price field", () => {
    const copy = buildRepCopy({
      repId: "r1",
      repName: "demo-rep",
      commissionPercent: 50,
      accounts: [{ id: "d1", representativeId: "r1" } as never],
      ledger: { d1: [real()] },
      clients: {},
      rates: {},
    });
    expect(leaks(JSON.stringify(copy))).toEqual([]);
    expect(JSON.stringify(copy)).not.toContain("representativePriceUsd");
  });

  it("his statement breakdown, the audit rows and the audit report show the price, never the real numbers", () => {
    const rows = [row(real())];
    expect(leaks(JSON.stringify(repProfitBreakdown(rows)))).toEqual([]);
    expect(leaks(JSON.stringify(shareMakeup(rows[0]!)))).toEqual([]);
    const audit = buildRepEarningsAudit(rows, 1, 50);
    expect(leaks(earningsReportText("demo-rep", audit, () => "d1"))).toEqual([]);
    // and his numbers are there
    expect(JSON.stringify(repProfitBreakdown(rows))).toContain("80");
  });
});
