/**
 * 💱 سيفا in أوقية on the customer's card (his Dec 2026 request): «1000 سيفا = 3600 أوقية».
 *
 * Each SIFA entry keeps the rate it was recorded with (LedgerEntry.sifaMruPer1000) - never recomputed.
 * Only entries that have that rate are counted in أوقية; older SIFA entries stay in سيفا untouched.
 */

/** أوقية worth of `amount` سيفا at `mruPer1000` (أوقية per 1000 سيفا). Rounded to 2 decimals. */
export function sifaToMru(amount: number, mruPer1000: number): number {
  return Math.round((amount * mruPer1000) / 1000 * 100) / 100;
}

/** A usable locked rate: a positive, finite number. Anything else means "no rate recorded". */
export function isUsableSifaRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Parses the rate typed in the form («سعر 1000 سيفا بالأوقية»). Empty → undefined (not recorded). */
export function parseSifaMruRate(input: string): { ok: true; value: number | undefined } | { ok: false; message: string } {
  const trimmed = input.trim();
  if (!trimmed) return { ok: true, value: undefined };
  const value = Number(trimmed.replace(",", "."));
  if (!isUsableSifaRate(value)) return { ok: false, message: "اكتب سعر 1000 سيفا بالأوقية رقمًا أكبر من صفر، أو اتركه فارغًا" };
  return { ok: true, value };
}
