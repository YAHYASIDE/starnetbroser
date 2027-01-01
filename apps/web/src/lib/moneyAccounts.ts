/**
 * 🏦 حساباتي البنكية والمحافظ (بنكيلي، مصرفي، سداد، أورانج موني…) - each one's balance derived,
 * never stored as a counter: the balance typed when it was added (its opening), plus everything
 * that went through it since (customers' device payments by its method, my income / expenses /
 * debts recorded on it, supplier / representative payments recorded from a bank notification,
 * transfers between my own accounts) plus «تصحيح الرصيد» entries when the real app shows a
 * different figure.
 */

import type { CashEntry, CashEntryList, CashSourceKind, CreateCashEntryInput } from "./cashStore";
import type { LedgerByAccount, PaymentMethod } from "./ledgerStore";
import type { PartyAdjustment } from "./partyBalanceStore";
import type { RepSettlement } from "./repStore";

export interface MoneyAccount {
  id: string;
  name: string;
  icon: string;
  currencyCode: string;
  /** Customers' device payments with this method land here (instead of الكاش). */
  method?: PaymentMethod;
  /** The phone number it's on (shown only). */
  number?: string;
  /** False for a ready-made account whose real balance hasn't been typed yet. */
  balanceSet?: boolean;
  /** 💵 A cash wallet in its currency («كاش سيفا»): a customer's payment in this currency whose
   * method's app runs in another one lands here (a SIFA payment left on «بنكيلي»). */
  cashWallet?: boolean;
  /** The real balance when it was added, on `openingDate` (yyyy-mm-dd). */
  openingBalance: number;
  openingDate: string;
  createdAt: string;
}

/** «تصحيح الرصيد»: the difference between the real app and what was derived (signed). */
export interface AccountAdjustment {
  id: string;
  accountId: string;
  amount: number;
  /** The currency it corrects - the account's own one when absent (every older adjustment). */
  currencyCode?: string;
  date: string;
  note?: string;
  /** Posted by «🔄 البداية من جديد» (zeroing every account) - removed together by its undo. */
  fromReset?: boolean;
  /** 🏦 «اجعله مثل البنك» on «كلاص»: the bank's page was read at this time (ISO) - what the bank did later is not inside it. */
  seenAt?: string;
  createdAt: string;
}

/** 🔁 Money moved between two of my own accounts (e.g. GIMTEL سداد → بنكيلي): minus from one, plus
 * to the other - neither income nor expense. */
export interface AccountTransfer {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  currencyCode: string;
  date: string;
  note?: string;
  /** 🧾 The bank receipt it was recorded from (lib/receiptMoney.ts): the same receipt is never recorded twice. */
  receiptRef?: string;
  createdAt: string;
}

export interface AccountsBook {
  accounts: MoneyAccount[];
  adjustments: AccountAdjustment[];
  transfers?: AccountTransfer[];
  /** The ready-made accounts were added once (never again, even if deleted). */
  seeded?: boolean;
  /** «كاش سيفا» was introduced after the first seed and added once to older books (never re-added). */
  seededCashSifa?: boolean;
}

export const EMPTY_ACCOUNTS_BOOK: AccountsBook = { accounts: [], adjustments: [] };

/** A record that moved money through an account: + in, − out (in the account's currency). */
export interface AccountFlow {
  accountId?: string;
  currencyCode: string;
  date: string;
  /** Signed. */
  amount: number;
}

function newId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random()}`;
}

export interface AccountInput {
  name: string;
  icon: string;
  currencyCode: string;
  method?: PaymentMethod;
  number?: string;
  cashWallet?: boolean;
  openingBalance: number;
  openingDate: string;
}

export type AccountResult = { ok: true; book: AccountsBook; account: MoneyAccount } | { ok: false; message: string };

export function addMoneyAccount(book: AccountsBook, input: AccountInput, now = new Date()): AccountResult {
  const name = input.name.trim();
  if (!name) return { ok: false, message: "اكتب اسم الحساب" };
  if (book.accounts.some((a) => a.name === name)) return { ok: false, message: "هذا الحساب موجود" };
  if (!Number.isFinite(input.openingBalance)) return { ok: false, message: "اكتب الرصيد الحالي" };
  if (input.method && book.accounts.some((a) => a.method === input.method)) return { ok: false, message: "طريقة الدفع هذه مربوطة بحساب آخر" };
  const account: MoneyAccount = {
    id: newId("acc"),
    name,
    icon: input.icon.trim() || "🏦",
    currencyCode: input.currencyCode,
    ...(input.method ? { method: input.method } : {}),
    ...(input.cashWallet ? { cashWallet: true } : {}),
    ...(input.number ? { number: input.number } : {}),
    openingBalance: input.openingBalance,
    openingDate: input.openingDate,
    createdAt: now.toISOString(),
  };
  return { ok: true, book: { ...book, accounts: [...book.accounts, account] }, account };
}

export function deleteMoneyAccount(book: AccountsBook, id: string): AccountsBook {
  return { ...book, accounts: book.accounts.filter((a) => a.id !== id), adjustments: book.adjustments.filter((x) => x.accountId !== id) };
}

/** A counting unit some wallets show instead of their own currency: أورانج موني (مالي) and نيتا
 * (النيجر) run in «فرانك» even though the account's currency is سيفا (his rate: 5 فرانك = 1 سيفا).
 * The balance is still stored and totalled in the account's own currency - this only changes how it
 * is typed and shown, so the rest of «حسابي» (totals, transfers, customers' payments) is untouched. */
export interface AccountDisplayUnit {
  label: string;
  /** How many display units equal one unit of the account's currency (5 فرانك per 1 سيفا). */
  perCurrencyUnit: number;
}

/** His rate: 5 فرانك = 1 سيفا. */
export const FRANC_PER_SIFA = 5;

/** The display unit for an account, or null when it is shown in its own currency. Orange Money /
 * Nita (SIFA wallets) are typed and shown in «فرانك». */
export function accountDisplayUnit(account: Pick<MoneyAccount, "currencyCode" | "method">): AccountDisplayUnit | null {
  if (account.currencyCode === "SIFA" && (account.method === "orange" || account.method === "nita")) {
    return { label: "فرانك", perCurrencyUnit: FRANC_PER_SIFA };
  }
  return null;
}

/** account-currency amount → the number shown/typed in the display unit (سيفا → فرانك: ×5). */
export function toDisplayAmount(accountAmount: number, unit: AccountDisplayUnit): number {
  return accountAmount * unit.perCurrencyUnit;
}

/** A number typed in the display unit → the account-currency amount to store (فرانك → سيفا: ÷5). */
export function toAccountAmount(displayAmount: number, unit: AccountDisplayUnit): number {
  return displayAmount / unit.perCurrencyUnit;
}

/** His own receiving numbers (public: on every statement) - money sent to another number is not his. */
export const OWN_NUMBERS = ["22227268", "74646158"];

/** Those and every number written on his accounts in «حسابي». */
export function myMoneyNumbers(book: AccountsBook): string[] {
  return Array.from(new Set([...OWN_NUMBERS, ...book.accounts.map((a) => a.number ?? "").filter(Boolean)]));
}

/** The operator's own apps and wallets (KAST is the card, tracked on its own). */
export const DEFAULT_ACCOUNTS: Omit<AccountInput, "openingBalance" | "openingDate">[] = [
  { name: "بنكيلي", icon: "🟢", currencyCode: "MRU", method: "bankily", number: "22227268" },
  { name: "مصرفي", icon: "🔵", currencyCode: "MRU", method: "masrvi", number: "22227268" },
  { name: "سداد", icon: "🟣", currencyCode: "MRU", method: "sedad", number: "22227268" },
  { name: "كليك", icon: "🔴", currencyCode: "MRU", number: "22227268" },
  { name: "أمانتي", icon: "🟤", currencyCode: "MRU", number: "22227268" },
  { name: "أورانج موني (مالي)", icon: "🟠", currencyCode: "SIFA", method: "orange", number: "74646158" },
  { name: "نيتا (النيجر)", icon: "🟡", currencyCode: "SIFA", method: "nita", number: "22227268" },
  { name: "محفظة بينانس", icon: "🔶", currencyCode: "USD" },
  CASH_SIFA_PRESET(),
];

/** 💵 نقد السيفا في يده (منفصل عن «الكاش» بالأوقية) - محفظة بلا طريقة دفع، رصيدها يدوي + تحويلات. */
function CASH_SIFA_PRESET(): Omit<AccountInput, "openingBalance" | "openingDate"> {
  return { name: "كاش سيفا", icon: "💵", currencyCode: "SIFA", cashWallet: true };
}

/** A cash wallet - flagged, or the «كاش سيفا» preset added before the flag existed. */
export function isCashWallet(account: Pick<MoneyAccount, "cashWallet" | "method" | "name">): boolean {
  return Boolean(account.cashWallet) || (!account.method && account.name === "كاش سيفا");
}

/** The ready-made accounts, once, each waiting for its real balance. */
export function seedDefaultAccounts(book: AccountsBook, today: string, now = new Date()): AccountsBook {
  let next = book;
  const addPreset = (preset: Omit<AccountInput, "openingBalance" | "openingDate">) => {
    if (next.accounts.some((a) => a.name === preset.name || (preset.method && a.method === preset.method))) return;
    const made = addMoneyAccount(next, { ...preset, openingBalance: 0, openingDate: today }, now);
    if (made.ok) next = { ...made.book, accounts: made.book.accounts.map((a) => (a.id === made.account.id ? { ...a, balanceSet: false } : a)) };
  };
  if (!next.seeded) {
    next = { ...next, seeded: true };
    for (const preset of DEFAULT_ACCOUNTS) addPreset(preset);
  }
  // One-time: introduce «كاش سيفا» to books seeded before it existed (never re-added once deleted).
  if (!next.seededCashSifa) {
    next = { ...next, seededCashSifa: true };
    addPreset(CASH_SIFA_PRESET());
  }
  return next === book ? book : next;
}

/** The first real balance of a ready-made account: it becomes its opening, from today. */
export function setOpeningBalance(book: AccountsBook, accountId: string, amount: number, today: string): { ok: true; book: AccountsBook } | { ok: false; message: string } {
  if (!Number.isFinite(amount)) return { ok: false, message: "اكتب الرصيد الحقيقي" };
  return {
    ok: true,
    book: { ...book, accounts: book.accounts.map((a) => (a.id === accountId ? { ...a, openingBalance: amount, openingDate: today, balanceSet: true } : a)) },
  };
}

/**
 * Where a customer's device payment lands: the bank/wallet of its method when it runs in the
 * payment's currency. A payment in another currency (a SIFA payment left on the default «بنكيلي»,
 * which is أوقية only) goes to that currency's cash wallet («💵 كاش سيفا» - his Oct 2026 choice).
 * null = الكاش (no linked app, or no cash wallet in that currency).
 */
export function devicePaymentAccountId(entry: { paymentMethod?: PaymentMethod; currency: string }, accounts: MoneyAccount[]): string | null {
  if (!entry.paymentMethod) return null;
  const linked = accounts.find((a) => a.method === entry.paymentMethod);
  if (!linked) return null;
  if (linked.currencyCode === entry.currency) return linked.id;
  return accounts.find((a) => isCashWallet(a) && a.currencyCode === entry.currency)?.id ?? null;
}

/** 💵 From this moment the cash a business record brings or takes («دفعة جهاز» نقدًا, a rep's handover
 * or commission, a customer's / supplier's «إضافة رصيد», an invoice) in a currency that has a cash
 * wallet («كاش سيفا») belongs to that wallet, not to «الكاش» (his Oct 11 2026 choice «كل سيفا نقدًا
 * لكاش سيفا»: a rep's 700 سيفا cash raised the «كاش سيفا» line but was missing from the wallet's
 * statement). It is still its الكاش entry (deleted with its record); only where it counts moves.
 * Entries he aims at الكاش himself (transfers, purchases, remittances, his own income/expenses, a
 * correction, one typed on the الكاش page) stay in الكاش, and older entries never move. */
export const CASH_WALLET_FROM = "2026-10-11T00:00:00.000Z";

const WALLET_CASH_SOURCES = new Set<CashSourceKind>(["device-payment", "rep-settlement", "party-balance", "rep-ledger"]);

/** The cash wallet a الكاش entry counts in (see CASH_WALLET_FROM), or null = «الكاش». */
export function cashEntryWalletId(entry: Pick<CashEntry, "currencyCode" | "createdAt" | "invoiceId" | "sourceKind">, accounts: MoneyAccount[]): string | null {
  if (!(entry.createdAt >= CASH_WALLET_FROM)) return null;
  if (!entry.invoiceId && !(entry.sourceKind && WALLET_CASH_SOURCES.has(entry.sourceKind))) return null;
  return cashWalletId(entry.currencyCode, accounts);
}

/** The cash wallet holding cash in `currency` («كاش سيفا» for سيفا), or null = «الكاش». */
export function cashWalletId(currency: string, accounts: MoneyAccount[]): string | null {
  return accounts.find((a) => isCashWallet(a) && a.currencyCode === currency)?.id ?? null;
}

/** 💳 Where a KAST top-up comes from by default (his Oct 12 2026 rule «شحن البطاقة دائما يكون من بينانس»):
 * the «محفظة بينانس» wallet, else null = الكاش. He can still pick another place. */
export function defaultCardTopUpAccountId(accounts: MoneyAccount[]): string | null {
  return accounts.find(isBinanceAccount)?.id ?? null;
}

export function isBinanceAccount(account: Pick<MoneyAccount, "name"> | undefined): boolean {
  return /بينانس|binance/i.test(account?.name ?? "");
}

/** 🏦 The app a payment method lands in, in that currency («بنكيلي» → the بنكيلي account) - picked in
 * «من أين تحرّك المال؟» as soon as the method is chosen (his Oct 12 2026 ask). null = none. */
export function methodAccountId(method: PaymentMethod | undefined, currency: string, accounts: MoneyAccount[]): string | null {
  if (!method || method === "cash") return null;
  return accounts.find((a) => a.method === method && a.currencyCode === currency)?.id ?? null;
}

/** «من أين تحرّك المال؟» for a payment method - «نقدًا» → "cash", an app → its account in that currency
 * (أورانج / نيتا with فرانك, بنكيلي with أوقية...), null = keep what is chosen. It follows the method
 * ALSO when the method changes by itself (a فرانك payment starts on أورانج موني) - his Oct 12 2026 report:
 * «فرانك + أورانج موني» still said «تدخل الكاش». */
export function methodSource(method: PaymentMethod | undefined, currency: string, accounts: MoneyAccount[]): string | null {
  if (method === "cash") return "cash";
  return methodAccountId(method, currency, accounts);
}

/** 💳 Binance keeps 0.01 $ of every KAST top-up (his Oct 12 2026 rule: 50 $ from بينانس = 49.99 $ on
 * the card). */
export const KAST_TOPUP_FEE_USD = 0.01;

/** What reaches the card for `paid` dollars sent from Binance. */
export function cardFromBinance(paid: number): number {
  return paid > KAST_TOPUP_FEE_USD ? Math.round((paid - KAST_TOPUP_FEE_USD) * 100) / 100 : 0;
}

/** What leaves Binance for `card` dollars on the card. */
export function binanceForCard(card: number): number {
  return card > 0 ? Math.round((card + KAST_TOPUP_FEE_USD) * 100) / 100 : 0;
}

/** The first day whose records count in the account: its opening day - or every day while its
 * real balance was never typed (a ready-made account like «كاش سيفا», opening 0 on the day it was
 * added, which would otherwise drop the payments routed to it before that day). */
export function countsFrom(account: Pick<MoneyAccount, "balanceSet" | "openingDate">): string {
  return account.balanceSet === false ? "" : account.openingDate;
}

/** Customers' device payments that land in `account` (see devicePaymentAccountId), from its
 * opening day on (+). `accounts` = every account of the book (to route a mismatched currency). */
export function devicePaymentFlows(ledger: LedgerByAccount, account: MoneyAccount, accounts: MoneyAccount[] = [account]): AccountFlow[] {
  const flows: AccountFlow[] = [];
  const from = countsFrom(account);
  for (const entries of Object.values(ledger)) {
    for (const e of entries) {
      if (e.kind !== "credit" || e.date < from) continue;
      if (devicePaymentAccountId(e, accounts) !== account.id) continue;
      flows.push({ accountId: account.id, currencyCode: e.currency, date: e.date, amount: e.amount });
    }
  }
  return flows;
}

/** The account's balance per currency (its own currency first; a flow in another one stays apart). */
export function accountBalance(book: AccountsBook, account: MoneyAccount, flows: AccountFlow[]): Record<string, number> {
  const out: Record<string, number> = { [account.currencyCode]: account.openingBalance };
  const add = (code: string, amount: number) => (out[code] = (out[code] ?? 0) + amount);
  const from = countsFrom(account);
  for (const f of flows) if (f.accountId === account.id && f.date >= from) add(f.currencyCode, f.amount);
  for (const a of book.adjustments) if (a.accountId === account.id) add(a.currencyCode ?? account.currencyCode, a.amount);
  for (const t of book.transfers ?? []) {
    if (t.date < from) continue;
    if (t.fromAccountId === account.id) add(t.currencyCode, -t.amount);
    if (t.toAccountId === account.id) add(t.currencyCode, t.amount);
  }
  for (const code of Object.keys(out)) out[code] = Math.round(out[code]! * 100) / 100;
  return out;
}

/** «تصحيح الرصيد»: records the difference so the derived balance equals what the app shows. */
export function correctBalance(
  book: AccountsBook,
  account: MoneyAccount,
  flows: AccountFlow[],
  actual: number,
  date: string,
  now = new Date(),
): { ok: true; book: AccountsBook } | { ok: false; message: string } {
  if (!Number.isFinite(actual)) return { ok: false, message: "اكتب الرصيد الحقيقي" };
  const current = accountBalance(book, account, flows)[account.currencyCode] ?? 0;
  const diff = Math.round((actual - current) * 100) / 100;
  if (diff === 0) return { ok: true, book };
  const adjustment: AccountAdjustment = { id: newId("adj"), accountId: account.id, amount: diff, date, note: "تصحيح الرصيد", createdAt: now.toISOString() };
  return { ok: true, book: { ...book, adjustments: [...book.adjustments, adjustment] } };
}

/** 🏦 «اجعله مثل البنك الآن» (his Jan 1 2027 ask): one correction of `diff` under the operation's own id, so it is never written twice. */
export function matchBank(book: AccountsBook, account: MoneyAccount, diff: number, x: { id: string; date: string; now: Date; seen?: number }): AccountsBook {
  const known: AccountsBook = account.balanceSet === false ? { ...book, accounts: book.accounts.map((a) => (a.id === account.id ? { ...a, balanceSet: true, openingDate: "" } : a)) } : book;
  if (Math.abs(diff) < 0.005 || book.adjustments.some((a) => a.id === x.id)) return known;
  const seenAt = x.seen && x.seen <= x.now.getTime() ? { seenAt: new Date(x.seen).toISOString() } : {};
  return { ...known, adjustments: [...known.adjustments, { id: x.id, accountId: account.id, amount: Math.round(diff * 100) / 100, date: x.date, note: "مثل البنك (كلاص)", ...seenAt, createdAt: x.now.toISOString() }] };
}

/** A correction taken back: the balance is again what it was without it. */
export function removeAdjustment(book: AccountsBook, id: string): AccountsBook {
  return { ...book, adjustments: book.adjustments.filter((a) => a.id !== id) };
}

/** الكاش as one side of a transfer (cash deposited at an agent, cash withdrawn): it has no
 * account of its own - its linked cash entry (sourceId = the transfer's id) moves الكاش. */
export const CASH_ACCOUNT_ID = "cash";

export type TransferResult = { ok: true; book: AccountsBook; transfer: AccountTransfer } | { ok: false; message: string };

export function addAccountTransfer(
  book: AccountsBook,
  input: { fromAccountId: string; toAccountId: string; amount: number; currencyCode: string; date: string; note?: string },
  now = new Date(),
): TransferResult {
  if (!input.fromAccountId || !input.toAccountId) return { ok: false, message: "اختر الحسابين" };
  if (input.fromAccountId === input.toAccountId) return { ok: false, message: "اختر حسابين مختلفين" };
  const exists = (id: string) => id === CASH_ACCOUNT_ID || book.accounts.some((a) => a.id === id);
  if (!exists(input.fromAccountId) || !exists(input.toAccountId)) return { ok: false, message: "الحساب غير موجود" };
  if (!Number.isFinite(input.amount) || input.amount <= 0) return { ok: false, message: "أدخل المبلغ" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, message: "اختر التاريخ" };
  const transfer: AccountTransfer = {
    id: newId("trf"),
    fromAccountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    amount: input.amount,
    currencyCode: input.currencyCode,
    date: input.date,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAt: now.toISOString(),
  };
  return { ok: true, book: { ...book, transfers: [...(book.transfers ?? []), transfer] }, transfer };
}

/** 🔁 A transfer moves one currency: between two currencies it's a purchase («💱 شراء عملة»). */
export function transferCurrencyError(fromCurrency: string, toCurrency: string): string | null {
  return fromCurrency === toCurrency ? null : "العملتان مختلفتان - هذا «💱 شراء عملة» وليس تحويلاً";
}

/** The الكاش entry of a transfer with الكاش (none for a transfer between two accounts). */
export function transferCashEntry(transfer: AccountTransfer, accountName: string): CreateCashEntryInput | null {
  const toCash = transfer.toAccountId === CASH_ACCOUNT_ID;
  if (!toCash && transfer.fromAccountId !== CASH_ACCOUNT_ID) return null;
  return {
    kind: toCash ? "in" : "out",
    amount: transfer.amount,
    currencyCode: transfer.currencyCode,
    date: transfer.date,
    category: toCash ? `سحب من ${accountName}` : `إيداع في ${accountName}`,
    ...(transfer.note ? { note: transfer.note } : {}),
    sourceId: transfer.id,
    sourceKind: "account-transfer",
  };
}

export function deleteAccountTransfer(book: AccountsBook, id: string): AccountsBook {
  return { ...book, transfers: (book.transfers ?? []).filter((t) => t.id !== id) };
}

/** Supplier / client balance entries and representative settlements that went through a bank /
 * wallet (their `accountId`), signed for that account: a payment I made (to a supplier, to a rep)
 * is −, money I received (a client's payment, a rep handing over, a supplier refund) is +. */
export function partyFlows(
  adjustments: Pick<PartyAdjustment, "accountId" | "partyKind" | "direction" | "amount" | "currencyCode" | "date">[],
  settlements: Pick<RepSettlement, "accountId" | "kind" | "amount" | "currencyCode" | "date">[],
): AccountFlow[] {
  const flows: AccountFlow[] = [];
  for (const a of adjustments) {
    if (!a.accountId) continue;
    // A client's «له» (he paid) or a supplier's «له» (money back) is money in; «عليه» is money out.
    const incoming = a.direction === "weOwe";
    flows.push({ accountId: a.accountId, currencyCode: a.currencyCode, date: a.date, amount: incoming ? a.amount : -a.amount });
  }
  for (const s of settlements) {
    if (!s.accountId) continue;
    flows.push({ accountId: s.accountId, currencyCode: s.currencyCode, date: s.date, amount: s.kind === "cashHandover" ? s.amount : -s.amount });
  }
  return flows;
}

/**
 * الكاش as cash in hand: the till's entries, without the customers' payments that went into a
 * linked bank/wallet (they're posted to the till as «دفعة جهاز», but the money is in the app).
 */
export function cashInHandEntries(cash: CashEntryList, ledger: LedgerByAccount, book: AccountsBook): CashEntryList {
  if (!book.accounts.some((a) => a.method || isCashWallet(a))) return cash;
  const bankPayments = bankPaymentIds(ledger, book.accounts);
  return cash.filter((c) => !(c.sourceKind === "device-payment" && c.sourceId && bankPayments.has(c.sourceId)) && !cashEntryWalletId(c, book.accounts));
}

/** Device payments whose money is in a bank / wallet of their method (their الكاش entry isn't cash). */
function bankPaymentIds(ledger: LedgerByAccount, accounts: MoneyAccount[]): Set<string> {
  const ids = new Set<string>();
  for (const entries of Object.values(ledger)) for (const e of entries) if (e.kind === "credit" && devicePaymentAccountId(e, accounts) !== null) ids.add(e.id);
  return ids;
}

/** 💵 The الكاش entries that count in a cash wallet (cashEntryWalletId) as that wallet's flows. */
export function cashWalletFlows(cash: CashEntryList, ledger: LedgerByAccount, accounts: MoneyAccount[]): AccountFlow[] {
  if (!accounts.some(isCashWallet)) return [];
  const bankPayments = bankPaymentIds(ledger, accounts);
  const flows: AccountFlow[] = [];
  for (const c of cash) {
    if (c.sourceKind === "device-payment" && c.sourceId && bankPayments.has(c.sourceId)) continue;
    const accountId = cashEntryWalletId(c, accounts);
    if (accountId) flows.push({ accountId, currencyCode: c.currencyCode, date: c.date, amount: c.kind === "in" ? c.amount : -c.amount });
  }
  return flows;
}

/**
 * «🔄 البداية من جديد»: one correction per account and currency that brings every bank/wallet to 0
 * today (tagged `fromReset`, removed together by undoAccountsReset). Nothing is deleted.
 * `balances` = each account's current derived balance (accountBalance).
 */
export function zeroAccountsBalances(book: AccountsBook, balances: Record<string, Record<string, number>>, date: string, now = new Date()): AccountsBook {
  const added: AccountAdjustment[] = [];
  for (const account of book.accounts) {
    for (const [code, value] of Object.entries(balances[account.id] ?? {})) {
      const amount = Math.round(-value * 100) / 100;
      if (Math.abs(amount) < 0.005) continue;
      added.push({ id: newId("adj"), accountId: account.id, amount, currencyCode: code, date, note: "تصفير - البداية من جديد", fromReset: true, createdAt: now.toISOString() });
    }
  }
  return added.length ? { ...book, adjustments: [...book.adjustments, ...added] } : book;
}

export function undoAccountsReset(book: AccountsBook): AccountsBook {
  return { ...book, adjustments: book.adjustments.filter((a) => !a.fromReset) };
}

export function hasAccountsReset(book: AccountsBook): boolean {
  return book.adjustments.some((a) => a.fromReset);
}

const KEY = "starnet_money_accounts_v1";

export function loadAccountsBook(): AccountsBook {
  if (typeof window === "undefined") return EMPTY_ACCOUNTS_BOOK;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<AccountsBook>) : {};
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      adjustments: Array.isArray(parsed.adjustments) ? parsed.adjustments : [],
      ...(Array.isArray(parsed.transfers) && parsed.transfers.length ? { transfers: parsed.transfers } : {}),
      ...(parsed.seeded ? { seeded: true } : {}),
      ...(parsed.seededCashSifa ? { seededCashSifa: true } : {}),
    };
  } catch {
    return EMPTY_ACCOUNTS_BOOK;
  }
}

export function saveAccountsBook(book: AccountsBook): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(book));
}
