import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { loadCashEntries } from "./cashStore";
import { loadExchanges, updateExchange } from "./exchanges";
import { loadCardDeposits } from "./kastCards";
import { loadLedgerStore } from "./ledgerStore";
import { loadBankInbox, pendingSuggestions } from "./bankNotices";
import { removeAdjustment, type AccountsBook, type MoneyAccount } from "./moneyAccounts";
import { answerNotices, cleanOps, receiptOf, saveQuickOp, shareReceived, usedReceipt, type QuickOp } from "./moneyLineOps";
import { lineAllowed, readLineChoices, refreshMoneyLine, takeQuickOps, usualChoices } from "./moneyLineRun";
import { devicesOfPick } from "./screenIndex";
import { binanceForm, LINE_MOST, lineChoices, lineForm, lineTotal, placeColor, recordPlaces, shortAmount, shortName, usdtForm } from "./moneyLine";
import { loadIncome } from "./myMoney";
import { loadPartyAdjustments } from "./partyBalanceStore";
import { loadPersonalExpenses } from "./personalExpenses";
import { loadRepSettlements } from "./repStore";
import { loadCardTopUps } from "./starlinkDebt";
import { loadPlaceBalances } from "./placeLedgerData";

const AT = Date.parse("2026-12-30T12:00:00Z");
const account = (id: string, name: string, icon: string, currencyCode: string, method: string | undefined, openingBalance: number): MoneyAccount => ({ id, name, icon, currencyCode, method: method as MoneyAccount["method"], openingBalance, openingDate: "2026-12-01", createdAt: "2026-12-01T00:00:00Z" });
const book = { seeded: true, seededCashSifa: true, adjustments: [], accounts: [account("b", "بنكيلي", "🟢", "MRU", "bankily", 100_000), account("s", "سداد", "🟣", "MRU", "sedad", 50_000), account("n", "محفظة بينانس", "🔶", "USD", undefined, 500), account("o", "أورانج", "🟠", "SIFA", "orange", 1000)] };
const op = (o: Partial<QuickOp>): QuickOp => ({ id: "quick-0001", at: AT, act: "out", pick: "b|MRU", amount: 500, ...o });
const now = () => loadPlaceBalances([]);

beforeEach(() => {
  const m = new Map<string, string>([["starnet_money_accounts_v1", JSON.stringify(book)]]);
  const localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", { localStorage, dispatchEvent: () => true, addEventListener: () => {}, location: { pathname: "/" } });
});
afterEach(() => vi.unstubAllGlobals());

describe("➕ an operation written on the screen is the record he would type", () => {
  it("an expense leaves its bank, once - however many times it is handed over", () => {
    expect(saveQuickOp(op({ note: " قهوة " })).ok).toBe(true);
    expect(saveQuickOp(op({ note: " قهوة " })).ok).toBe(true);
    expect(loadPersonalExpenses()).toHaveLength(1);
    expect(loadPersonalExpenses()[0]).toMatchObject({ id: "quick-0001", accountId: "b", note: "قهوة", categoryId: "other" });
    expect(now().b!.MRU).toBe(99_500);
  });
  it("from الكاش: the cash entry goes with it", () => {
    saveQuickOp(op({ pick: "cash|MRU" }));
    saveQuickOp(op({ id: "quick-0002", act: "in", pick: "cash|MRU", amount: 80 }));
    expect(loadCashEntries().map((e) => [e.kind, e.amount, e.sourceId])).toEqual([["out", 500, "quick-0001"], ["in", 80, "quick-0002"]]);
    expect(now().cash!.MRU).toBe(-420);
  });
  it("أورانج is written in فرانك and kept in سيفا", () => {
    saveQuickOp(op({ act: "in", pick: "o|SIFA", amount: 1000 }));
    expect(loadIncome()[0]!.amount).toBe(200);
    expect(now().o!.SIFA).toBe(1200);
  });
  it("a transfer moves the money, to a bank or to الكاش", () => {
    saveQuickOp(op({ act: "move", to: "s", amount: 1000 }));
    saveQuickOp(op({ id: "quick-0002", act: "move", to: "cash", amount: 300 }));
    saveQuickOp(op({ id: "quick-0002", act: "move", to: "cash", amount: 300 }));
    const b = now();
    expect([b.b!.MRU, b.s!.MRU, b.cash!.MRU]).toEqual([98_700, 51_000, 300]);
    expect(loadCashEntries()).toHaveLength(1);
  });
  it("🏦 what came in from another of his places is a transfer the other way", () => {
    expect(saveQuickOp(op({ act: "move", to: "s", amount: 1000, back: true, ref: "0126123018000010001" }))).toMatchObject({ ok: true });
    expect([now().b!.MRU, now().s!.MRU]).toEqual([101_000, 49_000]);
  });
  it("🧾 the bank's fees are one expense, and never the same fee twice", () => {
    const fees = op({ amount: 5.17, cat: "bank-fees", fees: ["0426123018485570001F431", "0426123018485570001F86"] });
    expect(saveQuickOp(fees).ok).toBe(true);
    expect(saveQuickOp(fees).ok).toBe(true);
    expect(loadPersonalExpenses()).toHaveLength(1);
    expect(loadPersonalExpenses()[0]).toMatchObject({ categoryId: "bank-fees", accountId: "b", feeRefs: fees.fees });
    expect(saveQuickOp({ ...fees, id: "quick-0009", fees: ["0426123018485570001F86"] }).ok).toBe(false);
    expect(cleanOps([fees, { ...fees, fees: "x" }, { ...fees, act: "in" }])).toHaveLength(1);
    expect(now().b!.MRU).toBe(99_994.83);
  });
  describe("⚖️ «اجعله مثل البنك الآن»", () => {
    const books = () => JSON.parse(localStorage.getItem("starnet_money_accounts_v1")!) as AccountsBook;
    it("writes one correction to the bank's own balance, once, whatever was recorded meanwhile", () => {
      saveQuickOp(op({ id: "quick-before", amount: 700 }));
      const fix = op({ id: "quick-fix01", act: "fix", amount: 71_450.5, seen: AT - 60_000 });
      expect(saveQuickOp(fix).ok).toBe(true);
      expect(saveQuickOp(fix).ok).toBe(true);
      expect(now().b!.MRU).toBe(71_450.5);
      expect(books().adjustments).toEqual([expect.objectContaining({ id: "quick-fix01", accountId: "b", seenAt: new Date(AT - 60_000).toISOString(), createdAt: new Date(AT).toISOString() })]);
      // what he writes later counts on it, and taking it back gives the old balance
      saveQuickOp(op({ id: "quick-after", at: AT + 60_000, amount: 20 }));
      expect(now().b!.MRU).toBe(71_430.5);
      localStorage.setItem("starnet_money_accounts_v1", JSON.stringify(removeAdjustment(books(), "quick-fix01")));
      expect(now().b!.MRU).toBe(100_000 - 720);
    });
    it("أورانج in فرانك; an empty bank is 0; a balance never set becomes known", () => {
      const all = books();
      localStorage.setItem("starnet_money_accounts_v1", JSON.stringify({ ...all, accounts: all.accounts.map((a) => (a.id === "s" ? { ...a, balanceSet: false, openingBalance: 0 } : a)) }));
      expect(saveQuickOp(op({ id: "quick-fix02", act: "fix", pick: "s|MRU", amount: 4_000 })).ok).toBe(true);
      expect(now().s!.MRU).toBe(4_000);
      expect(books().accounts.find((a) => a.id === "s")!.balanceSet).toBe(true);
      expect(saveQuickOp(op({ id: "quick-fix03", act: "fix", amount: 0 })).ok).toBe(true);
      expect(now().b!.MRU).toBe(0);
    });
    it("never الكاش, بينانس, another currency, or a balance that was not read", () => {
      for (const o of [{ pick: "cash|MRU" }, { pick: "n|USD" }, { pick: "b|USD" }, { amount: undefined }, { amount: -5 }, { amount: NaN }]) expect(saveQuickOp(op({ id: "quick-fix04", act: "fix", amount: 10, ...o })).ok).toBe(false);
      expect(books().adjustments).toEqual([]);
      expect(cleanOps([op({ act: "fix" })])).toHaveLength(1);
    });
  });

  describe("🧑‍💼 a rep's money", () => {
    const REP = { id: "r1", name: "مندوب تجريبي", commissionPercent: 50, createdAt: "", updatedAt: "" };
    const setup = () => localStorage.setItem("starnet_representatives_v1", JSON.stringify({ r1: REP }));
    it("what they handed over comes into the bank, once, with its receipt", () => {
      setup();
      const got = op({ act: "repin", to: "r1", amount: 700, ref: "0126123018000010009" });
      expect(saveQuickOp(got)).toMatchObject({ ok: true });
      expect(saveQuickOp(got).ok).toBe(true);
      expect(loadRepSettlements()).toHaveLength(1);
      expect(loadRepSettlements()[0]).toMatchObject({ id: "quick-0001", kind: "cashHandover", accountId: "b", amount: 700, receiptRef: "0126123018000010009" });
      expect(now().b!.MRU).toBe(100_700);
      expect(usedReceipt(got, new Map())).toBeNull();
      expect(usedReceipt({ ...got, id: "quick-0002" }, new Map())).toMatchObject({ ok: false, text: expect.stringContaining("مندوب تجريبي") });
    });
    it("first it pays what they owe for their customers' device, the rest is theirs", () => {
      setup();
      localStorage.setItem("starnet_customer_ledger_v1", JSON.stringify({ d1: [{ id: "x", kind: "debit", category: "renewal", amount: 300, currencyCode: "MRU", date: "2026-12-01", createdAt: "2026-12-01T00:00:00Z" }] }));
      const devices = [{ id: "d1", name: "جهاز", representativeId: "r1" }] as unknown as StarlinkAccountSummary[];
      const got = op({ act: "repin", to: "r1", amount: 700 });
      expect(saveQuickOp(got, devices).ok).toBe(true);
      expect(saveQuickOp(got, devices).ok).toBe(true);
      const onDevice = (loadLedgerStore().d1 ?? []).filter((e) => e.kind === "credit").reduce((n, e) => n + e.amount, 0);
      const rest = loadRepSettlements().reduce((n, s) => n + s.amount, 0);
      expect(onDevice + rest).toBe(700);
      expect(loadPlaceBalances(devices).b!.MRU).toBe(100_700);
    });
    it("what he paid them: «عليه», or out of their profit", () => {
      setup();
      saveQuickOp(op({ act: "repout", to: "r1", amount: 400 }));
      saveQuickOp(op({ id: "quick-0002", act: "repout", to: "r1", amount: 100, cat: "profit" }));
      expect(loadRepSettlements().map((s) => [s.kind, s.amount, s.accountId])).toEqual(expect.arrayContaining([["manualDebit", 400, "b"], ["commissionPayout", 100, "b"]]));
      expect(now().b!.MRU).toBe(99_500);
    });
    it("from الكاش: its entry goes with it, once", () => {
      setup();
      const got = op({ act: "repout", to: "r1", pick: "cash|MRU", amount: 400 });
      saveQuickOp(got);
      saveQuickOp(got);
      saveQuickOp(op({ id: "quick-0002", act: "repin", to: "r1", pick: "cash|MRU", amount: 90 }));
      expect(loadCashEntries().map((e) => [e.kind, e.amount, e.category])).toEqual(expect.arrayContaining([["out", 400, "سلفة مندوب"], ["in", 90, "تسليم مندوب"]]));
      expect(loadCashEntries()).toHaveLength(2);
      expect(now().cash!.MRU).toBe(-310);
    });
    it("nobody, or out of بينانس with no yes: nothing is written", () => {
      setup();
      expect(saveQuickOp(op({ act: "repin", to: "gone" })).ok).toBe(false);
      expect(saveQuickOp(op({ act: "repout", to: "r1", pick: "n|USD", amount: 5 })).ok).toBe(false);
      expect(loadRepSettlements()).toHaveLength(0);
    });
  });
  it("never between two currencies, to nowhere, or with no amount", () => {
    expect(saveQuickOp(op({ act: "move", to: "n" })).ok).toBe(false);
    expect(saveQuickOp(op({ act: "move", to: "gone" })).ok).toBe(false);
    expect(saveQuickOp(op({ pick: "gone|MRU" })).ok).toBe(false);
    for (const amount of [undefined, 0, -5, Number.NaN]) expect(saveQuickOp(op({ amount })).ok).toBe(false);
    expect(now().b!.MRU).toBe(100_000);
  });
  it("the card's top-up from بينانس loses 0.01", () => {
    saveQuickOp(op({ act: "topup", pick: "card|USD", amount: 50, ok: true }));
    saveQuickOp(op({ act: "topup", pick: "card|USD", amount: 50, ok: true }));
    expect(loadCardTopUps()).toHaveLength(1);
    expect(now().card!.USD).toBe(49.99);
    expect(now().n!.USD).toBe(450);
  });
  it("🔶 nothing leaves بينانس without his yes, whatever comes from the phone", () => {
    for (const o of [{ act: "topup", pick: "card|USD" }, { act: "out", pick: "n|USD" }, { act: "move", pick: "n|USD", to: "cash" }] as Partial<QuickOp>[]) expect(saveQuickOp(op({ ...o, amount: 12 })).ok).toBe(false);
    expect(now().n!.USD).toBe(500);
    expect(saveQuickOp(op({ act: "in", pick: "n|USD", amount: 12 })).ok).toBe(true);
    expect(saveQuickOp(op({ id: "quick-0002", act: "out", pick: "n|USD", amount: 12, ok: true })).ok).toBe(true);
    expect(now().n!.USD).toBe(500);
  });
});

describe("➕ a new customer from «كلاص» (his Jan 1 2027 ask)", () => {
  const person = (o: Partial<QuickOp>) => op({ id: "person-0001", act: "person", pick: "|", amount: undefined, ...o });
  const clients = () => Object.values(JSON.parse(window.localStorage.getItem("starnet_clients_v1") ?? "{}") as Record<string, { id: string; name: string; phone?: string; noName?: boolean }>);
  const numbers = () => JSON.parse(window.localStorage.getItem("starnet_client_numbers_v1") ?? "{}") as Record<string, { n: number }>;

  it("is added once, with the number their contact has already", () => {
    window.localStorage.setItem("starnet_client_numbers_v1", JSON.stringify({ "held:7": { n: 7, at: "2026-12-01" }, old: { n: 1, at: "2026-12-01" } }));
    const o = person({ name: "SL-KIT 07 زبون تجريبي", phone: "33000001", chat: "SL-KIT 07 زبون تجريبي" });
    expect(cleanOps([o])).toHaveLength(1);
    expect(saveQuickOp(o)).toMatchObject({ ok: true });
    expect(saveQuickOp(o).text).toContain("موجود من قبل");
    expect(clients()).toHaveLength(1);
    expect(clients()[0]).toMatchObject({ name: "زبون تجريبي", phone: "22233000001" });
    expect(numbers()[clients()[0]!.id]!.n).toBe(7);
  });

  it("with the phone alone; and no number before he agreed to the numbering", () => {
    expect(saveQuickOp(person({ name: "", phone: "22233000002" })).ok).toBe(true);
    expect(clients()[0]).toMatchObject({ name: "22233000002", noName: true });
    expect(numbers()).toEqual({});
    expect(saveQuickOp(person({ name: " ", phone: "" })).ok).toBe(false);
  });
});

describe("📈 a debt on a customer, and money from a checked receipt", () => {
  const REF = "0526123011200512345";
  const devices = [{ id: "d1", name: "جهاز تجريبي", clientId: "c1" }, { id: "d2", name: "بلا زبون" }] as StarlinkAccountSummary[];
  beforeEach(() => window.localStorage.setItem("starnet_clients_v1", JSON.stringify({ c1: { id: "c1", name: "زبون تجريبي", createdAt: "" } })));
  beforeEach(() => window.localStorage.setItem("starnet_currencies_v1", JSON.stringify({ MRU: { code: "MRU", name: "أوقية", rateFromUsd: 40 } })));
  const debt = (o: Partial<QuickOp> = {}) => saveQuickOp(op({ act: "debt", to: "d1", amount: 28_000, ...o }), devices);

  it("leaves the bank and the customer owes it, once", () => {
    expect(debt()).toMatchObject({ ok: true, text: "📈 دين على زبون تجريبي" });
    expect(debt().ok).toBe(true);
    expect(loadPartyAdjustments()).toHaveLength(1);
    expect(loadPartyAdjustments()[0]).toMatchObject({ id: "quick-0001", partyId: "c1", direction: "owesUs", amount: 28_000, currencyCode: "MRU", accountId: "b", paymentMethod: "bankily" });
    expect(now().b!.MRU).toBe(72_000);
  });
  it("in cash it leaves الكاش, linked to the debt", () => {
    debt({ pick: "cash|MRU", amount: 300 });
    debt({ pick: "cash|MRU", amount: 300 });
    expect(loadCashEntries().map((e) => [e.kind, e.amount, e.sourceId])).toEqual([["out", 300, "quick-0001"]]);
  });
  it("never on a device with no customer", () => {
    expect(debt({ to: "d2" })).toMatchObject({ ok: false });
    expect(debt({ to: "gone" }).ok).toBe(false);
    expect(loadPartyAdjustments()).toHaveLength(0);
  });
  it("👤 a customer with no device: the payment and the debt go on their own account, once, and say whose statement to send", () => {
    const pay = (o: Partial<QuickOp> = {}) => saveQuickOp(op({ id: "quick-0005", act: "client", to: "client:c1", amount: 5000, ref: REF, ...o }));
    expect(pay()).toMatchObject({ ok: true, text: "👤 دفعة زبون: زبون تجريبي", of: { clientId: "c1" }, paidBy: { clientId: "c1", amount: 5000, method: "bankily" } });
    const again = pay();
    expect(again.ok).toBe(true);
    expect(again).not.toHaveProperty("of");
    expect(loadPartyAdjustments()).toHaveLength(1);
    expect(loadPartyAdjustments()[0]).toMatchObject({ id: "quick-0005", partyId: "c1", direction: "weOwe", amount: 5000, accountId: "b", paymentMethod: "bankily", receiptRef: REF });
    expect(now().b!.MRU).toBe(105_000);
    expect(usedReceipt(op({ id: "quick-0006", ref: REF }), new Map())).toMatchObject({ ok: false });
    expect(debt({ id: "quick-0007", to: "client:c1", amount: 2000 })).toMatchObject({ ok: true, of: { clientId: "c1" } });
    expect(now().b!.MRU).toBe(103_000);
    expect(pay({ id: "quick-0008", to: "client:gone" }).ok).toBe(false);
    pay({ id: "quick-0009", pick: "cash|MRU", amount: 300 });
    expect(loadCashEntries().map((e) => [e.kind, e.amount, e.sourceId])).toEqual([["in", 300, "quick-0009"]]);
  });
  it("a receipt becomes one record, on its own day, and is refused the second time", () => {
    const names = new Map([["d1", "جهاز تجريبي"]]);
    const first = op({ act: "in", amount: 28_000, ref: REF, bank: "bankily", on: "2026-12-29T11:20:05" });
    expect(usedReceipt(first, names)).toBeNull();
    saveQuickOp(first, devices);
    expect(loadIncome()[0]).toMatchObject({ receiptRef: REF, date: "2026-12-29", accountId: "b" });
    expect(usedReceipt(first, names)).toBeNull(); // handed over again: it finds itself
    const second = op({ id: "quick-0002", act: "client", to: "d1", amount: 28_000, ref: REF });
    expect(usedReceipt(second, names)).toMatchObject({ ok: false });
    window.localStorage.setItem("starnet_personal_income_v1", "[]");
    expect(usedReceipt(second, names)).toBeNull();
    saveQuickOp(second, devices);
    expect(loadLedgerStore().d1![0]!.receiptRef).toBe(REF);
    debt({ id: "quick-0003", ref: "0526123011200599999" });
    expect(usedReceipt(op({ id: "quick-0004", ref: "0526123011200599999" }), names)).toMatchObject({ text: expect.stringContaining("دين على «زبون تجريبي»") });
  });
  it("a day still to come on it is not believed", () => {
    saveQuickOp(op({ act: "out", ref: REF, on: "2027-01-05" }));
    expect(loadPersonalExpenses()[0]).toMatchObject({ date: "2026-12-30", receiptRef: REF });
  });
});

describe("👤 دفعة زبون from the screen", () => {
  const devices = [{ id: "d1", name: "جهاز تجريبي", expectedEmail: "demo@example.com" }] as StarlinkAccountSummary[];
  const pay = (o: Partial<QuickOp> = {}) => saveQuickOp(op({ act: "client", to: "d1", amount: 4500, ...o }), devices);
  beforeEach(() => window.localStorage.setItem("starnet_currencies_v1", JSON.stringify({ MRU: { code: "MRU", name: "أوقية", rateFromUsd: 40 }, SIFA: { code: "SIFA", name: "سيفا", rateFromUsd: 600 } })));
  it("goes on his device by the bank's own way, and into the bank, once", () => {
    const first = pay();
    expect(first).toMatchObject({ ok: true, paid: { deviceId: "d1", amount: 4500, currency: "MRU", method: "bankily" } });
    const again = pay();
    expect(again.ok && !again.paid).toBe(true);
    expect(loadLedgerStore().d1).toHaveLength(1);
    expect(loadLedgerStore().d1![0]).toMatchObject({ id: "quick-0001", kind: "credit", amount: 4500, currency: "MRU", paymentMethod: "bankily", date: "2026-12-30" });
    expect(loadCashEntries()).toHaveLength(0);
    expect(loadIncome()).toHaveLength(0);
    expect(now().b!.MRU).toBe(104_500);
  });
  it("in cash it enters الكاش", () => {
    pay({ pick: "cash|MRU", amount: 700 });
    expect(loadCashEntries().map((e) => [e.kind, e.amount])).toEqual([["in", 700]]);
    expect(now().cash!.MRU).toBe(700);
  });
  it("أورانج: فرانك typed, سيفا kept, the customers' rate locked on it", () => {
    window.localStorage.setItem("starnet_customer_sifa_rate_v1", JSON.stringify({ mruPer1000: 70, updatedAt: "" }));
    pay({ pick: "o|SIFA", amount: 5000 });
    expect(loadLedgerStore().d1![0]).toMatchObject({ amount: 1000, currency: "SIFA", paymentMethod: "orange", sifaMruPer1000: 70 });
  });
  it("never on a device that is gone, nor from بينانس", () => {
    expect(pay({ to: "x" }).ok).toBe(false);
    expect(pay({ to: undefined }).ok).toBe(false);
    expect(pay({ pick: "n|USD" }).ok).toBe(false);
    expect(saveQuickOp(op({ act: "client", to: "d1" }), [{ ...devices[0]!, deletedAt: "2026-12-01" }]).ok).toBe(false);
    expect(loadLedgerStore().d1).toBeUndefined();
  });
});

describe("💱 شراء USDT", () => {
  it("from one bank", () => {
    expect(saveQuickOp(op({ act: "usdt", amount: undefined, paid: [{ place: "b", amount: 43_000 }, { place: "s", amount: 0 }], received: 100 })).ok).toBe(true);
    expect(loadExchanges()).toHaveLength(1);
    expect([now().b!.MRU, now().s!.MRU, now().n!.USD]).toEqual([57_000, 50_000, 600]);
  });
  it("from both together: the dollars are shared, and add up exactly", () => {
    const both = op({ act: "usdt", amount: undefined, paid: [{ place: "b", amount: 30_000 }, { place: "s", amount: 13_000 }], received: 99.99 });
    saveQuickOp(both);
    saveQuickOp(both);
    expect(loadExchanges().map((e) => e.received)).toEqual([69.76, 30.23]);
    expect(now().n!.USD).toBe(599.99);
  });
  it("from a receipt he sent: on its day, with its number, and never twice", () => {
    const paid = op({ act: "usdt", amount: 43_000, paid: [{ place: "b", amount: 43_000 }], received: 100, ref: "0926122914200000451", bank: "bankily", on: "2026-12-29T14:20:00" });
    expect(usedReceipt(paid, new Map())).toBeNull();
    expect(saveQuickOp(paid).ok).toBe(true);
    expect(usedReceipt(paid, new Map())).toBeNull(); // handed over again: itself
    expect(saveQuickOp(paid).ok).toBe(true);
    expect(loadExchanges()).toHaveLength(1);
    expect(loadExchanges()[0]).toMatchObject({ id: paid.id, date: "2026-12-29", receiptRef: paid.ref, paid: 43_000, received: 100 });
    expect(receiptOf(paid)).toMatchObject({ out: true, amount: 43_000 });
    expect(usedReceipt(op({ id: "quick-0099", ref: paid.ref }), new Map())).toMatchObject({ ok: false, text: expect.stringContaining("شراء USDT") });
    const changed = updateExchange(loadExchanges(), paid.id, { ...loadExchanges()[0]!, received: 101 });
    expect(changed.ok && changed.exchange.receiptRef).toBe(paid.ref);
  });
  it("shares always add up", () => {
    expect(shareReceived([1, 1, 1], 10)).toEqual([3.33, 3.33, 3.34]);
  });
  it("says what is missing", () => {
    expect(saveQuickOp(op({ act: "usdt", paid: [], received: 5 }))).toEqual({ ok: false, text: "اكتب كم دفعت" });
    expect(saveQuickOp(op({ act: "usdt", paid: [{ place: "b", amount: 5 }] })).ok).toBe(false);
    expect(loadExchanges()).toHaveLength(0);
  });
});

describe("the bank's notification he filled it from", () => {
  const notice = { id: "bankily|1|x", app: "bankily" as const, title: "Transfert d'argent", text: "Montant : 4500 MRU\nBeneficiaire : DEMO NAME,20000002\nID de transaction : 14261230000000011", at: AT };
  it("is answered in «عمليات البنوك», and the number holds it once", async () => {
    const since = "2026-12-30T00:00:00Z";
    answerNotices([notice.id], "➖ مصروف", { notices: [notice], card: [{ id: "k1", kind: "received", amountUsd: 9, sender: "", at: AT }] });
    expect(pendingSuggestions(loadBankInbox())).toHaveLength(0);
    expect(loadBankInbox().suggestions[0]).toMatchObject({ status: "done", outcome: "➖ مصروف" });
    expect(loadCardDeposits()).toHaveLength(0); // not his answer: left where it was
    saveQuickOp(op({ amount: 45_000 }));
    expect((await readLineChoices(since)).find((r) => r.id === "b|MRU")?.value).toBe(55_000);
  });
  it("the card's deposit too", () => {
    answerNotices(["k1"], "x", { notices: [], card: [{ id: "k1", kind: "received", amountUsd: 9, sender: "", at: AT }] });
    expect(loadCardDeposits()[0]!.status).toBe("recorded");
  });
});

describe("what each icon offers", () => {
  const input = { book, movements: [], moves: [{ id: "a", place: "b", currency: "MRU", signed: -36_000, at: AT, who: "DEMO" }, { id: "c", place: "n", currency: "USD", signed: 84, at: AT }, { id: "f", place: "o", currency: "SIFA", signed: 200, at: AT }] };
  it("by place", () => {
    expect(lineForm(input, "b|MRU").acts).toEqual(["out", "usdt", "client", "debt", "repin", "repout", "in", "move"]);
    expect(lineForm(input, "n|USD").acts).toEqual(["usdt", "topup", "out", "debt", "repout", "in", "move"]);
    expect(lineForm(input, "card|USD").acts).toEqual(["topup"]);
    expect(lineForm(input, "card|USD").asks).toMatchObject({ acts: ["topup"], name: "محفظة بينانس", unit: "$" });
    expect(lineForm(input, "n|USD").asks!.acts).toEqual(["topup", "out", "debt", "repout", "move"]);
    expect(lineForm(input, "b|MRU").asks).toBeUndefined();
    expect(lineForm(input, "b|MRU").to.map((t) => t.id)).toEqual(["cash", "s"]);
    expect(lineForm(input, "b|MRU").said[0]).toMatchObject({ id: "a", dir: "out", amount: 36_000 });
    expect(lineForm(input, "o|SIFA").said[0]!.amount).toBe(1000);
  });
  it("🔶 a withdrawal seen in Binance: its place even when it has no icon, and what already left it", () => {
    const now = AT + 60_000;
    const out = { id: "n:x", kind: "transfer" as const, place: "n", direction: "out" as const, amount: 45, currency: "USD", date: "2026-12-30", createdAt: new Date(AT).toISOString(), ref: { kind: "card-move", id: "x" }, label: "شحن بطاقة KAST" };
    const with45 = { ...input, movements: [...input.movements, out, { ...out, id: "n:old", createdAt: "2026-12-01T00:00:00Z" }] };
    const f = binanceForm(with45, lineChoices(with45), now)!;
    expect(f.row.id).toBe("n|USD");
    expect(f.row.form.acts).toContain("topup");
    expect(f.outs).toHaveLength(1);
    expect(f.outs[0]).toMatchObject({ v: 45, at: AT });
    expect(f.outs[0]!.label).toContain("شحن بطاقة KAST");
  });
  it("USDT: his two banks, what left them, what came", () => {
    const u = usdtForm(input, 430.456)!;
    expect(u.from.map((f) => [f.id, f.said.length])).toEqual([["b", 1], ["s", 0]]);
    expect(u.said[0]!.amount).toBe(84);
    expect(u.average).toBe(430.46);
    expect(usdtForm({ ...input, book: { ...book, accounts: book.accounts.filter((a) => a.id !== "n") } }, 1)).toBeNull();
  });
  it("seven places, each its colour, short numbers", () => {
    expect(LINE_MOST).toBe(7);
    expect(placeColor("🟢", "b")).not.toBe(placeColor("🟣", "s"));
    expect(placeColor("🏠", "x")).toMatch(/^#/);
    expect([shortAmount(-25290.47), shortAmount(550.21), shortAmount(903240)]).toEqual(["-25,290", "550.21", "903,240"]);
    expect(["محفظة بينانس", "بطاقة KAST", "أورانج موني (مالي)", "كاش سيفا", "الكاش", "بنكيلي"].map(shortName)).toEqual(["بينانس", "KAST", "أورانج", "كاش سيفا", "الكاش", "بنكيلي"]);
  });
  it("the total in أوقية: each currency by its rate, فرانك by its سيفا, and a missing rate is said", () => {
    const rows = lineChoices({ ...input, moves: [] }).filter((r) => r.id !== "cash|MRU" && r.id !== "card|USD");
    // 100,000 + 50,000 + 500 $ × 40 + 1000 سيفا ÷ 500 × 40
    const t = lineTotal(rows, book, { MRU: 40, SIFA: 500 })!;
    expect(t.row).toMatchObject({ value: 170_080, text: "170,080", tag: "المجموع", unit: "أوقية" });
    expect(t.lines.find((l) => l.includes("أورانج"))).toContain("80");
    const short = lineTotal(rows, book, { MRU: 40 })!;
    expect(short.row).toMatchObject({ value: 170_000, tag: "مجموع ناقص" });
    expect(short.lines.join()).toContain("لا سعر صرف");
    expect(lineTotal(rows.slice(0, 1), book, { MRU: 40 })).toBeNull();
  });
  it("«أخرى» first, then what he uses", () => {
    const all = ["food", "car", "other"].map((id) => ({ id, name: id }));
    expect(usualChoices(all, [{ categoryId: "car", createdAt: new Date(AT).toISOString() }], AT).map((c) => c.id)).toEqual(["other", "car", "food"]);
  });
  it("only well-made operations are taken from the phone", () => {
    expect(cleanOps([op({}), { id: "x" }, null, op({ act: "steal" as QuickOp["act"] })])).toHaveLength(1);
    expect(cleanOps("x")).toEqual([]);
  });
});

describe("his phone only", () => {
  it("a phone in no team, or the team's main one - never another member's", () => {
    expect(lineAllowed()).toBe(true);
    const link = (memberId: string) => window.localStorage.setItem("starnet.deviceLink", JSON.stringify({ apiKey: "demo", projectId: "demo", spaceId: "demo", key: "demo", memberId }));
    link("phone");
    expect(lineAllowed()).toBe(true);
    link("m2");
    expect(lineAllowed()).toBe(false);
  });
});

describe("🧾 a checked receipt on a phone without the icons", () => {
  const link = (memberId: string) => window.localStorage.setItem("starnet.deviceLink", JSON.stringify({ apiKey: "demo", projectId: "demo", spaceId: "demo", key: "demo", memberId }));
  /** The phone: what it was told, and what he wrote on it. */
  const phone = (ops: QuickOp[] = []) => {
    const told: Record<string, unknown>[] = [];
    (window as unknown as Record<string, unknown>).StarnetLinkBg = {
      moneyLine: (arg: string) => {
        const ask = arg ? (JSON.parse(arg) as Record<string, unknown>) : { do: "off" };
        told.push(ask);
        return JSON.stringify({ canOverlay: true, canNotify: true, running: false, ...(ask.do === "take" ? { ops } : {}) });
      },
    };
    return told;
  };

  it("another manager's phone gets the places by name: no balance, no amount, only people's money", async () => {
    link("m2");
    const told = phone();
    await refreshMoneyLine(true);
    const places = told.find((t) => t.do === "places")!;
    const rows = places.rows as { id: string; bank?: string; form: { acts: string[] } }[];
    expect(rows.find((r) => r.bank === "orange")).toMatchObject({ id: "o|SIFA", form: { acts: ["client", "debt", "repin", "repout"] } });
    expect(rows.some((r) => r.id.startsWith("n|"))).toBe(false);
    for (const r of rows) expect(Object.keys(r)).not.toEqual(expect.arrayContaining(["value"]));
    expect(JSON.stringify(places)).not.toMatch(/100,?000|50,?000|"text"|"value"|"has"|بينانس/);
  });

  it("his own phone with the icons off records everything but what takes from بينانس", () => {
    const rows = recordPlaces(book as unknown as AccountsBook, false);
    expect(rows.find((r) => r.id === "b|MRU")!.form.acts).toEqual(["out", "client", "debt", "repin", "repout", "in", "move"]);
    expect(rows.some((r) => r.id.startsWith("n|"))).toBe(false);
  });

  it("what another manager wrote over WhatsApp is recorded there, once", async () => {
    link("m2");
    window.localStorage.setItem("starnet_clients_v1", JSON.stringify({ c1: { id: "c1", name: "زبون تجريبي" } }));
    const mine = op({ act: "client", to: "client:c1", pick: "o|SIFA", amount: 117_500, ref: "PP000000.0000.A00001", bank: "orange" });
    phone([mine]);
    expect(await takeQuickOps(async () => {})).toBe(1);
    await takeQuickOps(async () => {});
    expect(loadPartyAdjustments()).toMatchObject([{ partyId: "c1", direction: "weOwe", amount: 23_500, currencyCode: "SIFA", receiptRef: "PP000000.0000.A00001" }]);
  });

  it("in the app's own list: the devices of the one «كلاص» knew", () => {
    const list = [{ id: "d1", clientId: "c1" }, { id: "d2", clientId: "c2" }, { id: "d3", clientId: "c1", deletedAt: "x" }];
    expect(devicesOfPick("client:c1", list)).toEqual(["d1"]);
    expect(devicesOfPick("d2", list)).toEqual(["d2"]);
    expect(devicesOfPick(undefined, list)).toEqual([]);
  });
});
