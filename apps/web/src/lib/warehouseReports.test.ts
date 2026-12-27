import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeCashBalanceByCurrency, recordCashEntry } from "./cashStore";
import { computeClientStoreBalance, invoiceRepCommission } from "./invoiceStore";
import type { PartyAdjustment } from "./partyBalanceStore";
import { addToCart, checkoutCart, checkoutReturn, keepCartPrices, keepsPrice, lastPrices, newCart, posPrice, type Cart, type CartLine, type PosData, type PosResult } from "./posCart";
import { costBook } from "./storeCost";
import { warehouseStock, type StoreItem } from "./storeStore";
import { inStorePeriod, invoiceDues, managementPanel, reportedWarehouses, warehouseDebts, warehouseHoldings, warehouseResult, warehouseView } from "./warehouseReports";
import { addTransfer, removeTransfer, saveWarehouse } from "./warehouseStore";

/** 🏬 Order 002: three warehouses that share the item list and nothing else. */

const DAY = "2026-12-27";
beforeEach(() => {
  let now = Date.parse(`${DAY}T08:00:00.000Z`);
  const real = Date.prototype.toISOString;
  vi.spyOn(Date.prototype, "toISOString").mockImplementation(function (this: Date) {
    return real.call(new Date((now += 1000)));
  });
});
afterEach(() => vi.restoreAllMocks());

const item = (id: string, name: string, more: Partial<StoreItem> = {}): StoreItem => ({ id, name, unit: "قطعة", createdAt: "", updatedAt: "", ...more });

function shop() {
  const reps = { r1: { id: "r1", name: "مندوب 1", commissionPercent: 20 }, r2: { id: "r2", name: "مندوب 2", commissionPercent: 10 } } as unknown as PosData["reps"];
  const a = saveWarehouse({}, { name: "مخزن 1", repId: "r1" }, reps);
  if (!a.ok) throw new Error(a.message);
  const b = saveWarehouse(a.book, { name: "مخزن 2", repId: "r2", commissionMode: "percent", commissionValue: 50, money: "owner" }, reps);
  if (!b.ok) throw new Error(b.message);
  const data: PosData = {
    items: { cable: item("cable", "كابل", { defaultSalePrice: 1000, defaultSaleCurrencyCode: "MRU" }), box: item("box", "صندوق") },
    invoices: [], transactions: [], transfers: [], cash: [], warehouses: b.book, reps, accounts: [], rates: { MRU: 40 },
  };
  return { data, a: a.warehouse.id, b: b.warehouse.id };
}
const step = (d: PosData, r: PosResult): PosData => {
  if (!r.ok) throw new Error(r.message);
  return { ...d, invoices: r.invoices, transactions: r.transactions, cash: r.cash };
};
/** As the save does it: the operation, then the prices to keep. */
const go = (d: PosData, cart: Cart): PosData => ({ ...step(d, checkoutCart(cart, d, DAY)), items: keepCartPrices(cart, d.items, lastPrices(d.transactions, d.invoices)) });
const buy = (d: PosData, w: string, quantity: number, unitPrice: number, more: Partial<Cart> = {}, line: Partial<CartLine> = {}) =>
  go(d, { ...newCart("purchase", w), currencyCode: "MRU", lines: [{ itemId: "cable", quantity, unitPrice, ...line }], ...more });
const sell = (d: PosData, w: string, quantity: number, unitPrice: number, more: Partial<Cart> = {}, line: Partial<CartLine> = {}) =>
  go(d, { ...newCart("sale", w), currencyCode: "MRU", lines: [{ itemId: "cable", quantity, unitPrice, ...line }], ...more });
const figures = (d: PosData, w: string) => warehouseResult(d, w, "all", DAY).byCurrency.MRU;
const holds = (d: PosData, w: string, adjustments: PartyAdjustment[] = []) => warehouseHoldings(d, w, warehouseStock(d.transactions, d.transfers), invoiceDues(d.invoices, adjustments));
const move = (d: PosData, from: string, to: string, quantity: number): PosData => {
  const r = addTransfer({ ...d, book: d.warehouses }, { from, to, date: DAY, lines: [{ itemId: "cable", quantity }] });
  if (!r.ok) throw new Error(r.message);
  return { ...d, transfers: r.transfers };
};

describe("🏬 the warehouses are independent", () => {
  it("each has its own goods, cost, sales, purchases, commission, money and profit", () => {
    const { data, a, b } = shop();
    let d = buy(data, "main", 10, 800);
    d = buy(d, a, 5, 900);
    d = buy(d, b, 5, 500);
    d = sell(d, "main", 2, 1000);
    d = sell(d, a, 2, 1000);
    d = sell(d, b, 2, 1000);
    // the same sale, three different costs: each warehouse knows only what IT bought
    expect(figures(d, "main")).toEqual({ sales: 2000, purchases: 8000, cost: 1600, commission: 0, expenses: 0, profit: 400 });
    expect(figures(d, a)).toEqual({ sales: 2000, purchases: 4500, cost: 1800, commission: 40, expenses: 0, profit: 160 });
    expect(figures(d, b)).toEqual({ sales: 2000, purchases: 2500, cost: 1000, commission: 500, expenses: 0, profit: 500 });
    // a: its rep holds the money of its sales; b: linked to الكاش
    expect(holds(d, "main")).toMatchObject({ pieces: 8, goods: { MRU: 6400 }, cash: { MRU: -6000 }, withRep: {} });
    expect(holds(d, a)).toMatchObject({ pieces: 3, goods: { MRU: 2700 }, cash: { MRU: -4500 }, withRep: { MRU: 2000 } });
    expect(holds(d, b)).toMatchObject({ pieces: 3, goods: { MRU: 1500 }, cash: { MRU: -500 }, withRep: {} });
    expect(["main", a, b].reduce((s, w) => s + holds(d, w).cash.MRU!, 0)).toBe(computeCashBalanceByCurrency(d.cash).MRU);
  });

  it("whatever happens in one leaves the books of the others exactly as they were", () => {
    const { data, a, b } = shop();
    let d = sell(buy(buy(data, "main", 10, 800), b, 5, 500), "main", 1, 1000);
    const before = [figures(d, "main"), holds(d, "main"), figures(d, b), holds(d, b), posPrice(d.items.cable!, lastPrices(d.transactions, d.invoices), "sale", false, b)];
    d = buy(d, a, 5, 900);
    d = sell(d, a, 2, 1500, { clientId: "c1", paidAmount: 0 }, { keepPrice: true, cost: 950, keepCost: true });
    const sold = d.invoices.at(-1)!;
    d = step(d, checkoutReturn(sold.id, { lines: [{ index: 0, quantity: 1 }], date: DAY }, d));
    const spent = recordCashEntry(d.cash, { kind: "out", amount: 70, currencyCode: "MRU", date: DAY, warehouseId: a });
    d = { ...d, cash: spent.ok ? spent.entries : [] };
    expect([figures(d, "main"), holds(d, "main"), figures(d, b), holds(d, b), posPrice(d.items.cable!, lastPrices(d.transactions, d.invoices), "sale", false, b)]).toEqual(before);
    expect(figures(d, a)).toEqual({ sales: 1500, purchases: 4500, cost: 950, commission: 110, expenses: 70, profit: 370 });
    const view = warehouseView(d, a);
    expect([view.invoices.length, view.transactions.length, view.cash.length]).toEqual([3, 3, 2]);
  });

  it("a warehouse sells only its own goods, and its price is its own", () => {
    const { data, a, b } = shop();
    let d = buy(buy(data, "main", 10, 800), a, 3, 900);
    expect(checkoutCart({ ...newCart("sale", b), currencyCode: "MRU", lines: [{ itemId: "cable", quantity: 1, unitPrice: 1000 }] }, d, DAY).ok).toBe(false);
    d = sell(d, a, 1, 1300, {}, { keepPrice: true });
    const price = (w: string) => posPrice(d.items.cable!, lastPrices(d.transactions, d.invoices), "sale", false, w).price;
    expect([price(a), price("main"), price(b)]).toEqual([1300, 1000, 1000]);
  });
});

describe("🔁 a transfer", () => {
  it("is its own record: no sale, no purchase, no money, no profit - and the goods take their cost with them", () => {
    const { data, a } = shop();
    let d = buy(data, "main", 10, 800);
    const main = figures(d, "main");
    d = move(d, "main", a, 4);
    expect(d.transfers[0]!.lines[0]).toMatchObject({ quantity: 4, unitCost: 800, costCurrency: "MRU" });
    expect(figures(d, "main")).toEqual(main);
    expect(figures(d, a)).toBeUndefined();
    expect([holds(d, "main").goods.MRU, holds(d, a).goods.MRU, d.cash.length, d.invoices.length]).toEqual([4800, 3200, 1, 1]);
    // bought dearer in the main one afterwards: the goods already moved keep what they cost
    d = buy(d, "main", 10, 1200);
    d = sell(d, a, 1, 1000);
    expect(d.invoices.at(-1)!.lines[0]!.unitCost).toBe(800);
    expect(invoiceRepCommission(d.invoices.at(-1)!)).toBe(40);
    const undo = removeTransfer({ ...d, book: d.warehouses }, d.transfers[0]!.id);
    expect(undo.ok).toBe(false); // one of them was sold there
  });
  it("mixes with what the warehouse bought itself, by weight", () => {
    const { data, a } = shop();
    const d = buy(move(buy(data, "main", 10, 800), "main", a, 4), a, 4, 1000);
    expect(costBook(d).cost("cable", a, "MRU")).toBe(900);
    expect(costBook(d).cost("cable", "main", "MRU")).toBe(800);
  });
});

describe("✏️ prices changed inside the cart", () => {
  const recorded = (d: PosData, kind: "sale" | "purchase", id = "cable", w = "main") => posPrice(d.items[id]!, lastPrices(d.transactions, d.invoices), kind, false, w);
  it("«لهذه العملية فقط»: the sale takes it, the next one does not", () => {
    const { data } = shop();
    let d = buy(data, "main", 10, 800);
    d = sell(d, "main", 1, 1250);
    expect(d.invoices.at(-1)!.lines[0]).toMatchObject({ unitPrice: 1250, priceOnce: true });
    expect(recorded(d, "sale").price).toBe(1000);
  });
  it("«للمبيعات القادمة»: the next sale starts from it, the old invoices keep theirs", () => {
    const { data } = shop();
    let d = sell(buy(data, "main", 10, 800), "main", 1, 1000);
    d = sell(d, "main", 1, 1250, {}, { keepPrice: true });
    expect(d.items.cable!.defaultSalePrice).toBe(1250);
    expect(d.invoices.map((i) => i.lines[0]!.unitPrice)).toEqual([800, 1000, 1250]);
    expect(d.invoices.at(-1)!.lines[0]!.priceOnce).toBeUndefined();
  });
  it("an item with no price: asked for, kept by default - or for this once, and asked again", () => {
    const { data } = shop();
    const cart = addToCart(newCart("purchase"), data.items.box!, recorded(data, "purchase", "box"), 0, "MRU");
    if (!cart.ok) throw new Error(cart.message);
    expect(cart.cart.lines[0]!.unitPrice).toBe(0);
    expect(checkoutCart(cart.cart, data, DAY)).toMatchObject({ ok: false, message: "أدخل سعر «صندوق»" });
    const priced = { ...cart.cart, lines: [{ ...cart.cart.lines[0]!, quantity: 5, unitPrice: 300, salePrice: { price: 450, currencyCode: "MRU" } }] };
    expect(keepsPrice(priced.lines[0]!, data.items.box!, recorded(data, "purchase", "box"), priced)).toBe(true);
    const d = go(data, priced);
    // the purchase kept both: its own price and the sale price typed next to it
    expect(d.items.box).toMatchObject({ defaultPurchasePrice: 300, defaultSalePrice: 450, defaultSaleCurrencyCode: "MRU" });
    const once = go(data, { ...priced, lines: [{ ...priced.lines[0]!, salePrice: undefined, keepPrice: false }] });
    expect([recorded(once, "purchase", "box").from, recorded(once, "sale", "box").from]).toEqual(["none", "none"]);
  });
  it("the cost corrected in a sale: this sale's profit and commission; kept only when he says so, until goods come in", () => {
    const { data, a } = shop();
    let d = sell(buy(data, a, 10, 800), a, 1, 1000, {}, { cost: 900 });
    expect([d.invoices.at(-1)!.lines[0]!.unitCost, figures(d, a)!.commission]).toEqual([900, 20]);
    expect(costBook(d).cost("cable", a, "MRU")).toBe(800);
    d = sell(d, a, 1, 1000, {}, { cost: 850, keepCost: true });
    expect(costBook(d).cost("cable", a, "MRU")).toBe(850);
    expect(costBook(d).cost("cable", "main", "MRU")).toBe(800);
    expect(d.items.cable!.warehousePrices![a]!.purchase!.price).toBe(800); // the purchase's own, not touched by the correction
    d = buy(d, a, 10, 700);
    expect(costBook(d).cost("cable", a, "MRU")).toBe(750);
  });
  it("a cost nobody knows is asked for in the cart, and typing it lets the rep's percent work", () => {
    const { data, a } = shop();
    const d = { ...buy(data, a, 5, 20, { currencyCode: "USD" }), rates: {} };
    const cart: Cart = { ...newCart("sale", a), currencyCode: "MRU", lines: [{ itemId: "cable", quantity: 1, unitPrice: 1000 }] };
    expect(checkoutCart(cart, d, DAY)).toMatchObject({ ok: false, message: expect.stringContaining("سعر الشراء") });
    const r = checkoutCart({ ...cart, lines: [{ ...cart.lines[0]!, cost: 800 }] }, d, DAY);
    expect(r.ok && invoiceRepCommission(r.invoice)).toBe(40);
  });
  it("another currency than the item's price: used, never kept over it", () => {
    const { data } = shop();
    const d = sell(buy(data, "main", 5, 800), "main", 1, 30, { currencyCode: "USD" }, { keepPrice: true });
    expect(d.items.cable).toMatchObject({ defaultSalePrice: 1000, defaultSaleCurrencyCode: "MRU" });
    expect(d.invoices.at(-1)!.lines[0]!.priceOnce).toBe(true);
  });
});

describe("📒 a debt belongs to the warehouse that sold", () => {
  it("a payment clears the oldest first; the open debts of all of them are the customer's very balance", () => {
    const { data, a } = shop();
    let d = buy(buy(data, "main", 10, 800), a, 10, 800);
    d = sell(d, "main", 1, 1000, { clientId: "c1", paidAmount: 0 });
    d = sell(d, a, 2, 1000, { clientId: "c1", paidAmount: 500, date: "2026-12-28" });
    const paid = { id: "p", partyKind: "client", partyId: "c1", direction: "weOwe", amount: 1200, currencyCode: "MRU", date: "2026-12-29", createdAt: "x" } as PartyAdjustment;
    const debt = (adj: PartyAdjustment[]) => ["main", a].map((w) => warehouseDebts(d, w, "sale", invoiceDues(d.invoices, adj)).get("c1")?.MRU ?? 0);
    expect(debt([])).toEqual([1000, 1500]);
    expect(debt([paid])).toEqual([0, 1300]);
    expect(debt([paid])[1]).toBe(computeClientStoreBalance(d.invoices, "c1", [paid]).MRU);
    const old = { ...paid, id: "o", direction: "owesUs", amount: 400, date: "2026-01-01" } as PartyAdjustment;
    expect(invoiceDues(d.invoices, [old]).other.owedToUs).toEqual({ MRU: 400 });
    expect(debt([old, paid])).toEqual([200, 1500]);
  });
});

describe("📊 the management panel", () => {
  it("each currency alone; the total is the sum of the rows less what belongs to no warehouse", () => {
    const { data, a, b } = shop();
    let d = sell(buy(data, "main", 10, 800), "main", 1, 1000);
    d = sell(buy(d, a, 5, 900), a, 1, 1000);
    d = go(d, { ...newCart("purchase", b), currencyCode: "USD", lines: [{ itemId: "box", quantity: 2, unitPrice: 10 }] });
    const spent = recordCashEntry(d.cash, { kind: "out", amount: 50, currencyCode: "MRU", date: DAY });
    d = { ...d, cash: spent.ok ? spent.entries : [] };
    const { currencies } = managementPanel(d, "all", DAY);
    const mru = currencies.find((c) => c.code === "MRU")!;
    expect(mru.rows.map((r) => [r.warehouse.name, r.figures.profit])).toEqual([["المخزن الرئيسي", 200], ["مخزن 1", 80]]);
    expect(mru.general).toBe(50);
    expect(mru.total).toEqual({ sales: 2000, purchases: 12500, cost: 1700, commission: 20, expenses: 50, profit: 230 });
    expect(currencies.find((c) => c.code === "USD")).toMatchObject({ rows: [{ figures: { purchases: 20, profit: 0 } }], general: 0 });
    // a closed warehouse keeps its history in the panel
    const closed = { ...d, warehouses: { ...d.warehouses, [a]: { ...d.warehouses[a]!, archivedAt: "x" } } };
    expect(reportedWarehouses(closed).map((w) => w.id)).toEqual(["main", b, a]);
  });
  it("the periods", () => {
    expect(["today", "month", "lastMonth", "all"].map((p) => inStorePeriod("2026-12-31", p as never, "2027-01-02"))).toEqual([false, false, true, true]);
    expect(inStorePeriod("2027-01-01", "month", "2027-01-02")).toBe(true);
    expect(inStorePeriod("2026-11-30", "lastMonth", "2026-12-27")).toBe(true);
  });
});
