import { describe, expect, it } from "vitest";
import { costUnchanged, editedCost, editShowsCost } from "./ledgerEdit";
import type { LedgerEntry } from "./ledgerStore";

const now = new Date("2026-12-21T10:00:00.000Z");
const ctx = { date: "2026-12-01", mruRate: 40, sifaRate: 600, now };

function debit(extra: Partial<LedgerEntry> = {}): LedgerEntry {
  return { id: "e1", kind: "debit", amount: 5000, currency: "MRU", note: "", email: "", date: "2026-12-01", createdAt: "2026-12-01T09:00:00.000Z", ...extra } as LedgerEntry;
}

const cardPaid = debit({
  starlinkCost: { status: "settled", currencyCode: "USD", amount: 50, paidAt: "2026-12-02", paidVia: "card", settledAt: "2026-12-02T08:00:00.000Z", stillDueOk: true, note: "x" },
  profitCurrencyRates: { MRU: 39, SIFA: 590 },
});

describe("editedCost", () => {
  it("a plain «➕ إضافة عليه» stays without a cost (never becomes a D)", () => {
    const plain = debit({ adjustment: true });
    expect(editShowsCost(plain)).toBe(false);
    const got = editedCost(plain, { amount: "", currencyCode: "", rate: "", markD: false }, ctx);
    expect(got).toEqual({ ok: true, starlinkCost: undefined, profitCurrencyRates: undefined });
  });

  it("a legacy shipment with no cost keeps none when nothing is typed", () => {
    const legacy = debit();
    const got = editedCost(legacy, { amount: "", currencyCode: "", rate: "", markD: false }, ctx);
    expect(got.ok && got.starlinkCost).toBeUndefined();
  });

  it("a note-only edit keeps the card payment and the locked profit rates exactly", () => {
    const edit = { amount: "50", currencyCode: "USD", rate: "", markD: false };
    expect(costUnchanged(cardPaid, edit)).toBe(true);
    const got = editedCost(cardPaid, edit, { ...ctx, mruRate: 45, sifaRate: 650 });
    expect(got).toEqual({ ok: true, starlinkCost: cardPaid.starlinkCost, profitCurrencyRates: { MRU: 39, SIFA: 590 } });
  });

  it("changing the cost keeps paidVia, settledAt, stillDueOk and the note", () => {
    const got = editedCost(cardPaid, { amount: "55", currencyCode: "USD", rate: "", markD: false }, ctx);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.starlinkCost).toMatchObject({ status: "settled", amount: 55, paidVia: "card", settledAt: "2026-12-02T08:00:00.000Z", stillDueOk: true, paidAt: "2026-12-02", note: "x" });
    expect(got.profitCurrencyRates).toEqual({ MRU: 40, SIFA: 600 });
  });

  it("marking a paid one D again drops the payment marks and stamps the undo", () => {
    const got = editedCost(cardPaid, { amount: "50", currencyCode: "USD", rate: "", markD: true }, ctx);
    expect(got.ok && got.starlinkCost).toEqual({ status: "pending", currencyCode: "USD", amount: 50, rate: undefined, note: "x", unsettledAt: now.toISOString() });
  });

  it("settling a D in the edit dialog stamps settledAt", () => {
    const d = debit({ starlinkCost: { status: "pending", currencyCode: "EUR", amount: 46, rate: { rateFromUsd: 0.92, usdValue: 50 } } });
    const got = editedCost(d, { amount: "46", currencyCode: "EUR", rate: "0.92", markD: false }, ctx);
    expect(got.ok && got.starlinkCost).toMatchObject({ status: "settled", paidAt: "2026-12-01", settledAt: now.toISOString() });
  });

  it("an awaiting bill left empty stays the same awaiting bill", () => {
    const waiting = debit({ starlinkCost: { status: "pending", awaitingBill: { since: "2026-12-01T09:00:00.000Z" } } });
    const got = editedCost(waiting, { amount: "", currencyCode: "", rate: "", markD: true }, ctx);
    expect(got.ok && got.starlinkCost).toBe(waiting.starlinkCost);
  });

  it("a burned device's waived cost (0) can still be edited for its note", () => {
    const waived = debit({ starlinkCost: { status: "settled", currencyCode: "USD", amount: 0, paidAt: "2026-12-03", waived: { amount: 50, at: "2026-12-03T00:00:00.000Z" } } });
    const got = editedCost(waived, { amount: "0", currencyCode: "USD", rate: "", markD: false }, ctx);
    expect(got.ok && got.starlinkCost).toBe(waived.starlinkCost);
  });

  it("refuses a bad typed cost", () => {
    expect(editedCost(cardPaid, { amount: "-3", currencyCode: "USD", rate: "", markD: false }, ctx)).toEqual({ ok: false, error: "أدخل مبلغ تكلفة Starlink أكبر من صفر" });
    expect(editedCost(cardPaid, { amount: "60", currencyCode: "EUR", rate: "", markD: false }, ctx).ok).toBe(false);
    expect(editedCost(cardPaid, { amount: "60", currencyCode: "USD", rate: "", markD: false }, { ...ctx, mruRate: undefined }).ok).toBe(false);
  });

  it("a payment (له) is never touched", () => {
    const credit = { ...cardPaid, kind: "credit" as const };
    const got = editedCost(credit, { amount: "", currencyCode: "", rate: "", markD: true }, ctx);
    expect(got).toEqual({ ok: true, starlinkCost: credit.starlinkCost, profitCurrencyRates: credit.profitCurrencyRates });
  });
});
