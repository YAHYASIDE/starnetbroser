/**
 * أرباح المتجر: sales, cost of goods sold, and net profit for the store's own retail business -
 * entirely separate from accountingStore.ts's Starlink shipment profit, a different business.
 * Deliberately approximate in the same spirit as storeStore.ts's computeInventoryValueByCurrency:
 * a weighted-average purchase cost per item (no FIFO/lot tracking), and never mixed across
 * currencies - a sale in a currency with no matching-currency cost data just contributes an
 * "unknown" cost rather than a wrong number from a guessed conversion.
 */

import { StoreTransactionList } from "./storeStore";
import { Invoice, InvoiceList, invoiceTotal, returnCredit } from "./invoiceStore";
import type { RatesFromUsd } from "./reportsView";

/** Weighted-average cost per unit for one item, from every "buy" transaction ever recorded for
 * it - EXCLUDING a buy that was actually a sale-return (its unitPrice is the sale price the
 * customer was charged, not what the item cost us, which would corrupt the average). Undefined
 * when the item has no real purchase history yet.
 * With `currencyCode` (his Oct 22 2026 «تأكد من حساباته»: an item bought in دولار and sold in أوقية
 * had its dollar cost counted as أوقية): only the buys in that currency; when there are none, every
 * buy converted at today's `rates` (display-only, like the rest of the reports) - undefined when a
 * rate is missing, never a guessed figure. */
export function computeAveragePurchaseCost(
  transactions: StoreTransactionList,
  invoices: InvoiceList,
  itemId: string,
  currencyCode?: string,
  rates?: RatesFromUsd,
): number | undefined {
  const saleReturnInvoiceIds = new Set(
    invoices.filter((inv) => inv.kind === "sale" && inv.returnOfInvoiceId !== undefined).map((inv) => inv.id),
  );
  const realBuys = transactions.filter(
    (t) => t.itemId === itemId && t.kind === "buy" && !(t.invoiceId && saleReturnInvoiceIds.has(t.invoiceId)),
  );
  if (currencyCode !== undefined) {
    const same = realBuys.filter((t) => t.currencyCode === currencyCode);
    if (same.length > 0) return average(same.map((t) => ({ quantity: t.quantity, unitPrice: t.unitPrice })));
    if (!rates || realBuys.length === 0) return undefined;
    const to = currencyCode === "USD" ? 1 : rates[currencyCode];
    const converted: { quantity: number; unitPrice: number }[] = [];
    for (const t of realBuys) {
      const from = t.currencyCode === "USD" ? 1 : rates[t.currencyCode];
      if (!from || !to) return undefined;
      converted.push({ quantity: t.quantity, unitPrice: (t.unitPrice / from) * to });
    }
    return average(converted);
  }
  return average(realBuys);
}

function average(buys: { quantity: number; unitPrice: number }[]): number | undefined {
  const totalQty = buys.reduce((sum, t) => sum + t.quantity, 0);
  if (totalQty === 0) return undefined;
  return buys.reduce((sum, t) => sum + t.quantity * t.unitPrice, 0) / totalQty;
}

export interface StoreSalesSummary {
  /** Net sales value per currency - a return in the same set subtracts its own total. Already
   * includes each line's own shippingCharge (see invoiceStore.ts's invoiceSubtotal), i.e. this is
   * everything actually owed by/collected from the customer, device price and shipping fee alike. */
  salesByCurrency: Record<string, number>;
  /** Estimated cost of the goods behind those sales, per currency - only ever added when the
   * item's average cost is known AND in the same currency as the sale, per the module's own
   * "never mix currencies" rule. */
  cogsByCurrency: Record<string, number>;
  /** Sum of each line's own shippingCharge - already folded into salesByCurrency above, broken
   * out separately here only so a shipping-specific profit figure (this minus
   * shippingCostByCurrency) can be shown on its own, next to the item-only profit. */
  shippingChargeByCurrency: Record<string, number>;
  /** Sum of each line's own shippingCost - what shipping actually cost us, entered directly per
   * line/invoice (never averaged like an item's own purchase cost, since the price genuinely
   * varies shipment to shipment). */
  shippingCostByCurrency: Record<string, number>;
  /** Sold lines whose item has no known cost (never bought, or no rate to convert) - their cost is
   * left out, so the profit is too high by it: the report says so. */
  unknownCostLines: number;
}

/** Builds a sales+COGS summary from a caller-supplied set of sale-kind invoices (both normal
 * sales and any returns among them, e.g. everything dated within one period) - the caller decides
 * the period/filter, this function only does the money math. */
export function computeStoreSalesSummary(
  transactions: StoreTransactionList,
  invoices: InvoiceList,
  periodSaleInvoices: Invoice[],
  rates?: RatesFromUsd,
): StoreSalesSummary {
  const salesByCurrency: Record<string, number> = {};
  const cogsByCurrency: Record<string, number> = {};
  const shippingChargeByCurrency: Record<string, number> = {};
  const shippingCostByCurrency: Record<string, number> = {};
  let unknownCostLines = 0;
  const costs = new Map<string, number | undefined>();
  const costOf = (itemId: string, currencyCode: string) => {
    const key = `${itemId}|${currencyCode}`;
    if (!costs.has(key)) costs.set(key, computeAveragePurchaseCost(transactions, invoices, itemId, currencyCode, rates));
    return costs.get(key);
  };

  for (const inv of periodSaleInvoices) {
    if (inv.kind !== "sale") continue;
    const sign = inv.returnOfInvoiceId ? -1 : 1;
    salesByCurrency[inv.currencyCode] = (salesByCurrency[inv.currencyCode] ?? 0) + sign * invoiceTotal(inv);

    for (const line of inv.lines) {
      // the cost locked when it was sold (its return gives back the same); else the average, as before
      const avgCost = line.unitCost ?? costOf(line.itemId, inv.currencyCode);
      if (avgCost !== undefined) {
        cogsByCurrency[inv.currencyCode] = (cogsByCurrency[inv.currencyCode] ?? 0) + sign * line.quantity * avgCost;
      } else if (!inv.returnOfInvoiceId) unknownCostLines += 1;
      if (line.shippingCharge) {
        shippingChargeByCurrency[inv.currencyCode] = (shippingChargeByCurrency[inv.currencyCode] ?? 0) + sign * line.shippingCharge;
      }
      if (line.shippingCost) {
        shippingCostByCurrency[inv.currencyCode] = (shippingCostByCurrency[inv.currencyCode] ?? 0) + sign * line.shippingCost;
      }
    }
  }

  return { salesByCurrency, cogsByCurrency, shippingChargeByCurrency, shippingCostByCurrency, unknownCostLines };
}

/** invoice id → what its returns took off the account. */
function creditByInvoice(invoices: InvoiceList): Map<string, number> {
  const out = new Map<string, number>();
  for (const inv of invoices) if (inv.returnOfInvoiceId) out.set(inv.returnOfInvoiceId, (out.get(inv.returnOfInvoiceId) ?? 0) + returnCredit(inv));
  return out;
}

/** Total value of every sale invoice still (fully or partially) unpaid, grouped by currency - the
 * store's own total receivables. Mirrors computeSupplierStoreBalance's payables in spirit, but
 * across every client at once for a report tile rather than one person's own statement. */
export function computeTotalReceivablesByCurrency(invoices: InvoiceList): Record<string, number> {
  const returned = creditByInvoice(invoices);
  const result: Record<string, number> = {};
  for (const inv of invoices) {
    if (inv.kind !== "sale" || inv.returnOfInvoiceId) continue;
    const due = invoiceTotal(inv) - inv.paidAmount - (returned.get(inv.id) ?? 0);
    if (due <= 0.0001) continue;
    result[inv.currencyCode] = (result[inv.currencyCode] ?? 0) + due;
  }
  return result;
}

/** The mirror of computeTotalReceivablesByCurrency for purchases - total still owed to every
 * supplier at once. */
export function computeTotalPayablesByCurrency(invoices: InvoiceList): Record<string, number> {
  const returned = creditByInvoice(invoices);
  const result: Record<string, number> = {};
  for (const inv of invoices) {
    if (inv.kind !== "purchase" || inv.returnOfInvoiceId) continue;
    const due = invoiceTotal(inv) - inv.paidAmount - (returned.get(inv.id) ?? 0);
    if (due <= 0.0001) continue;
    result[inv.currencyCode] = (result[inv.currencyCode] ?? 0) + due;
  }
  return result;
}

export interface ClientSalesTotal {
  /** undefined groups every sale with no client linked - shown as "بدون زبون" at the UI layer,
   * never silently dropped from the ranking. */
  clientId: string | undefined;
  totalByCurrency: Record<string, number>;
}

/** Total sale value per client, per currency (never mixed), across the caller-supplied period's
 * sale invoices - a return subtracts its own value back out of its original client's total. Feeds
 * "أفضل الزبائن" on the reports page; the caller sorts (see sortBySalesValueDesc below). */
export function computeClientSalesTotals(periodSaleInvoices: Invoice[]): ClientSalesTotal[] {
  const byClient = new Map<string | undefined, Record<string, number>>();
  for (const inv of periodSaleInvoices) {
    if (inv.kind !== "sale") continue;
    const sign = inv.returnOfInvoiceId ? -1 : 1;
    const totals = byClient.get(inv.clientId) ?? {};
    totals[inv.currencyCode] = (totals[inv.currencyCode] ?? 0) + sign * invoiceTotal(inv);
    byClient.set(inv.clientId, totals);
  }
  return Array.from(byClient.entries()).map(([clientId, totalByCurrency]) => ({ clientId, totalByCurrency }));
}

export interface ItemSalesTotal {
  itemId: string;
  quantity: number;
  totalByCurrency: Record<string, number>;
}

/** Total quantity and sale value per item, per currency (never mixed), across the caller-supplied
 * period's sale invoices - a return subtracts its own quantity/value back out. Feeds "أكثر المواد
 * مبيعًا" on the reports page. */
export function computeItemSalesTotals(periodSaleInvoices: Invoice[]): ItemSalesTotal[] {
  const byItem = new Map<string, { quantity: number; totalByCurrency: Record<string, number> }>();
  for (const inv of periodSaleInvoices) {
    if (inv.kind !== "sale") continue;
    const sign = inv.returnOfInvoiceId ? -1 : 1;
    for (const line of inv.lines) {
      const entry = byItem.get(line.itemId) ?? { quantity: 0, totalByCurrency: {} };
      entry.quantity += sign * line.quantity;
      entry.totalByCurrency[inv.currencyCode] = (entry.totalByCurrency[inv.currencyCode] ?? 0) + sign * line.quantity * line.unitPrice;
      byItem.set(line.itemId, entry);
    }
  }
  return Array.from(byItem.entries()).map(([itemId, v]) => ({ itemId, quantity: v.quantity, totalByCurrency: v.totalByCurrency }));
}

/** Ranking helper shared by both totals above - since currencies are never mixed into one number,
 * a row is ranked by its own single largest currency value (display still lists every currency
 * faithfully; this only decides sort order, never a displayed figure). */
export function largestCurrencyValue(totalByCurrency: Record<string, number>): number {
  const values = Object.values(totalByCurrency);
  return values.length === 0 ? 0 : Math.max(...values);
}
