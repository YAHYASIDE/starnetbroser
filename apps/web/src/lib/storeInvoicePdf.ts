/** 🖨️ A store invoice as a printable page - a sale, a purchase or a return, with the KIT / SN of each device. What the
 * customer receives: never our cost, our profit or the rep's commission. */

import { formatAmount } from "./formatAmount";
import { invoiceTotal, type Invoice } from "./invoiceStore";
import { LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "./ledgerStore";
import { ltr, type PrintableDocument } from "./pdfDocument";
import { cleanKit } from "./saleDevices";
import type { StoreItemRegistry } from "./storeStore";

export function buildInvoicePdf(invoice: Invoice, items: StoreItemRegistry, party: { name?: string; phone?: string } = {}, representativeName?: string): PrintableDocument {
  const currency = LEDGER_CURRENCY_LABELS[invoice.currencyCode as LedgerCurrency] ?? invoice.currencyCode;
  const total = invoiceTotal(invoice);
  const isReturn = Boolean(invoice.returnOfInvoiceId);
  const money = (n: number) => `${formatAmount(n)} ${currency}`;
  const rows: string[][] = [];
  for (const line of invoice.lines) {
    const item = items[line.itemId];
    rows.push([item?.name ?? "مادة محذوفة", `${formatAmount(line.quantity)} ${item?.unit ?? ""}`, money(line.unitPrice), money(line.quantity * line.unitPrice)]);
    for (const unit of line.units ?? []) {
      const numbers = [cleanKit(unit.kit) && `KIT: ${cleanKit(unit.kit)}`, cleanKit(unit.serial) && `SN: ${cleanKit(unit.serial)}`].filter(Boolean).join(" · ");
      if (numbers) rows.push([`📡 ${ltr(numbers)}`, "", "", ""]);
    }
  }
  for (const line of invoice.lines) {
    if (line.shippingCharge !== undefined) rows.push([`🚚 توصيل ${items[line.itemId]?.name ?? ""}`, "", "", money(line.shippingCharge)]);
  }
  if (invoice.discount > 0) rows.push(["الخصم", "", "", `-${money(invoice.discount)}`]);
  const kind = invoice.kind === "sale" ? "بيع" : "شراء";
  const paid = isReturn ? invoice.refund ?? 0 : invoice.paidAmount;
  const remaining = total - paid;
  return {
    title: isReturn ? `مرتجع ${kind}` : `فاتورة ${kind}`,
    partyName: party.name ?? (invoice.kind === "sale" ? "زبون نقدي" : "بدون اسم"),
    partyPhone: party.phone,
    subtitle: [`التاريخ: ${ltr(invoice.date)}`, `رقم: ${ltr(invoice.id.slice(0, 8))}`, representativeName ? `المندوب: ${representativeName}` : ""].filter(Boolean).join(" · "),
    summary: [
      { label: "الإجمالي", value: money(total) },
      { label: isReturn ? "أُعيد نقدًا" : "المدفوع", value: money(paid), tone: "clear" },
      isReturn ? { label: "خُصم من الحساب", value: money(remaining), tone: "clear" } : { label: "المتبقي", value: money(remaining), tone: remaining > 0.0001 ? "due" : "clear" },
    ],
    columns: ["المادة", "الكمية", "السعر", "المجموع"],
    rows,
    footerNote: invoice.note,
  };
}
