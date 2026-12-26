import { describe, expect, it } from "vitest";
import type { Invoice } from "./invoiceStore";
import { buildInvoicePdf } from "./storeInvoicePdf";
import type { StoreItemRegistry } from "./storeStore";
import { buildInvoiceMessage } from "./whatsapp";

const items = { v4: { id: "v4", name: "V4", unit: "قطعة" } } as unknown as StoreItemRegistry;
const sale = { id: "abcdefgh-1", kind: "sale", date: "2026-12-26", currencyCode: "MRU", lines: [{ itemId: "v4", quantity: 1, unitPrice: 20000, unitCost: 15123, transactionId: "t", units: [{ id: "u", kit: "kitt0001", serial: "SN1" }] }], discount: 0, paidAmount: 5000, repShare: { mode: "profit", percent: 17 }, representativeId: "r1", createdAt: "" } as unknown as Invoice;

describe("🖨️ the invoice he gives", () => {
  it("each device's KIT and SN, what is paid and what is left - never our cost or the commission", () => {
    const doc = buildInvoicePdf(sale, items, { name: "زبون" });
    const text = JSON.stringify(doc) + buildInvoiceMessage(sale, items, "زبون");
    expect(text).toContain("KIT: KITT0001 · SN: SN1");
    expect(doc.summary!.map((s) => s.value)).toEqual(["20,000 أوقية", "5,000 أوقية", "15,000 أوقية"]);
    for (const secret of ["15,123", "15123", "17%", "عمول"]) expect(text).not.toContain(secret);
  });
  it("a return says how it was given back", () => {
    const back = { ...sale, returnOfInvoiceId: "x", paidAmount: 0, refund: 5000 } as Invoice;
    expect(buildInvoicePdf(back, items).summary!.map((s) => s.label)).toEqual(["الإجمالي", "أُعيد نقدًا", "خُصم من الحساب"]);
    expect(buildInvoiceMessage(back, items, "زبون")).toContain("خُصم من الحساب 15,000 أوقية");
  });
});
