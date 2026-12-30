/**
 * 🧾 «كلاص» checks a bank receipt (his Dec 30 2026 ask: a long press on the button over any app - «يحفظ دفعته ورقمها التسلسلي ويتأكد أنها غير مزورة…
 * كيف سنفرّق أن هذا الإيصال لم يفحصه أحد أعضاء الفريق قبل»). The phone reads and answers by itself (native ReceiptRead.java); here the checks are kept for
 * the whole team, and the numbers already known go back to every phone. A check records no money: the payment is his own act, in the customer's ledger,
 * and carries the receipt's number (`receiptRef`).
 *
 * Pure. Business data `starnet_receipt_checks_v1` (backup + team link). Never on a rep's phone.
 */

import type { ReceiptRegistry } from "./receiptCheck";
import { receiptDateLabel } from "./receiptCheck";
import type { LedgerByAccount } from "./ledgerStore";
import { normalizeRef, usedRefText, type UsedRef } from "./paymentRefs";
import { SEDAD_REF_SHAPE } from "./walletPage";
import { dayTime, firstUses, fromText, type BankMoney, type WaReceipt } from "./waReceipts";

export const RECEIPT_CHECKS_KEY = "starnet_receipt_checks_v1";
export const RECEIPT_CHECKS_EVENT = "starnet:receipt-checks";

export type CheckLevel = "ok" | "warn" | "fake" | "plain";

export interface ReceiptCheck {
  id: string;
  /** ISO. */
  at: string;
  ref: string;
  bank: string;
  amount?: number;
  unit?: "CFA" | "MRU";
  /** As printed on it. */
  on?: string;
  to?: string;
  level: CheckLevel;
  why: string[];
  /** Who checked it, and on which phone. */
  by?: string;
  phone?: string;
}

const LEVELS: CheckLevel[] = ["ok", "warn", "fake", "plain"];

/** What the phone hands over → checks of this phone. */
export function cleanChecks(raw: unknown, by: string, phone: string): ReceiptCheck[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r: Record<string, unknown> | null) => {
    if (!r || typeof r.id !== "string" || typeof r.ref !== "string" || typeof r.iso !== "string" || !normalizeRef(r.ref) || !Number.isFinite(Date.parse(r.iso))) return [];
    return [
      {
        id: r.id,
        at: r.iso,
        ref: r.ref,
        bank: typeof r.bank === "string" ? r.bank : "other",
        ...(typeof r.amount === "number" && r.amount > 0 ? { amount: r.amount, ...(r.unit === "CFA" || r.unit === "MRU" ? { unit: r.unit } : {}) } : {}),
        ...(typeof r.on === "string" ? { on: r.on } : {}),
        ...(typeof r.to === "string" ? { to: r.to } : {}),
        level: LEVELS.includes(r.level as CheckLevel) ? (r.level as CheckLevel) : "plain",
        why: Array.isArray(r.why) ? r.why.filter((w): w is string => typeof w === "string").slice(0, 5) : [],
        ...(by ? { by } : {}),
        phone,
      } satisfies ReceiptCheck,
    ];
  });
}

/** A check handed over twice is kept once. */
export function addChecks(list: ReceiptCheck[], more: ReceiptCheck[]): ReceiptCheck[] {
  const have = new Set(list.map((c) => c.id));
  return [...list, ...more.filter((c) => !have.has(c.id))];
}

const DAY = 24 * 3_600_000;
/** An older receipt is caught by its own date. */
const KEEP_DAYS = 180;
const KEEP_MOST = 3000;

export function trimChecks(list: ReceiptCheck[], now: number): ReceiptCheck[] {
  const kept = list.filter((c) => Date.parse(c.at) >= now - KEEP_DAYS * DAY);
  return kept.length <= KEEP_MOST ? kept : [...kept].sort((a, b) => a.at.localeCompare(b.at)).slice(-KEEP_MOST);
}

/** One line per receipt, its FIRST check: two phones that checked it before they heard of each other wrote two. Newest first. */
export function firstChecks(list: ReceiptCheck[]): (ReceiptCheck & { again: ReceiptCheck[] })[] {
  const byRef = new Map<string, ReceiptCheck & { again: ReceiptCheck[] }>();
  for (const c of [...list].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))) {
    const key = normalizeRef(c.ref);
    const first = byRef.get(key);
    if (first) first.again.push(c);
    else byRef.set(key, { ...c, again: [] });
  }
  return [...byRef.values()].reverse();
}

export interface PaidWith {
  accountId: string;
  entryId: string;
  /** yyyy-mm-dd. */
  date: string;
  amount: number;
  currency: string;
}

/** The payments recorded with a receipt: its number → the payment (deleted = the number is free again). */
export function paidWithReceipts(ledger: LedgerByAccount): Map<string, PaidWith> {
  const out = new Map<string, PaidWith>();
  for (const [accountId, entries] of Object.entries(ledger)) {
    for (const e of entries) if (e.receiptRef && e.kind === "credit") out.set(normalizeRef(e.receiptRef), { accountId, entryId: e.id, date: e.date, amount: e.amount, currency: e.currency });
  }
  return out;
}

/** «سُجّلت به دفعة على جهاز كذا يوم 30/12». */
export function paidText(p: PaidWith, deviceName: string): string {
  return `سُجّلت به دفعة${deviceName ? ` على «${deviceName}»` : ""} يوم ${receiptDateLabel(p.date)}`;
}

/** «فحصه فلان · 30/12 17:50»; `mine` = this very phone. */
export function checkedText(c: ReceiptCheck, mine: boolean): string {
  return `${mine ? "فحصته أنت" : `فحصه ${c.by || "عضو في الفريق"}`} · \u2066${dayTime(c.at)}\u2069${c.level === "fake" ? " · وكان غالبًا مزوّرًا" : ""}`;
}

/** What the phone keeps of a number (native ReceiptDesk.java): p a payment · r a rep's / a customer's request · c a check · m twice on WhatsApp · w once on WhatsApp ·
 * b the bank's own notification (`a` its amount). `d` when it was made: only Sedad's, whose numbers grow with the time. */
export interface KnownRef {
  r: string;
  k: "p" | "r" | "c" | "m" | "w" | "b";
  t: string;
  i?: string;
  a?: number;
  u?: string;
  d?: string;
}

export interface KnownInput {
  checks: ReceiptCheck[];
  ledger: LedgerByAccount;
  deviceName: (accountId: string) => string;
  whatsapp: WaReceipt[];
  reps: ReceiptRegistry;
  repName: (id: string) => string;
  refs: UsedRef[];
  bank: BankMoney[];
  phone: string;
  now: number;
}

const MOST = 6000;

/** With its seconds, as the phone reads a time. */
const madeAt = (ref: string, on: string | undefined): { d?: string } => (on && on.length >= 16 && SEDAD_REF_SHAPE.test(normalizeRef(ref)) ? { d: on.length === 16 ? `${on}:00` : on } : {});

export function knownRefs(x: KnownInput): KnownRef[] {
  const out: KnownRef[] = [];
  const from = x.now - KEEP_DAYS * DAY;
  for (const [r, p] of paidWithReceipts(x.ledger)) out.push({ r, k: "p", t: paidText(p, x.deviceName(p.accountId)) });
  for (const [key, use] of Object.entries(x.reps)) {
    if (!key.startsWith("ref:") || Date.parse(use.at) < from) continue;
    const name = x.repName(use.repId);
    out.push({ r: normalizeRef(key.slice(4)), k: "r", t: `موجود في طلب المندوب${name ? ` ${name}` : ""} يوم ${receiptDateLabel(use.at.slice(0, 10))}` });
  }
  for (const u of x.refs) out.push({ r: normalizeRef(u.key.split("|")[1] ?? u.ref), k: "r", t: usedRefText(u) });
  for (const c of firstChecks(x.checks)) out.push({ r: normalizeRef(c.ref), k: "c", i: c.id, t: checkedText(c, c.phone === x.phone), ...(c.level === "fake" ? {} : madeAt(c.ref, c.on)) });
  const first = firstUses(x.whatsapp);
  for (const w of x.whatsapp) {
    // a number the phone only guessed is not said
    if (!w.ref || w.guess || Date.parse(w.at) < from) continue;
    const who = (o: WaReceipt) => `${fromText(o) ? `من «${fromText(o)}» ` : ""}\u2066${dayTime(o.at)}\u2069`;
    const before = first.get(w.id);
    if (before) out.push({ r: normalizeRef(w.ref), k: "m", t: `جاء مرتين على واتساب: ${who(before)} ثم ${who(w)}` });
    else out.push({ r: normalizeRef(w.ref), k: "w", t: `جاء على واتساب ${who(w)}`, ...(w.mark === "fake" ? {} : madeAt(w.ref, w.on)) });
  }
  for (const b of x.bank) if (b.ref) out.push({ r: normalizeRef(b.ref), k: "b", t: "إشعار البنك وصل بنفس رقم العملية", a: b.amount, ...(b.unit ? { u: b.unit } : {}) });
  return out.filter((k) => k.r.length >= 6).slice(0, MOST);
}

// ---- the panel's «سجّل دفعة زبون» ----

export interface ReceiptPay {
  ref: string;
  bank: string;
  amount?: number;
  unit?: "CFA" | "MRU";
}

/** `/transfers?pay=<number>&bank=…&amount=…&unit=…` */
export function parseReceiptPay(search: string): ReceiptPay | null {
  const q = new URLSearchParams(search);
  const ref = q.get("pay")?.trim() ?? "";
  if (normalizeRef(ref).length < 6) return null;
  const amount = Number(q.get("amount"));
  const unit = q.get("unit");
  return { ref, bank: q.get("bank") ?? "other", ...(amount > 0 && Number.isFinite(amount) ? { amount } : {}), ...(unit === "CFA" || unit === "MRU" ? { unit } : {}) };
}

// ---- kept ----

export function loadReceiptChecks(): ReceiptCheck[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(RECEIPT_CHECKS_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((c): c is ReceiptCheck => Boolean(c && typeof c === "object" && typeof (c as ReceiptCheck).id === "string" && typeof (c as ReceiptCheck).ref === "string" && typeof (c as ReceiptCheck).at === "string")) : [];
  } catch {
    return [];
  }
}

export function saveReceiptChecks(list: ReceiptCheck[], now = Date.now()): boolean {
  try {
    window.localStorage.setItem(RECEIPT_CHECKS_KEY, JSON.stringify(trimChecks(list, now)));
    window.dispatchEvent(new Event(RECEIPT_CHECKS_EVENT));
    return true;
  } catch {
    return false; // storage full - the banner says so
  }
}
