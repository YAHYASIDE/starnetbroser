/**
 * 🏬 What the goods of each warehouse cost (Order 002, Dec 27 2026 «استقلالية المخازن»): a warehouse's cost comes from what
 * was bought INTO it and what was moved into it (a transfer carries its goods' cost, locked on its line), never from the
 * purchases of another one. A cost he corrected in the cart «للمبيعات القادمة» stands until goods come in after it.
 * One pass over the movements, then every question is a lookup.
 */

import type { InvoiceList } from "./invoiceStore";
import type { RatesFromUsd } from "./reportsView";
import { MAIN_WAREHOUSE, type StoreItemRegistry, type StoreTransactionList, type StoreTransferList } from "./storeStore";

interface Inflow {
  quantity: number;
  price: number;
  currency: string;
  at: string;
}

export interface CostBook {
  /** One piece of this item in this warehouse, in that currency. Undefined = not known (never bought, or no rate). */
  cost(itemId: string, warehouseId: string, currencyCode: string): number | undefined;
  /** The same in the currency it was last bought in. */
  own(itemId: string, warehouseId: string): { amount: number; currencyCode: string } | undefined;
}

export interface CostSources {
  items: StoreItemRegistry;
  transactions: StoreTransactionList;
  invoices: InvoiceList;
  transfers: StoreTransferList;
  rates?: RatesFromUsd;
}

export function costBook({ items, transactions, invoices, transfers, rates }: CostSources): CostBook {
  const saleReturns = new Set(invoices.filter((i) => i.kind === "sale" && i.returnOfInvoiceId !== undefined).map((i) => i.id));
  const inflows = new Map<string, Inflow[]>();
  const everywhere = new Map<string, Inflow[]>();
  const put = (map: Map<string, Inflow[]>, key: string, row: Inflow) => {
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  };
  for (const t of transactions) {
    if (t.kind !== "buy" || (t.invoiceId && saleReturns.has(t.invoiceId))) continue;
    const row = { quantity: t.quantity, price: t.unitPrice, currency: t.currencyCode, at: t.date + t.createdAt };
    put(inflows, `${t.itemId}|${t.warehouseId ?? MAIN_WAREHOUSE}`, row);
    put(everywhere, t.itemId, row);
  }
  for (const move of transfers) {
    for (const l of move.lines) if (l.unitCost !== undefined && l.costCurrency) put(inflows, `${l.itemId}|${move.to}`, { quantity: l.quantity, price: l.unitCost, currency: l.costCurrency, at: move.date + move.createdAt });
  }

  const rate = (code: string) => (code === "USD" ? 1 : rates?.[code]);
  const convert = (amount: number, from: string, to: string): number | undefined => {
    if (from === to) return amount;
    const a = rate(from);
    const b = rate(to);
    return a && b ? (amount / a) * b : undefined;
  };
  /** The weighted average: of those in this currency when there are any, else of all of them at today's rates. */
  const average = (rows: Inflow[] | undefined, to: string): number | undefined => {
    if (!rows?.length) return undefined;
    const same = rows.filter((r) => r.currency === to);
    let quantity = 0;
    let value = 0;
    for (const r of same.length > 0 ? same : rows) {
      const price = convert(r.price, r.currency, to);
      if (price === undefined) return undefined;
      quantity += r.quantity;
      value += r.quantity * price;
    }
    return quantity > 0 ? value / quantity : undefined;
  };
  const latest = (rows: Inflow[]) => rows.reduce((a, b) => (b.at >= a.at ? b : a));
  const corrected = (itemId: string, warehouseId: string) => {
    const typed = items[itemId]?.warehousePrices?.[warehouseId]?.cost;
    const rows = inflows.get(`${itemId}|${warehouseId}`);
    // `at` starts with the day of the movement: goods dated later than the correction, or recorded after it on its day
    return typed && !(rows && latest(rows).at > typed.updatedAt.slice(0, 10) + typed.updatedAt) ? typed : undefined;
  };

  return {
    cost(itemId, warehouseId, currencyCode) {
      const typed = corrected(itemId, warehouseId);
      const own = typed && convert(typed.price, typed.currencyCode, currencyCode);
      return own ?? average(inflows.get(`${itemId}|${warehouseId}`), currencyCode) ?? average(everywhere.get(itemId), currencyCode);
    },
    own(itemId, warehouseId) {
      const typed = corrected(itemId, warehouseId);
      if (typed) return { amount: typed.price, currencyCode: typed.currencyCode };
      const rows = inflows.get(`${itemId}|${warehouseId}`) ?? everywhere.get(itemId);
      if (!rows) return undefined;
      const currencyCode = latest(rows).currency;
      const amount = average(rows, currencyCode);
      return amount === undefined ? undefined : { amount, currencyCode };
    },
  };
}
