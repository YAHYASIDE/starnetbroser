/**
 * 📌 «خط الرصيد» (his Dec 30 2026 ask: «خط في يمين الشاشة ثابت أو كإشعار، أضيف المبلغ الذي عندي في البطاقة أو البنك أو حساب أريد، ويتم ينقص ويزيد
 * ويظهر لي»). His choices: the line on the right edge AND the fixed notification, and the number = «حسابي» + the bank's notifications at once, with a
 * small mark until he confirms them in «حسابي».
 *
 * Nothing is recorded here and nothing in «حسابي» changes: the number shown is derived - the place's balance, plus the notifications not
 * recorded yet. A notification stops counting the moment its money is in the books: he confirmed it, wrote the same amount by hand after it, or
 * corrected the place's balance after it. Pure; reading and showing: lib/moneyLineRun.ts, native MoneyLineService.java.
 */

import { accountForApp, noticeDay, partyLabel, type BankSuggestion } from "./bankNotices";
import { cashCurrencyLabel } from "./cashCurrencies";
import { formatAmount } from "./formatAmount";
import type { CardDeposit } from "./kastCards";
import { LEDGER_CURRENCIES, type LedgerCurrency } from "./ledgerStore";
import { toMru, type RatesFromUsd } from "./reportsView";
import { accountDisplayUnit, isBinanceAccount, toAccountAmount, toDisplayAmount, type AccountsBook } from "./moneyAccounts";
import { CARD_PLACE, CASH_PLACE, moneyPlaces, placeBalance, type Movement } from "./moneyMovements";

export const MONEY_LINE_KEY = "starnet.moneyLine";
/** His Dec 30 2026 «الخط يتسع لـ 7»: each place is its own small icon now. */
export const LINE_MOST = 7;

export interface MoneyLineSettings {
  /** The line on the screen's right edge / the amounts in the fixed notification. */
  line: boolean;
  notice: boolean;
  /** `<place>|<currency>`, in his order. */
  picks: string[];
  /** Turned on at: what the bank said before is already in the balance he saw then (ISO). */
  since: string;
  /** The icons: how big (1 = very small) and how see-through (1 = the most). */
  size: 1 | 2 | 3;
  glass: 1 | 2 | 3;
  /** Under the icons: all of them together in أوقية. */
  total: boolean;
}

export const pickKey = (place: string, currency: string) => `${place}|${currency}`;

/** One movement a notification told, not in the books yet (+ in / − out). */
export interface OpenMove {
  id: string;
  place: string;
  currency: string;
  signed: number;
  at: number;
  /** Who it was with, when the notification says it. */
  who?: string;
}

/** What the notifications say moved, by place. A kind that is not understood is left out: its direction is unknown. */
export function openMoves(suggestions: BankSuggestion[], card: CardDeposit[], book: AccountsBook): OpenMove[] {
  const out: OpenMove[] = [];
  const placeOf = (app: string | undefined) => accountForApp(book.accounts, app)?.id;
  for (const s of suggestions) {
    if (s.status !== "pending" || !s.amount || !s.currencyCode) continue;
    const add = (place: string | undefined, sign: 1 | -1) => place && out.push({ id: s.id, place, currency: s.currencyCode!, signed: sign * s.amount!, at: s.at, who: s.party?.name || partyLabel(s.party) || undefined });
    if (s.kind === "transfer") {
      add(placeOf(s.fromApp), -1);
      add(placeOf(s.toApp), 1);
    } else if (s.kind === "in") {
      add(placeOf(s.app), 1);
      if (s.cashDeposit) add(CASH_PLACE, -1);
    } else if (s.kind === "out") add(placeOf(s.app), -1);
  }
  for (const d of card) {
    if (d.status === "pending" && d.amountUsd > 0) out.push({ id: d.id, place: CARD_PLACE, currency: "USD", signed: d.kind === "spent" ? -d.amountUsd : d.amountUsd, at: d.at, who: d.merchant || d.sender || undefined });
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
  /** The icon's emoji and colour. */
  icon: string;
  color: string;
  /** Its shortest name. */
  tag: string;
  /** The bank whose receipts are its own («كلاص» records a checked one on it). */
  bank?: string;
}

/** Each place its own colour, from its own icon; deep enough for white numbers over any app. */
const ICON_COLORS: Record<string, string> = { "🟢": "#0E9F4A", "🔵": "#1668E3", "🟣": "#8B3DDB", "🔴": "#D92B3A", "🟤": "#8A5A3C", "🟠": "#E8710A", "🟡": "#B78900", "🔶": "#C99700", "💳": "#0B7A8F", "💵": "#2F7D32", "⚫": "#374151", "⚪": "#5B6475" };
const OTHER_COLORS = ["#0F766E", "#BE185D", "#4F46E5", "#9A3412", "#475569"];

export function placeColor(icon: string, id: string): string {
  return ICON_COLORS[icon] ?? OTHER_COLORS[Array.from(id).reduce((n, c) => n + c.charCodeAt(0), 0) % OTHER_COLORS.length]!;
}

/** «محفظة بينانس» → «بينانس», «أورانج موني (مالي)» → «أورانج», «كاش سيفا» stays. */
export function shortName(name: string): string {
  const words = name.replace(/\(.*?\)/g, " ").split(/\s+/).filter(Boolean);
  if (words.length > 1 && /^(محفظة|بطاقة|حساب|بنك)$/.test(words[0]!)) words.shift();
  return (words[0] === "كاش" ? words.slice(0, 2).join(" ") : (words[0] ?? name)).slice(0, 10);
}

/** Whole numbers once it is in the thousands: the icon is very small. */
export function shortAmount(value: number): string {
  const v = Math.abs(value) >= 1000 ? Math.trunc(value) : value;
  return `${v < 0 ? "-" : ""}${formatAmount(Math.abs(v))}`;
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
        icon: place.icon,
        tag: shortName(place.name),
        color: placeColor(place.icon, place.id),
        ...(account?.method && account.method !== "cash" && currency === account.currencyCode ? { bank: account.method } : {}),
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

export const TOTAL_ID = "total|MRU";

/** «المجموع بالأوقية» of the icons on the screen (his Dec 30 2026 «أضف تحتهم المجموع بالأوقية»), at the rates of «العملات» now. A currency with no
 * rate is named, never guessed. `lines`: what each one gave, for the small window. */
export function lineTotal(rows: LineRow[], book: AccountsBook, rates: RatesFromUsd): { row: LineRow; lines: string[] } | null {
  if (rows.length < 2) return null;
  let sum = 0;
  let short = false;
  const lines = rows.map((r) => {
    const [place, currency] = r.id.split("|") as [string, string];
    const account = book.accounts.find((a) => a.id === place);
    const unit = account && currency === account.currencyCode ? accountDisplayUnit(account) : null;
    const mru = r.value === 0 ? 0 : toMru(unit ? toAccountAmount(r.value, unit) : r.value, currency, rates);
    if (mru === undefined) {
      short = true;
      return `${r.name}: لم يُحسب، لا سعر صرف لعملته`;
    }
    sum += mru;
    const own = currency === "MRU" ? "" : ` (\u2066${r.text}\u2069 ${r.unit})`;
    return `${r.name}: \u2066${mru < 0 ? "-" : ""}${formatAmount(Math.abs(Math.round(mru)))}\u2069${own}`;
  });
  const value = Math.round(sum);
  const text = `${value < 0 ? "-" : ""}${formatAmount(Math.abs(value))}`;
  return { row: { id: TOTAL_ID, name: short ? "🧮 المجموع (ناقص)" : "🧮 المجموع", value, text, unit: "أوقية", icon: "🧮", tag: short ? "مجموع ناقص" : "المجموع", color: "#111827" }, lines };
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
  return { line: s.line === true, notice: s.notice === true, picks: s.picks.filter((p): p is string => typeof p === "string").slice(0, LINE_MOST), since: s.since, size: s.size === 2 || s.size === 3 ? s.size : 1, glass: s.glass === 2 || s.glass === 3 ? s.glass : 1, total: s.total !== false };
}

// ---- ➕ the small window an icon opens: what can be written from it, ready for the phone to draw ----

export type ActKind = "out" | "in" | "client" | "debt" | "repin" | "repout" | "move" | "usdt" | "topup" | "fix";
export interface Choice {
  id: string;
  name: string;
}
/** What a bank's notification said and is not in the books: one tap fills the amount. */
export interface Said {
  id: string;
  dir: "in" | "out";
  amount: number;
  text: string;
}
export interface LineForm {
  acts: ActKind[];
  /** «حوّلت منه إلى»: his other places in the same currency. */
  to: Choice[];
  said: Said[];
  /** Only words to read (the total: from where it came). */
  lines?: string[];
  /** 🔶 These take from بينانس: the window asks him before it writes them (his Dec 31 2026 rule). `has`: what it holds now. */
  asks?: { acts: ActKind[]; name: string; has: number; unit: string };
}
export interface UsdtForm {
  /** Where he pays from: بنكيلي and سداد (his words), with what each said left it. */
  from: (Choice & { said: Said[] })[];
  /** What Binance said came in. */
  said: Said[];
  /** What a dollar cost him on average (أوقية), or none. */
  average?: number;
}

const SAID_MOST = 3;
const clock = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function saidOf(input: LineInput, place: string, currency: string): Said[] {
  const account = input.book.accounts.find((a) => a.id === place);
  const unit = account && currency === account.currencyCode ? accountDisplayUnit(account) : null;
  return input.moves
    .filter((m) => m.place === place && m.currency === currency)
    .slice(-SAID_MOST)
    .reverse()
    .map((m) => {
      const amount = round(unit ? toDisplayAmount(Math.abs(m.signed), unit) : Math.abs(m.signed));
      return { id: m.id, dir: m.signed > 0 ? ("in" as const) : ("out" as const), amount, text: `\u2066${m.signed > 0 ? "+" : "-"}${formatAmount(amount)}\u2069 · ${clock(m.at)}${m.who ? ` · ${m.who.slice(0, 18)}` : ""}` };
    });
}

/** بنكيلي and سداد; without either, his first two أوقية banks. */
export function usdtSources(book: AccountsBook): Choice[] {
  const mru = book.accounts.filter((a) => a.currencyCode === "MRU" && !a.cashWallet);
  const his = (["bankily", "sedad"] as const).flatMap((m) => mru.find((a) => a.method === m) ?? []);
  return (his.length ? his : mru.slice(0, 2)).map((a) => ({ id: a.id, name: `${a.icon} ${a.name}` }));
}

export function lineForm(input: LineInput, pick: string): LineForm {
  const [place, currency] = pick.split("|") as [string, string];
  const binance = input.book.accounts.find(isBinanceAccount);
  const said = saidOf(input, place, currency);
  // the card's money goes only to Starlink; what he writes by hand is its top-up
  if (place === CARD_PLACE) return { acts: binance ? ["topup"] : [], to: [], said: said.filter((x) => x.dir === "in"), ...(binance ? { asks: asksFor(input, binance.id, "USD", ["topup"]) } : {}) };
  const acts: ActKind[] = ["out"];
  const to = moneyPlaces(input.book)
    .filter((p) => p.id !== place && p.id !== CARD_PLACE && (p.id === CASH_PLACE || p.currency === currency))
    .map((p) => ({ id: p.id, name: `${p.icon} ${p.name}` }));
  const account = input.book.accounts.find((a) => a.id === place);
  // 👤 a customer pays into a bank tied to a way of paying, or in cash (as «دفعة زبون» in «عمليات البنوك»)
  if (place === CASH_PLACE ? LEDGER_CURRENCIES.includes(currency as LedgerCurrency) : account?.method && account.currencyCode === currency) acts.push("client");
  // 📈 he paid for a customer: it leaves here, and the customer owes it (his Dec 31 2026 «إضافة… على زبون يعني عليه أكبر»)
  if (LEDGER_CURRENCIES.includes(currency as LedgerCurrency) && (place === CASH_PLACE || account?.currencyCode === currency)) acts.push("debt");
  // 🧑‍💼 what a rep handed over (into the same places a customer pays), and what he paid a rep
  if (acts.includes("client")) acts.push("repin");
  if (acts.includes("debt")) acts.push("repout");
  acts.push("in");
  if (to.length) acts.push("move");
  if (binance && place === binance.id && currency === "USD") acts.unshift("usdt", "topup");
  else if (binance && currency === "MRU" && usdtSources(input.book).some((a) => a.id === place)) acts.splice(1, 0, "usdt"); // beside «مصروف»: in sight without pulling the row
  const asks = binance && place === binance.id ? asksFor(input, place, currency, acts.filter((a) => TAKES.includes(a))) : undefined;
  return { acts, to, said, ...(asks ? { asks } : {}) };
}

/** The ones about people: what another manager of the team records from the screen. */
const PEOPLE: ActKind[] = ["client", "debt", "repin", "repout"];

export type PlaceRow = Omit<LineRow, "value" | "text" | "open" | "untyped"> & { form: LineForm };

/**
 * 🧾 Where a checked receipt is recorded on a phone that does not show the icons (his Jan 2 2027 «لماذا يأخذني إلى هذا المكان؟»): each place by its
 * name only. No balance and no amount goes to the phone - he does not want the others to see them («لا تجعل الخط يظهر لباقي المشرفين»). `people`: another
 * manager's phone - a customer's or a rep's money only; nothing that takes from بينانس anywhere, for it is asked with its balance.
 */
export function recordPlaces(book: AccountsBook, people: boolean): PlaceRow[] {
  const input: LineInput = { book, movements: [], moves: [] };
  return lineChoices(input).flatMap(({ value: _v, text: _t, open: _o, untyped: _u, ...row }) => {
    const form = lineForm(input, row.id);
    if (form.asks || row.id.startsWith(`${CARD_PLACE}|`)) return [];
    const acts = form.acts.filter((a) => a !== "usdt" && a !== "topup" && (!people || PEOPLE.includes(a)));
    return acts.length ? [{ ...row, form: { acts, to: people ? [] : form.to, said: [] } }] : [];
  });
}

/** 🔶 For a withdrawal the phone sees in Binance (BinanceWatch.java): بينانس in dollars, on the screen or not, and what left it lately - so the
 * same one is not written twice. */
export function binanceForm(input: LineInput, choices: LineRow[], now: number): { row: LineRow & { short: string; form: LineForm }; outs: { v: number; at: number; label: string }[] } | null {
  const binance = input.book.accounts.find(isBinanceAccount);
  const row = binance && choices.find((c) => c.id === pickKey(binance.id, "USD"));
  if (!binance || !row) return null;
  const outs = input.movements
    .filter((m) => m.place === binance.id && m.currency === "USD" && m.direction === "out" && m.kind !== "correction" && m.createdAt && now - Date.parse(m.createdAt) < OUTS_MS)
    .map((m) => ({ v: m.amount, at: Date.parse(m.createdAt!), label: `${m.label} · ${clock(Date.parse(m.createdAt!))}` }));
  return { row: { ...row, short: shortAmount(row.value), form: lineForm(input, row.id) }, outs: outs.slice(-20) };
}

const OUTS_MS = 36 * 60 * MIN;

/** What takes money out of the place it is written on. */
export const TAKES: ActKind[] = ["out", "debt", "repout", "move", "topup"];

function asksFor(input: LineInput, binance: string, currency: string, acts: ActKind[]): LineForm["asks"] {
  const row = lineChoices(input).find((c) => c.id === pickKey(binance, currency));
  return { acts, name: input.book.accounts.find((a) => a.id === binance)!.name, has: row?.value ?? 0, unit: currency === "USD" ? "$" : (row?.unit ?? currency) };
}

export function usdtForm(input: LineInput, average: number | undefined): UsdtForm | null {
  const binance = input.book.accounts.find(isBinanceAccount);
  const from = usdtSources(input.book);
  if (!binance || from.length === 0) return null;
  return {
    from: from.map((a) => ({ ...a, said: saidOf(input, a.id, "MRU").filter((x) => x.dir === "out") })),
    said: saidOf(input, binance.id, "USD").filter((x) => x.dir === "in"),
    ...(average ? { average: round(average) } : {}),
  };
}
