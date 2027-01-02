/**
 * ✎ Editing / deleting a store invoice from a customer's statement (his Oct 20 2026 ask «أضف إمكانية
 * تعديل العمليات»): quantities, prices, discount, what was paid, date and note. Derive, don't store: the
 * invoice's stock movements are rebuilt from its new lines (same path as a new invoice, same id), and
 * the cash it brought into الكاش follows its new paid amount. An invoice with a return filed against it
 * is left alone (the return counts its lines) - the return is deleted first.
 */

import { recordCashEntry, type CashEntryList } from "./cashStore";
import { createInvoice, invoiceTotal, type Invoice, type InvoiceList, type RepShareRule, type SaleUnit } from "./invoiceStore";
import { deviceStock, resizeUnits, unitIds, unitText } from "./saleDevices";
import { MAIN_WAREHOUSE, stockShortfall, warehouseStock, type StoreTransactionList, type StoreTransferList } from "./storeStore";

export interface InvoiceEditInput {
  date: string;
  /** Per line, in the invoice's order. A line's shipping (sale): given = its new cost / charge,
   * `shipping: false` = none any more, absent = kept as it was. */
  lines: { quantity: number; unitPrice: number; shipping?: false | { cost?: number; charge?: number }; units?: SaleUnit[] }[];
  /** Sale: the customer (from the store's invoice list, his Oct 22 2026 «تعديل كل شيء»). Absent = kept. */
  clientId?: string;
  /** Purchase: the supplier. Absent = kept. */
  supplierId?: string;
  discount: number;
  paidAmount: number;
  note?: string;
  /** 🤝 A sale with a commission rule (Invoice.repShare): the rule and who holds the money. Absent = kept. */
  repShare?: RepShareRule;
  paidTo?: Invoice["paidTo"];
}

export type InvoiceEditResult =
  | { ok: true; invoices: InvoiceList; transactions: StoreTransactionList; cash: CashEntryList; invoice?: Invoice }
  | { ok: false; message: string };

/** Why this invoice can't be changed here, or null. */
export function invoiceLockReason(invoices: InvoiceList, invoiceId: string): string | null {
  const invoice = invoices.find((i) => i.id === invoiceId);
  if (!invoice) return "الفاتورة غير موجودة";
  if (invoices.some((i) => i.returnOfInvoiceId === invoiceId)) return "عليها مرتجع - احذف المرتجع أولًا من المتجر";
  return null;
}

/** The cash an invoice brought (or paid): exactly its paid amount, on its date. Money the rep still holds is not in
 * الكاش (it enters with «استلمت منه»); a return moves only what was given back, the other way. */
export function syncInvoiceCash(cash: CashEntryList, invoice: Invoice | undefined, invoiceId: string): CashEntryList {
  const old = cash.find((e) => e.invoiceId === invoiceId);
  const rest = cash.filter((e) => e.invoiceId !== invoiceId);
  const isReturn = invoice?.returnOfInvoiceId !== undefined;
  const amount = !invoice ? 0 : isReturn ? (invoice.refundFrom === "rep" ? 0 : invoice.refund ?? 0) : invoice.paidTo === "rep" && invoice.representativeId ? 0 : invoice.paidAmount;
  if (!invoice || !(amount > 0)) return rest;
  const result = recordCashEntry(rest, {
    kind: (invoice.kind === "sale") !== isReturn ? "in" : "out",
    amount,
    currencyCode: invoice.currencyCode,
    date: invoice.date,
    category: old?.category ?? `${isReturn ? "مرتجع" : "فاتورة"} ${invoice.kind === "sale" ? "بيع" : "شراء"}`,
    ...(old?.note ? { note: old.note } : {}),
    invoiceId,
  });
  return result.ok ? result.entries : rest;
}

export function updateInvoice(
  invoices: InvoiceList,
  transactions: StoreTransactionList,
  cash: CashEntryList,
  invoiceId: string,
  input: InvoiceEditInput,
  transfers: StoreTransferList = [],
): InvoiceEditResult {
  const lock = invoiceLockReason(invoices, invoiceId);
  if (lock) return { ok: false, message: lock };
  const original = invoices.find((i) => i.id === invoiceId)!;
  if (original.returnOfInvoiceId && (original.refund !== undefined || original.repShare)) return { ok: false, message: "المرتجع لا يُعدَّل - ألغِه وسجّله من جديد" };
  if (input.lines.length !== original.lines.length) return { ok: false, message: "عدد المواد تغيّر - أعد فتح الفاتورة" };
  if (!input.date) return { ok: false, message: "أدخل التاريخ" };
  if (!Number.isFinite(input.paidAmount) || input.paidAmount < 0) return { ok: false, message: "المدفوع يجب أن يكون صفرًا أو أكبر" };
  const share = original.repShare ? input.repShare ?? original.repShare : undefined;
  const newShare = share !== original.repShare && JSON.stringify(share) !== JSON.stringify(original.repShare);
  if (newShare && share?.mode === "profit" && share.percent > 0 && original.lines.some((l) => l.unitCost === undefined && l.repUnitPrice === undefined)) {
    return { ok: false, message: "تكلفة مادة في هذه الفاتورة غير معروفة، فلا تُحسب نسبة من الربح - اكتب عمولته مبلغًا" };
  }
  // a sum typed for this one sale stands instead of his fixed prices (as in the cart)
  const bySum = newShare && share?.mode === "amount";
  const without = invoices.filter((i) => i.id !== invoiceId);
  const freed = transactions.filter((t) => t.invoiceId !== invoiceId);
  const created = createInvoice(
    without,
    freed,
    {
      kind: original.kind,
      date: input.date,
      currencyCode: original.currencyCode,
      lines: original.lines.map((l, i) => {
        const edit = input.lines[i]!;
        const shipping = edit.shipping === undefined ? { cost: l.shippingCost, charge: l.shippingCharge } : edit.shipping === false ? {} : edit.shipping;
        return {
          itemId: l.itemId,
          ...(l.unitCost !== undefined ? { unitCost: l.unitCost } : {}),
          quantity: edit.quantity,
          unitPrice: edit.unitPrice,
          ...(shipping.cost !== undefined ? { shippingCost: shipping.cost } : {}),
          ...(shipping.charge !== undefined ? { shippingCharge: shipping.charge } : {}),
          ...(l.repUnitPrice !== undefined && !bySum ? { repUnitPrice: l.repUnitPrice } : {}),
          ...(l.priceOnce ? { priceOnce: true } : {}),
          // 📦 its devices (KIT / name per piece): as edited, else kept and fitted to the new quantity.
          ...(edit.units || l.units ? { units: edit.units ?? resizeUnits(l.units, edit.quantity, () => `${invoiceId}-u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`) } : {}),
        };
      }),
      discount: input.discount,
      paidAmount: input.paidAmount,
      clientId: "clientId" in input ? input.clientId || undefined : original.clientId,
      supplierId: "supplierId" in input ? input.supplierId || undefined : original.supplierId,
      representativeId: original.representativeId,
      representativeCommissionPercent: original.representativeCommissionPercent,
      repShare: share,
      paidTo: original.paidTo ? input.paidTo ?? original.paidTo : undefined,
      warehouseId: original.warehouseId,
      note: input.note,
      returnOfInvoiceId: original.returnOfInvoiceId,
    },
    { id: original.id, createdAt: original.createdAt },
    transfers,
  );
  if (!created.ok) return created;
  // 👤 a debt needs somebody to owe it (an old invoice that already had such a gap stays editable)
  const gap = (i: Invoice) => Math.abs(invoiceTotal(i) - i.paidAmount);
  if (!original.returnOfInvoiceId && !created.invoice.clientId && !created.invoice.supplierId && gap(created.invoice) > 0.005 && Math.abs(gap(created.invoice) - gap(original)) > 0.005) {
    return { ok: false, message: original.kind === "sale" ? "بيع بلا زبون: اجعل المدفوع مساويًا للإجمالي، أو اختر الزبون" : "شراء بلا مورد: اجعل المدفوع مساويًا للإجمالي، أو اختر المورد" };
  }
  if (stockShortfall(warehouseStock(transactions, transfers), warehouseStock(created.transactions, transfers))) return { ok: false, message: "بيعت أو نُقلت بضاعة من هذه الفاتورة - الكمية الجديدة تجعل المخزون أقل من صفر" };
  // Same place in the list as before.
  const ordered = invoices.map((i) => (i.id === invoiceId ? created.invoice : i));
  return { ok: true, invoices: ordered, transactions: created.transactions, cash: syncInvoiceCash(cash, created.invoice, invoiceId), invoice: created.invoice };
}

/** The first device of a purchase / a customer's return that is no longer where it put it: sold, moved or returned (its KIT / SN). */
function soldFrom(invoices: InvoiceList, invoiceId: string, transfers: StoreTransferList): string | null {
  const invoice = invoices.find((i) => i.id === invoiceId);
  if (!invoice || (invoice.kind === "purchase") === Boolean(invoice.returnOfInvoiceId)) return null;
  const units = invoice.lines.flatMap((l) => l.units ?? []).filter((u) => unitIds(u).length > 0);
  if (units.length === 0) return null;
  const here = new Set(deviceStock(invoices, transfers).filter((d) => d.warehouseId === (invoice.warehouseId ?? MAIN_WAREHOUSE)).flatMap((d) => unitIds(d.unit)));
  const gone = units.find((u) => !unitIds(u).some((id) => here.has(id)));
  return gone ? unitText(gone) : null;
}

/** 🗑 The invoice, its stock movements and its cash go together. */
export function deleteInvoice(invoices: InvoiceList, transactions: StoreTransactionList, cash: CashEntryList, invoiceId: string, transfers: StoreTransferList = []): InvoiceEditResult {
  const lock = invoiceLockReason(invoices, invoiceId);
  if (lock) return { ok: false, message: lock };
  // 🛡️ goods of a purchase (or a customer's return) already sold or moved: taking it away would leave less than nothing.
  if (stockShortfall(warehouseStock(transactions, transfers), warehouseStock(transactions.filter((t) => t.invoiceId !== invoiceId), transfers))) {
    return { ok: false, message: "بيعت أو نُقلت بضاعة من هذه الفاتورة - ألغِ البيع أو النقل أولًا" };
  }
  const gone = soldFrom(invoices, invoiceId, transfers);
  if (gone) return { ok: false, message: `الجهاز ${gone} من هذه الفاتورة بيع أو نُقل أو أُرجع - ألغِ ذلك أولًا` };
  return {
    ok: true,
    invoices: invoices.filter((i) => i.id !== invoiceId),
    transactions: transactions.filter((t) => t.invoiceId !== invoiceId),
    cash: syncInvoiceCash(cash, undefined, invoiceId),
  };
}
