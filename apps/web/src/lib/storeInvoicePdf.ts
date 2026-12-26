import {type Invoice,invoiceTotal} from "./invoiceStore";
import type {StoreItemRegistry} from "./storeStore";
import {ltr,type PrintableDocument} from "./pdfDocument";
import {formatAmount} from "./formatAmount";
import {LEDGER_CURRENCY_LABELS,type LedgerCurrency} from "./ledgerStore";
const currencyLabel=(code:string)=>LEDGER_CURRENCY_LABELS[code as LedgerCurrency]??code;
export function buildInvoicePdf(
  invoice: Invoice,
  items: StoreItemRegistry,
  counterpartyName: string | undefined,
  phone: string | undefined,
  representativeName: string | undefined,
): PrintableDocument {
  const currency = currencyLabel(invoice.currencyCode);
  const total = invoiceTotal(invoice);
  const remaining = total - invoice.paidAmount;
  const rows = invoice.lines.map((line) => {
    const item = items[line.itemId];
    return [
      [item?.name ?? "مادة محذوفة", ...(line.units??[]).map(u=>[u.kit ? "KIT: "+u.kit : "",u.serial ? "SN: "+u.serial : ""].filter(Boolean).join(" · ")).filter(Boolean)].join("\n"),
      `${formatAmount(line.quantity)} ${item?.unit ?? ""}`,
      `${formatAmount(line.unitPrice)} ${currency}`,
      `${formatAmount(line.quantity * line.unitPrice)} ${currency}`,
    ];
  });
  for (const line of invoice.lines) {
    if (line.shippingCharge !== undefined) {
      rows.push([`🚚 شحن ${items[line.itemId]?.name ?? ""}`, "", "", `${formatAmount(line.shippingCharge)} ${currency}`]);
    }
  }
  if (invoice.discount > 0) rows.push(["الخصم", "", "", `-${formatAmount(invoice.discount)} ${currency}`]);
  const kind = invoice.kind === "sale" ? "بيع" : "شراء";
  return {
    title: invoice.returnOfInvoiceId ? `مرتجع ${kind}` : `فاتورة ${kind}`,
    partyName: counterpartyName ?? "بدون اسم",
    partyPhone: phone,
    subtitle: [`التاريخ: ${ltr(invoice.date)}`, `رقم: ${ltr(invoice.id.slice(0, 8))}`, representativeName ? `المندوب: ${representativeName}` : "", invoice.pos?.warehouseName??""]
      .filter(Boolean)
      .join(" · "),
    summary: [
      { label: "الإجمالي", value: `${formatAmount(total)} ${currency}` },
      { label: "المدفوع", value: `${formatAmount(invoice.paidAmount)} ${currency}`, tone: "clear" },
      { label: "المتبقي", value: `${formatAmount(remaining)} ${currency}`, tone: remaining > 0.0001 ? "due" : "clear" },
    ],
    columns: ["المادة", "الكمية", "السعر", "المجموع"],
    rows,
    footerNote: invoice.note,
  };
}
