/**
 * ✍️ «من أضاف» (his Dec 22 2026 ask: «اضف ميزة تعرف علي مضيف العملية… كل شي يكون معروف من اضافه بي اسمه يكون صغير
 * جدا»). His choices: the name on **everything**, even what he records himself; **who added + who changed the money
 * after** (another phone / rep); old records show **only what is known** (a rep's device, a «🔗 سجّله» mark) - never
 * guessed.
 *
 * The name is locked on the record when it is created (`by`), so it travels with it to every phone and into the
 * backup. `editedBy` = the last phone / rep other than the adder that changed its money (amount, currency, kind, date,
 * cost…). Pure - the store saves call `stampList` / `stampMap` / `stampLedger` with this phone's name (authorName.ts).
 */

export interface Authored {
  /** ✍️ The phone («YAHYA 1», «المسؤول 2») or rep («الحسين») that recorded it - locked when created. */
  by?: string;
  /** ✏️ The last phone / rep, other than `by`, that changed its money. */
  editedBy?: string;
}

/** What «changing the money» of a record means - across the money stores (ledger, cash, settlements, invoices…). */
export const MONEY_FIELDS = [
  "kind",
  "amount",
  "currency",
  "currencyCode",
  "date",
  "starlinkCost",
  "lines",
  "discount",
  "paidAmount",
  "repShare",
  "paidTo",
  "refund",
  "paid",
  "received",
  "fromCurrency",
  "toCurrency",
  "direction",
] as const;

/** A record created longer ago than this and new on this phone (a restore, an undo from the trash, a move) is not
 * stamped with this phone's name - who added it is not known. */
export const FRESH_MS = 3 * 24 * 60 * 60 * 1000;

/** A save that changes the money of more records than this at once is a repair / bulk tool, not a person editing
 * them - no «✏️» is written. */
export const BULK_EDITS = 5;

export interface StampOptions {
  /** Mark «✏️ edited by» on money changes (the money stores); devices and customers carry `by` only. */
  money?: boolean;
  now?: number;
}

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** True when a record's money differs between two versions. */
export function moneyChanged(before: Rec, after: Rec): boolean {
  for (const k of MONEY_FIELDS) if (!same(before[k] ?? null, after[k] ?? null)) return true;
  return false;
}

/** Recorded just now: its own creation time is recent - or it has none and the store had records before (a first
 * write of a whole store, a restore, is never «recorded by this phone»). */
function isFresh(r: Rec, now: number, baseline: boolean): boolean {
  const at = typeof r.createdAt === "string" ? r.createdAt : typeof r.addedAt === "string" ? r.addedAt : "";
  if (!at) return baseline;
  const t = Date.parse(at);
  return !Number.isFinite(t) || now - t < FRESH_MS;
}

function text(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function stampOne(prev: Rec | undefined, r: unknown, me: string, now: number, markEdits: boolean, baseline: boolean): unknown {
  if (!isRec(r)) return r;
  let next: Rec = r;
  const set = (k: keyof Authored, v: string) => {
    if (next === r) next = { ...r };
    next[k] = v;
  };
  if (prev) {
    // a screen that rebuilt the record from its form keeps the marks it had
    if (!text(r.by) && text(prev.by)) set("by", text(prev.by));
    if (!text(r.editedBy) && text(prev.editedBy)) set("editedBy", text(prev.editedBy));
    if (markEdits && moneyChanged(prev, r) && text(next.by) !== me && text(next.editedBy) !== me) set("editedBy", me);
  } else if (me && !text(r.by) && isFresh(r, now, baseline)) {
    set("by", me);
  }
  return next;
}

function indexById(list: unknown[]): Map<string, Rec> {
  const out = new Map<string, Rec>();
  for (const r of list) if (isRec(r) && (typeof r.id === "string" || typeof r.id === "number")) out.set(String(r.id), r);
  return out;
}

function idOf(r: unknown): string | null {
  return isRec(r) && (typeof r.id === "string" || typeof r.id === "number") ? String(r.id) : null;
}

/** Stamps several lists against one index of what was stored before; null when nothing changed. */
function stampGroups(prev: Map<string, Rec>, groups: unknown[][], me: string, options: StampOptions): unknown[][] | null {
  const now = options.now ?? Date.now();
  let edits = 0;
  if (options.money && me) {
    for (const g of groups) {
      for (const r of g) {
        const id = idOf(r);
        const p = id === null ? undefined : prev.get(id);
        if (p && isRec(r) && moneyChanged(p, r)) edits++;
      }
    }
  }
  const markEdits = Boolean(options.money && me) && edits <= BULK_EDITS;
  let any = false;
  const out = groups.map((g) => {
    let changed = false;
    const next = g.map((r) => {
      const id = idOf(r);
      const s = stampOne(id === null ? undefined : prev.get(id), r, me, now, markEdits, prev.size > 0);
      if (s !== r) changed = true;
      return s;
    });
    if (changed) any = true;
    return changed ? next : g;
  });
  return any ? out : null;
}

/** A list store (`[{id…}]`): the same array back when nothing needed a mark. */
export function stampList<T>(before: unknown, after: T[], me: string, options: StampOptions = {}): T[] {
  const prev = indexById(Array.isArray(before) ? before : []);
  const out = stampGroups(prev, [after], me.trim(), options);
  return out ? (out[0] as T[]) : after;
}

/** A store kept as `{ id: record }` (the customers). */
export function stampMap<T>(before: unknown, after: Record<string, T>, me: string, options: StampOptions = {}): Record<string, T> {
  const prev = indexById(isRec(before) ? Object.values(before) : []);
  const keys = Object.keys(after);
  const out = stampGroups(prev, [keys.map((k) => after[k])], me.trim(), options);
  if (!out) return after;
  const next: Record<string, T> = {};
  keys.forEach((k, i) => (next[k] = out[0]![i] as T));
  return next;
}

/** The customer ledger (`{ device: [operation…] }`): an operation moved to another device is not «new». */
export function stampLedger<T>(before: unknown, after: Record<string, T[]>, me: string, options: StampOptions = { money: true }): Record<string, T[]> {
  const prev = indexById(isRec(before) ? Object.values(before).flatMap((v) => (Array.isArray(v) ? v : [])) : []);
  const keys = Object.keys(after).filter((k) => Array.isArray(after[k]));
  const out = stampGroups(prev, keys.map((k) => after[k]!), me.trim(), options);
  if (!out) return after;
  const next: Record<string, T[]> = { ...after };
  keys.forEach((k, i) => (next[k] = out[i] as T[]));
  return next;
}

/** The two names a row shows («✍️ who added · ✏️ who changed the money»). An older record without `by` shows what is
 * known on this phone instead - a «🔗 سجّله» mark (who added OR last changed it, from another phone): `linked`. */
export function authorLine(record: Authored | null | undefined, known?: string): { by?: string; editedBy?: string; linked?: boolean } | null {
  const own = text(record?.by);
  const by = own || text(known);
  const edited = text(record?.editedBy);
  const editedBy = edited && edited !== by ? edited : "";
  if (!by && !editedBy) return null;
  return { ...(by ? { by } : {}), ...(editedBy ? { editedBy } : {}), ...(!own && by ? { linked: true } : {}) };
}

/** The same as one line of text («✍️ YAHYA 1 · ✏️ المسؤول 2») - for a details list. */
export function authorText(record: Authored | null | undefined, known?: string): string | null {
  const line = authorLine(record, known);
  if (!line) return null;
  return [line.by ? `${line.linked ? "🔗" : "✍️"} ${line.by}` : "", line.editedBy ? `✏️ ${line.editedBy}` : ""].filter(Boolean).join(" · ");
}
