import { describe, expect, it } from "vitest";
import { bankFees, banksToCheck, cleanCheckHour, placeBooks, recordNumbers } from "./bankBooks";
import type { AccountsBook, MoneyAccount } from "./moneyAccounts";
import type { Movement } from "./moneyMovements";
import { DEFAULT_EXPENSE_TREE, editPersonalExpense, withBankFees, type PersonalExpense } from "./personalExpenses";

const NOW = Date.parse("2026-12-31T12:00:00Z");
const account = (id: string, method: string | undefined, currencyCode: string): MoneyAccount => ({ id, name: `حساب ${id}`, icon: "🏦", currencyCode, method: method as MoneyAccount["method"], openingBalance: 1000, openingDate: "2026-12-01", createdAt: "2026-12-01T00:00:00Z" });
const book = { adjustments: [], accounts: [account("b", "bankily", "MRU"), account("o", "orange", "SIFA"), account("m", "masrivi", "MRU")] } as unknown as AccountsBook;
const move = (o: Partial<Movement>): Movement => ({ id: "b:x:1", kind: "owner-out", place: "b", direction: "out", amount: 100, currency: "MRU", date: "2026-12-31", createdAt: "2026-12-31T10:00:00Z", ref: { kind: "personal-expense", id: "e1" }, label: "مصروف", ...o });
const none = { refs: new Map<string, string>(), fees: new Map<string, string[]>(), sums: new Map<string, string>() };
const expense = (o: Partial<PersonalExpense>): PersonalExpense => ({ id: "e1", categoryId: "bank-fees", amount: 5.17, currencyCode: "MRU", date: "2026-12-31", fromCash: false, accountId: "b", createdAt: "2026-12-31T10:00:00Z", ...o });

describe("🏦 what the phone compares a bank's statement with", () => {
  it("the balance now and the last days' records, each with its number and its fees", () => {
    const numbers = recordNumbers({ ledger: { d: [{ id: "p1", receiptRef: "0426123018485570001" }] } as never, incomes: [], expenses: [expense({ id: "e1", feeRefs: ["0426123018485570001F431"] })], adjustments: [], transfers: [], exchanges: [], settlements: [] });
    const got = placeBooks({ book, movements: [move({}), move({ id: "b:p:1", direction: "in", amount: 500, kind: "collection", party: { kind: "client", name: "زبون تجريبي" }, ref: { kind: "device-payment", id: "p1" }, createdAt: "2026-12-31T11:00:00Z" })] }, "b", numbers, NOW)!;
    expect(got.v).toBe(1400);
    expect(got.moves.map((m) => [m.v, m.in, m.l, m.r, m.f])).toEqual([[500, true, "زبون تجريبي", "0426123018485570001", undefined], [100, false, "مصروف", undefined, ["0426123018485570001F431"]]]);
  });
  it("one payment split in two parts is one; old ones stay home; a correction is marked", () => {
    const got = placeBooks({ book, movements: [move({ id: "1", amount: 60 }), move({ id: "2", amount: 40 }), move({ id: "3", date: "2026-12-10", createdAt: "2026-12-10T10:00:00Z", ref: { kind: "x", id: "old" } }), move({ id: "4", kind: "correction", ref: { kind: "account-adjustment", id: "c" }, createdAt: "2026-12-30T10:00:00Z", date: "2026-12-30" })] }, "b", none, NOW)!;
    expect(got.moves.map((m) => [m.v, m.c])).toEqual([[100, undefined], [100, true]]);
  });
  it("🧑‍💼 what a rep handed over in one sum (two devices, then their account) is one line, with its receipt", () => {
    const numbers = recordNumbers({ ledger: { d: [{ id: "q1", receiptRef: "0426123018485570009", handoverId: "ho-1" }, { id: "q2", handoverId: "ho-1" }] } as never, incomes: [], expenses: [], adjustments: [], transfers: [], exchanges: [], settlements: [{ id: "s1", handoverId: "ho-1" }] as never });
    const part = (id: string, kind: string, amount: number) => move({ id, direction: "in", amount, kind: "collection", ref: { kind, id } });
    const got = placeBooks({ book, movements: [part("s1", "rep-settlement", 50), part("q2", "device-payment", 30), part("q1", "device-payment", 20)] }, "b", numbers, NOW)!;
    expect(got.moves.map((m) => [m.v, m.in, m.r])).toEqual([[100, true, "0426123018485570009"]]);
    // what the phone remembers it by: the one sum, whatever its parts
    expect(got.moves[0]!.i).toBe(`${numbers.sums.get("s1")}|in`);
  });
  it("⚖️ the phone hears when the corrected page was read, and where each later record is changed", () => {
    const numbers = recordNumbers({ ledger: { "dev-1": [{ id: "p1" }] } as never, incomes: [], expenses: [], adjustments: [], transfers: [], exchanges: [], settlements: [] });
    const fixed = { ...book, adjustments: [{ id: "adj", accountId: "b", amount: 5, date: "2026-12-31", createdAt: "2026-12-31T10:05:00Z", seenAt: "2026-12-31T10:00:00.000Z" }] } as unknown as AccountsBook;
    const client = { kind: "client" as const, id: "c", name: "زبون" };
    const got = placeBooks({ book: fixed, movements: [move({ id: "0", createdAt: "2026-12-31T09:00:00Z", ref: { kind: "x", id: "before" } }), move({ id: "1", kind: "correction", createdAt: "2026-12-31T10:05:00Z", ref: { kind: "account-adjustment", id: "adj" } }), move({ id: "2", createdAt: "2026-12-31T11:00:00Z", ref: { kind: "device-payment", id: "p1" }, party: client }), move({ id: "3", createdAt: "2026-12-31T11:01:00Z", ref: { kind: "party-balance", id: "a1" }, party: client }), move({ id: "4", createdAt: "2026-12-31T11:02:00Z", ref: { kind: "transfer", id: "t" } })] }, "b", numbers, NOW)!;
    expect(got.moves.map((m) => [m.s, m.o])).toEqual([[undefined, "/money?place=b"], [undefined, `/clients?q=${encodeURIComponent("زبون")}`], [undefined, "/?pay=dev-1"], [Date.parse("2026-12-31T10:00:00Z"), undefined], [undefined, undefined]]);
  });
  it("أورانج goes in فرانك, as its page says it", () => {
    const got = placeBooks({ book, movements: [move({ place: "o", currency: "SIFA", amount: 200 })] }, "o", none, NOW)!;
    expect([got.v, got.moves[0]!.v]).toEqual([4000, 1000]);
  });
  it("the reminder knows only the banks whose page can be read", () => {
    expect(banksToCheck(book).map((b) => b.bank)).toEqual(["bankily", "orange"]);
    expect([null, "", "8", "-1", "77", "x"].map(cleanCheckHour)).toEqual([21, 21, 8, -1, 21, 21]);
  });
});

describe("🧾 «الرسوم»", () => {
  it("adds the bank's fees up, each currency alone, and nothing else", () => {
    const view = bankFees([expense({}), expense({ id: "2", amount: 10, date: "2026-11-02" }), expense({ id: "3", amount: 7, currencyCode: "SIFA" }), expense({ id: "4", categoryId: "food", amount: 900 })], "2026-12-31");
    expect(view.totals).toEqual([{ currency: "MRU", all: 15.17, month: 5.17 }, { currency: "SIFA", all: 7, month: 7 }]);
    expect(view.list).toHaveLength(3);
  });
  it("a tree saved before the item existed gets it once, beside its group", () => {
    const old = DEFAULT_EXPENSE_TREE.filter((x) => x.id !== "bank-fees");
    const got = withBankFees(old);
    expect(got.find((x) => x.id === "bank-fees")?.parentId).toBe("fees");
    expect(withBankFees(got)).toBe(got);
    expect(withBankFees([]).map((x) => x.id)).toEqual(["bank-fees"]);
  });
  it("editing the expense keeps which fees it pays", () => {
    const r = editPersonalExpense([expense({ feeRefs: ["A1"] })], "e1", { categoryId: "bank-fees", amount: 6, currencyCode: "MRU", date: "2026-12-31", fromCash: false, accountId: "b" });
    expect(r.ok && r.expense.feeRefs).toEqual(["A1"]);
  });
});
