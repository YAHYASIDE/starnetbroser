/**
 * 🔒 What «كلاص» records by words follows the same rules as the windows (lib/moneyLineOps.ts): a payment or an expense carries an id made from the job it was
 * asked in, a receipt's number is used once, and one that looks like a record already there is asked about first - two equal payments may both be real,
 * so it is never refused alone. Pure.
 */

import type { CashEntryList } from "./cashStore";
import type { ExpenseCategory } from "./categoryTree";
import { foldArabic } from "./arabicWords";
import type { LedgerByAccount } from "./ledgerStore";
import type { PartyAdjustment } from "./partyBalanceStore";
import { normalizeRef } from "./paymentRefs";
import type { PersonalExpenseList } from "./personalExpenses";

/** A receipt of yesterday is written on its own day, so «the same» is looked for around the day too. */
const PAYMENT_DAYS = 2;
const EXPENSE_DAYS = 1;

export interface Alike {
  id: string;
  date: string;
  /** Where it is: the device, «رصيد الزبون», «المصروفات»، «الكاش». */
  on: string;
}

const dayNumber = (date: string): number => Math.floor(Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / 86_400_000);
const near = (a: string, b: string, days: number): boolean => Math.abs(dayNumber(a) - dayNumber(b)) <= days;
const sameAmount = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;

/** The customer's payments that may be this very one: same amount and currency, on any of his devices or on his own account. */
export function paymentsLike(
  books: { ledger: LedgerByAccount; adjustments: PartyAdjustment[] },
  q: { devices: { id: string; name: string }[]; clientId?: string; amount: number; currency: string; date: string; receipt?: string },
): Alike[] {
  const out: Alike[] = [];
  // two receipts with two numbers are two payments
  const another = (ref: string | undefined) => Boolean(q.receipt && ref && normalizeRef(ref) !== normalizeRef(q.receipt));
  for (const d of q.devices) for (const e of books.ledger[d.id] ?? []) if (e.kind === "credit" && e.currency === q.currency && sameAmount(e.amount, q.amount) && near(e.date, q.date, PAYMENT_DAYS) && !another(e.receiptRef)) out.push({ id: e.id, date: e.date, on: `«${d.name}»` });
  for (const a of books.adjustments) if (q.clientId && a.partyKind === "client" && a.partyId === q.clientId && a.direction === "weOwe" && a.currencyCode === q.currency && sameAmount(a.amount, q.amount) && near(a.date, q.date, PAYMENT_DAYS) && !another(a.receiptRef)) out.push({ id: a.id, date: a.date, on: "حساب الزبون" });
  return out;
}

/** The expenses that may be this very one. A cash line that belongs to an expense is not counted twice. */
export function expensesLike(books: { expenses: PersonalExpenseList; cash: CashEntryList }, q: { amount: number; currency: string; date: string }): Alike[] {
  const fits = (x: { amount: number; currencyCode: string; date: string }) => x.currencyCode === q.currency && sameAmount(x.amount, q.amount) && near(x.date, q.date, EXPENSE_DAYS);
  return [
    ...books.expenses.filter(fits).map((e) => ({ id: e.id, date: e.date, on: "المصروفات" })),
    ...books.cash.filter((c) => c.kind === "out" && !c.sourceId && fits(c)).map((c) => ({ id: c.id, date: c.date, on: "الكاش" })),
  ];
}

/** The same words in the same job = the same id, so a job handed over again finds its own record. */
export function moneyId(jobId: string | undefined, parts: (string | number | undefined)[]): string {
  if (!jobId) return `klas-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // FNV-1a
  let h = 0x811c9dc5;
  for (const ch of parts.join("|")) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return `klas-${jobId}-${h.toString(36)}`;
}

/** He said it is another one: the next free id. */
export function nextMoneyId(base: string, taken: (id: string) => boolean): string {
  if (!taken(base)) return base;
  let n = 2;
  while (taken(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** His word for the expense → its group or item; what fits none is «أخرى» with the word in its note. */
export function expenseCategory(word: string, tree: ExpenseCategory[]): { id: string; known: boolean } {
  const w = foldArabic(word);
  if (!w) return { id: "other", known: true };
  const shown = tree.filter((c) => !c.hidden);
  const hit = shown.find((c) => foldArabic(c.name) === w) ?? shown.find((c) => foldArabic(c.name).split(" ").includes(w));
  return hit ? { id: hit.id, known: true } : { id: "other", known: false };
}
