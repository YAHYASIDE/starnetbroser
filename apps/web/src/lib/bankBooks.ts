/**
 * 🏦 What «حسابي» has for each bank in the last days, handed to the phone (his Dec 31 2026 ask: «يتأكد إن كانت هناك عملية ناقصة»): «كلاص» reads the
 * bank's own statement page and compares it with this (StatementCheck.java). Also «🧾 الرسوم»: all the bank fees he paid, only to know them. Pure.
 */

import { accountDisplayUnit, toDisplayAmount, type AccountsBook } from "./moneyAccounts";
import { moneyPlaces, placeBalance } from "./moneyMovements";
import type { LineInput } from "./moneyLine";
import type { ReceiptBooks } from "./receiptMoney";
import { BANK_FEES_ID, type PersonalExpense } from "./personalExpenses";

/** The banks whose statement page he sent (his four screenshots). */
export const STATEMENT_BANKS = ["bankily", "sedad", "orange"] as const;

/** One movement, short: it goes to the phone at each change. */
export interface BookMove {
  /** In the unit he reads (أوقية, فرانك). */
  v: number;
  in: boolean;
  /** yyyy-mm-dd. */
  d: string;
  /** Written at (ms). */
  t: number;
  l: string;
  /** The bank's number it was recorded with. */
  r?: string;
  /** He corrected the balance: what came before is inside it. */
  c?: true;
  /** The bank's fees it pays, by their numbers. */
  f?: string[];
}

export interface PlaceBooks {
  v: number;
  /** Counted from this day. */
  from: string;
  moves: BookMove[];
}

export interface RecordNumbers {
  refs: Map<string, string>;
  fees: Map<string, string[]>;
  /** What a rep handed over in one sum is several records (his devices, then his account): each one's sum. */
  sums: Map<string, string>;
}

const round = (v: number) => Math.round(v * 100) / 100;
const DAYS = 6;
const MOST = 400;

/** The bank's number on each record, by the record's id. */
export function recordNumbers(x: Omit<ReceiptBooks, "bank">): RecordNumbers {
  const refs = new Map<string, string>();
  const fees = new Map<string, string[]>();
  const sums = new Map<string, string>();
  for (const list of [...Object.values(x.ledger), x.incomes, x.expenses, x.adjustments, x.transfers, x.exchanges, x.settlements]) {
    for (const e of list as { id: string; receiptRef?: string; handoverId?: string }[]) {
      if (e.receiptRef) refs.set(e.id, e.receiptRef);
      if (e.handoverId) sums.set(e.id, e.handoverId);
    }
  }
  for (const e of x.expenses) if (e.feeRefs) fees.set(e.id, e.feeRefs);
  return { refs, fees, sums };
}

export function placeBooks(input: Pick<LineInput, "book" | "movements">, placeId: string, numbers: RecordNumbers, now: number): PlaceBooks | null {
  const place = moneyPlaces(input.book).find((p) => p.id === placeId);
  const account = input.book.accounts.find((a) => a.id === placeId);
  if (!place || !account) return null;
  const unit = accountDisplayUnit(account);
  const show = (v: number) => round(unit ? toDisplayAmount(v, unit) : v);
  const old = now - DAYS * 24 * 60 * 60_000;
  // a payment that closed a debt and left a credit is one record in two parts
  const one = new Map<string, BookMove>();
  for (const m of input.movements) {
    if (m.place !== placeId || m.currency !== account.currencyCode) continue;
    const written = Date.parse(m.createdAt ?? "") || 0;
    if (written < old && Date.parse(`${m.date}T23:59:59`) < old) continue;
    const sum = numbers.sums.get(m.ref.id);
    const key = `${sum ?? `${m.ref.kind}|${m.ref.id}`}|${m.direction}`;
    const had = one.get(key);
    const ref = numbers.refs.get(m.ref.id);
    if (had) {
      had.v += m.amount;
      if (ref && !had.r) had.r = ref;
      continue;
    }
    const fees = numbers.fees.get(m.ref.id);
    one.set(key, { v: m.amount, in: m.direction === "in", d: m.date, t: written, l: (m.party?.name || m.label).slice(0, 40), ...(ref ? { r: ref } : {}), ...(m.kind === "correction" ? { c: true as const } : {}), ...(fees ? { f: fees } : {}) });
  }
  const moves = [...one.values()].sort((a, b) => b.t - a.t).slice(0, MOST);
  return { v: show(placeBalance(place, input.movements, "9999-12-31")[account.currencyCode] ?? 0), from: place.from, moves: moves.map((m) => ({ ...m, v: show(m.v) })) };
}

/** The banks the nightly reminder asks about: those of the three he keeps in «حسابي». */
export function banksToCheck(book: AccountsBook): { bank: string; name: string }[] {
  return STATEMENT_BANKS.flatMap((bank) => {
    const a = book.accounts.find((x) => x.method === bank);
    return a ? [{ bank, name: a.name }] : [];
  });
}

// ---- 🧾 «الرسوم»: only to know them ----

export interface FeesTotal {
  currency: string;
  /** All of them, and this month's. */
  all: number;
  month: number;
}

export interface FeesView {
  totals: FeesTotal[];
  /** Newest first. */
  list: PersonalExpense[];
}

export function bankFees(expenses: PersonalExpense[], today: string): FeesView {
  const list = expenses.filter((e) => e.categoryId === BANK_FEES_ID).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const by = new Map<string, FeesTotal>();
  for (const e of list) {
    const t = by.get(e.currencyCode) ?? { currency: e.currencyCode, all: 0, month: 0 };
    t.all = round(t.all + e.amount);
    if (e.date.slice(0, 7) === today.slice(0, 7)) t.month = round(t.month + e.amount);
    by.set(e.currencyCode, t);
  }
  return { totals: [...by.values()], list };
}

// ---- 🌙 the nightly reminder ----

/** On this phone only. */
export const BANK_CHECK_HOUR_KEY = "starnet.bankCheckHour";
export const BANK_CHECK_HOUR = 21;

/** 0-23, or -1 = off. */
export function cleanCheckHour(v: string | null): number {
  const n = v === null || v === "" ? BANK_CHECK_HOUR : Number(v);
  return Number.isInteger(n) && n >= -1 && n <= 23 ? n : BANK_CHECK_HOUR;
}
