/**
 * The currency registry (Settings -> "العملات وأسعار الصرف"). USD is the fixed reference currency
 * - every other currency's rate is "how many units of it equal 1 USD" (rateFromUsd), matching how
 * the accounting spec expresses rates ("1 USD = 1,400 ARS"). This module only manages the
 * registry itself; nothing here reads or writes a ledger entry - a transaction that uses one of
 * these currencies takes its own SNAPSHOT of the rate at that moment (see ledgerStore.ts), so a
 * later edit here must never retroactively change an already-recorded transaction.
 */

import { noteChanges, storedBefore } from "./changeLogStore";

export interface Currency {
  /** International code, uppercase - the registry's key (e.g. "USD", "MRU", "ARS"). */
  code: string;
  name: string;
  /** Display symbol, e.g. "$" or "MRU" - shown next to amounts, separate from the code. */
  symbol: string;
  /** How many units of this currency equal 1 USD. Always exactly 1 for USD itself. */
  rateFromUsd: number;
  /** ISO timestamp of the last time the rate was edited - never touched by anything else. */
  updatedAt: string;
  /** Hidden currencies stay in the registry (so historical transactions in them still resolve)
   * but are left out of "choose a currency" pickers going forward. */
  enabled: boolean;
  /** 📌 «تثبيت السعر» (his Nov 19 2026 ask): ISO time it was pinned. A pinned rate changes only from the currencies
   * page after he removes the pin - never from a D payment, a quote or anything automatic (lib/currencyPin.ts). */
  pinnedAt?: string;
  /** 🔓 ISO time he removed the pin WITH «رمز العملات» (Nov 21 2026): the only way another phone's copy may drop a pin
   * (lib/currencyPin.ts guardPinnedOp) - an old build that loses the pin has no such time and is refused. */
  unpinnedAt?: string;
  /** 🕵️ Who changed the rate / the pin, from which phone of the team (newest last, at most 10). */
  changes?: CurrencyChange[];
}

/** One change of a currency: when, who (the team phone's name), what, at which rate. */
export interface CurrencyChange {
  at: string;
  by: string;
  what: "rate" | "pin" | "unpin";
  rate: number;
}

export const MAX_CURRENCY_CHANGES = 10;

/** The currency with one more change noted (the last MAX_CURRENCY_CHANGES kept). */
export function withChange<T extends Pick<Currency, "changes">>(c: T, change: CurrencyChange): T {
  return { ...c, changes: [...(c.changes ?? []), change].slice(-MAX_CURRENCY_CHANGES) };
}

/** code -> Currency. */
export type CurrencyStore = Record<string, Currency>;

const STORAGE_KEY = "starnet_currencies_v1";
const USD = "USD";

function nowIso(): string {
  return new Date().toISOString();
}

/** USD always exists and is always enabled with rateFromUsd 1 - every other currency starts out
 * absent until the operator adds one (Settings, or "استخدام لأول مرة" during a transaction) with
 * a real rate, rather than seeding guessed rates nobody asked for. */
export function defaultCurrencyStore(): CurrencyStore {
  return {
    [USD]: { code: USD, name: "دولار أمريكي", symbol: "$", rateFromUsd: 1, updatedAt: STARTER_AT, enabled: true },
  };
}

/** The date of what the app itself fills in - never «now»: until the store is saved it is filled in at every read, and a new time each time made
 * every rep's snapshot a new one (it was sent again and again though nothing had changed). */
const STARTER_AT = "2026-12-23T00:00:00.000Z";

/**
 * A small set of extra currencies the operator explicitly asked to have pre-added, with real
 * rates they provided (not guessed) - unlike defaultCurrencyStore's USD-only rule, this is a
 * one-time convenience seed, not a permanent architectural default. withStarterCurrencies below
 * only ever fills in a code that's genuinely MISSING from the store, the same self-heal pattern
 * already used for USD - so an operator who later hides (or edits the rate of) any of these never
 * has it silently reset or re-added; it's simply never touched again once present.
 *
 * These rates fluctuate daily like any other currency here - "تعديل السعر" (already built for
 * every currency) is how the operator keeps them current going forward.
 */
const STARTER_CURRENCIES: UpsertCurrencyInput[] = [
  { code: "ALL", name: "ليك ألباني", symbol: "ALL", rateFromUsd: 78.68 },
  { code: "EUR", name: "يورو", symbol: "€", rateFromUsd: 0.8613 },
  { code: "HNL", name: "ليمبيرا هندوراسية", symbol: "HNL", rateFromUsd: 26.57 },
  { code: "ARS", name: "بيزو أرجنتيني", symbol: "ARS", rateFromUsd: 1424.5 },
  { code: "WST", name: "تالا ساموي", symbol: "WST", rateFromUsd: 2.633 },
  { code: "PHP", name: "بيزو فلبيني", symbol: "PHP", rateFromUsd: 61.65 },
  // 🍁 what his card paid on Dec 23 2026: CA$91.78 = 64.68 USD
  { code: "CAD", name: "دولار كندي", symbol: "CAD", rateFromUsd: 1.419 },
];

export function withStarterCurrencies(store: CurrencyStore): CurrencyStore {
  let next = store;
  for (const starter of STARTER_CURRENCIES) {
    if (next[starter.code]) continue;
    next = upsertCurrency(next, starter);
    next = { ...next, [starter.code]: { ...next[starter.code]!, updatedAt: STARTER_AT } };
  }
  return next;
}

export function loadCurrencyStore(): CurrencyStore {
  if (typeof window === "undefined") return defaultCurrencyStore();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return withStarterCurrencies(defaultCurrencyStore());
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return withStarterCurrencies(defaultCurrencyStore());
    }
    const store = parsed as CurrencyStore;
    // USD must always be present and correct, even if a corrupted/old copy of the store lacks it.
    if (!store[USD] || store[USD].rateFromUsd !== 1) {
      return withStarterCurrencies({ ...store, [USD]: defaultCurrencyStore()[USD] });
    }
    return withStarterCurrencies(store);
  } catch {
    return withStarterCurrencies(defaultCurrencyStore());
  }
}

/**
 * 🛡️ A change that would lose a pin (his Nov 21 2026 report): the pin dropped without his unpin with «رمز العملات»
 * (`unpinnedAt` after the pin), or a pinned rate moved without a newer pin, or a pinned currency removed. Shared by the
 * team link (lib/currencyPin.ts guardPinnedOp) and every save on this phone.
 */
export function losesPin(before: Partial<Currency> | undefined, next: Partial<Currency> | undefined): boolean {
  if (!before?.pinnedAt) return false;
  if (!next) return true;
  if (next.pinnedAt) {
    if (next.pinnedAt > before.pinnedAt) return false;
    return !(next.rateFromUsd === before.rateFromUsd && next.pinnedAt === before.pinnedAt);
  }
  return !(next.unpinnedAt && next.unpinnedAt >= before.pinnedAt);
}

/** The store to save with every pinned currency kept as stored when `next` would lose its pin - a screen holding an
 * older copy (loaded before the team link brought the pin) never writes over it. */
export function keepPins(stored: CurrencyStore, next: CurrencyStore): CurrencyStore {
  let out = next;
  for (const [code, c] of Object.entries(stored)) {
    if (c?.pinnedAt && losesPin(c, next[code])) out = { ...out, [code]: c };
  }
  return out;
}

/** Fired on window after every save: a screen already open reads the new rates (his Dec 23 2026 report - on a rep's phone
 * the rates arrived but his open screen kept the old ones, so 🙈 showed nothing). */
export const CURRENCIES_EVENT = "starnet:currencies";

/** `mirror` (the rep's phone only): the operator's rates exactly as they are, pins included - his phone never pins. */
export function saveCurrencyStore(input: CurrencyStore, opts: { mirror?: boolean } = {}): void {
  if (typeof window === "undefined") return;
  const before = storedBefore(STORAGE_KEY);
  const stored = (before && typeof before === "object" ? before : {}) as CurrencyStore;
  const store = opts.mirror ? input : keepPins(stored, input);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  // 🔔 «تم تغيير سعر العملة» (his Oct 14 2026 ask)
  noteChanges("rates", before, store);
  window.dispatchEvent(new Event(CURRENCIES_EVENT));
}

// ---- Pure logic below - independent of localStorage, so this is what is actually unit-tested. ----

export function getCurrency(store: CurrencyStore, code: string | undefined): Currency | undefined {
  if (!code) return undefined;
  return store[code.toUpperCase()];
}

/** USD first, then every other currency alphabetically by code. `includeDisabled` defaults to
 * false, matching a "choose a currency" picker; pass true for the Settings management list. */
export function listCurrencies(store: CurrencyStore, includeDisabled = false): Currency[] {
  const all = Object.values(store).filter((c) => includeDisabled || c.enabled);
  return all.sort((a, b) => {
    if (a.code === USD) return -1;
    if (b.code === USD) return 1;
    return a.code.localeCompare(b.code);
  });
}

export interface UpsertCurrencyInput {
  code: string;
  name: string;
  symbol: string;
  rateFromUsd: number;
}

/** Creates a new currency, or updates name/symbol/rate for an existing one by the same code -
 * either way this is "save", matching the Settings "add new currency" and "edit rate" actions
 * sharing one form. USD's rate can never be changed away from 1 (it is the fixed reference). */
export function upsertCurrency(store: CurrencyStore, input: UpsertCurrencyInput): CurrencyStore {
  const code = input.code.trim().toUpperCase();
  const existing = store[code];
  const currency: Currency = {
    code,
    name: input.name.trim(),
    symbol: input.symbol.trim(),
    // 📌 a pinned rate is kept (only the currencies page changes it, after unpinning)
    rateFromUsd: code === USD ? 1 : existing?.pinnedAt ? existing.rateFromUsd : input.rateFromUsd,
    updatedAt: existing?.pinnedAt ? existing.updatedAt : nowIso(),
    enabled: existing?.enabled ?? true,
    ...(existing?.pinnedAt ? { pinnedAt: existing.pinnedAt } : {}),
    ...(existing?.unpinnedAt ? { unpinnedAt: existing.unpinnedAt } : {}),
    ...(existing?.changes ? { changes: existing.changes } : {}),
  };
  return { ...store, [code]: currency };
}

/** Just the rate + updatedAt, for the Settings "تعديل السعر" button - never touches name/symbol/
 * enabled. No-op for USD, whose rate is always 1. */
export function setCurrencyRate(store: CurrencyStore, code: string, rateFromUsd: number, by?: string): CurrencyStore {
  const existing = store[code];
  // 📌 pinned = unchanged until he removes the pin on the currencies page
  if (!existing || code === USD || existing.pinnedAt) return store;
  const at = nowIso();
  const next = { ...existing, rateFromUsd, updatedAt: at };
  return { ...store, [code]: by ? withChange(next, { at, by, what: "rate", rate: rateFromUsd }) : next };
}

/**
 * 💱 Stable currencies whose rate can be checked (units per 1 USD, a wide band). His Nov 12 2026 report «كل العمليات
 * الحسابية لليورو خاسرة»: the euro sat at ~1.01 per dollar (86.29 € shown as 85.38 $) - every euro bill became ~15 %
 * cheaper than it is, and customers were charged under the cost. A rate outside its band is shown as wrong.
 */
export const RATE_BANDS: Readonly<Record<string, readonly [number, number]>> = {
  EUR: [0.75, 0.98],
  GBP: [0.65, 0.88],
  CHF: [0.7, 1.0],
  CAD: [1.2, 1.6],
  AUD: [1.3, 1.75],
};

/** The band a stable currency's rate must be in, when it is outside it (null = fine / not checked). */
export function implausibleRate(code: string, rateFromUsd: number | undefined): readonly [number, number] | null {
  const band = RATE_BANDS[code];
  if (!band || rateFromUsd === undefined || !(rateFromUsd > 0)) return null;
  return rateFromUsd < band[0] || rateFromUsd > band[1] ? band : null;
}

/** A card payment moves the current rate only by a believable step: more than MAX_AUTO_RATE_JUMP away from it
 * (or into an impossible band) is most likely a typo in the dollars paid - not learned, he is told instead. */
export const MAX_AUTO_RATE_JUMP = 0.1;

export function rateStepIsBelievable(code: string, current: number | undefined, next: number): boolean {
  if (implausibleRate(code, next)) return false;
  if (current === undefined || !(current > 0)) return true;
  return Math.abs(next / current - 1) <= MAX_AUTO_RATE_JUMP;
}

/** The real rateFromUsd a Starlink card payment reveals: the foreign amount actually paid divided
 * by the dollars that actually left the card, rounded to 4 decimals (e.g. 2700 HNL ÷ 100.61 $ =
 * 26.84). Null when either side is missing or non-positive - then the registered rate is left as is.
 * Used to keep a currency's *current* rate fresh from real payments; it never rewrites the snapshot
 * rate locked onto past records. */
export function realRateFromUsd(foreignPaid: number | undefined, usdPaid: number | undefined): number | null {
  if (!foreignPaid || foreignPaid <= 0 || !usdPaid || usdPaid <= 0) return null;
  const rate = Math.round((foreignPaid / usdPaid) * 10000) / 10000;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** USD can never be hidden - every conversion in the app is expressed relative to it. */
export function setCurrencyEnabled(store: CurrencyStore, code: string, enabled: boolean): CurrencyStore {
  const existing = store[code];
  if (!existing || code === USD) return store;
  return { ...store, [code]: { ...existing, enabled } };
}

/** amount in `currency` -> the equivalent amount in USD, given that currency's rateFromUsd. */
export function toUsd(amount: number, rateFromUsd: number): number {
  return amount / rateFromUsd;
}

/** amount in USD -> the equivalent amount in `currency`, given that currency's rateFromUsd. */
export function fromUsd(amountUsd: number, rateFromUsd: number): number {
  return amountUsd * rateFromUsd;
}

/**
 * Converts `amount` of `fromCode` into `toCode`, pivoting through USD (toUsd then fromUsd) - the
 * exact same math every other cross-currency figure in the app already uses, never a separate
 * direct cross-rate table. Powers the currency-converter tool on the /currencies page. Returns
 * undefined when either code isn't a known currency, or `amount` isn't a finite number - never a
 * fabricated 0/NaN result a caller could mistake for a real conversion.
 */
export function convertAmount(
  store: CurrencyStore,
  amount: number,
  fromCode: string,
  toCode: string,
): number | undefined {
  const from = getCurrency(store, fromCode);
  const to = getCurrency(store, toCode);
  if (!from || !to || !Number.isFinite(amount)) return undefined;
  return fromUsd(toUsd(amount, from.rateFromUsd), to.rateFromUsd);
}

/**
 * A typed amount as a number: Arabic/Persian digits, «٫» or a lone «,» as the decimal point
 * (unless it is followed by exactly 3 digits, a thousands separator), «٬», spaces and other
 * thousands separators dropped. NaN when it isn't a number.
 */
export function parseTypedAmount(text: string): number {
  let s = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(/[٬\s'_]/g, "");
  if (!s) return NaN;
  if (s.includes(".")) s = s.replace(/,/g, "");
  else {
    const commas = s.split(",").length - 1;
    if (commas === 1 && !/,\d{3}$/.test(s)) s = s.replace(",", ".");
    else s = s.replace(/,/g, "");
  }
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : NaN;
}

/** «100000 ARS = 70 USD» → the rate (1 USD in that currency); null unless both are above 0. */
export function rateFromAmounts(amount: number, usdAmount: number): number | null {
  if (!Number.isFinite(amount) || !Number.isFinite(usdAmount) || amount <= 0 || usdAmount <= 0) return null;
  return amount / usdAmount;
}

/** How many devices show their Starlink balance in this currency (their «≈ USD» follows the rate). */
export function devicesInCurrency(accounts: ReadonlyArray<{ currency?: string }>, code: string): number {
  const wanted = code.trim().toUpperCase();
  return accounts.filter((a) => (a.currency ?? "").trim().toUpperCase() === wanted).length;
}
