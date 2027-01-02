// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { computeCashBalanceByCurrency } from "./cashStore";
import { deleteInvoice, syncInvoiceCash, updateInvoice } from "./invoiceEdit";
import { computeClientStoreBalance, computeSupplierStoreBalance, invoicePaymentStatus, invoiceRepCommission, invoiceTotal, type Invoice } from "./invoiceStore";
import { addToCart, cartPreview, cartTotals, checkoutCart, checkoutReturn, justRecorded, lastPrices, newCart, posPrice, returnableLines, setLineQuantity, type Cart, type PosData, type PosResult } from "./posCart";
import { buildRepDailyStatement, computeRepCashHeldByCurrency, computeRepCommissionOwedByCurrency, recordRepSettlement } from "./repStore";
import { planRepDeletion, repRowDelta } from "./repAccount";
import { deviceStock, returnSaleDevices, syncSaleDevices, undoReturnDevices } from "./saleDevices";
import { computeStoreSalesSummary, computeTotalReceivablesByCurrency } from "./storeReports";
import { computeStock, mainWarehouseStock, warehouseStock, type StoreItem } from "./storeStore";
import { addTransfer, closedWithGoods, closeWarehouse, removeTransfer, reopenWarehouse, saveWarehouse } from "./warehouseStore";

const DAY = "2026-12-26";
// every record a moment after the one before it, as in life
beforeEach(() => {
  let now = Date.now();
  vi.spyOn(Date.prototype, "toISOString").mockImplementation(function (this: Date) {
    return `${new Intl.DateTimeFormat("sv-SE", { timeZone: "UTC", dateStyle: "short", timeStyle: "medium" }).format(new Date((now += 1000))).replace(" ", "T")}.000Z`;
  });
});
afterEach(() => vi.restoreAllMocks());
const item = (id: string, name: string, more: Partial<StoreItem> = {}): StoreItem => ({ id, name, createdAt: "", updatedAt: "", ...more }) as StoreItem;

/** A main warehouse with 10 cables (bought at 800) and 3 V4 devices (KIT and SN typed), and one rep with a warehouse. */
function shop(rep: { percent?: number; mode?: "percent" | "amount"; value?: number } = {}): PosData & { wh: string } {
  const reps = { r1: { id: "r1", name: "مندوب", commissionPercent: rep.percent ?? 20, createdAt: "", updatedAt: "" } } as unknown as PosData["reps"];
  const made = saveWarehouse({}, { name: "مخزن المندوب", repId: "r1", commissionMode: rep.mode, commissionValue: rep.value, commissionCurrency: "MRU" }, reps);
  if (!made.ok) throw new Error(made.message);
  let data: PosData = {
    items: {
      cable: item("cable", "كابل", { defaultSalePrice: 1000, defaultSaleCurrencyCode: "MRU", defaultPurchasePrice: 800, defaultPurchaseCurrencyCode: "MRU" }),
      v4: item("v4", "V4", { isStarlinkDevice: true, defaultSalePrice: 20000, defaultSaleCurrencyCode: "MRU" }),
      usd: item("usd", "راوتر", { defaultSalePrice: 50, defaultSaleCurrencyCode: "USD" }),
    },
    invoices: [], transactions: [], transfers: [], cash: [], warehouses: made.book, reps, accounts: [], rates: { MRU: 40, SIFA: 600 },
  };
  data = after(data, checkoutCart({ ...newCart("purchase"), currencyCode: "MRU", lines: [
    { itemId: "cable", quantity: 10, unitPrice: 800 },
    { itemId: "v4", quantity: 3, unitPrice: 15000, units: [{ id: "p1", kit: "KIT0001", serial: "SN0001" }, { id: "p2", kit: "KIT0002" }, { id: "p3", kit: "KIT0003" }] },
  ] }, data, DAY));
  return { ...data, wh: made.warehouse.id };
}
function after<T extends PosData>(data: T, r: PosResult): T {
  if (!r.ok) throw new Error(r.message);
  return { ...data, invoices: r.invoices, transactions: r.transactions, cash: r.cash };
}
const sale = (lines: Cart["lines"], more: Partial<Cart> = {}): Cart => ({ ...newCart("sale"), currencyCode: "MRU", lines, ...more });
const cables = (n: number, more: Partial<Cart> = {}) => sale([{ itemId: "cable", quantity: n, unitPrice: 1000 }], more);
const cashOf = (d: PosData) => computeCashBalanceByCurrency(d.cash).MRU ?? 0;
const msg = (r: { ok: boolean; message?: string }) => (r.ok ? "" : r.message);
function moveCables(d: ReturnType<typeof shop>, quantity = 5) {
  const t = addTransfer({ ...d, book: d.warehouses }, { from: "main", to: d.wh, date: DAY, lines: [{ itemId: "cable", quantity }] });
  if (!t.ok) throw new Error(t.message);
  return { ...d, transfers: t.transfers };
}
const itemByWarehouse = (d: PosData, itemId: string) => warehouseStock(d.transactions, d.transfers)[itemId] ?? {};
const repBalance = (d: PosData, settlements: Parameters<typeof buildRepDailyStatement>[3] = []) =>
  buildRepDailyStatement("r1", [], d.invoices, settlements).flatMap((day) => day.rows).reduce((s, row) => s + (repRowDelta(row).MRU ?? 0), 0);

describe("🛒 a cash sale", () => {
  it("tile + pay: stock out, cash in, nobody owes", () => {
    const d = shop();
    expect(cashOf(d)).toBe(-53000);
    const cart = addToCart(newCart("sale"), d.items.cable!, posPrice(d.items.cable!, lastPrices(d.transactions, d.invoices), "sale"), 10, "MRU");
    if (!cart.ok) throw new Error(cart.message);
    expect(cartTotals(cart.cart)).toMatchObject({ total: 1000, paid: 1000, remaining: 0 });
    const next = after(d, checkoutCart(cart.cart, d, DAY));
    expect(computeStock(next.transactions, "cable")).toBe(9);
    expect(cashOf(next)).toBe(-52000);
    expect(next.invoices.at(-1)).toMatchObject({ id: cart.cart.id, paidAmount: 1000 });
    expect(next.invoices.at(-1)!.lines[0]!.unitCost).toBe(800);
  });
  it("🛡️ saved twice: the second finds the first", () => {
    const d = shop();
    const cart = cables(1);
    const next = after(d, checkoutCart(cart, d, DAY));
    const again = checkoutCart(cart, next, DAY);
    expect(again).toMatchObject({ ok: false, duplicate: { id: cart.id } });
    expect(justRecorded(cables(1), next.invoices)?.id).toBe(cart.id);
    expect(justRecorded(cables(2), next.invoices)).toBeUndefined();
  });
  it("🛡️ never below zero, never two currencies, never without a price", () => {
    const d = shop();
    expect(msg(checkoutCart(cables(11), d, DAY))).toContain("أكبر من المخزون");
    const one = addToCart(newCart("sale"), d.items.cable!, { price: 1000, currency: "MRU" }, 10, "MRU");
    expect(one.ok && msg(addToCart(one.cart, d.items.usd!, { price: 50, currency: "USD" }, 5, "MRU"))).toContain("عملة أخرى");
    expect(one.ok && setLineQuantity(one.cart, d.items.cable!, 11, 10).ok).toBe(false);
    expect(msg(checkoutCart(sale([{ itemId: "cable", quantity: 1, unitPrice: 0 }]), d, DAY))).toContain("سعر");
    expect(msg(checkoutCart(cables(1, { discount: 2000 }), d, DAY))).toContain("الخصم");
  });
});

describe("👤 debt and part payment", () => {
  it("needs the customer, then only the rest is on them", () => {
    const d = shop();
    expect(msg(checkoutCart(cables(2, { paidAmount: 500 }), d, DAY))).toContain("اختر الزبون");
    const next = after(d, checkoutCart(cables(2, { paidAmount: 500, clientId: "c1", discount: 100 }), d, DAY));
    expect(computeClientStoreBalance(next.invoices, "c1").MRU).toBe(1400);
    expect(cashOf(next)).toBe(-52500);
  });
  it("a purchase on credit is what we owe the supplier", () => {
    const d = shop();
    const next = after(d, checkoutCart({ ...newCart("purchase"), currencyCode: "USD", lines: [{ itemId: "usd", quantity: 4, unitPrice: 30 }], supplierId: "s1", paidAmount: 20 }, d, DAY));
    expect(computeSupplierStoreBalance(next.invoices, "s1")).toEqual({ USD: 100 });
    expect(computeCashBalanceByCurrency(next.cash)).toMatchObject({ MRU: -53000, USD: -20 });
  });
});

describe("🤝 the rep: commission of the profit, money with them", () => {
  it("800 → 1,000 at 20% = 40; the cash waits with the rep, not in الكاش", () => {
    const d = moveCables(shop());
    const cart = cables(1, { warehouseId: d.wh });
    expect(cartPreview(cart, d)).toMatchObject({ commission: 40, profit: 160 });
    const next = after(d, checkoutCart(cart, d, DAY));
    expect(invoiceRepCommission(next.invoices.at(-1)!)).toBe(40);
    expect(cashOf(next)).toBe(cashOf(d));
    expect(computeRepCashHeldByCurrency("r1", next.invoices, []).MRU).toBe(1000);
    expect(computeRepCommissionOwedByCurrency("r1", next.invoices, []).MRU).toBe(40);
    expect(repBalance(next)).toBe(-960);
    const handed = recordRepSettlement([], { representativeId: "r1", kind: "cashHandover", amount: 960, currencyCode: "MRU", date: DAY } as Parameters<typeof recordRepSettlement>[1]);
    if (!handed.ok) throw new Error(handed.message);
    expect(repBalance(next, handed.settlements)).toBe(0);
  });
  it("«استلمتها أنا»: in الكاش, only the commission is theirs", () => {
    const d = moveCables(shop());
    const next = after(d, checkoutCart(cables(1, { warehouseId: d.wh, paidTo: "owner" }), d, DAY));
    expect(cashOf(next)).toBe(cashOf(d) + 1000);
    expect(repBalance(next)).toBe(40);
  });
  it("typed on the sale: another percent, a sum; a loss gives nothing; the warehouse's own sum", () => {
    const d = moveCables(shop());
    const at = (more: Partial<Cart>, price = 1000) => invoiceRepCommission(after(d, checkoutCart(sale([{ itemId: "cable", quantity: 1, unitPrice: price }], { warehouseId: d.wh, ...more }), d, DAY)).invoices.at(-1)!);
    expect(at({ commission: { mode: "percent", value: 50 } })).toBe(100);
    expect(at({ commission: { mode: "amount", value: 500 } })).toBe(500);
    expect(at({}, 700)).toBe(0);
    expect(at({ repId: "" })).toBeUndefined();
    const fixed = moveCables(shop({ mode: "amount", value: 75 }));
    expect(cartPreview(cables(3, { warehouseId: fixed.wh }), fixed).commission).toBe(75);
  });
  it("the item's fixed price for the rep stays: sale − his price", () => {
    const d = moveCables(shop());
    d.items.cable = { ...d.items.cable!, repPrices: { r1: { price: 900, currencyCode: "MRU", updatedAt: "" } } };
    const next = after(d, checkoutCart(cables(2, { warehouseId: d.wh }), d, DAY));
    expect(invoiceRepCommission(next.invoices.at(-1)!)).toBe(200);
  });
  it("an older version of the app reads the same commission (percent of the sale)", () => {
    const d = moveCables(shop());
    const inv = after(d, checkoutCart(cables(2, { warehouseId: d.wh, discount: 100 }), d, DAY)).invoices.at(-1)!;
    const { repShare: _rule, ...old } = inv;
    expect(invoiceRepCommission(old as Invoice)).toBeCloseTo(invoiceRepCommission(inv)!, 6);
  });
  it("no known cost: the percent can't be guessed, a typed sum can", () => {
    const d = moveCables(shop());
    d.rates = {};
    const cart = sale([{ itemId: "cable", quantity: 1, unitPrice: 25 }], { currencyCode: "USD", warehouseId: d.wh });
    expect(msg(checkoutCart(cart, d, DAY))).toContain("اكتب «سعر الشراء»");
    expect(checkoutCart({ ...cart, commission: { mode: "amount", value: 2 } }, d, DAY).ok).toBe(true);
  });
  it("editing the sale works the commission out again from its locked cost", () => {
    const d = moveCables(shop());
    const next = after(d, checkoutCart(cables(1, { warehouseId: d.wh }), d, DAY));
    const id = next.invoices.at(-1)!.id;
    const r = updateInvoice(next.invoices, next.transactions, next.cash, id, { date: DAY, lines: [{ quantity: 2, unitPrice: 1100 }], discount: 0, paidAmount: 2200 }, next.transfers);
    if (!r.ok) throw new Error(r.message);
    expect(invoiceRepCommission(r.invoice!)).toBe(120);
    expect(r.invoice).toMatchObject({ warehouseId: d.wh, paidTo: "rep" });
    expect(r.cash).toHaveLength(next.cash.length);
  });
});

describe("🏬 warehouses", () => {
  it("each sells only what it holds; a transfer changes no total", () => {
    const d = moveCables(shop());
    expect(itemByWarehouse(d, "cable")).toEqual({ main: 5, [d.wh]: 5 });
    expect(computeStock(d.transactions, "cable")).toBe(10);
    expect(checkoutCart(cables(6), d, DAY).ok).toBe(false);
    expect(checkoutCart(cables(6, { warehouseId: d.wh }), d, DAY).ok).toBe(false);
    expect(closeWarehouse(d.warehouses, d.wh, d.transactions, d.transfers).ok).toBe(false);
  });
  it("a transfer whose goods were sold is not taken back; the purchase of moved goods is not deleted", () => {
    const d = moveCables(shop());
    const ctx = { ...d, book: d.warehouses };
    const sold = after(d, checkoutCart(cables(1, { warehouseId: d.wh }), d, DAY));
    expect(removeTransfer({ ...ctx, ...sold, book: d.warehouses }, d.transfers[0]!.id).ok).toBe(false);
    expect(removeTransfer(ctx, d.transfers[0]!.id)).toEqual({ ok: true, transfers: [] });
    expect(deleteInvoice(d.invoices, d.transactions, d.cash, d.invoices[0]!.id, d.transfers).ok).toBe(false);
  });
  it("📡 devices move by their numbers and are sold only where they are", () => {
    const d = shop();
    const ctx = { ...d, book: d.warehouses };
    expect(msg(addTransfer(ctx, { from: "main", to: d.wh, date: DAY, lines: [{ itemId: "v4", quantity: 1 }] }))).toContain("بأرقامها");
    const t = addTransfer(ctx, { from: "main", to: d.wh, date: DAY, lines: [{ itemId: "v4", quantity: 1, units: [{ kit: "KIT0001", serial: "SN0001" }] }] });
    if (!t.ok) throw new Error(t.message);
    const moved = { ...d, transfers: t.transfers };
    expect(deviceStock(moved.invoices, moved.transfers).find((x) => x.unit.kit === "KIT0001")!.warehouseId).toBe(d.wh);
    const one = (unit: object, more: Partial<Cart> = {}) => sale([{ itemId: "v4", quantity: 1, unitPrice: 20000, units: [{ id: "s1", ...unit }] }], more);
    expect(msg(checkoutCart(one({ kit: "kit0001" }), moved, DAY))).toContain("مخزن المندوب");
    expect(msg(checkoutCart(one({ kit: "KIT0002", serial: "SN0001" }), moved, DAY))).toContain("جهازين مختلفين");
    const next = after(moved, checkoutCart(one({ serial: "SN0001" }, { warehouseId: d.wh }), moved, DAY));
    expect(next.invoices.at(-1)!.lines[0]!.units![0]).toMatchObject({ kit: "KIT0001", serial: "SN0001" });
    expect(deviceStock(next.invoices, next.transfers).map((x) => x.unit.kit)).toEqual(["KIT0002", "KIT0003"]);
  });
});

describe("↩️ returns", () => {
  it("cash back: out of الكاش; no customer = all of it back", () => {
    const d = shop();
    const next = after(d, checkoutCart(cables(3), d, DAY));
    const id = next.invoices.at(-1)!.id;
    expect(checkoutReturn(id, { date: DAY, lines: [{ index: 0, quantity: 1 }] }, next).ok).toBe(false);
    const back = after(next, checkoutReturn(id, { date: DAY, lines: [{ index: 0, quantity: 1 }], refund: 1000 }, next));
    expect(computeStock(back.transactions, "cable")).toBe(8);
    expect(cashOf(back)).toBe(cashOf(next) - 1000);
    expect(returnableLines(back.invoices.find((i) => i.id === id)!, back.invoices)[0]!.left).toBe(2);
    expect(checkoutReturn(id, { date: DAY, lines: [{ index: 0, quantity: 3 }], refund: 3000 }, back).ok).toBe(false);
    const gone = deleteInvoice(back.invoices, back.transactions, back.cash, back.invoices.at(-1)!.id, back.transfers);
    expect(gone.ok && cashOf({ ...back, cash: gone.cash })).toBe(cashOf(next));
  });
  it("off the account; part and part; the discount comes back in proportion and adds up", () => {
    const d = shop();
    const next = after(d, checkoutCart(cables(4, { clientId: "c1", paidAmount: 1000, discount: 100 }), d, DAY));
    expect(computeClientStoreBalance(next.invoices, "c1").MRU).toBe(2900);
    const id = next.invoices.at(-1)!.id;
    const one = after(next, checkoutReturn(id, { date: DAY, lines: [{ index: 0, quantity: 1 }], refund: 200 }, next));
    expect(invoiceTotal(one.invoices.at(-1)!)).toBe(975);
    expect(computeClientStoreBalance(one.invoices, "c1").MRU).toBe(2125);
    expect(computeTotalReceivablesByCurrency(one.invoices).MRU).toBe(2125);
    const rest = after(one, checkoutReturn(id, { date: DAY, lines: [{ index: 0, quantity: 3 }], refund: 800 }, one));
    expect(computeClientStoreBalance(rest.invoices, "c1").MRU ?? 0).toBe(0);
    expect(cashOf(rest)).toBe(cashOf(d));
    expect(computeStoreSalesSummary(rest.transactions, rest.invoices, rest.invoices.filter((i) => i.kind === "sale"), {}).salesByCurrency.MRU ?? 0).toBe(0);
  });
  it("🤝 the commission drops with it, the rep's cash too when they paid it back", () => {
    const d = moveCables(shop());
    const next = after(d, checkoutCart(cables(4, { warehouseId: d.wh }), d, DAY));
    const id = next.invoices.at(-1)!.id;
    const back = after(next, checkoutReturn(id, { date: DAY, lines: [{ index: 0, quantity: 1 }], refund: 1000, fromRep: true }, next));
    expect(cashOf(back)).toBe(cashOf(d));
    expect(computeRepCashHeldByCurrency("r1", back.invoices, []).MRU).toBe(3000);
    expect(computeRepCommissionOwedByCurrency("r1", back.invoices, []).MRU).toBe(120);
    expect(itemByWarehouse(back, "cable")[d.wh]).toBe(2);
    const all = after(back, checkoutReturn(id, { date: DAY, lines: [{ index: 0, quantity: 3 }], refund: 3000, fromRep: true }, back));
    expect(repBalance(all)).toBeCloseTo(0, 6);
  });
  it("a purchase return: goods out, the money back in", () => {
    const d = shop();
    const back = after(d, checkoutReturn(d.invoices[0]!.id, { date: DAY, lines: [{ index: 0, quantity: 2 }], refund: 1600 }, d));
    expect(computeStock(back.transactions, "cable")).toBe(8);
    expect(cashOf(back)).toBe(cashOf(d) + 1600);
  });
  it("📡 the device comes back to the stock and its card goes to the trash - and back when the return is undone", () => {
    const d = shop();
    const next = after(d, checkoutCart(sale([{ itemId: "v4", quantity: 1, unitPrice: 20000, units: [{ id: "s1", kit: "KIT0001" }] }], { clientId: "c1" }), d, DAY));
    const inv = next.invoices.at(-1)!;
    let n = 0;
    const made = syncSaleDevices([], { invoice: inv, itemName: () => "V4", isDeviceItem: () => true, now: DAY, newId: () => `a${++n}` } as Parameters<typeof syncSaleDevices>[1]);
    expect(made.accounts[0]).toMatchObject({ kitNumber: "KIT0001", serialNumber: "SN0001" });
    const back = after(next, checkoutReturn(inv.id, { date: DAY, lines: [{ index: 0, quantity: 1 }], refund: 20000 }, next));
    expect(deviceStock(back.invoices, []).map((x) => x.unit.kit).sort()).toEqual(["KIT0001", "KIT0002", "KIT0003"]);
    const trashed = returnSaleDevices(made.accounts, back.invoices.at(-1)!, DAY);
    expect(trashed.accounts[0]!.deletedAt).toBeTruthy();
    expect(undoReturnDevices(trashed.accounts, back.invoices.at(-1)!.id).accounts[0]!.deletedAt).toBeUndefined();
    const active = [{ ...made.accounts[0]!, pendingActivation: null } as StarlinkAccountSummary];
    expect(returnSaleDevices(active, back.invoices.at(-1)!, DAY).accounts[0]!.deletedAt).toBeUndefined();
    // sold again after it came back, then its first return can't be undone
    const again = after(back, checkoutCart(sale([{ itemId: "v4", quantity: 1, unitPrice: 20000, units: [{ id: "s2", kit: "KIT0001" }] }]), back, DAY));
    expect(deviceStock(again.invoices, []).map((x) => x.unit.kit)).not.toContain("KIT0001");
    expect(deleteInvoice(again.invoices, again.transactions, again.cash, back.invoices.at(-1)!.id, []).ok).toBe(false);
  });
});

describe("invoices from before the new store", () => {
  it("a rep's old invoice keeps its percent of the sale and its account", () => {
    const old = { id: "o1", kind: "sale", date: DAY, currencyCode: "MRU", lines: [{ itemId: "cable", quantity: 1, unitPrice: 1000 }], discount: 0, paidAmount: 1000, representativeId: "r1", representativeCommissionPercent: 5, createdAt: DAY } as Invoice;
    expect(invoiceRepCommission(old)).toBe(50);
    expect(computeRepCashHeldByCurrency("r1", [old], []).MRU).toBe(1000);
    expect(repBalance({ invoices: [old] } as unknown as PosData)).toBe(-950);
  });
});

describe("🔎 what the review of Dec 26 2026 found", () => {
  const V4 = (id: string, kit: string) => [{ itemId: "v4", quantity: 1, unitPrice: 20000, units: [{ id, kit }] }];
  const moveV4 = (d: ReturnType<typeof shop>, kit: string, serial?: string) => {
    const t = addTransfer({ ...d, book: d.warehouses }, { from: "main", to: d.wh, date: DAY, lines: [{ itemId: "v4", quantity: 1, units: [{ kit, ...(serial ? { serial } : {}) }] }] });
    if (!t.ok) throw new Error(t.message);
    return { ...d, transfers: t.transfers };
  };
  const kitsIn = (d: PosData, wh = "main") => deviceStock(d.invoices, d.transfers).filter((x) => x.warehouseId === wh).map((x) => x.unit.kit).sort();
  const sellTo = <T extends PosData>(d: T, cart: Cart): T => after(d, checkoutCart(cart, d, DAY));
  const back = (d: PosData, id: string, input: Partial<Parameters<typeof checkoutReturn>[1]> = {}) => checkoutReturn(id, { date: DAY, lines: [{ index: 0, quantity: 1 }], ...input }, d);

  it("deleting a rep keeps the store's money: what he held becomes the invoice's own cash, his warehouse ours", () => {
    let d = moveCables(shop());
    const before = cashOf(d);
    d = sellTo(d, cables(1, { warehouseId: d.wh }));
    expect(cashOf(d)).toBe(before);
    const plan = planRepDeletion("r1", { settlements: [], ledgerStore: {}, invoices: d.invoices, accounts: [], warehouses: d.warehouses });
    let cash = d.cash;
    for (const id of plan.cashInvoiceIds) cash = syncInvoiceCash(cash, plan.invoices.find((i) => i.id === id), id);
    expect(plan.storeCash).toEqual({ MRU: 1000 });
    expect(cashOf({ ...d, cash })).toBe(before + 1000);
    // the same again after an edit: nothing is added twice
    const sold = plan.invoices.at(-1)!;
    const edited = updateInvoice(plan.invoices, d.transactions, cash, sold.id, { date: DAY, lines: [{ quantity: 1, unitPrice: 1000 }], discount: 0, paidAmount: 1000, note: "x" }, d.transfers);
    expect(edited.ok && cashOf({ ...d, cash: edited.cash })).toBe(before + 1000);
    // and the warehouse sells again, without him
    const next = { ...d, invoices: plan.invoices, cash, warehouses: plan.warehouses, reps: {} };
    expect(sellTo(next, cables(1, { warehouseId: d.wh })).invoices.at(-1)!.representativeId).toBeUndefined();
  });

  it("goods that come back to a closed warehouse are seen, and it opens again", () => {
    let d = moveCables(shop(), 1);
    d = sellTo(d, cables(1, { warehouseId: d.wh }));
    const closed = closeWarehouse(d.warehouses, d.wh, d.transactions, d.transfers);
    if (!closed.ok) throw new Error(closed.message);
    d = after({ ...d, warehouses: closed.book }, back({ ...d, warehouses: closed.book }, d.invoices.at(-1)!.id, { refund: 1000 }));
    expect(closedWithGoods(d.warehouses, warehouseStock(d.transactions, d.transfers)).map((w) => w.id)).toEqual([d.wh]);
    const book = reopenWarehouse(d.warehouses, d.wh);
    expect(addTransfer({ ...d, book }, { from: d.wh, to: "main", date: DAY, lines: [{ itemId: "cable", quantity: 1 }] }).ok).toBe(true);
  });

  it("his fixed price stands over the warehouse's sum - and a sum typed on the sale over both", () => {
    const d = moveCables(shop({ mode: "amount", value: 100 }));
    const line = [{ itemId: "cable", quantity: 3, unitPrice: 1000, repPrice: 900 }];
    const sold = sellTo(d, sale(line, { warehouseId: d.wh }));
    expect(invoiceRepCommission(sold.invoices.at(-1)!)).toBe(300);
    expect(invoiceRepCommission(after(sold, back(sold, sold.invoices.at(-1)!.id, { refund: 1000 })).invoices.at(-1)!)).toBe(-100);
    expect(invoiceRepCommission(sellTo(d, sale(line, { warehouseId: d.wh, commission: { mode: "amount", value: 50 } })).invoices.at(-1)!)).toBe(50);
  });

  it("a device: customer's return then back to the supplier; moved, sold, bought again; never returned once sold", () => {
    let d = shop();
    const buy = d.invoices[0]!.id;
    d = sellTo(d, sale(V4("s1", "KIT0001")));
    expect(msg(checkoutReturn(buy, { date: DAY, lines: [{ index: 1, quantity: 1, unitIds: ["p1"] }], refund: 15000 }, d))).toContain("بيع أو نُقل");
    d = after(d, back(d, d.invoices.at(-1)!.id, { refund: 20000 }));
    expect(kitsIn(d)).toEqual(["KIT0001", "KIT0002", "KIT0003"]);
    d = after(d, checkoutReturn(buy, { date: DAY, lines: [{ index: 1, quantity: 1, unitIds: ["p1"] }], refund: 15000 }, d));
    expect(kitsIn(d)).toEqual(["KIT0002", "KIT0003"]);

    let m = moveV4({ ...shop() }, "KIT0002");
    m = { ...sellTo(m, sale(V4("s2", "KIT0002"), { warehouseId: m.wh })) };
    m = { ...after(m, checkoutCart({ ...newCart("purchase"), currencyCode: "MRU", lines: [{ itemId: "v4", quantity: 1, unitPrice: 9000, units: [{ id: "p9", kit: "KIT0002" }] }] }, m, DAY)) };
    expect(kitsIn(m)).toContain("KIT0002");
    expect(kitsIn(m, m.wh)).toEqual([]);
  });

  it("a purchase whose device was moved is not deleted, though others of its kind are still there", () => {
    let d = shop();
    d = { ...after(d, checkoutCart({ ...newCart("purchase"), currencyCode: "MRU", lines: [{ itemId: "v4", quantity: 1, unitPrice: 9000, units: [{ id: "p9", kit: "KIT0009" }] }] }, d, DAY)) };
    const buy = d.invoices.at(-1)!.id;
    d = moveV4(d, "KIT0009");
    expect(msg(deleteInvoice(d.invoices, d.transactions, d.cash, buy, d.transfers))).toContain("KIT0009");
  });

  it("editing asks what the cart asks: somebody for a debt, a known cost for a percent", () => {
    const d = sellTo(shop(), cables(1));
    const id = d.invoices.at(-1)!.id;
    const edit = (dd: PosData, i: string, quantity: number, more = {}) => updateInvoice(dd.invoices, dd.transactions, dd.cash, i, { date: DAY, lines: [{ quantity, unitPrice: 1000 }], discount: 0, paidAmount: 1000, ...more }, dd.transfers);
    expect(msg(edit(d, id, 2))).toContain("اختر الزبون");
    expect(edit(d, id, 2, { clientId: "c1" }).ok).toBe(true);
    const u = { ...shop(), rates: {} };
    const free = { ...u, transactions: u.transactions.map((t) => ({ ...t, currencyCode: "EUR" })) };
    const s = sellTo(free, cables(1, { repId: "r1", commission: { mode: "amount", value: 30 } }));
    expect(msg(edit(s, s.invoices.at(-1)!.id, 1, { repShare: { mode: "profit", percent: 20 } }))).toContain("غير معروفة");
  });

  it("rounding leaves neither a debt nor a commission behind", () => {
    const d = shop();
    const odd = sellTo(d, sale([{ itemId: "cable", quantity: 1.2, unitPrice: 3.37 }]));
    expect(invoicePaymentStatus(odd.invoices.at(-1)!)).toBe("paid");
    let t = sellTo(d, cables(3, { repId: "r1", commission: { mode: "amount", value: 100 } }));
    const id = t.invoices.at(-1)!.id;
    for (let i = 0; i < 3; i++) t = after(t, back(t, id, { refund: 1000 }));
    expect(t.invoices.reduce((n, i) => n + (invoiceRepCommission(i) ?? 0), 0)).toBeCloseTo(0, 6);
  });

  it("the customers' link counts the main warehouse only", () => {
    const d = moveCables(shop(), 10);
    expect(mainWarehouseStock(d.items, d.transactions, d.transfers).cable).toBe(0);
  });
});
