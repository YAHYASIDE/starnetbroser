import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteInvoice } from "./invoiceEdit";
import { checkoutCart, checkoutReturn, newCart, type Cart, type CartLine, type PosData, type PosResult } from "./posCart";
import { buildRepPeriodStatement, keepCurrency, makeRepResetPoint, planRepDeletion, splitRepRecords } from "./repAccount";
import { goodsBook, repGoodsHeld, repGoodsRows, withoutGoods } from "./repGoods";
import { repPosition } from "./repPosition";
import { repVersions } from "./repResets";
import { buildRepDailyStatement, type Representative } from "./repStore";
import { warehouseStock, type StoreItem } from "./storeStore";
import { invoiceDues, warehouseHoldings } from "./warehouseReports";
import { addTransfer, removeTransfer, saveWarehouse } from "./warehouseStore";

/** 🏬 «عليه» for the goods in his warehouse: at once, at the purchase price - and never twice (Dec 27 2026). */

const DAY = "2026-12-27";
let clock = 0;
beforeEach(() => {
  clock = Date.parse(`${DAY}T08:00:00.000Z`);
  const real = Date.prototype.toISOString;
  vi.spyOn(Date.prototype, "toISOString").mockImplementation(function (this: Date) {
    return real.call(new Date((clock += 1000)));
  });
});
afterEach(() => vi.restoreAllMocks());

const item = (id: string, name: string): StoreItem => ({ id, name, unit: "قطعة", createdAt: "", updatedAt: "" });
const REPS = { r1: { id: "r1", name: "مندوب 1", commissionPercent: 20 }, r2: { id: "r2", name: "مندوب 2", commissionPercent: 10 } } as unknown as PosData["reps"];

function shop() {
  const a = saveWarehouse({}, { name: "مخزن 1", repId: "r1" }, REPS);
  if (!a.ok) throw new Error(a.message);
  const b = saveWarehouse(a.book, { name: "مخزن 2", repId: "r2" }, REPS);
  if (!b.ok) throw new Error(b.message);
  const data: PosData = { items: { box: item("box", "خزانة"), cable: item("cable", "كابل") }, invoices: [], transactions: [], transfers: [], cash: [], warehouses: b.book, reps: REPS, accounts: [], rates: { MRU: 40, SIFA: 600 } };
  return { data, a: a.warehouse.id, b: b.warehouse.id };
}
const step = (d: PosData, r: PosResult): PosData => {
  if (!r.ok) throw new Error(r.message);
  return { ...d, invoices: r.invoices, transactions: r.transactions, cash: r.cash };
};
const trade = (kind: "sale" | "purchase") => (d: PosData, w: string, quantity: number, unitPrice: number, more: Partial<Cart> = {}, line: Partial<CartLine> = {}) =>
  step(d, checkoutCart({ ...newCart(kind, w), currencyCode: "MRU", lines: [{ itemId: "box", quantity, unitPrice, ...line }], ...more }, d, more.date ?? DAY));
const buy = trade("purchase");
const sell = trade("sale");
const move = (d: PosData, from: string, to: string, quantity: number, itemId = "box"): PosData => {
  const r = addTransfer({ ...d, book: d.warehouses }, { from, to, date: DAY, lines: [{ itemId, quantity }] });
  if (!r.ok) throw new Error(r.message);
  return { ...d, transfers: r.transfers };
};
const rep = (id = "r1", more: Partial<Representative> = {}) => ({ ...REPS[id]!, ...more }) as Representative;
/** His two accounts as his page adds them up: − = عليه. */
const account = (d: PosData, r = rep()) => {
  const active = splitRepRecords(r, { deviceRows: [], invoices: d.invoices, settlements: [] }, "active");
  const st = buildRepPeriodStatement(buildRepDailyStatement(r.id, [], active.invoices, [], [], [], repGoodsRows(r, goodsBook(d))), {}, keepCurrency);
  return { debt: st.debt.closing, profit: st.profit.closing };
};

describe("🏬 the goods of his warehouse are on him", () => {
  it("his own example: bought at 15,000 → on him at once; sold at 20,000 → 20,000 on him and his commission for him", () => {
    const { data, a } = shop();
    let d = buy(data, a, 1, 15000);
    expect(account(d)).toEqual({ debt: { MRU: -15000 }, profit: {} });
    d = sell(d, a, 1, 20000);
    expect(account(d)).toEqual({ debt: { MRU: -20000 }, profit: { MRU: 1000 } });
    // the sale taken back: the piece is his to answer for again
    const undone = deleteInvoice(d.invoices, d.transactions, d.cash, d.invoices.find((i) => i.kind === "sale")!.id, d.transfers);
    if (!undone.ok) throw new Error(undone.message);
    d = { ...d, invoices: undone.invoices, transactions: undone.transactions, cash: undone.cash };
    expect(account(d).debt).toEqual({ MRU: -15000 });
  });

  it("moved in from the main one, and back out: on him, then off him - nothing on the other rep", () => {
    const { data, a } = shop();
    let d = buy(data, "main", 4, 15000);
    expect(account(d).debt).toEqual({});
    d = move(d, "main", a, 3);
    expect(account(d).debt).toEqual({ MRU: -45000 });
    d = move(d, a, "main", 1);
    expect(account(d).debt).toEqual({ MRU: -30000 });
    expect(account(d, rep("r2")).debt).toEqual({});
    // the way back taken back
    const undone = removeTransfer({ ...d, book: d.warehouses }, d.transfers.find((t) => t.from === a)!.id);
    if (!undone.ok) throw new Error(undone.message);
    expect(account({ ...d, transfers: undone.transfers }).debt).toEqual({ MRU: -45000 });
  });

  it("from one rep to another: it leaves the first and is on the second", () => {
    const { data, a, b } = shop();
    const d = move(buy(data, a, 2, 15000), a, b, 1);
    expect(account(d).debt).toEqual({ MRU: -15000 });
    expect(account(d, rep("r2")).debt).toEqual({ MRU: -15000 });
  });

  it("a sale whose money came to us, or that a customer still owes: the piece comes off him and no money goes on him", () => {
    const { data, a } = shop();
    const d = buy(data, a, 2, 15000);
    expect(account(sell(d, a, 1, 20000, { paidTo: "owner" })).debt).toEqual({ MRU: -15000 });
    expect(account(sell(d, a, 1, 20000, { clientId: "c1", paidAmount: 0 })).debt).toEqual({ MRU: -15000 });
  });

  it("a customer brings the piece back: on him again at the price it left with, whatever was bought since", () => {
    const { data, a } = shop();
    let d = sell(buy(data, a, 1, 15000), a, 1, 20000);
    d = buy(d, a, 1, 18000);
    const sale = d.invoices.find((i) => i.kind === "sale")!;
    d = step(d, checkoutReturn(sale.id, { date: DAY, lines: [{ index: 0, quantity: 1 }], refund: 20000, fromRep: true }, d));
    expect(account(d).debt).toEqual({ MRU: -33000 });
    expect(goodsBook(d).held(a)).toEqual({ pieces: 2, value: { MRU: 33000 }, unpriced: 0 });
  });

  it("each currency alone: bought in two of them, sold out - both come to exactly zero", () => {
    const { data, a } = shop();
    let d = buy(data, a, 2, 10000);
    d = buy(d, a, 1, 100000, { currencyCode: "SIFA" });
    expect(account(d).debt).toEqual({ MRU: -20000, SIFA: -100000 });
    for (let i = 0; i < 3; i++) d = sell(d, a, 1, 15000, { paidTo: "owner" });
    expect(account(d).debt).toEqual({});
  });

  it("a transfer of the version before (no cost on it): what the piece was worth where it came from that day, and no later purchase moves it", () => {
    const { data, a } = shop();
    let d = move(buy(data, "main", 3, 15000), "main", a, 1);
    d = { ...d, transfers: d.transfers.map((t) => ({ ...t, lines: t.lines.map(({ unitCost: _u, costCurrency: _c, ...l }) => l) })) };
    expect(account(d).debt).toEqual({ MRU: -15000 });
    expect(account(buy(d, "main", 5, 30000)).debt).toEqual({ MRU: -15000 });
  });

  it("sold before its purchase was written down: only what is really there is on him", () => {
    const { data, a } = shop();
    let d = sell(buy(data, a, 1, 15000), a, 1, 20000, { paidTo: "owner" });
    d = { ...d, transactions: [...d.transactions, { ...d.transactions.find((t) => t.kind === "sell")!, id: "x", invoiceId: undefined, createdAt: `${DAY}T10:00:00.000Z` }] };
    d = buy(d, a, 3, 15000, { date: "2026-12-28" });
    expect(goodsBook(d).held(a)).toEqual({ pieces: 2, value: { MRU: 30000 }, unpriced: 0 });
    expect(account(d).debt).toEqual({ MRU: -30000 });
  });

  it("the warehouse's page and his account say the same number", () => {
    const { data, a } = shop();
    let d = buy(data, a, 3, 10000);
    d = buy(d, a, 1, 16000);
    d = sell(d, a, 2, 20000, { paidTo: "owner" });
    d = buy(d, a, 1, 20000);
    const page = warehouseHoldings(d, a, warehouseStock(d.transactions, d.transfers), invoiceDues(d.invoices, []));
    expect(page.goods).toEqual({ MRU: 43000 });
    expect(account(d).debt).toEqual({ MRU: -43000 });
    expect(repGoodsHeld("r1", goodsBook(d)).value).toEqual({ MRU: 43000 });
  });

  it("a hundred random operations: what is on him is always what is in his warehouse", () => {
    const { data, a, b } = shop();
    let seed = 7;
    const dice = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    let d = buy(buy(data, "main", 60, 777), a, 5, 333.33);
    for (let i = 0; i < 100; i++) {
      const stock = warehouseStock(d.transactions, d.transfers).box!;
      const [from, to] = [[a, b], [b, a], ["main", a], [a, "main"]][dice(4)] as [string, string];
      const act = dice(3);
      if (act === 0) d = buy(d, a, 1 + dice(3), 100 + dice(900) + 0.35, { currencyCode: dice(2) ? "MRU" : "SIFA" });
      else if (act === 1 && (stock[a] ?? 0) > 0) d = sell(d, a, 1, 2000, { paidTo: "owner" });
      else if ((stock[from] ?? 0) > 0) d = move(d, from, to, 1);
      const book = goodsBook(d);
      for (const id of ["r1", "r2"]) {
        const held = repGoodsHeld(id, book).value;
        const debt = account(d, rep(id)).debt;
        for (const code of ["MRU", "SIFA"]) expect(-(debt[code] ?? 0)).toBeCloseTo(held[code] ?? 0, 2);
      }
      expect(book.held(a).pieces).toBe(warehouseStock(d.transactions, d.transfers).box![a]);
    }
  });
});

describe("🔄 a new start of his account, a warehouse given to him later", () => {
  it("after a reset the goods still with him open the account; their sale takes them off and puts its money on", () => {
    const { data, a } = shop();
    let d = buy(data, a, 2, 15000);
    d = sell(d, a, 1, 20000);
    const reset = rep("r1", { resetFrom: { date: DAY, at: new Date(clock + 1000).toISOString() } });
    clock += 60000;
    expect(account(d, reset).debt).toEqual({ MRU: -15000 });
    const [opening] = repGoodsRows(reset, goodsBook(d));
    expect(opening).toMatchObject({ kind: "opening", amounts: { MRU: -15000 }, lines: [{ name: "خزانة", quantity: 1 }] });
    d = sell(d, a, 1, 21000);
    expect(account(d, reset).debt).toEqual({ MRU: -21000 });
    // the period before the reset keeps its own lines
    const before = repGoodsRows(reset, goodsBook(d), repVersions(reset)[1]);
    expect(before.map((r) => r.kind)).toEqual(["bought", "sold"]);
  });

  it("a reset on an earlier day than all of it changes nothing", () => {
    const { data, a } = shop();
    const d = buy(data, a, 1, 15000);
    expect(repGoodsRows(rep("r1", { resetFrom: makeRepResetPoint("2026-01-01", new Date("2026-12-27T12:00:00")) }), goodsBook(d)).map((r) => r.kind)).toEqual(["bought"]);
  });

  it("a warehouse of ours with goods in it given to a rep: on him from that day, as one line - and all of it moves to the next one", () => {
    const { data } = shop();
    const made = saveWarehouse(data.warehouses, { name: "مخزن 3" }, REPS);
    if (!made.ok) throw new Error();
    let d = buy({ ...data, warehouses: made.book }, made.warehouse.id, 2, 15000);
    d = sell(d, made.warehouse.id, 1, 20000);
    expect(account(d).debt).toEqual({});
    const given = saveWarehouse(d.warehouses, { name: "مخزن 3", repId: "r1" }, REPS, made.warehouse.id);
    if (!given.ok) throw new Error();
    d = { ...d, warehouses: given.book };
    expect(repGoodsRows(rep(), goodsBook(d)).map((r) => [r.kind, r.amounts])).toEqual([["opening", { MRU: -15000 }]]);
    // (saving its settings again keeps the day)
    const same = saveWarehouse(d.warehouses, { name: "مخزن 3", repId: "r1", money: "owner" }, REPS, made.warehouse.id);
    expect(same.ok && same.warehouse.repSince).toBe(given.warehouse.repSince);
    const next = saveWarehouse(d.warehouses, { name: "مخزن 3", repId: "r2" }, REPS, made.warehouse.id);
    if (!next.ok) throw new Error();
    d = { ...d, warehouses: next.book };
    expect(account(d).debt).toEqual({});
    expect(account(d, rep("r2")).debt).toEqual({ MRU: -15000 });
  });

  it("deleting him makes the warehouse ours again", () => {
    const { data, a } = shop();
    const d = buy(data, a, 1, 15000);
    const plan = planRepDeletion("r1", { settlements: [], ledgerStore: {}, invoices: d.invoices, accounts: [], warehouses: { ...d.warehouses, [a]: { ...d.warehouses[a]!, repSince: "2026-12-27T00:00:00.000Z" } } });
    expect(plan.warehouses[a]).not.toHaveProperty("repId");
    expect(plan.warehouses[a]).not.toHaveProperty("repSince");
  });
});

describe("🔒 the rep never reads what the goods cost", () => {
  it("his position has them only where the operator's screen asks for them", () => {
    const { data, a } = shop();
    const d = buy(data, a, 1, 15000);
    const base = { rep: rep(), clients: {}, accounts: [], ledgerStore: {}, book: [], invoices: d.invoices, settlements: [], convert: keepCurrency, deleted: [] };
    const his = repPosition(base);
    expect(JSON.stringify(his)).not.toContain("15000");
    expect(his.wallets.find((w) => w.id === "MRU")!.balance).toEqual({ MRU: 0 });
    const ours = repPosition({ ...base, goods: goodsBook(d) });
    expect(ours.wallets.find((w) => w.id === "MRU")!.balance).toEqual({ MRU: -15000 });
    expect(ours.net).toEqual({ MRU: 15000 });
  });

  it("only the operator's own screens read them: none of the files that make what he gets", () => {
    const files = ["lib", "components", "app"].flatMap((dir) => readdirSync(`src/${dir}`, { recursive: true }).map((f) => `${dir}/${String(f)}`)).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
    const users = files.filter((f) => /\b(loadGoodsBook|goodsBook|repGoodsRows)\b/.test(readFileSync(`src/${f}`, "utf8"))).sort();
    expect(users).toEqual([
      "app/reports/page.tsx", "app/representatives/page.tsx", "app/store/page.tsx", "components/pos/StoreAdmin.tsx",
      "lib/myMoneyData.ts", "lib/repGoods.ts", "lib/repPosition.ts", "lib/repStoreAccount.ts", "lib/reportsView.ts", "lib/warehouseReports.ts",
    ]);
  });

  it("his account in the store is read by the operator's screens alone", () => {
    const files = ["lib", "components", "app"].flatMap((dir) => readdirSync(`src/${dir}`, { recursive: true }).map((f) => `${dir}/${String(f)}`)).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
    expect(files.filter((f) => /\brepStoreAccount\(/.test(readFileSync(`src/${f}`, "utf8"))).sort()).toEqual(["app/representatives/page.tsx", "app/store/page.tsx", "lib/repStoreAccount.ts"]);
  });

  it("the statement made for him is the one without them", () => {
    const { data, a } = shop();
    const d = sell(buy(data, a, 1, 15000), a, 1, 20000);
    const days = buildRepDailyStatement("r1", [], d.invoices, [], [], [], repGoodsRows(rep(), goodsBook(d)));
    const sent = withoutGoods(days);
    expect(sent.flatMap((x) => x.rows.map((r) => r.type))).toEqual(["invoice"]);
    expect(buildRepPeriodStatement(sent, {}, keepCurrency).debt.closing).toEqual({ MRU: -20000 });
  });
});
