import { describe, expect, it } from "vitest";
import { buildClientCombinedStatement, computeClientCardTotals, computeClientCombinedTotals } from "./clientAccount";
import type { Invoice } from "./invoiceStore";
import type { LedgerEntry } from "./ledgerStore";
import { foldedAmountText, foldedNote, foldedRowNote, foldOne } from "./sifaFold";
import type { PartyAdjustment } from "./partyBalanceStore";
import { partyNetIn } from "./partyNet";

// «محمد ديداد»: an أوقية account, 290,900 عليه; «تسوية رصيد · له» 38,000 سيفا (190,000F) at 1,000 سيفا = 3,599.9374 أوقية
const RATE = 3599.9374;
const invoice: Invoice = { id: "i1", kind: "sale", date: "2026-12-01", currencyCode: "MRU", lines: [{ itemId: "a", quantity: 1, unitPrice: 290900, transactionId: "t" }], discount: 0, paidAmount: 0, clientId: "c1", createdAt: "2026-12-01T10:00:00.000Z" };
const adjustment = (over: Partial<PartyAdjustment> = {}): PartyAdjustment => ({
  id: "a1", partyKind: "client", partyId: "c1", direction: "weOwe", amount: 38000, currencyCode: "SIFA", date: "2026-12-20", note: "", paymentMethod: "orange", sifaMruPer1000: RATE, createdAt: "2026-12-20T10:00:00.000Z", ...over,
} as PartyAdjustment);

describe("سيفا / فرنك داخل رصيد الأوقية", () => {
  it("takes the rated سيفا off the أوقية balance and opens no سيفا balance", () => {
    const totals = computeClientCombinedTotals([invoice], [adjustment()], "c1", [], {}, [], true);
    expect(Object.keys(totals)).toEqual(["MRU"]);
    expect(totals.MRU!.remaining).toBeCloseTo(290900 - 136797.62, 2);
    expect(totals.MRU!.foldedSifa).toEqual({ sifa: 38000, rates: [RATE] });
  });
  it("the statement row shows before 290,900 · deducted 38,000 سيفا · after 154,102.38", () => {
    const rows = buildClientCombinedStatement([invoice], [adjustment()], "c1", [], {}, [], [], true);
    const row = rows.find((r) => r.id === "a1")!;
    expect(row.currencyCode).toBe("MRU");
    expect(row.amount).toBeCloseTo(136797.62, 2);
    expect(row.balanceAfter - row.delta).toBeCloseTo(290900, 2);
    expect(row.balanceAfter).toBeCloseTo(154102.38, 2);
    expect(row.foldedFrom).toMatchObject({ currency: "SIFA", amount: 38000, rate: RATE });
    expect(foldedRowNote(row.foldedFrom!)).toContain("38,000 سيفا (190,000F)");
    expect(rows.some((r) => r.currencyCode === "SIFA")).toBe(false);
  });
  it("final balance equals «الصافي بعملته» at the same rate", () => {
    const unfolded = computeClientCombinedTotals([invoice], [adjustment()], "c1", [], {}, [], false);
    const rates: Record<string, number> = { USD: 1, MRU: 40, SIFA: (40 * 1000) / RATE };
    const net = partyNetIn(Object.fromEntries(Object.entries(unfolded).map(([c, t]) => [c, t.remaining])), "MRU", (c) => rates[c]);
    const folded = computeClientCombinedTotals([invoice], [adjustment()], "c1", [], {}, [], true);
    expect(folded.MRU!.remaining).toBeCloseTo(net!.amount, 1);
  });
  it("keeps the record in سيفا with its rate - nothing rewritten", () => {
    const a = adjustment();
    computeClientCombinedTotals([invoice], [a], "c1", [], {}, [], true);
    expect(a.currencyCode).toBe("SIFA");
    expect(a.amount).toBe(38000);
    expect(a.sifaMruPer1000).toBe(RATE);
  });
  it("without a locked rate it stays a separate سيفا line and says so", () => {
    const totals = computeClientCombinedTotals([invoice], [adjustment({ sifaMruPer1000: undefined })], "c1", [], {}, [], true);
    expect(totals.MRU!.remaining).toBe(290900);
    expect(totals.SIFA!.remaining).toBe(-38000);
    expect(totals.SIFA!.noRate).toBe(true);
  });
  it("a customer whose account is in سيفا is unchanged", () => {
    const totals = computeClientCombinedTotals([invoice], [adjustment()], "c1", [], {}, [], false);
    expect(totals.SIFA!.remaining).toBe(-38000);
    expect(totals.MRU!.remaining).toBe(290900);
  });
  it("folds a device payment too, on the card and in the statement", () => {
    const payment: LedgerEntry = { id: "p1", kind: "credit", amount: 10000, currency: "SIFA", note: "", email: "", date: "2026-12-21", createdAt: "2026-12-21T10:00:00.000Z", paymentMethod: "orange", sifaMruPer1000: 3600 };
    const device = { id: "d1", name: "جهاز", clientId: "c1" };
    const card = computeClientCardTotals([invoice], [], "c1", [device], { d1: [payment] }, [], true);
    expect(card.MRU!.remaining).toBe(290900 - 36000);
    expect(card.SIFA).toBeUndefined();
    const rows = buildClientCombinedStatement([invoice], [], "c1", [device], { d1: [payment] }, [], [], true);
    expect(rows.find((r) => r.id === "p1")!.balanceAfter).toBe(254900);
  });
  it("helpers", () => {
    expect(foldOne("MRU", 5, 3600)).toBeNull();
    expect(foldOne("SIFA", 1000, 0)).toBeNull();
    expect(foldedNote(38000, [RATE, RATE])).toBe("منه 38,000 سيفا خُصمت بسعر 3,599.94");
    expect(foldedAmountText({ currency: "SIFA", amount: 38000, rate: RATE, paymentMethod: "orange" })).toBe("38,000 سيفا (190,000F)");
  });
});
