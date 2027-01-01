/**
 * 🏛️ Masrvi's two receipts (his Jan 1 2027 pictures), read by their figures - the same reading with the app closed: native MasrviRead.java, which says why.
 * «تفاصيل التحويل» prints no transaction number: what left (with a minus) = what arrived + the fees, and the receiver's phone may come out with its groups
 * backwards. «تحويل إلى حساب» prints a reference, and the receiver by NAME only.
 */

const UNIT = /(?<![a-z])MR[UÙÚÜO](?![a-z])/i;
const MONEY = /(?<![\d.,:/])([-–—−]?)\s?(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+|\d{1,7})[.,](\d{2})(?![\d:/])(?![.,]\d)/g;
const PHONE = /(?<!\d)\+?\s?222((?:\s?\d{2}){4})(?!\s?\d)/;
const PHONE_BACK = /(?<!\d)(?<!\d\s)((?:\d{2}\s?){4})\s?222\s?\+?(?!\s?\d)/;
const REFERENCE = /(?<![\d.,:/+])\d{9,11}(?![\d:/])(?![.,]\d)/g;
/** The mark the phone gives to a receipt with no number. */
const MARK = /^MV\d+T\d+R\d{4}D/;

/** A receipt's number as he reads it; a page without one says so. */
export const refText = (ref: string): string => (MARK.test(ref) ? "بلا رقم عملية" : ref);
export const isMasrviMark = (ref: string): boolean => MARK.test(ref);

export interface MasrviRead {
  ref?: string;
  amount?: number;
  to?: string;
  /** The row its words start at: WhatsApp's own date stands over them. */
  top?: number;
}

/** «8.1OO, 00» → «8.100,00»: as the reader writes a zero, and the space it puts after a comma. */
const figures = (row: string) => row.replace(/(?<=[\d.,])o{1,3}(?![a-z])/gi, (o) => "0".repeat(o.length)).replace(/(?<=\d)\s?([.,])\s?(?=\d{2,3}(?!\d))/g, "$1");

/** What arrived (cents) of the page's figures; 0 = it was not read, null = not its page. A fee is never taken for the money: native MasrviRead.settle. */
function settle(all: { cents: number; minus: boolean }[]): number | null {
  const [whole, ...others] = [...all].sort((a, b) => b.cents - a.cents || Number(b.minus) - Number(a.minus));
  const rest = others.map((m) => m.cents);
  const sum = rest.reduce((n, c) => n + c, 0);
  const sent = rest[0]!;
  if (sum === whole!.cents && (whole!.minus || sum > sent)) return sent;
  if (sent * 2 >= whole!.cents) return whole!.minus ? sent : null;
  const makes = (of: number[], left: number): boolean => left === 0 || of.some((c, i) => c <= left && makes(of.slice(i + 1), left - c));
  // the first tax is one in a thousand of what arrived
  const proved = rest.find((t, i) => t * 1000 < whole!.cents && t * 2000 > whole!.cents && makes(rest.filter((_, j) => j !== i).slice(0, 9), whole!.cents - t * 1001));
  if (proved) return proved * 1000;
  if (!whole!.minus) return rest.includes(whole!.cents / 1000) ? whole!.cents : null;
  const left = whole!.cents - sum;
  if (left % 100 === 0 && left * 2 > whole!.cents && rest.length >= 3) return left;
  const tax = rest.find((t) => whole!.cents >= t * 1001 && (whole!.cents - t * 1001) * 20 <= whole!.cents);
  return tax ? tax * 1000 : 0;
}

const moneyOf = (rows: string[]) =>
  rows.flatMap((r, row) => (UNIT.test(r) ? [...figures(r).matchAll(MONEY)].map((m) => ({ cents: Number(m[2]!.replace(/\D/g, "") + m[3]!), minus: m[1] !== "", row })) : [])).filter((m) => m.cents > 0);

function phoneOf(rows: string[]): string | undefined {
  for (const r of rows) {
    const straight = PHONE.exec(r)?.[1]?.replace(/\D/g, "");
    const eight = straight ?? PHONE_BACK.exec(r)?.[1]?.replace(/\D/g, "").match(/\d{2}/g)?.reverse().join("");
    if (eight) return /^[2-4]/.test(eight) ? `222${eight}` : undefined;
  }
  return undefined;
}

/** Null = the rows are neither. `other`: another bank is named on the page. */
export function readMasrvi(rows: string[], other: boolean): MasrviRead | null {
  const named = rows.some((r) => /masr[iv]{1,2}/i.test(r));
  if (other && !named) return null;
  const all = moneyOf(rows);
  const to = phoneOf(rows);
  if (to && all.length > 1) {
    const sent = settle(all);
    if (sent !== null) return { ...(sent > 0 ? { amount: sent / 100 } : {}), to };
  }
  if (!named) return null;
  const refs = [...new Set(rows.flatMap((r) => r.match(REFERENCE) ?? []).filter((n) => !/^222\d{8}$/.test(n)))];
  if (refs.length !== 1 || all.length === 0) return null;
  // the other figure is the whole, with the fees
  const sent = all.reduce((n, m) => (m.cents < n && m.cents * 10 > n * 9 ? m.cents : n), all[0]!.cents);
  return { ref: refs[0]!, amount: sent / 100, ...(to ? { to } : {}), top: all[0]!.row };
}
