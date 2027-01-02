/**
 * 🏬 The goods in a rep's warehouse are on his account (his Dec 27 2026 decision: «فور دخولها مخزنه، بسعر الشراء»): what is
 * bought for it or moved into it is «عليه» at its purchase price at once; moved out, returned to the supplier or sold, it
 * comes off - a sale puts its own money there instead (repStore.ts, the invoice row), so nothing is counted twice.
 *
 * Nothing is stored: every line is read from the store's own movements and transfers, so undoing one of them undoes its
 * line. What is on him for goods is always the value of what is in his warehouse now. Each currency alone, never converted.
 * For the operator's screens only: a line shows what the goods cost, so nothing that goes to the rep (his app, his bots, the
 * statement sent to him) is given these rows.
 */

import type { InvoiceList } from "./invoiceStore";
import { loadInvoices } from "./invoiceStore";
import { isAfterRepReset } from "./repAccount";
import { inRepVersion, type RepVersion } from "./repResets";
import type { Representative, RepStatementDay } from "./repStore";
import { loadStoreItems, loadStoreTransactions, MAIN_WAREHOUSE, tidyQuantity, type StoreItemRegistry, type StoreTransactionList, type StoreTransferList } from "./storeStore";
import { loadTransfers, loadWarehouses, type WarehouseBook } from "./warehouseStore";

type Money = Record<string, number>;

export type GoodsMoveKind = "bought" | "movedIn" | "movedOut" | "sold" | "returned" | "toSupplier" | "opening";

/** One operation on the goods of one warehouse. */
export interface GoodsMove {
  warehouseId: string;
  /** The invoice, the transfer, or the single movement it comes from. */
  sourceId: string;
  kind: GoodsMoveKind;
  date: string;
  createdAt: string;
  /** What it did to the value of the goods there: + came in, − left. */
  value: Money;
  lines: { itemId: string; name: string; quantity: number }[];
}

export interface GoodsHeld {
  pieces: number;
  value: Money;
  /** Pieces whose purchase price nobody knows: not in the value. */
  unpriced: number;
}

export interface GoodsBook {
  /** Oldest first. */
  moves: GoodsMove[];
  held(warehouseId: string): GoodsHeld;
  warehouses: WarehouseBook;
}

export interface GoodsSources {
  items: StoreItemRegistry;
  transactions: StoreTransactionList;
  invoices: InvoiceList;
  transfers: StoreTransferList;
  warehouses: WarehouseBook;
}

export const NO_GOODS: GoodsBook = { moves: [], held: () => ({ pieces: 0, value: {}, unpriced: 0 }), warehouses: {} };

const cents = (n: number) => Math.round(n * 100) / 100 || 0;
const EPS = 0.004;

/** What is left of one item in one warehouse, and what it cost. */
interface Pool {
  quantity: number;
  value: Money;
}

interface Step {
  itemId: string;
  quantity: number;
  date: string;
  createdAt: string;
  sourceId: string;
  /** Into / out of which warehouse; a transfer has both. */
  into?: string;
  from?: string;
  kind?: GoodsMoveKind;
  /** The price of one piece, where the record says it. */
  price?: { amount: number; currency: string };
  /** A customer's return: the sale it came from. */
  saleId?: string;
}

function stepsOf({ transactions, invoices, transfers }: GoodsSources): Step[] {
  const invoiceOf = new Map(invoices.map((i) => [i.id, i]));
  const steps: Step[] = [];
  for (const t of transactions) {
    const invoice = t.invoiceId ? invoiceOf.get(t.invoiceId) : undefined;
    const back = invoice?.returnOfInvoiceId;
    const base = { itemId: t.itemId, quantity: t.quantity, date: t.date, createdAt: t.createdAt, sourceId: t.invoiceId ?? t.id };
    const here = t.warehouseId ?? MAIN_WAREHOUSE;
    const price = { amount: t.unitPrice, currency: t.currencyCode };
    if (t.kind === "buy") steps.push(back && invoice.kind === "sale" ? { ...base, into: here, kind: "returned", saleId: back } : { ...base, into: here, kind: "bought", price });
    else steps.push(back && invoice?.kind === "purchase" ? { ...base, from: here, kind: "toSupplier", price } : { ...base, from: here, kind: "sold" });
  }
  for (const move of transfers) {
    for (const l of move.lines) {
      steps.push({
        itemId: l.itemId, quantity: l.quantity, date: move.date, createdAt: move.createdAt, sourceId: move.id, from: move.from, into: move.to,
        ...(l.unitCost !== undefined && l.costCurrency ? { price: { amount: l.unitCost, currency: l.costCurrency } } : {}),
      });
    }
  }
  // the day it happened, then when it was recorded; goods come in before they leave at the very same moment
  const rank = (s: Step) => (s.from === undefined ? 0 : s.into !== undefined ? 1 : 2);
  return steps.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? -1 : 1) : rank(a) - rank(b)));
}

/** One pass over the store's records. */
export function goodsBook(sources: GoodsSources): GoodsBook {
  const pools = new Map<string, Pool>();
  const pool = (itemId: string, warehouseId: string): Pool => {
    const key = `${itemId}|${warehouseId}`;
    let p = pools.get(key);
    if (!p) pools.set(key, (p = { quantity: 0, value: {} }));
    return p;
  };
  /** What each sale took of an item, for a customer who brings it back. */
  const soldFor = new Map<string, Pool>();
  const moves = new Map<string, GoodsMove>();

  /** The share of the value that leaves with these pieces - all that is left with the last of them. */
  const take = (p: Pool, quantity: number, price?: Step["price"]): Money => {
    const before = p.quantity;
    p.quantity = tidyQuantity(before - quantity);
    const out: Money = {};
    const last = p.quantity <= 0;
    // back to the supplier at the price it was bought for, when that much is there
    if (!last && price && (p.value[price.currency] ?? 0) + EPS >= price.amount * quantity) out[price.currency] = cents(price.amount * quantity);
    else for (const [code, v] of Object.entries(p.value)) out[code] = last ? v : cents((v * quantity) / before);
    for (const [code, v] of Object.entries(out)) p.value[code] = cents((p.value[code] ?? 0) - v);
    return out;
  };
  /** Goods come in worth `value`; pieces already sold before they were recorded are not here to be worth anything. */
  const put = (p: Pool, quantity: number, value: Money): Money => {
    const after = tidyQuantity(p.quantity + quantity);
    const share = p.quantity >= 0 ? 1 : Math.max(0, after) / quantity;
    p.quantity = after;
    const added: Money = {};
    for (const [code, v] of Object.entries(value)) {
      added[code] = cents(v * share);
      p.value[code] = cents((p.value[code] ?? 0) + added[code]!);
    }
    return added;
  };
  const record = (step: Step, warehouseId: string, kind: GoodsMoveKind, value: Money, sign: 1 | -1) => {
    const key = `${step.sourceId}|${warehouseId}`;
    let m = moves.get(key);
    if (!m) moves.set(key, (m = { warehouseId, sourceId: step.sourceId, kind, date: step.date, createdAt: step.createdAt, value: {}, lines: [] }));
    for (const [code, v] of Object.entries(value)) if (v) m.value[code] = cents((m.value[code] ?? 0) + sign * v);
    m.lines.push({ itemId: step.itemId, name: sources.items[step.itemId]?.name ?? "مادة", quantity: step.quantity });
  };

  for (const step of stepsOf(sources)) {
    // (an item taken off the list is in no warehouse's stock either)
    if (!(step.quantity > 0) || !sources.items[step.itemId]) continue;
    const priced: Money = step.price && step.price.amount > 0 ? { [step.price.currency]: cents(step.price.amount * step.quantity) } : {};
    let left: Money = {};
    if (step.from !== undefined) {
      left = take(pool(step.itemId, step.from), step.quantity, step.kind === "toSupplier" ? step.price : undefined);
      record(step, step.from, step.kind ?? "movedOut", left, -1);
      if (step.kind === "sold") {
        const key = `${step.sourceId}|${step.itemId}`;
        put(soldFor.get(key) ?? soldFor.set(key, { quantity: 0, value: {} }).get(key)!, step.quantity, left);
      }
    }
    if (step.into === undefined) continue;
    let value = priced;
    if (step.saleId) {
      const sold = soldFor.get(`${step.saleId}|${step.itemId}`);
      value = sold && sold.quantity > 0 ? take(sold, step.quantity) : {};
    } else if (step.from !== undefined) {
      // between two warehouses of one rep nothing changes on him; a transfer from before its cost was locked: what it was worth there
      const rep = sources.warehouses[step.from]?.repId;
      if (Object.keys(priced).length === 0 || (rep && rep === sources.warehouses[step.into]?.repId)) value = left;
    }
    record(step, step.into, step.kind ?? "movedIn", put(pool(step.itemId, step.into), step.quantity, value), 1);
  }

  return {
    moves: [...moves.values()],
    warehouses: sources.warehouses,
    held(warehouseId) {
      const out: GoodsHeld = { pieces: 0, value: {}, unpriced: 0 };
      for (const [key, p] of pools) {
        if (p.quantity <= 0 || key.slice(key.indexOf("|") + 1) !== warehouseId) continue;
        out.pieces = tidyQuantity(out.pieces + p.quantity);
        const worth = Object.entries(p.value).filter(([, v]) => Math.abs(v) > EPS);
        if (worth.length === 0) out.unpriced = tidyQuantity(out.unpriced + p.quantity);
        for (const [code, v] of worth) out.value[code] = cents((out.value[code] ?? 0) + v);
      }
      return out;
    },
  };
}

/** A line of his account: what entered his warehouse is on him (−), what left it comes off (+). */
export interface RepGoodsRow {
  type: "goods";
  id: string;
  date: string;
  createdAt: string;
  kind: GoodsMoveKind;
  warehouseId: string;
  warehouse: string;
  /** To his balance, each currency alone. */
  amounts: Money;
  lines: GoodsMove["lines"];
}

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * The goods lines of one rep's account, in one version of it (the current one by default). What was in his warehouse before
 * that - at his reset, or on the day an existing warehouse was given to him - is still with him, so it opens the account as
 * one line.
 */
export function repGoodsRows(rep: Pick<Representative, "id" | "resetFrom">, goods: GoodsBook, version: RepVersion = rep.resetFrom ? { from: rep.resetFrom } : {}): RepGoodsRow[] {
  const rows: RepGoodsRow[] = [];
  for (const w of Object.values(goods.warehouses)) {
    if (w.repId !== rep.id) continue;
    const given = w.repSince ? { date: localDay(w.repSince), createdAt: w.repSince } : undefined;
    // given to him after this version's start: his account opens with it on that day
    const start = given && (!version.from || isAfterRepReset(version.from, given)) ? given : version.from ? { date: version.from.date, createdAt: version.from.at || `${version.from.date}T00:00:00` } : undefined;
    const opening: GoodsMove = { warehouseId: w.id, sourceId: "opening", kind: "opening", date: start?.date ?? "", createdAt: start?.createdAt ?? "", value: {}, lines: [] };
    const pieces = new Map<string, GoodsMove["lines"][number]>();
    const shown: GoodsMove[] = [];
    for (const m of goods.moves) {
      if (m.warehouseId !== w.id) continue;
      const before = (version.from && !isAfterRepReset(version.from, m)) || (given && m.createdAt < given.createdAt);
      if (!before) {
        if (inRepVersion(version, m)) shown.push(m);
        continue;
      }
      for (const [code, v] of Object.entries(m.value)) opening.value[code] = cents((opening.value[code] ?? 0) + v);
      const sign = m.kind === "bought" || m.kind === "movedIn" || m.kind === "returned" ? 1 : -1;
      for (const l of m.lines) {
        const p = pieces.get(l.itemId) ?? { ...l, quantity: 0 };
        pieces.set(l.itemId, { ...p, quantity: tidyQuantity(p.quantity + sign * l.quantity) });
      }
    }
    opening.lines = [...pieces.values()].filter((l) => l.quantity > 0);
    if (start && opening.lines.length > 0 && !(version.to && isAfterRepReset(version.to, start))) shown.unshift(opening);
    for (const m of shown) {
      rows.push({
        type: "goods", id: `${m.sourceId}|${w.id}`, date: m.date, createdAt: m.createdAt, kind: m.kind, warehouseId: w.id, warehouse: w.name,
        amounts: Object.fromEntries(Object.entries(m.value).filter(([, v]) => Math.abs(v) > EPS).map(([code, v]) => [code, -v])),
        lines: m.lines,
      });
    }
  }
  return rows;
}

/** What his warehouses hold now, together. */
export function repGoodsHeld(repId: string, goods: GoodsBook): GoodsHeld {
  const out: GoodsHeld = { pieces: 0, value: {}, unpriced: 0 };
  for (const w of Object.values(goods.warehouses)) {
    if (w.repId !== repId) continue;
    const held = goods.held(w.id);
    out.pieces = tidyQuantity(out.pieces + held.pieces);
    out.unpriced = tidyQuantity(out.unpriced + held.unpriced);
    for (const [code, v] of Object.entries(held.value)) out.value[code] = cents((out.value[code] ?? 0) + v);
  }
  return out;
}

/** His statement as he may get it: without the lines that say what the goods cost. */
export function withoutGoods(days: RepStatementDay[]): RepStatementDay[] {
  return days.flatMap((day) => {
    const rows = day.rows.filter((r) => r.type !== "goods");
    return rows.length === day.rows.length ? [day] : rows.length > 0 ? [{ ...day, rows }] : [];
  });
}

/** This phone's store (empty on a rep's phone: the store is never there). */
export function loadGoodsBook(): GoodsBook {
  const warehouses = loadWarehouses();
  if (!Object.values(warehouses).some((w) => w.repId)) return { ...NO_GOODS, warehouses };
  return goodsBook({ items: loadStoreItems(), transactions: loadStoreTransactions(), invoices: loadInvoices(), transfers: loadTransfers(), warehouses });
}

const LABELS: Record<GoodsMoveKind, string> = {
  bought: "📥 بضاعة اشتُريت لمخزنه",
  movedIn: "📥 بضاعة نُقلت إلى مخزنه",
  movedOut: "📤 بضاعة خرجت من مخزنه",
  sold: "🛒 بضاعة بيعت من مخزنه",
  returned: "↩️ بضاعة رجعت إلى مخزنه",
  toSupplier: "↩️ بضاعة رُدّت للمورد",
  opening: "🏬 بضاعة كانت في مخزنه",
};

export function goodsRowLabel(row: Pick<RepGoodsRow, "kind">): string {
  return LABELS[row.kind];
}

/** «راوتر × 3، كابل» */
export function goodsRowItems(row: Pick<RepGoodsRow, "lines">): string {
  return row.lines.map((l) => (l.quantity === 1 ? l.name : `${l.name} × ${l.quantity}`)).join("، ");
}
