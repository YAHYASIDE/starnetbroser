import { describe, expect, it } from "vitest";
import type { CashEntryList } from "./cashStore";
import { expenseCategory, expensesLike, moneyId, nextMoneyId, paymentsLike } from "./klasMoney";
import type { LedgerByAccount } from "./ledgerStore";
import type { PartyAdjustment } from "./partyBalanceStore";
import { DEFAULT_EXPENSE_TREE, type PersonalExpense } from "./personalExpenses";

const pay = (id: string, more: Record<string, unknown> = {}) => ({ id, kind: "credit", amount: 1500, currency: "MRU", date: "2027-01-02", createdAt: "", note: "", email: "", ...more });
const q = { devices: [{ id: "d1", name: "جهاز 1" }, { id: "d2", name: "جهاز 2" }], clientId: "c1", amount: 1500, currency: "MRU", date: "2027-01-02" };
const ledger = (entries: Record<string, unknown[]>) => entries as unknown as LedgerByAccount;

describe("🔒 a payment like this one", () => {
  it("is found on any of the customer's devices, around the same day", () => {
    const books = { ledger: ledger({ d2: [pay("a", { date: "2027-01-01" })], other: [pay("b")] }), adjustments: [] };
    expect(paymentsLike(books, q).map((x) => [x.id, x.on])).toEqual([["a", "«جهاز 2»"]]);
  });
  it("another amount, currency, kind or week is not it", () => {
    const books = { ledger: ledger({ d1: [pay("a", { amount: 1501 }), pay("b", { currency: "SIFA" }), pay("c", { kind: "debit" }), pay("d", { date: "2026-12-25" })] }), adjustments: [] };
    expect(paymentsLike(books, q)).toEqual([]);
  });
  it("is found on the customer's own account, and a debt there is not a payment", () => {
    const on = (id: string, direction: string, partyId = "c1") => ({ id, partyKind: "client", partyId, direction, amount: 1500, currencyCode: "MRU", date: "2027-01-02" }) as unknown as PartyAdjustment;
    expect(paymentsLike({ ledger: {}, adjustments: [on("x", "weOwe"), on("y", "owesUs"), on("z", "weOwe", "c2")] }, q).map((x) => x.id)).toEqual(["x"]);
  });
  it("two receipts with two numbers are two payments; one with no number may be the same", () => {
    const books = { ledger: ledger({ d1: [pay("a", { receiptRef: "DEMO-0001" }), pay("b")] }), adjustments: [] };
    expect(paymentsLike(books, { ...q, receipt: "DEMO0002" }).map((x) => x.id)).toEqual(["b"]);
    expect(paymentsLike(books, q).map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("🔒 an expense like this one", () => {
  it("in «المصروفات» or a line of «الكاش», each counted once", () => {
    const expenses = [{ id: "e1", amount: 300, currencyCode: "MRU", date: "2027-01-02" }] as unknown as PersonalExpense[];
    const cash = [
      { id: "k1", kind: "out", amount: 300, currencyCode: "MRU", date: "2027-01-02", sourceId: "e1" },
      { id: "k2", kind: "out", amount: 300, currencyCode: "MRU", date: "2027-01-01" },
      { id: "k3", kind: "in", amount: 300, currencyCode: "MRU", date: "2027-01-02" },
      { id: "k4", kind: "out", amount: 300, currencyCode: "MRU", date: "2026-12-30" },
    ] as unknown as CashEntryList;
    expect(expensesLike({ expenses, cash }, { amount: 300, currency: "MRU", date: "2027-01-02" }).map((x) => x.id)).toEqual(["e1", "k2"]);
  });
});

describe("the record's id", () => {
  it("the same words in the same job give the same id; another job or amount another one", () => {
    expect(moneyId("j1", ["payment", "d1", 500])).toBe(moneyId("j1", ["payment", "d1", 500]));
    expect(moneyId("j1", ["payment", "d1", 500])).not.toBe(moneyId("j2", ["payment", "d1", 500]));
    expect(moneyId("j1", ["payment", "d1", 500])).not.toBe(moneyId("j1", ["payment", "d1", 501]));
    expect(moneyId(undefined, [])).not.toBe(moneyId(undefined, []));
  });
  it("one he says is another takes the next one", () => {
    const has = new Set(["a", "a-2"]);
    expect(nextMoneyId("b", (id) => has.has(id))).toBe("b");
    expect(nextMoneyId("a", (id) => has.has(id))).toBe("a-3");
  });
});

describe("the expense's group", () => {
  it("his word when there is one, else «أخرى»", () => {
    expect(expenseCategory("الكهرباء", DEFAULT_EXPENSE_TREE)).toEqual({ id: "bills-power", known: true });
    expect(expenseCategory("شيء غريب", DEFAULT_EXPENSE_TREE)).toEqual({ id: "other", known: false });
    expect(expenseCategory("", DEFAULT_EXPENSE_TREE)).toEqual({ id: "other", known: true });
  });
});
