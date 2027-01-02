import { afterEach, describe, expect, it } from "vitest";
import { closeWorld, openWorld, type FakePhone, type World } from "../testkit/phones";
import { joinOffice, officeData, openOffice, repRecord, teamSync } from "../testkit/repTeam";
import type * as Cash from "./cashStore";
import type * as Invoices from "./invoiceStore";
import type * as Pos from "./posCart";
import type * as Goods from "./repGoods";
import type * as RepStore from "./repStoreAccount";
import type * as Reps from "./repStore";
import type * as Save from "./storeSave";
import type * as Stock from "./storeStore";
import type * as Warehouses from "./warehouseStore";

/** 🛒 His Dec 26 2026 condition «التأكد من توافق المخازن والحسابات مع المزامنة بين الأجهزة»: two whole phones of the team and
 * the real server - what one sells, moves or returns is the same on the other, and nothing is counted twice. */

afterEach(() => closeWorld());

const AT = "2026-12-24T08:00:00.000Z";
const item = (id: string, name: string, more = {}) => ({ id, name, unit: "قطعة", createdAt: AT, updatedAt: AT, ...more });

async function shop(w: World) {
  const data = {
    ...officeData([], [repRecord("A", "مندوب أ", { commissionPercent: 20 })]),
    starnet_store_items_v1: { cable: item("cable", "كابل"), v4: item("v4", "V4", { isStarlinkDevice: true }) },
  };
  const { main, code } = await openOffice(w, data);
  const second = await joinOffice(w, code, "المسؤول 2");
  await both(w, main, second);
  await cart(w, main, "purchase", [
    { itemId: "cable", quantity: 10, unitPrice: 800 },
    { itemId: "v4", quantity: 2, unitPrice: 15000, units: [{ id: "p1", kit: "KITT0001", serial: "SN0001" }, { id: "p2", kit: "KITT0002" }] },
  ]);
  const wh = await w.on(main, async (lib) => {
    const { saveWarehouse, saveWarehouses } = await lib<typeof Warehouses>("warehouseStore");
    const { loadRepresentativeStore } = await lib<typeof import("./repStore")>("repStore");
    const made = saveWarehouse({}, { name: "مخزن أ", repId: "A" }, loadRepresentativeStore());
    if (!made.ok) throw new Error(made.message);
    saveWarehouses(made.book);
    const { saveTransfer } = await lib<typeof Save>("storeSave");
    expect(saveTransfer({ from: "main", to: made.warehouse.id, date: "2026-12-24", lines: [{ itemId: "cable", quantity: 4 }, { itemId: "v4", quantity: 1, units: [{ kit: "KITT0001", serial: "SN0001" }] }] })).toBeNull();
    return made.warehouse.id;
  });
  await both(w, main, second);
  return { main, second, wh };
}

const both = async (w: World, a: FakePhone, b: FakePhone) => {
  for (let i = 0; i < 2; i++) {
    w.wait(10_000);
    await teamSync(w, a);
    await teamSync(w, b);
  }
};

const cart = (w: World, p: FakePhone, kind: "sale" | "purchase", lines: Pos.CartLine[], more: Partial<Pos.Cart> = {}) =>
  w.on(p, async (lib) => {
    const { newCart } = await lib<typeof Pos>("posCart");
    const { saveCart } = await lib<typeof Save>("storeSave");
    return saveCart({ ...newCart(kind), currencyCode: "MRU", lines, ...more });
  });

/** Everything the store shows on that phone. */
const books = (w: World, p: FakePhone) =>
  w.on(p, async (lib) => {
    const { loadPosData } = await lib<typeof Save>("storeSave");
    const { warehouseStock } = await lib<typeof Stock>("storeStore");
    const { computeCashBalanceByCurrency } = await lib<typeof Cash>("cashStore");
    const { invoiceRepCommission, repCollected } = await lib<typeof Invoices>("invoiceStore");
    const { goodsBook, repGoodsHeld } = await lib<typeof Goods>("repGoods");
    const { repStoreAccount } = await lib<typeof RepStore>("repStoreAccount");
    const { loadRepSettlements } = await lib<typeof Reps>("repStore");
    const data = loadPosData();
    return {
      onRep: repGoodsHeld("A", goodsBook(data)).value,
      store: repStoreAccount(data.reps.A!, { invoices: data.invoices, settlements: loadRepSettlements(), goods: goodsBook(data) }).balance,
      stock: warehouseStock(data.transactions, data.transfers),
      cash: computeCashBalanceByCurrency(data.cash),
      invoices: data.invoices.map((i) => i.id).sort(),
      movements: data.transactions.length,
      cashEntries: data.cash.length,
      held: data.invoices.reduce((s, i) => s + repCollected(i), 0),
      commission: data.invoices.reduce((s, i) => s + (invoiceRepCommission(i) ?? 0), 0),
      devices: data.accounts.filter((a) => a.storeInvoiceId).map((a) => `${a.kitNumber}:${a.deletedAt ? "trash" : "live"}`),
    };
  });

describe("🛒 the store on two phones of the team", () => {
  it("bought and moved here, sold there from the rep's warehouse, returned here - the same books on both", async () => {
    const w = await openWorld();
    const { main, second, wh } = await shop(w);
    expect(await books(w, second)).toMatchObject({ stock: { cable: { main: 6, [wh]: 4 }, v4: { main: 1, [wh]: 1 } }, onRep: { MRU: 4 * 800 + 15000 } });

    const sold = await cart(w, second, "sale", [{ itemId: "cable", quantity: 2, unitPrice: 1000 }, { itemId: "v4", quantity: 1, unitPrice: 20000, units: [{ id: "s1", serial: "SN0001" }] }], { warehouseId: wh, clientId: "SECRET-client" });
    expect(sold.ok).toBe(true);
    await both(w, main, second);
    const a = await books(w, main);
    expect(a).toEqual(await books(w, second));
    expect(a).toMatchObject({ stock: { cable: { main: 6, [wh]: 2 }, v4: { main: 1, [wh]: 0 } }, cash: { MRU: -38000 }, held: 22000, onRep: { MRU: 2 * 800 }, commission: 1080, devices: ["KITT0001:live"] });

    const back = await w.on(main, async (lib) => {
      const { saveReturn } = await lib<typeof Save>("storeSave");
      if (!sold.ok) throw new Error();
      return saveReturn(sold.invoice!.id, { date: "2026-12-24", lines: [{ index: 1, quantity: 1 }], refund: 20000, fromRep: true }, "ret-1");
    });
    expect(back.ok).toBe(true);
    await both(w, main, second);
    const b = await books(w, second);
    expect(b).toEqual(await books(w, main));
    expect(b).toMatchObject({ stock: { v4: { main: 1, [wh]: 1 } }, cash: { MRU: -38000 }, held: 2000, onRep: { MRU: 2 * 800 + 15000 }, commission: 80, devices: ["KITT0001:trash"] });
  });

  it("both sell at the same moment, before the sync: both sales are kept, and an oversell is seen as below zero - not hidden", async () => {
    const w = await openWorld();
    const { main, second } = await shop(w);
    expect((await cart(w, main, "sale", [{ itemId: "cable", quantity: 4, unitPrice: 1000 }])).ok).toBe(true);
    expect((await cart(w, second, "sale", [{ itemId: "cable", quantity: 4, unitPrice: 1000 }])).ok).toBe(true);
    await both(w, main, second);
    const a = await books(w, main);
    expect(a).toEqual(await books(w, second));
    expect(a.stock.cable!.main).toBe(-2);
    expect(a.cash.MRU).toBe(-38000 + 8000);
    // and from there nobody can sell more
    expect((await cart(w, main, "sale", [{ itemId: "cable", quantity: 1, unitPrice: 1000 }])).ok).toBe(false);
  });

  it("prices, costs, the warehouse's own account and its expenses are the same on the other phone (Order 002)", async () => {
    const w = await openWorld();
    const { main, second, wh } = await shop(w);
    // «هذه العملية فقط» in the main one; «للمبيعات القادمة» with a corrected cost in the rep's
    expect((await cart(w, main, "sale", [{ itemId: "cable", quantity: 1, unitPrice: 1500, keepPrice: false }])).ok).toBe(true);
    expect((await cart(w, main, "sale", [{ itemId: "cable", quantity: 1, unitPrice: 1200, keepPrice: true, cost: 900, keepCost: true }], { warehouseId: wh })).ok).toBe(true);
    await w.on(main, async (lib) => {
      const { loadWarehouses, saveWarehouse, saveWarehouses } = await lib<typeof Warehouses>("warehouseStore");
      const { loadRepresentativeStore } = await lib<typeof import("./repStore")>("repStore");
      const book = loadWarehouses();
      const made = saveWarehouse(book, { name: "مخزن أ", repId: "A", money: "owner" }, loadRepresentativeStore(), wh);
      if (!made.ok) throw new Error(made.message);
      saveWarehouses(made.book);
      const { saveWarehouseExpense } = await lib<typeof Save>("storeSave");
      expect(saveWarehouseExpense({ warehouseId: wh, amount: 50, currencyCode: "MRU", date: "2026-12-24", note: "نقل" })).toBeNull();
    });
    expect((await cart(w, main, "sale", [{ itemId: "cable", quantity: 1, unitPrice: 1200 }], { warehouseId: wh })).ok).toBe(true);
    await both(w, main, second);
    const read = (p: FakePhone) =>
      w.on(p, async (lib) => {
        const { loadPosData } = await lib<typeof Save>("storeSave");
        const { lastPrices, posPrice } = await lib<typeof Pos>("posCart");
        const { warehouseResult, managementPanel } = await lib<typeof import("./warehouseReports")>("warehouseReports");
        const data = loadPosData();
        const prices = lastPrices(data.transactions, data.invoices);
        const price = (id: string) => posPrice(data.items.cable!, prices, "sale", false, id).price;
        return {
          price: price(wh),
          mainPrice: price("main"),
          here: warehouseResult(data, wh, "all", "2026-12-24").byCurrency.MRU,
          main: warehouseResult(data, "main", "all", "2026-12-24").byCurrency.MRU,
          total: managementPanel(data, "all", "2026-12-24").currencies[0]!.total,
          paid: data.invoices.filter((i) => i.warehouseId === wh).map((i) => i.paidTo ?? "owner").sort(),
        };
      });
    const a = await read(main);
    expect(await read(second)).toEqual(a);
    // 2 × 1,200 − 2 × 900 − 20% of 600 − 50 = 430; and 1,500 − 800 = 700
    expect(a).toMatchObject({ price: 1200, here: { sales: 2400, cost: 1800, commission: 120, expenses: 50, profit: 430 }, main: { sales: 1500, cost: 800, expenses: 0, profit: 700 }, total: { sales: 3900, profit: 1130 }, paid: ["owner", "rep"] });
    expect(a.mainPrice).not.toBe(1500);
  });

  it("a sale cancelled on the other phone takes its stock, its cash and its device with it everywhere", async () => {
    const w = await openWorld();
    const { main, second } = await shop(w);
    const sold = await cart(w, main, "sale", [{ itemId: "v4", quantity: 1, unitPrice: 20000, units: [{ id: "s1", kit: "KITT0002" }] }], { clientId: "SECRET-client" });
    await both(w, main, second);
    const gone = await w.on(second, async (lib) => (await lib<typeof Save>("storeSave")).saveInvoiceDelete(sold.ok ? sold.invoice!.id : ""));
    expect(gone.ok).toBe(true);
    await both(w, main, second);
    const a = await books(w, main);
    expect(a).toEqual(await books(w, second));
    expect(a).toMatchObject({ stock: { v4: { main: 1 } }, cash: { MRU: -38000 }, devices: ["KITT0002:trash"] });
  });
});

describe("⏱️ a big store", () => {
  it("3,000 invoices and 400 items: the page's figures and a sale stay quick", async () => {
    const { warehouseStock } = await import("./storeStore");
    const { checkoutCart, lastPrices, newCart } = await import("./posCart");
    const { deviceStock } = await import("./saleDevices");
    const items = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`i${i}`, item(`i${i}`, `مادة ${i}`, { isStarlinkDevice: i === 0 })]));
    const transactions: Stock.StoreTransaction[] = [];
    const invoices: Invoices.Invoice[] = [];
    for (let n = 0; n < 3000; n++) {
      const kind = n % 3 === 0 ? "purchase" : "sale";
      const itemId = `i${n % 400}`;
      const units = itemId === "i0" ? [{ id: `u${n}`, kit: `KITT${n}` }] : undefined;
      invoices.push({ id: `inv${n}`, kind, date: "2026-12-01", currencyCode: "MRU", lines: [{ itemId, quantity: 1, unitPrice: 10, transactionId: `t${n}`, units }], discount: 0, paidAmount: 10, createdAt: AT } as Invoices.Invoice);
      transactions.push({ id: `t${n}`, itemId, kind: kind === "purchase" ? "buy" : "sell", quantity: kind === "purchase" ? 9 : 1, unitPrice: 10, currencyCode: "MRU", date: "2026-12-01", invoiceId: `inv${n}`, createdAt: AT });
    }
    const start = performance.now();
    warehouseStock(transactions, []);
    lastPrices(transactions, invoices);
    deviceStock(invoices, []);
    const shown = performance.now() - start;
    const sale = checkoutCart({ ...newCart("sale"), currencyCode: "MRU", lines: [{ itemId: "i3", quantity: 1, unitPrice: 20 }] }, { items: items as never, invoices, transactions, transfers: [], cash: [], warehouses: {}, reps: {}, accounts: [], rates: {} }, "2026-12-24");
    const total = performance.now() - start;
    expect(sale.ok).toBe(true);
    console.log(`big store: page ${shown.toFixed(1)} ms, with a sale ${total.toFixed(1)} ms`);
    expect(total).toBeLessThan(500);
  });
});
