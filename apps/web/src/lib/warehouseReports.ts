/**
 * 🏬 Each warehouse's own books and the management panel (Order 002, Dec 27 2026): what one warehouse sold, bought, spent,
 * earned, holds and is owed - from the very records of the store (invoices, stock movements, transfers, الكاش), only
 * read by warehouse. Nothing is stored here and nothing is a second account. The panel puts the warehouses side by side
 * and adds each currency alone; what belongs to no warehouse (a general expense, an old balance typed on a customer)
 * stands on its own line, never inside a warehouse.
 */

import type { CashEntry, CashEntryList } from "./cashStore";
import { invoiceRepCommission, invoiceTotal, repCollected, returnCredit, type InvoiceKind, type InvoiceList } from "./invoiceStore";
import { listStandaloneCashEntries } from "./cashStore";
import { adjustmentDelta, type PartyAdjustment } from "./partyBalanceStore";
import type { PosData } from "./posCart";
import { goodsBook, type GoodsBook } from "./repGoods";
import { costBook, type CostBook } from "./storeCost";
import { MAIN_WAREHOUSE, tidyQuantity, type WarehouseStock } from "./storeStore";
import { listWarehouses, type Warehouse } from "./warehouseStore";

export type StorePeriod = "today" | "month" | "lastMonth" | "all";
export const STORE_PERIODS: [StorePeriod, string][] = [
  ["today", "اليوم"],
  ["month", "هذا الشهر"],
  ["lastMonth", "الشهر الماضي"],
  ["all", "الكل"],
];

/** `today` is yyyy-mm-dd, like the dates of the records. */
export function inStorePeriod(date: string, period: StorePeriod, today: string): boolean {
  if (period === "all") return true;
  if (period === "today") return date === today;
  if (period === "month") return date.slice(0, 7) === today.slice(0, 7);
  const [y, m] = today.split("-").map(Number) as [number, number];
  return date.slice(0, 7) === (m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`);
}

/** The records of one warehouse alone (the items, the reps and the rates stay whole). */
export function warehouseView(data: PosData, warehouseId: string): PosData {
  const mine = (w?: string) => (w ?? MAIN_WAREHOUSE) === warehouseId;
  const invoices = data.invoices.filter((i) => mine(i.warehouseId));
  const ids = new Set(invoices.map((i) => i.id));
  return {
    ...data,
    invoices,
    transactions: data.transactions.filter((t) => mine(t.warehouseId)),
    transfers: data.transfers.filter((t) => t.from === warehouseId || t.to === warehouseId),
    cash: data.cash.filter((e) => (e.invoiceId ? ids.has(e.invoiceId) : e.warehouseId === warehouseId)),
  };
}

export interface WarehouseFigures {
  sales: number;
  purchases: number;
  /** What the sold goods cost, with what their delivery cost us. */
  cost: number;
  commission: number;
  expenses: number;
  /** sales − cost − commission − expenses. */
  profit: number;
}

const FIGURES = ["sales", "purchases", "cost", "commission", "expenses", "profit"] as const;
const nothing = (): WarehouseFigures => ({ sales: 0, purchases: 0, cost: 0, commission: 0, expenses: 0, profit: 0 });
const cents = (n: number) => Math.round(n * 100) / 100 || 0;

export interface WarehouseResult {
  /** Each currency alone. */
  byCurrency: Record<string, WarehouseFigures>;
  /** Sold lines whose cost nobody knows: the profit above is too high by it. */
  unknownCost: number;
}

/** The results of one warehouse in a period: a return counts against its warehouse on the day it was made. */
export function warehouseResult(data: PosData, warehouseId: string, period: StorePeriod, today: string, costs: CostBook = costBook(data)): WarehouseResult {
  const view = warehouseView(data, warehouseId);
  const byCurrency: Record<string, WarehouseFigures> = {};
  const row = (code: string) => (byCurrency[code] ??= nothing());
  let unknownCost = 0;
  for (const inv of view.invoices) {
    if (!inStorePeriod(inv.date, period, today)) continue;
    const sign = inv.returnOfInvoiceId ? -1 : 1;
    const own = row(inv.currencyCode);
    if (inv.kind === "purchase") {
      own.purchases += sign * invoiceTotal(inv);
      continue;
    }
    own.sales += sign * invoiceTotal(inv);
    own.commission += invoiceRepCommission(inv) ?? 0;
    for (const l of inv.lines) {
      const unit = l.unitCost ?? costs.cost(l.itemId, warehouseId, inv.currencyCode);
      if (unit === undefined && sign > 0) unknownCost += 1;
      own.cost += sign * (l.quantity * (unit ?? 0) + (l.shippingCost ?? 0));
    }
  }
  for (const e of view.cash) if (!e.invoiceId && e.kind === "out" && inStorePeriod(e.date, period, today)) row(e.currencyCode).expenses += e.amount;
  return { byCurrency: finish(byCurrency), unknownCost };
}

function finish(rows: Record<string, WarehouseFigures>): Record<string, WarehouseFigures> {
  for (const f of Object.values(rows)) {
    f.profit = f.sales - f.cost - f.commission - f.expenses;
    for (const k of FIGURES) f[k] = cents(f[k]);
  }
  return rows;
}

export type Money = Record<string, number>;
const add = (to: Money, code: string, n: number) => (to[code] = cents((to[code] ?? 0) + n));
const tidy = (m: Money): Money => Object.fromEntries(Object.entries(m).filter(([, n]) => Math.abs(n) > 0.004));

export interface WarehouseHoldings {
  pieces: number;
  /** The goods at their cost, each in the currency it was bought in. In a rep's warehouse: exactly what is on him for them. */
  goods: Money;
  /** 💵 Its part of الكاش: what its invoices brought and paid, less its expenses. */
  cash: Money;
  /** What its rep collected on its sales, before what he handed over (that is on his own account). */
  withRep: Money;
  /** What customers still owe on its sales / what we still owe on its purchases. */
  owedToUs: Money;
  weOwe: Money;
}

export function warehouseHoldings(data: PosData, warehouseId: string, stock: WarehouseStock, dues: InvoiceDues, costs: CostBook = costBook(data), goods: GoodsBook = goodsBook(data)): WarehouseHoldings {
  const view = warehouseView(data, warehouseId);
  const out: WarehouseHoldings = { pieces: 0, goods: {}, cash: {}, withRep: {}, owedToUs: {}, weOwe: {} };
  for (const [itemId, row] of Object.entries(stock)) {
    const quantity = row[warehouseId] ?? 0;
    if (quantity <= 0 || !data.items[itemId]) continue;
    out.pieces = tidyQuantity(out.pieces + quantity);
    const cost = costs.own(itemId, warehouseId);
    if (cost) add(out.goods, cost.currencyCode, quantity * cost.amount);
  }
  if (data.warehouses[warehouseId]?.repId) out.goods = goods.held(warehouseId).value;
  for (const e of view.cash) add(out.cash, e.currencyCode, e.kind === "in" ? e.amount : -e.amount);
  for (const i of view.invoices) {
    // (an invoice from before the warehouses says nothing of who held its money: it went to الكاش)
    if (i.paidTo === "rep" || i.refundFrom === "rep") add(out.withRep, i.currencyCode, repCollected(i));
    const due = dues.byInvoice.get(i.id);
    if (due) add(i.kind === "sale" ? out.owedToUs : out.weOwe, i.currencyCode, due);
  }
  return { ...out, goods: tidy(out.goods), cash: tidy(out.cash), withRep: tidy(out.withRep), owedToUs: tidy(out.owedToUs), weOwe: tidy(out.weOwe) };
}

// ---- 📒 Which warehouse a debt belongs to ----

export interface InvoiceDues {
  /** invoice id → what is still unpaid of it. */
  byInvoice: Map<string, number>;
  /** Balances typed on a customer / supplier that no invoice explains. */
  other: { owedToUs: Money; weOwe: Money };
}

/** A customer pays his balance, not an invoice («الزبائن» → «له»): his payments, returns and overpaid invoices clear his
 * oldest debts first, whatever warehouse they came from - so the open debts of every warehouse add up to his very
 * balance, per currency. Same for what we owe a supplier. */
export function invoiceDues(invoices: InvoiceList, adjustments: PartyAdjustment[]): InvoiceDues {
  type Debt = { at: string; amount: number; invoiceId?: string };
  const parties = new Map<string, { kind: InvoiceKind; currency: string; debts: Debt[]; credit: number }>();
  const of = (kind: InvoiceKind, party: string, currency: string) => {
    const key = `${kind}|${party}|${currency}`;
    let p = parties.get(key);
    if (!p) parties.set(key, (p = { kind, currency, debts: [], credit: 0 }));
    return p;
  };
  const move = (kind: InvoiceKind, party: string, currency: string, at: string, delta: number, invoiceId?: string) => {
    const p = of(kind, party, currency);
    if (delta > 0) p.debts.push({ at, amount: delta, invoiceId });
    else p.credit -= delta;
  };
  for (const inv of invoices) {
    if (inv.returnOfInvoiceId) continue;
    const party = inv.kind === "sale" ? inv.clientId : inv.supplierId;
    if (!party) continue;
    // its own returns come off it first
    let due = invoiceTotal(inv) - inv.paidAmount;
    for (const r of returnsOf(invoices, inv.id)) due -= returnCredit(r);
    move(inv.kind, party, inv.currencyCode, inv.date + inv.createdAt, due, inv.id);
  }
  for (const a of adjustments) move(a.partyKind === "client" ? "sale" : "purchase", a.partyId, a.currencyCode, a.date + a.createdAt, adjustmentDelta(a));

  const byInvoice = new Map<string, number>();
  const other = { owedToUs: {} as Money, weOwe: {} as Money };
  for (const p of parties.values()) {
    let credit = p.credit;
    for (const d of p.debts.sort((a, b) => (a.at < b.at ? -1 : 1))) {
      const paid = Math.min(credit, d.amount);
      credit -= paid;
      const left = cents(d.amount - paid);
      if (left <= 0.004) continue;
      if (d.invoiceId) byInvoice.set(d.invoiceId, left);
      else add(p.kind === "sale" ? other.owedToUs : other.weOwe, p.currency, left);
    }
  }
  return { byInvoice, other: { owedToUs: tidy(other.owedToUs), weOwe: tidy(other.weOwe) } };
}

const returnIndex = new WeakMap<InvoiceList, Map<string, InvoiceList>>();
function returnsOf(invoices: InvoiceList, id: string): InvoiceList {
  let index = returnIndex.get(invoices);
  if (!index) {
    index = new Map();
    for (const i of invoices) if (i.returnOfInvoiceId) index.set(i.returnOfInvoiceId, [...(index.get(i.returnOfInvoiceId) ?? []), i]);
    returnIndex.set(invoices, index);
  }
  return index.get(id) ?? [];
}

/** Who owes on the invoices of one warehouse (`sale`), or whom we owe (`purchase`): party id → each currency. */
export function warehouseDebts(data: PosData, warehouseId: string, kind: InvoiceKind, dues: InvoiceDues): Map<string, Money> {
  const out = new Map<string, Money>();
  for (const i of data.invoices) {
    const party = kind === "sale" ? i.clientId : i.supplierId;
    const due = dues.byInvoice.get(i.id);
    if (i.kind !== kind || !party || !due || (i.warehouseId ?? MAIN_WAREHOUSE) !== warehouseId) continue;
    const row = out.get(party) ?? {};
    add(row, i.currencyCode, due);
    out.set(party, row);
  }
  return out;
}

// ---- 📊 The management panel ----

/** Every warehouse with something to show: the open ones, and a closed one that has history. */
export function reportedWarehouses(data: PosData): Warehouse[] {
  const used = new Set(data.invoices.map((i) => i.warehouseId ?? MAIN_WAREHOUSE));
  for (const e of data.cash) if (e.warehouseId) used.add(e.warehouseId);
  return [...listWarehouses(data.warehouses), ...Object.values(data.warehouses).filter((w) => w.archivedAt && used.has(w.id))];
}

export interface PanelCurrency {
  code: string;
  rows: { warehouse: Warehouse; figures: WarehouseFigures }[];
  /** Expenses of الكاش that say no warehouse. */
  general: number;
  total: WarehouseFigures;
}

/** Each currency a table: one row per warehouse, the general expenses alone, then their sum. */
export function managementPanel(data: PosData, period: StorePeriod, today: string, costs: CostBook = costBook(data)): { currencies: PanelCurrency[]; unknownCost: number } {
  const results = reportedWarehouses(data).map((warehouse) => ({ warehouse, result: warehouseResult(data, warehouse.id, period, today, costs) }));
  const general: Money = {};
  for (const e of generalExpenses(data.cash)) if (inStorePeriod(e.date, period, today)) add(general, e.currencyCode, e.amount);
  const codes = [...new Set([...results.flatMap((r) => Object.keys(r.result.byCurrency)), ...Object.keys(general)])];
  const currencies = codes.map((code): PanelCurrency => {
    const rows = results.flatMap(({ warehouse, result }) => (result.byCurrency[code] ? [{ warehouse, figures: result.byCurrency[code]! }] : []));
    const total = nothing();
    for (const r of rows) for (const k of FIGURES) total[k] += r.figures[k];
    total.expenses += general[code] ?? 0;
    total.profit -= general[code] ?? 0;
    for (const k of FIGURES) total[k] = cents(total[k]);
    return { code, rows, general: general[code] ?? 0, total };
  });
  return { currencies, unknownCost: results.reduce((n, r) => n + r.result.unknownCost, 0) };
}

/** Expenses typed in الكاش that belong to the shop as a whole. */
function generalExpenses(cash: CashEntryList): CashEntry[] {
  return listStandaloneCashEntries(cash).filter((e) => e.kind === "out" && !e.warehouseId);
}
