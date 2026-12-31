/**
 * 🔶 Nothing leaves «محفظة بينانس» without his yes (his Dec 31 2026 words: «أضف زر أن لا يخصم شيئًا من بينانس إلا بإذن مني، موافق، أو تغيير…
 * يمكن أن نغيّر العملية»). A top-up of the KAST card he did not mean to write had taken 12 $ from it.
 *
 * Every form that can take money from an account asks here just before it writes. «موافق» writes it; «إلغاء» writes nothing and leaves him in the
 * form, to change the operation. An edit asks only when it takes more than before. Correcting the balance is his own word and is not asked about.
 * On the screen's icons the same question is the phone's own (MoneyPanel.java), and moneyLineOps.ts refuses an operation without it.
 */

import { cashCurrencyLabel } from "./cashCurrencies";
import { formatAmount } from "./formatAmount";
import { loadLedgerStore } from "./ledgerStore";
import { accountBalance, isBinanceAccount, loadAccountsBook, type MoneyAccount } from "./moneyAccounts";
import { loadDebtBook, loadIncome, personalFlows } from "./myMoney";
import { loadAccountFlows } from "./myMoneyData";
import type { Exchange } from "./exchanges";
import { loadPersonalExpenses } from "./personalExpenses";
import type { Remittance } from "./remittances";
import type { RepSettlement } from "./repStore";
import type { CardTopUp } from "./starlinkDebt";

/** What one operation takes out of an account. */
export interface Taken {
  accountId?: string;
  amount: number;
  currencyCode: string;
}

/** What each kind of record takes, and nothing for one that brings money in. */
export const settlementTakes = (s: Pick<RepSettlement, "accountId" | "amount" | "currencyCode" | "kind"> | undefined): Taken | null => (s && s.kind !== "cashHandover" ? s : null);
export const exchangeTakes = (e: Pick<Exchange, "fromAccountId" | "paid" | "fromCurrency"> | undefined): Taken | null => (e ? { accountId: e.fromAccountId, amount: e.paid, currencyCode: e.fromCurrency } : null);
export const remittanceTakes = (r: Pick<Remittance, "outAccountId" | "sent" | "outCurrency"> | undefined): Taken | null => (r ? { accountId: r.outAccountId, amount: r.sent, currencyCode: r.outCurrency } : null);
export const topUpTakes = (t: Pick<CardTopUp, "direction" | "via" | "accountId" | "paidAmount" | "paidCurrency">): Taken | null =>
  t.direction !== "out" && t.via === "account" ? { accountId: t.accountId, amount: t.paidAmount, currencyCode: t.paidCurrency } : null;
export const TOPUP_WORDS = "💳 شحن بطاقة KAST (إن دفعت لجهاز فهذه ليست دفعته: سدّد D الجهاز، فتنقص البطاقة وحدها)";

const round = (v: number) => Math.round(v * 100) / 100;

/** How much more leaves بينانس than before the change, or null when nothing does. */
export function takenFromBinance(now: Taken | null, before: Taken | null | undefined, accounts: MoneyAccount[]): { account: MoneyAccount; amount: number; currencyCode: string } | null {
  const account = now?.accountId ? accounts.find((a) => a.id === now.accountId) : undefined;
  if (!now || !account || !isBinanceAccount(account)) return null;
  const had = before && before.accountId === account.id && before.currencyCode === now.currencyCode ? before.amount : 0;
  const more = round(now.amount - had);
  return more > 0.004 ? { account, amount: more, currencyCode: now.currencyCode } : null;
}

const signed = (v: number) => `\u2066${v < 0 ? "-" : ""}${formatAmount(round(Math.abs(v)))}\u2069`;

/** The question itself. `has`: what it holds now. */
export function binanceQuestion(taken: { account: Pick<MoneyAccount, "name">; amount: number; currencyCode: string }, what: string, has: number | undefined, refused = "«إلغاء»: لا يُسجَّل شيء، وتبقى هنا لتغيّر العملية."): string {
  const unit = taken.currencyCode === "USD" ? "$" : cashCurrencyLabel(taken.currencyCode);
  return [
    `🔶 سينقص ${taken.account.name}`,
    "",
    what,
    `يخرج منها: ${signed(taken.amount)} ${unit}`,
    ...(has === undefined ? [] : [`الرصيد: ${signed(has)} ← ${signed(has - taken.amount)} ${unit}`]),
    "",
    "«موافق»: تُسجَّل.",
    refused,
  ].join("\n");
}

export const BINANCE_REFUSED = "لم يُسجَّل شيء ولم ينقص بينانس. غيّر المكان أو المبلغ ثم احفظ.";

function heldNow(account: MoneyAccount, currencyCode: string): number | undefined {
  if (account.balanceSet === false) return undefined;
  const book = loadAccountsBook();
  return accountBalance(book, account, loadAccountFlows(loadLedgerStore(), account, personalFlows(loadIncome(), loadPersonalExpenses(), loadDebtBook()), book.accounts))[currencyCode] ?? 0;
}

/** Asks when بينانس would go down. Null = go on; else what to tell him. */
export function askBinance(now: Taken | null, what: string, before?: Taken | null, refusedWords?: string): string | null {
  if (typeof window === "undefined" || !now?.accountId) return null;
  const taken = takenFromBinance(now, before, loadAccountsBook().accounts);
  if (!taken) return null;
  return window.confirm(binanceQuestion(taken, what, heldNow(taken.account, taken.currencyCode), refusedWords)) ? null : BINANCE_REFUSED;
}

const LATER_KEY = "starnet.binanceLater";

/** 🔁 A monthly expense that came due by itself: true = record it. Refused, it is asked about again tomorrow, not on every visit. */
export function askMonthlyBinance(e: Taken & { recurringId?: string; date: string }, what: string, today: string): boolean {
  if (typeof window === "undefined") return true;
  const key = `${e.recurringId}:${e.date}`;
  let later: Record<string, string> = {};
  try {
    later = (JSON.parse(window.localStorage.getItem(LATER_KEY) ?? "{}") as Record<string, string>) ?? {};
  } catch {
    // unreadable: ask
  }
  const kept = Object.fromEntries(Object.entries(later).filter(([, day]) => day === today));
  if (kept[key] && takenFromBinance(e, null, loadAccountsBook().accounts)) return false;
  if (!askBinance(e, `🔁 مصروف شهري: ${what} (${e.date})`, null, "«إلغاء»: لا يُسجَّل الآن، وأسألك عنه غدًا. لإيقافه احذفه من «🔁 مصروف شهري».")) return true;
  window.localStorage.setItem(LATER_KEY, JSON.stringify({ ...kept, [key]: today }));
  return false;
}
