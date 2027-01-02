import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askBinance, askMonthlyBinance, BINANCE_REFUSED, exchangeTakes, settlementTakes, takenFromBinance, topUpTakes } from "./binanceGuard";
import { saveSuggestionChoice } from "./bankSuggestionSave";
import type { MoneyAccount } from "./moneyAccounts";
import { loadPersonalExpenses } from "./personalExpenses";
import { saveRepStoreMoney } from "./repStoreAccount";
import { loadRepSettlements } from "./repStore";

const account = (id: string, name: string, currencyCode: string, openingBalance: number): MoneyAccount => ({ id, name, icon: "🔶", currencyCode, openingBalance, openingDate: "2026-12-01", createdAt: "2026-12-01T00:00:00Z" });
const accounts = [account("n", "محفظة بينانس", "USD", 405.21), account("b", "بنكيلي", "MRU", 1000)];
const usd = (accountId: string | undefined, amount: number) => ({ accountId, amount, currencyCode: "USD" });

let answer = true;
const asked: string[] = [];
beforeEach(() => {
  answer = true;
  asked.length = 0;
  const m = new Map<string, string>([["starnet_money_accounts_v1", JSON.stringify({ seeded: true, seededCashSifa: true, adjustments: [], accounts })]]);
  const localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", { localStorage, dispatchEvent: () => true, addEventListener: () => {}, location: { pathname: "/" }, confirm: (q: string) => (asked.push(q), answer) });
});
afterEach(() => vi.unstubAllGlobals());

describe("🔶 nothing leaves بينانس without his yes", () => {
  it("only بينانس, only money going out, and of an edit only what is added", () => {
    expect(takenFromBinance(usd("n", 12), null, accounts)).toMatchObject({ amount: 12 });
    expect(takenFromBinance(usd("b", 12), null, accounts)).toBeNull();
    expect(takenFromBinance(usd(undefined, 12), null, accounts)).toBeNull();
    expect(takenFromBinance(null, null, accounts)).toBeNull();
    expect(takenFromBinance(usd("n", 12), usd("n", 10), accounts)!.amount).toBe(2);
    expect(takenFromBinance(usd("n", 10), usd("n", 12), accounts)).toBeNull();
    expect(takenFromBinance(usd("n", 10), usd("b", 12), accounts)!.amount).toBe(10);
  });
  it("what each record takes", () => {
    expect(topUpTakes({ via: "account", accountId: "n", paidAmount: 12, paidCurrency: "USD" })).toEqual(usd("n", 12));
    expect(topUpTakes({ direction: "out", via: "account", accountId: "n", paidAmount: 12, paidCurrency: "USD" })).toBeNull();
    expect(topUpTakes({ paidAmount: 12, paidCurrency: "USD" })).toBeNull();
    expect(exchangeTakes({ fromAccountId: "n", paid: 5, fromCurrency: "USD" })).toEqual(usd("n", 5));
    expect(settlementTakes({ kind: "cashHandover", ...usd("n", 5) })).toBeNull();
    expect(settlementTakes({ kind: "commissionPayout", ...usd("n", 5) })).toMatchObject(usd("n", 5));
  });
  it("the question says what leaves and what stays", () => {
    expect(askBinance(usd("n", 12), "💳 شحن بطاقة KAST")).toBeNull();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("محفظة بينانس");
    expect(asked[0]).toContain("شحن بطاقة KAST");
    expect(asked[0]).toContain("405.21");
    expect(asked[0]).toContain("393.21");
    expect(askBinance(usd("b", 12), "x")).toBeNull();
    expect(asked).toHaveLength(1);
  });
  it("a monthly expense: refused, it asks again tomorrow only", () => {
    const e = { ...usd("n", 9), recurringId: "r1", date: "2026-12-05" };
    answer = false;
    expect([askMonthlyBinance(e, "اشتراك", "2026-12-31"), askMonthlyBinance(e, "اشتراك", "2026-12-31")]).toEqual([false, false]);
    expect(asked).toHaveLength(1);
    answer = true;
    expect(askMonthlyBinance(e, "اشتراك", "2027-01-01")).toBe(true);
    expect(asked).toHaveLength(2);
    expect(askMonthlyBinance({ ...e, accountId: "b" }, "إيجار", "2026-12-31")).toBe(true);
    expect(asked).toHaveLength(2);
  });
  it("«إلغاء»: nothing is written", () => {
    answer = false;
    expect(askBinance(usd("n", 12), "x")).toBe(BINANCE_REFUSED);
    const spend = () => saveSuggestionChoice({ account: accounts[0]!, direction: "out", amount: 12, currencyCode: "USD", date: "2026-12-31", note: "", choice: { type: "expense", categoryId: "other" } });
    expect(spend()).toEqual({ ok: false, message: BINANCE_REFUSED });
    expect(loadPersonalExpenses()).toHaveLength(0);
    const pay = () => saveRepStoreMoney({ id: "r1", name: "مندوب تجريبي" }, { kind: "commissionPayout", amount: 5, currencyCode: "USD", date: "2026-12-31", accountId: "n" });
    expect(pay()).toBe(BINANCE_REFUSED);
    expect(loadRepSettlements()).toHaveLength(0);
    answer = true;
    expect(spend().ok).toBe(true);
    expect(pay()).toBeNull();
    expect(loadPersonalExpenses()).toHaveLength(1);
    expect(loadRepSettlements()).toHaveLength(1);
  });
});
