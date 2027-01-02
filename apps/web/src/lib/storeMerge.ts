/**
 * 🔗 Saving without overwriting (his Oct 2026 report: «نربط الجهاز بزبون… أخرج وأرجع لا أجده
 * مربوطًا»). A screen keeps its own copy of the devices / customers in memory; saving that whole
 * copy back wrote over whatever changed in storage since it was loaded - a customer link made a
 * moment before was lost the next time anything else saved its (older) list.
 *
 * Now a save applies only what THIS screen changed (field by field, from the copy it started with
 * to the copy it wants) onto the latest stored version. Pure functions; lib/demoAccountStore.ts and
 * lib/clientStore.ts do the storage part.
 */

type Rec = Record<string, unknown>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** `fresh` with the fields that changed from `base` to `next` (a field removed in `next` is removed). */
export function mergeRecord<T extends object>(fresh: T, base: T | undefined, next: T): T {
  const out: Rec = { ...(fresh as Rec) };
  const b = (base ?? {}) as Rec;
  const n = next as Rec;
  for (const key of new Set([...Object.keys(b), ...Object.keys(n)])) {
    if (same(b[key], n[key])) continue;
    if (key in n && n[key] !== undefined) out[key] = n[key];
    else delete out[key];
  }
  return out as T;
}

/**
 * A list of `{ id }` records: what changed from `base` to `next` applied onto `fresh` (the stored
 * list now). Records only `fresh` has (added elsewhere meanwhile) stay; records removed from
 * `next` are removed; new ones are added at the front when the screen put them first.
 */
export function mergeList<T extends { id: string }>(fresh: T[], base: T[], next: T[]): T[] {
  const baseById = new Map(base.map((r) => [r.id, r]));
  const nextById = new Map(next.map((r) => [r.id, r]));
  const freshIds = new Set(fresh.map((r) => r.id));
  const out: T[] = [];
  for (const record of fresh) {
    const before = baseById.get(record.id);
    const after = nextById.get(record.id);
    if (!after) {
      // removed here - unless this screen never had it (added elsewhere meanwhile)
      if (!before) out.push(record);
      continue;
    }
    out.push(before && same(before, after) ? record : mergeRecord(record, before, after));
  }
  const added = next.filter((r) => !freshIds.has(r.id) && !baseById.has(r.id));
  if (added.length === 0) return out;
  return next[0] && added[0] === next[0] ? [...added, ...out] : [...out, ...added];
}

/** The same for a map `{ id: record }` (the customers). */
export function mergeMap<T extends object>(fresh: Record<string, T>, base: Record<string, T>, next: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [id, record] of Object.entries(fresh)) {
    const before = base[id];
    const after = next[id];
    if (!after) {
      if (!before) out[id] = record;
      continue;
    }
    out[id] = before && same(before, after) ? record : mergeRecord(record, before, after);
  }
  for (const [id, record] of Object.entries(next)) if (!(id in fresh) && !(id in base)) out[id] = record;
  return out;
}

/** Devices whose customer link this save takes off (for the 🔔 check). */
export function removedLinks<T extends { id: string; name?: string; clientId?: string }>(before: T[], after: T[]): { id: string; name: string; clientId: string }[] {
  const now = new Map(after.map((a) => [a.id, a]));
  const out: { id: string; name: string; clientId: string }[] = [];
  for (const a of before) {
    if (!a.clientId) continue;
    const later = now.get(a.id);
    if (later && !later.clientId) out.push({ id: a.id, name: a.name ?? "", clientId: a.clientId });
  }
  return out;
}

// ---- 🛡️ Device operations, cash, rep operations, balances (his Dec 12 2026: 24 records vanished without a trace) ----
// A screen kept its own copy of the ledger in memory and saved it whole: every operation that arrived after it loaded
// (from the team link, the device's browser, another screen) was written over - more than 20 at once is not even
// logged as a deletion. Now each save applies only what that screen changed: its copy is remembered with the stored
// text it came from (the «base»), found again by the copy's own object or by any of its untouched device lists.

const bases = new WeakMap<object, string>();

/** Notes the stored text a loaded / saved value came from (its device lists too, for a map of lists). */
export function rememberBase<T extends object>(value: T, raw: string): T {
  bases.set(value, raw);
  // its lists and records too: a filtered / rebuilt copy is still known by the records it kept
  const mark = (list: unknown[]) => {
    for (const r of list) if (r && typeof r === "object") bases.set(r, raw);
  };
  if (Array.isArray(value)) mark(value);
  else
    for (const v of Object.values(value as Record<string, unknown>)) {
      if (!v || typeof v !== "object") continue;
      bases.set(v, raw);
      if (Array.isArray(v)) mark(v);
    }
  return value;
}

/** The stored text a screen's value was built from: the value itself, else the one most of its untouched lists came
 * from; unknown → undefined. */
export function baseRawOf(value: object): string | undefined {
  const own = bases.get(value);
  if (own !== undefined) return own;
  const votes = new Map<string, number>();
  const vote = (v: unknown) => {
    const raw = v && typeof v === "object" ? bases.get(v) : undefined;
    if (raw !== undefined) votes.set(raw, (votes.get(raw) ?? 0) + 1);
  };
  if (Array.isArray(value)) value.forEach(vote);
  else
    for (const v of Object.values(value as Record<string, unknown>)) {
      vote(v);
      if (Array.isArray(v) && !bases.has(v)) v.forEach(vote);
    }
  let best: string | undefined;
  let n = 0;
  for (const [raw, c] of votes) if (c > n) [best, n] = [raw, c];
  return best;
}

/** A list made from a loaded one, when none of the records it was loaded with may be left in it: it is still known where it
 * came from. (Without this, removing or replacing the ONLY record of a list looked like an unknown list, and the stored
 * record stayed - Dec 27 2026.) */
export function carryBase<T extends object>(from: object, to: T): T {
  if (bases.has(to)) return to;
  const raw = baseRawOf(from);
  if (raw !== undefined) bases.set(to, raw);
  return to;
}

/** No known base: the screen's value wins, and whatever is stored that it does not have stays (nothing is removed). */
function union<T extends { id: string }>(fresh: T[], next: T[]): T[] {
  const ids = new Set(next.map((r) => r.id));
  return [...next, ...fresh.filter((r) => r && !ids.has(r.id))];
}

/** A map of `{ id }` lists (the ledger: device → operations): what changed from `base` to `next`, onto `fresh`. */
export function mergeListMap<T extends { id: string }>(fresh: Record<string, T[]>, base: Record<string, T[]>, next: Record<string, T[]>): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const key of new Set([...Object.keys(fresh), ...Object.keys(next)])) {
    const f = Array.isArray(fresh[key]) ? fresh[key]! : [];
    const b = Array.isArray(base[key]) ? base[key]! : [];
    if (key in next) out[key] = mergeList(f, b, Array.isArray(next[key]) ? next[key]! : []);
    else {
      // the screen took the whole device list away: only what it had goes
      const kept = key in base ? mergeList(f, b, []) : f;
      if (kept.length || !(key in base)) out[key] = kept;
    }
  }
  return out;
}

function parseJson(raw: string | null | undefined): unknown {
  try {
    return raw ? (JSON.parse(raw) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The value to write for `key`: `next` merged onto what is stored now (`freshRaw`) from the base it was built on.
 * Nothing stored / unreadable → `next` as it is.
 */
export function safeMerge<T extends object>(freshRaw: string | null, next: T): T {
  const fresh = parseJson(freshRaw);
  const baseRaw = baseRawOf(next);
  if (fresh === undefined || baseRaw === freshRaw) return next;
  const base = baseRaw === undefined ? undefined : parseJson(baseRaw);
  type Item = { id: string };
  if (Array.isArray(next)) {
    if (!Array.isArray(fresh)) return next;
    if (!Array.isArray(base)) return union(fresh as Item[], next as unknown as Item[]) as unknown as T;
    return mergeList(fresh as Item[], base as Item[], next as unknown as Item[]) as unknown as T;
  }
  const isMap = (v: unknown): v is Record<string, Item[]> => Boolean(v) && typeof v === "object" && !Array.isArray(v) && Object.values(v as object).every(Array.isArray);
  if (!isMap(fresh) || !isMap(next)) return next;
  if (!isMap(base)) {
    const out: Record<string, Item[]> = { ...next };
    for (const [k, list] of Object.entries(fresh)) out[k] = union(list, next[k] ?? []);
    return out as unknown as T;
  }
  return mergeListMap(fresh, base, next) as unknown as T;
}

/** Saves `next` for `key` without writing over what arrived meanwhile; returns what was stored. `stamp` may add to
 * the merged value before it is written (✍️ «من أضاف», lib/authorMark.ts) - the same object back = nothing added. */
export function writeMerged<T extends object>(key: string, next: T, stamp?: (merged: T, before: unknown) => T): { stored: T; before: unknown } {
  const freshRaw = window.localStorage.getItem(key);
  const before = parseJson(freshRaw);
  let merged = safeMerge(freshRaw, next);
  if (stamp) {
    try {
      merged = stamp(merged, before);
    } catch {
      // a mark never stops a save
    }
  }
  const raw = JSON.stringify(merged);
  window.localStorage.setItem(key, raw);
  // the screen's value stands for what IT holds (not what others added meanwhile); the stored result for itself
  rememberBase(next, merged === next ? raw : JSON.stringify(next));
  if (merged !== next) rememberBase(merged, raw);
  return { stored: merged, before };
}
