/**
 * 🗂️ «أرشيف الإيصالات» (his Jan 1 2027 ask: «أرشيف فيه اليوم والشهر… لكل يوم لقطاته التي حفظناها»): the checks of «كلاص» (lib/receiptChecks.ts) by month
 * and day. Their pictures are files on the phone and in Google Drive (native ReceiptShelf.java), named by the transaction number. Pure.
 */

import { normalizeRef } from "./paymentRefs";
import { firstChecks, type ReceiptCheck } from "./receiptChecks";

export type ArchivedReceipt = ReturnType<typeof firstChecks>[number];

export interface ArchiveDay {
  /** yyyy-mm-dd, as the phone's clock had it. */
  day: string;
  /** «الجمعة 1 يناير». */
  label: string;
  items: ArchivedReceipt[];
}

export interface ArchiveMonth {
  /** yyyy-mm. */
  month: string;
  label: string;
  count: number;
  days: ArchiveDay[];
}

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const WEEK = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const two = (n: number) => String(n).padStart(2, "0");

/** The picture's name on the phone (native ReceiptShelf.name). */
export const picKey = (ref: string): string => normalizeRef(ref).replace(/[^A-Z0-9]/g, "_");

/** Newest month, day and receipt first. */
export function archiveOf(checks: ReceiptCheck[]): ArchiveMonth[] {
  const months: ArchiveMonth[] = [];
  for (const c of firstChecks(checks)) {
    const at = new Date(c.at);
    if (Number.isNaN(at.getTime())) continue;
    const month = `${at.getFullYear()}-${two(at.getMonth() + 1)}`;
    const day = `${month}-${two(at.getDate())}`;
    let m = months.find((x) => x.month === month);
    if (!m) months.push((m = { month, label: `${MONTHS[at.getMonth()]} ${at.getFullYear()}`, count: 0, days: [] }));
    let d = m.days.find((x) => x.day === day);
    if (!d) m.days.push((d = { day, label: `${WEEK[at.getDay()]} ${at.getDate()} ${MONTHS[at.getMonth()]}`, items: [] }));
    d.items.push(c);
    m.count++;
  }
  return months;
}

/** «3 إيصالات». */
export const receiptsWord = (n: number): string => (n === 1 ? "إيصال واحد" : n === 2 ? "إيصالان" : n <= 10 ? `${n} إيصالات` : `${n} إيصالًا`);

/** What the phone answers about pictures. */
export interface PicsAnswer {
  files: Record<string, string>;
  /** Being brought from Google Drive now. */
  wait: string[];
  why: Record<string, string>;
  /** This phone is linked to Google Drive. */
  drive: boolean;
}

export function cleanPics(raw: unknown): PicsAnswer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const texts = (v: unknown) => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter((e): e is [string, string] => typeof e[1] === "string"));
  return { files: texts(r.files), wait: Array.isArray(r.wait) ? r.wait.filter((w): w is string => typeof w === "string") : [], why: texts(r.why), drive: r.drive === true };
}
