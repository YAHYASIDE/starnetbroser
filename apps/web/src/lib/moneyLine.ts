/**
 * 📌 «خط الرصيد» (his Dec 30 2026 ask: «خط في يمين الشاشة ثابت أو كإشعار، أضيف المبلغ الذي عندي في البطاقة أو البنك أو حساب أريد، ويتم ينقص ويزيد
 * ويظهر لي»). His choices: the line on the right edge AND the fixed notification, and the number = «حسابي» + the bank's notifications at once, with a
 * small mark until he confirms them in «حسابي».
 *
 * Nothing is recorded here and nothing in «حسابي» changes: the number shown is derived - the place's balance, plus the notifications not
 * recorded yet. A notification stops counting the moment its money is in the books: he confirmed it, wrote the same amount by hand after it, or
 * corrected the place's balance after it. Pure; reading and showing: lib/moneyLineRun.ts, native MoneyLineService.java.
 */

import { accountForApp, noticeDay, type BankSuggestion } from "./bankNotices";
import { cashCurrencyLabel } from "./cashCurrencies";
import { formatAmount } from "./formatAmount";
import type { CardDeposit } from "./kastCards";
import { accountDisplayUnit, toDisplayAmount, type AccountsBook } from "./moneyAccounts";
import { CARD_PLACE, CASH_PLACE, moneyPlaces, placeBalance, type Movement } from "./moneyMovements";

export const MONEY_LINE_KEY = "starnet.moneyLine";
/** More than this hides the screen. */
export const LINE_MOST = 5;

export interface MoneyLineSettings {
  /** The line on the screen's right edge / the amounts in the fixed notification. */
  line: boolean;
  notice: boolean;
  /** `<place>|<currency>`, in his order. */
  picks: string[];
  /** Turned on at: what the bank said before is already in the balance he saw then (ISO). */
  since: string;
}

export const pickKey = (place: string, currency: string) => `${place}|${currency}`;

/** One movement a notification told, not in the books yet (+ in / − out). */
export interface OpenMove {
  id: string;
  place: string;
  currency: string;
  signed: number;
  at: number;
}

/** What the notifications say moved, by place. A kind that is not understood is left out: its direction is unknown. */
export function openMoves(suggestions: BankSuggestion[], card: CardDeposit[], book: AccountsBook): OpenMove[] {
  const out: OpenMove[] = [];
  const placeOf = (app: string | undefined) => accountForApp(book.accounts, app)?.id;
  for (const s of suggestions) {
    if (s.status !== "pending" || !s.amount || !s.currencyCode) continue;
    const add = (place: string | undefined, sign: 1 | -1) => place && out.push({ id: s.id, place, currency: s.currencyCode!, signed: sign * s.amount!, at: s.at });
    if (s.kind === "transfer") {
      add(placeOf(s.fromApp), -1);
      add(placeOf(s.toApp), 1);
    } else if (s.kind === "in") {
      add(placeOf(s.app), 1);
      if (s.cashDeposit) add(CASH_PLACE, -1);
    } else if (s.kind === "out") add(placeOf(s.app), -1);
  }
  for (const d of card) {
    if (d.status === "pending" && d.amountUsd > 0) out.push({ id: d.id, place: CARD_PLACE, currency: "USD", signed: d.kind === "spent" ? -d.amountUsd : d.amountUsd, at: d.at });
  }
  return out.sort((a, b) => a.at - b.at);
}

const MIN = 60_000;
/** He writes a card payment before or after paying; a bank's money only after it came. */
const BEFORE_MS = { card: 12 * 60 * MIN, bank: 10 * MIN };

/** Those still outside the books: not before he turned it on, not written by hand since, not covered by a later correction. */
export function notInBooks(moves: OpenMove[], movements: Movement[], since: string): OpenMove[] {
  const from = Date.parse(since) || 0;
  const wanted = moves.filter((m) => m.at >= from);
  if (wanted.length === 0) return [];
  const places = new Set(wanted.map((m) => m.place));
  const written = movements.filter((x) => places.has(x.place) && x.createdAt).map((x) => ({ x, at: Date.parse(x.createdAt!), used: false }));
  return wanted.filter((m) => {
    const here = written.filter((w) => w.x.place === m.place && w.x.currency === m.currency);
    if (here.some((w) => w.x.kind === "correction" && w.at > m.at)) return false;
    const before = m.place === CARD_PLACE ? BEFORE_MS.card : BEFORE_MS.bank;
    const same = here.find((w) => !w.used && w.x.kind !== "correction" && w.at >= m.at - before && (w.x.direction === "in") === m.signed > 0 && Math.abs(w.x.amount - Math.abs(m.signed)) < 0.5);
    if (same) same.used = true;
    return !same;
  });
}

export interface LineRow {
  id: string;
  name: string;
  /** The number to compare with the one shown before, in the unit shown. */
  value: number;
  /** «125,000 أوقية». */
  text: string;
  unit: string;
  /** What the bank said and he has not confirmed («+4,500»), or none. */
  open?: string;
  /** Its real balance was never typed in «حسابي»: the number is only what moved since. */
  untyped?: boolean;
}

const round = (v: number) => Math.round(v * 100) / 100;
const signedText = (v: number) => `${v < 0 ? "-" : "+"}${formatAmount(round(Math.abs(v)))}`;

export interface LineInput {
  book: AccountsBook;
  movements: Movement[];
  moves: OpenMove[];
}

/** Every place he can pick: its own currency, and any other it holds. */
export function lineChoices(input: LineInput): LineRow[] {
  return moneyPlaces(input.book).flatMap((place) => {
    const balance = placeBalance(place, input.movements, "9999-12-31");
    const moves = input.moves.filter((m) => m.place === place.id && noticeDay(m.at) >= place.from);
    for (const m of moves) balance[m.currency] ??= 0;
    const account = input.book.accounts.find((a) => a.id === place.id);
    const unit = account ? accountDisplayUnit(account) : null;
    const codes = Object.keys(balance).filter((c) => c === place.currency || Math.abs(balance[c]!) >= 0.01 || moves.some((m) => m.currency === c));
    return codes.map((currency) => {
      const show = (v: number) => (unit && currency === account!.currencyCode ? toDisplayAmount(v, unit) : v);
      const label = unit && currency === account!.currencyCode ? unit.label : currency === "USD" ? "$" : cashCurrencyLabel(currency);
      const open = moves.filter((m) => m.currency === currency).reduce((s, m) => s + m.signed, 0);
      const value = round(show(balance[currency]! + open));
      const some = moves.some((m) => m.currency === currency);
      return {
        id: pickKey(place.id, currency),
        name: `${place.icon} ${place.name}`,
        value,
        text: `${value < 0 ? "-" : ""}${formatAmount(Math.abs(value))}`,
        unit: label,
        ...(some ? { open: signedText(show(open)) } : {}),
        ...(place.balanceKnown || currency !== place.currency ? {} : { untyped: true }),
      };
    });
  });
}

/** The rows of the line, in his order; a place he deleted since is left out. */
export function lineRows(choices: LineRow[], picks: string[]): LineRow[] {
  return picks.flatMap((id) => choices.find((c) => c.id === id) ?? []).slice(0, LINE_MOST);
}

/** First time: the card, and each bank that has something - never more than three. */
export function firstPicks(choices: LineRow[]): string[] {
  const has = choices.filter((c) => c.value !== 0);
  const card = has.filter((c) => c.id.startsWith(`${CARD_PLACE}|`));
  const rest = has.filter((c) => !card.includes(c)).sort((a, b) => Number(a.id.startsWith(`${CASH_PLACE}|`)) - Number(b.id.startsWith(`${CASH_PLACE}|`)));
  return [...card, ...rest].slice(0, 3).map((c) => c.id);
}

export function cleanLineSettings(v: unknown): MoneyLineSettings | null {
  const s = v as Partial<MoneyLineSettings> | null;
  if (!s || typeof s !== "object" || !Array.isArray(s.picks) || typeof s.since !== "string") return null;
  return { line: s.line === true, notice: s.notice === true, picks: s.picks.filter((p): p is string => typeof p === "string").slice(0, LINE_MOST), since: s.since };
}
