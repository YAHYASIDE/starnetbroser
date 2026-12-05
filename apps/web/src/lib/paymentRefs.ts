/**
 * 🔁 No payment number twice, and the payment ways of the customers' page (his Nov 30 2026 «ويضيف صورة دفع وأضف ميزة عدم تكرار رقم دفعة»).
 * A customer who pays by Bankily / Masrvi / Sedad / Click / Orange Money / Nita writes the operation's number and sends the
 * payment screenshot; the same number can never be accepted twice (a copied screenshot, a number used for another order).
 * Pure parts (normalising, finding a used number, adding one) tested in paymentRefs.test.ts; the phone's two stores at the bottom.
 */

export type PayMethod = "bankily" | "masrvi" | "sedad" | "click" | "orange" | "nita";

export const PAY_METHODS: { id: PayMethod; label: string; icon: string }[] = [
  { id: "bankily", label: "بنكيلي", icon: "🏦" },
  { id: "masrvi", label: "مصرفي", icon: "🏛️" },
  { id: "sedad", label: "سداد", icon: "💳" },
  { id: "click", label: "كليك", icon: "📲" },
  { id: "orange", label: "أورانج موني", icon: "🟠" },
  { id: "nita", label: "نيتا", icon: "🔷" },
];

export const methodLabel = (id: string) => PAY_METHODS.find((m) => m.id === id)?.label ?? id;
export const isPayMethod = (id: unknown): id is PayMethod => PAY_METHODS.some((m) => m.id === id);

/** «Tx-123 456» / «١٢٣٤٥٦» → «TX123456»: digits Latin, no spaces / dashes / dots, upper case. */
export function normalizeRef(ref: string): string {
  return String(ref ?? "")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-_.#/\\]+/g, "")
    .toUpperCase();
}

/** Too short to be an operation number. */
export const MIN_REF_CHARS = 4;
export const isUsableRef = (ref: string) => normalizeRef(ref).length >= MIN_REF_CHARS;

export interface UsedRef {
  /** `<method>|<normalised number>`. */
  key: string;
  method: PayMethod;
  /** As the customer wrote it. */
  ref: string;
  /** ISO - when it was accepted (or first seen). */
  at: string;
  /** Who paid, and for what - to say «سبق استعماله لـ …». */
  by?: string;
  amount?: number;
  currency?: string;
  /** The order / invoice it was used for. */
  for?: string;
}

export const refKey = (method: string, ref: string) => `${method}|${normalizeRef(ref)}`;

export function findUsedRef(list: UsedRef[], method: string, ref: string): UsedRef | undefined {
  const key = refKey(method, ref);
  return list.find((r) => r.key === key);
}

/** «سبق استعماله لـ أحمد (12,000 MRU) في 28/11». */
export function usedRefText(u: UsedRef): string {
  const when = u.at ? new Date(u.at) : null;
  const day = when && !Number.isNaN(when.getTime()) ? `${String(when.getDate()).padStart(2, "0")}/${String(when.getMonth() + 1).padStart(2, "0")}` : "";
  const money = u.amount !== undefined ? ` (${u.amount}${u.currency ? ` ${u.currency}` : ""})` : "";
  return `سبق استعماله${u.by ? ` لـ ${u.by}` : ""}${money}${day ? ` في ${day}` : ""}`;
}

/** The list with this number added (kept 5000, newest first); the same number twice is never added twice. */
export function addUsedRef(list: UsedRef[], entry: Omit<UsedRef, "key">): UsedRef[] {
  const key = refKey(entry.method, entry.ref);
  if (list.some((r) => r.key === key)) return list;
  return [{ ...entry, key }, ...list].slice(0, 5000);
}

/**
 * Is this number free? `pending` = the numbers of orders still waiting for him: two waiting orders with one number cannot both be
 * accepted either. Returns the reason in words, or null when it can be used.
 */
export function refProblem(used: UsedRef[], pending: { method: string; ref: string; id: string }[], method: string, ref: string, selfId?: string): string | null {
  if (!isUsableRef(ref)) return "رقم العملية قصير جدًا";
  const u = findUsedRef(used, method, ref);
  if (u) return `رقم العملية مكرر: ${usedRefText(u)}`;
  const key = refKey(method, ref);
  const other = pending.find((p) => p.id !== selfId && refKey(p.method, p.ref) === key);
  if (other) return "رقم العملية مكرر: طلب آخر ينتظرك بالرقم نفسه";
  return null;
}

// ---- the payment ways of the page (his numbers; empty = the way is hidden) ----

export interface PayWay {
  /** The account / number the customer pays to. */
  account: string;
  /** Whose it is (optional), shown under the number. */
  name?: string;
}

export type PayWays = Partial<Record<PayMethod, PayWay>>;

/** The numbers from his payment lines until he sets them: Bankily and Orange Money (lib/pdfDocument.ts DEFAULT_PAYMENT_INSTRUCTIONS). */
export const DEFAULT_PAY_WAYS: PayWays = { bankily: { account: "22227268" }, orange: { account: "74646158" } };

/** Only the six known ways with a non-empty number, text trimmed and bounded. */
export function cleanPayWays(input: unknown): PayWays {
  const out: PayWays = {};
  if (!input || typeof input !== "object") return out;
  for (const m of PAY_METHODS) {
    const w = (input as Record<string, unknown>)[m.id];
    if (!w || typeof w !== "object") continue;
    const account = String((w as { account?: unknown }).account ?? "").trim().slice(0, 40);
    if (!account) continue;
    const name = String((w as { name?: unknown }).name ?? "").trim().slice(0, 60);
    out[m.id] = { account, ...(name ? { name } : {}) };
  }
  return out;
}

/** The ways as the page lists them (the ones he filled in). */
export function payWayList(ways: PayWays): { id: PayMethod; label: string; icon: string; account: string; name?: string }[] {
  return PAY_METHODS.flatMap((m) => (ways[m.id] ? [{ ...m, account: ways[m.id]!.account, ...(ways[m.id]!.name ? { name: ways[m.id]!.name } : {}) }] : []));
}

// ---- the phone's stores (business data: backed up, shared with the team) ----

export const PAYMENT_REFS_KEY = "starnet_payment_refs_v1";
export const PORTAL_PAY_KEY = "starnet_portal_pay_v1";

export function loadUsedRefs(): UsedRef[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(PAYMENT_REFS_KEY) ?? "[]");
    return Array.isArray(v) ? (v as UsedRef[]) : [];
  } catch {
    return [];
  }
}

export function saveUsedRefs(list: UsedRef[]): void {
  window.localStorage.setItem(PAYMENT_REFS_KEY, JSON.stringify(list));
}

/** His numbers the money goes to: every payment way with a number (a receipt to any other number is flagged). */
export function receivingNumbersOf(ways: PayWays): string[] {
  return Object.values(ways).flatMap((w) => (w?.account ? [w.account] : []));
}

export function loadPayWays(): PayWays {
  try {
    const raw = window.localStorage.getItem(PORTAL_PAY_KEY);
    if (raw === null) return DEFAULT_PAY_WAYS;
    return cleanPayWays(JSON.parse(raw));
  } catch {
    return DEFAULT_PAY_WAYS;
  }
}

export function savePayWays(ways: PayWays): void {
  window.localStorage.setItem(PORTAL_PAY_KEY, JSON.stringify(cleanPayWays(ways)));
}
