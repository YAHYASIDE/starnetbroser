/**
 * 🔢 What a Bankily transaction number says by itself (his Dec 30 2026 find: «انظر إلى رقم العملية فيه 26 12 30، هذا دائمًا يكون صعب تزويره»): 19 digits -
 * two for its kind, then the day (yymmdd) and the time (hhmmss) it was made, then five more. A forger changes the printed date and forgets this one.
 * The same rule on the phone, with the app closed: native ReceiptRead.java.
 */

export const BANKILY_DIGITS = 19;

/** «yyyy-mm-ddThh:mm:ss» inside the number; null = not a Bankily number, or no such moment. */
export function bankilyStamp(ref: string | undefined): string | null {
  const m = /^\d{2}(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\d{5}$/.exec(ref ?? "");
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m as unknown as string[];
  if (+mo! < 1 || +mo! > 12 || +d! < 1 || +d! > 31 || +h! > 23 || +mi! > 59 || +s! > 59) return null;
  return `20${y}-${mo}-${d}T${h}:${mi}:${s}`;
}

const MINUTE = 60_000;
/** The receipt is printed some seconds after its number is made. */
const SAME_MS = 10 * MINUTE;
/** A sender in a country beside prints his own hour. */
const ZONE_MS = 190 * MINUTE;

export type RefDate = "same" | "hour" | "day" | "unknown";

/** The number against the printed date («yyyy-mm-dd», with its time or not): "day" = another day, what a forger leaves; "hour" = only the time differs. */
export function refAgainstDate(ref: string | undefined, on: string | undefined): RefDate {
  if (!on || !ref || !new RegExp(`^\\d{${BANKILY_DIGITS}}$`).test(ref)) return "unknown";
  const stamp = bankilyStamp(ref);
  const sameDay = ref.slice(2, 8) === on.slice(2, 10).replace(/-/g, "");
  if (!stamp) return sameDay ? "hour" : "day";
  if (on.length <= 10) return sameDay ? "same" : "day";
  const apart = Math.abs(Date.parse(stamp) - Date.parse(on));
  if (apart <= SAME_MS) return "same";
  return sameDay || apart <= ZONE_MS ? "hour" : "day";
}

/** «26-12-29», as it is written inside the number. */
export const refDay = (ref: string): string => `${ref.slice(2, 4)}-${ref.slice(4, 6)}-${ref.slice(6, 8)}`;
