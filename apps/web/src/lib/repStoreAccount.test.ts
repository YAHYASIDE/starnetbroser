import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadCashEntries } from "./cashStore";
import { checkoutCart, newCart, type Cart, type PosData } from "./posCart";
import { buildRepPeriodStatement, keepCurrency, makeRepResetPoint } from "./repAccount";
import { goodsBook, repGoodsRows } from "./repGoods";
import { deleteRepStoreMoney, deviceDays, deviceSettlements, inTheStore, repStoreAccount, restoreRepStoreMoney, saveRepStoreMoney, storeDays, storeLines, storeRowText } from "./repStoreAccount";
import { buildRepDailyStatement, loadRepSettlements, type Representative, type RepSettlement } from "./repStore";
import { saveWarehouse } from "./warehouseStore";
import { deletedNow } from "./deletedOpsStore";

/** 🏬 The rep's account in the store, apart from his devices' (Dec 27 2026: «حساب خاص بها»). */

const DAY = "2026-12-27";
const REP = { id: "r1", name: "مندوب 1", commissionPercent: 20 } as Representative;
const REPS = { r1: REP } as unknown as PosData["reps"];

beforeEach(() => {
  const kept = new Map<string, string>();
  const localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, String(v)), removeItem: (k: string) => void kept.delete(k), key: (i: number) => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", { localStorage, dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} });
});

function shop(): { data: PosData; w: string } {
  const made = saveWarehouse({}, { name: "مخزن 1", repId: "r1" }, REPS);
  if (!made.ok) throw new Error(made.message);
  const item = { id: "box", name: "خزانة", unit: "قطعة", createdAt: "", updatedAt: "" };
  return { data: { items: { box: item }, invoices: [], transactions: [], transfers: [], cash: [], warehouses: made.book, reps: REPS, accounts: [], rates: { MRU: 40, SIFA: 600 } }, w: made.warehouse.id };
}
const trade = (kind: "sale" | "purchase", d: PosData, w: string, quantity: number, unitPrice: number, more: Partial<Cart> = {}): PosData => {
  const r = checkoutCart({ ...newCart(kind, w), currencyCode: "MRU", lines: [{ itemId: "box", quantity, unitPrice }], ...more }, d, DAY);
  if (!r.ok) throw new Error(r.message);
  return { ...d, invoices: r.invoices, transactions: r.transactions, cash: r.cash };
};
const settle = (more: Partial<RepSettlement>): RepSettlement => ({ id: `s${Math.random()}`, representativeId: "r1", kind: "manualDebit", amount: 1, currencyCode: "MRU", date: DAY, createdAt: `${DAY}T20:00:00.000Z`, ...more });
const of = (d: PosData, settlements: RepSettlement[] = [], rep = REP) => repStoreAccount(rep, { invoices: d.invoices, settlements, goods: goodsBook(d) });

describe("🏬 the rep's account in the store", () => {
  it("goods and the money of the sales on him, his commission and what he hands over off him: one balance", () => {
    const { data, w } = shop();
    let d = trade("purchase", data, w, 2, 15000);
    expect(of(d)).toMatchObject({ balance: { MRU: -30000 }, goods: { pieces: 2 }, collected: {}, commission: {}, toHand: {} });
    d = trade("sale", d, w, 1, 20000);
    expect(of(d)).toMatchObject({ balance: { MRU: -34000 }, goods: { value: { MRU: 15000 } }, collected: { MRU: 20000 }, commission: { MRU: 1000 }, toHand: { MRU: 19000 } });
    const paid = [settle({ kind: "cashHandover", amount: 19000, store: true })];
    // the money handed over: only the goods are left on him
    expect(of(d, paid)).toMatchObject({ balance: { MRU: -15000 }, handed: { MRU: 19000 }, toHand: {} });
  });

  it("the two accounts together are the whole of it, and nothing of one is in the other", () => {
    const { data, w } = shop();
    const d = trade("sale", trade("purchase", data, w, 2, 15000), w, 1, 20000);
    const settlements = [settle({ kind: "manualDebit", amount: 700 }), settle({ kind: "cashHandover", amount: 5000, store: true }), settle({ kind: "commissionPayout", amount: 400, store: true }), settle({ kind: "commissionPayout", amount: 90, currencyCode: "SIFA" })];
    const days = buildRepDailyStatement("r1", [], d.invoices, settlements, [], [], repGoodsRows(REP, goodsBook(d)));
    const total = (x: typeof days) => buildRepPeriodStatement(x, {}, keepCurrency);
    expect(total(deviceDays(days)).debt.closing).toEqual({ MRU: -700 });
    expect(total(deviceDays(days)).profit.closing).toEqual({ SIFA: -90 });
    expect(total(storeDays(days)).closing).toEqual({ MRU: -34000 + 5000 - 400 });
    expect(of(d, settlements).balance).toEqual({ MRU: -29400 });
    expect(total(days).closing).toEqual({ MRU: -30100, SIFA: -90 });
    expect(deviceSettlements(settlements)).toHaveLength(2);
  });

  it("a balance for each currency, never converted", () => {
    const { data, w } = shop();
    const d = trade("purchase", trade("purchase", data, w, 1, 15000), w, 1, 90000, { currencyCode: "SIFA" });
    expect(of(d).balance).toEqual({ MRU: -15000, SIFA: -90000 });
    expect(of(d, [settle({ kind: "cashHandover", amount: 90000, currencyCode: "SIFA", store: true })]).balance).toEqual({ MRU: -15000 });
  });

  it("each line: before, movement, after - the newest first, and a period of it alone", () => {
    const { data, w } = shop();
    const d = trade("purchase", data, w, 1, 15000);
    const late = settle({ kind: "manualCredit", amount: 500, date: "2026-12-28", createdAt: "2026-12-28T09:00:00.000Z", store: true });
    const days = buildRepDailyStatement("r1", [], d.invoices, [late], [], [], repGoodsRows(REP, goodsBook(d)));
    expect(storeLines(days).map((l) => [l.before, l.delta, l.after])).toEqual([[{ MRU: -15000 }, { MRU: 500 }, { MRU: -14500 }], [{}, { MRU: -15000 }, { MRU: -15000 }]]);
    expect(storeLines(days, { from: "2026-12-28" })).toHaveLength(1);
    expect(storeLines(days, { from: "2026-12-28" })[0]!.after).toEqual({ MRU: -14500 });
  });

  it("the account starts again with his reset: the goods still with him open it, the old money is out", () => {
    const { data, w } = shop();
    const d = trade("sale", trade("purchase", data, w, 2, 15000), w, 1, 20000);
    const reset = { ...REP, resetFrom: makeRepResetPoint("2026-12-28", new Date("2026-12-29T10:00:00Z")) } as Representative;
    expect(of(d, [settle({ kind: "manualDebit", amount: 50, store: true })], reset)).toMatchObject({ balance: { MRU: -15000 }, collected: {}, byHand: {} });
  });

  it("only a rep with a warehouse or an operation has one", () => {
    const { data } = shop();
    expect(inTheStore(REP, of(data), goodsBook(data))).toBe(true);
    const none = { ...data, warehouses: {} };
    expect(inTheStore(REP, of(none), goodsBook(none))).toBe(false);
    expect(inTheStore(REP, of(none, [settle({ store: true })]), goodsBook(none))).toBe(true);
  });

  it("says each line in words", () => {
    const { data, w } = shop();
    const d = trade("sale", trade("purchase", data, w, 2, 15000), w, 1, 20000);
    const text = of(d, [settle({ kind: "cashHandover", amount: 5, note: "نصفها", store: true })]).lines.map((l) => storeRowText(l.row, () => "خزانة"));
    expect(text).toContain("💵 سلّمني · نصفها");
    expect(text).toContain("🧾 بيع · خزانة · قبض 20,000 أوقية · عمولته 1,000 أوقية");
    expect(text).toContain("📥 بضاعة اشتُريت لمخزنه · خزانة × 2");
  });
});

describe("💵 its money", () => {
  const input = { kind: "cashHandover" as const, amount: 5000, currencyCode: "MRU", date: DAY };
  const cash = () => loadCashEntries().map((e) => [e.kind, e.amount, e.currencyCode]);

  it("handed over: in الكاش, never on his devices; edited, deleted and brought back with its line", () => {
    expect(saveRepStoreMoney(REP, input)).toBeNull();
    const [s] = loadRepSettlements();
    expect(s).toMatchObject({ kind: "cashHandover", amount: 5000, store: true });
    expect(cash()).toEqual([["in", 5000, "MRU"]]);
    expect(saveRepStoreMoney(REP, { ...input, amount: 4000 }, s!.id)).toBeNull();
    expect(cash()).toEqual([["in", 4000, "MRU"]]);
    const before = loadRepSettlements()[0]!;
    deleteRepStoreMoney(before);
    expect([loadRepSettlements(), cash()]).toEqual([[], []]);
    const gone = deletedNow().find((x) => x.store === "settlement")!;
    restoreRepStoreMoney(REP, gone.id, before);
    expect(loadRepSettlements()).toHaveLength(1);
    expect(cash()).toEqual([["in", 4000, "MRU"]]);
  });

  it("into a bank of «حسابي»: not in الكاش; changed to الكاش later, it is there", () => {
    expect(saveRepStoreMoney(REP, { ...input, accountId: "bank" })).toBeNull();
    const [s] = loadRepSettlements();
    expect([s!.accountId, cash()]).toEqual(["bank", []]);
    expect(saveRepStoreMoney(REP, input, s!.id)).toBeNull();
    expect([loadRepSettlements()[0]!.accountId, cash()]).toEqual([undefined, [["in", 5000, "MRU"]]]);
  });

  it("moved to the account of the devices: the same operation, no longer the store's", () => {
    saveRepStoreMoney(REP, input);
    const [s] = loadRepSettlements();
    expect(saveRepStoreMoney(REP, { ...input, store: false }, s!.id)).toBeNull();
    expect(loadRepSettlements()).toHaveLength(1);
    expect(loadRepSettlements()[0]!.store).toBeUndefined();
    expect(cash()).toEqual([["in", 5000, "MRU"]]);
  });

  it("a wrong amount is refused and nothing is written", () => {
    expect(saveRepStoreMoney(REP, { ...input, amount: 0 })).toMatch(/أكبر من صفر/);
    expect([loadRepSettlements(), cash()]).toEqual([[], []]);
  });
});
