/**
 * 🔗 The phone ↔ laptop link (his Oct 24 2026 choice «اتجاهان مباشرة»): every business store
 * (`starnet_*`, exactly what a backup carries) is cut into records - an array's items by `id`, an
 * object's entries by key, an object of arrays (the ledger: device → entries) by key + item id - so two
 * changes to different records never collide. Each side sends what changed since the last round
 * (`diff`) and applies the other side's (`merge`); the same record changed on both sides → the later
 * change wins and the other is kept in a «تعارضات» list. Pure: storage text in, storage text out.
 */

export type Shape = "array" | "map" | "map2" | "single";

/** One storage key, as records: record id → the record's JSON. */
export interface FlatKey {
  shape: Shape;
  records: Record<string, string>;
  /** The record ids in their stored order (arrays keep it on the way back). */
  order: string[];
}

export type FlatData = Record<string, FlatKey>;

/** What both sides agreed on after the last round: per key, record id → hash. */
export type Baseline = Record<string, { shape: Shape; hashes: Record<string, string> }>;

/** One change: a record set (`v` = its JSON) or removed (`v` = null). */
export interface SyncOp {
  k: string;
  s: Shape;
  r: string;
  v: string | null;
  /** When it was first seen changed (ISO) - the later of two changes to one record wins. */
  at: string;
}

export interface SyncConflict {
  k: string;
  r: string;
  /** Which side's version stayed. */
  kept: "local" | "remote";
  /** The version that lost (null = it was a deletion). */
  lost: string | null;
  at: string;
  /** ⏪ The other phone's version was OLDER than the one here (a late or replayed copy) - refused (see `stamps`). */
  stale?: true;
}

/**
 * ⏪ When each record here last changed (his Dec 12 2026 «نسخة قادمة من هاتف آخر أقدم من السجل عندي لا تُطبَّق»): per
 * store key, record id → seconds since 1970 of the newest version this phone holds (its own change, or the other
 * phone's change it applied). A deleted record keeps its time, so an old copy can't bring it back. Records never
 * touched since the update have no time - their copies apply as before.
 */
export type Stamps = Record<string, Record<string, number>>;

export const STAMPS_LIMIT = 30000;

export function stampOf(at: string): number {
  const ms = Date.parse(at);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

/** Keeps the newest `limit` times (the oldest go first - they protect the least). */
export function trimStamps(stamps: Stamps, limit = STAMPS_LIMIT): Stamps {
  const all: [string, string, number][] = [];
  for (const [k, rs] of Object.entries(stamps)) for (const [r, t] of Object.entries(rs)) all.push([k, r, t]);
  if (all.length <= limit) return stamps;
  all.sort((a, b) => b[2] - a[2]);
  const out: Stamps = {};
  for (const [k, r, t] of all.slice(0, limit)) (out[k] ??= {})[r] = t;
  return out;
}

const SEP = "\u001f";
/** The name of one record of a grouped store (`{ requests: [{ id }] }` → «requests» + id), as the link's rounds call it. */
export const recordInGroup = (group: string, id: string) => `${group}${SEP}${id}`;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function idOf(item: unknown): string | null {
  if (!isPlainObject(item)) return null;
  const id = item.id;
  return typeof id === "string" || typeof id === "number" ? String(id) : null;
}

function hasUniqueIds(items: unknown[]): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    const id = idOf(item);
    if (id === null || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/** How a stored value is cut into records. `prefer` (the shape it had) wins when the value fits it -
 * an emptied ledger stays «map2», not «map». */
export function detectShape(value: unknown, prefer?: Shape): Shape {
  const fits = (shape: Shape): boolean => {
    if (shape === "single") return true;
    if (shape === "array") return Array.isArray(value) && hasUniqueIds(value);
    if (!isPlainObject(value)) return false;
    const values = Object.values(value);
    if (shape === "map") return values.every(isPlainObject);
    return values.every((v) => Array.isArray(v) && hasUniqueIds(v));
  };
  if (prefer && fits(prefer)) return prefer;
  if (Array.isArray(value)) return fits("array") ? "array" : "single";
  if (isPlainObject(value)) {
    if (Object.keys(value).length === 0) return "map";
    if (fits("map2")) return "map2";
    if (fits("map")) return "map";
  }
  return "single";
}

/** JSON with every object's keys sorted: the same record saved by two screens in another key order
 * is the same record (no change sent back and forth). */
export function canonical(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (isPlainObject(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])]));
    return v;
  };
  return JSON.stringify(sort(value));
}

/** A stored text → its records (canonical JSON). Text that isn't JSON is one record. */
export function flattenKey(raw: string, prefer?: Shape): FlatKey {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { shape: "single", records: { "*": raw }, order: ["*"] };
  }
  const shape = detectShape(value, prefer);
  const records: Record<string, string> = {};
  const order: string[] = [];
  const put = (rid: string, v: unknown) => {
    records[rid] = canonical(v);
    order.push(rid);
  };
  if (shape === "array") for (const item of value as unknown[]) put(idOf(item)!, item);
  else if (shape === "map") for (const [k, v] of Object.entries(value as Record<string, unknown>)) put(k, v);
  else if (shape === "map2") {
    for (const [k, list] of Object.entries(value as Record<string, unknown[]>)) {
      // An empty list still exists (a device with no operations yet).
      if ((list as unknown[]).length === 0) put(`${k}${SEP}`, null);
      for (const item of list as unknown[]) put(`${k}${SEP}${idOf(item)!}`, item);
    }
  } else {
    records["*"] = canonical(value);
    order.push("*");
  }
  return { shape, records, order };
}

/** Records → the stored text (null = the key holds nothing any more). Kept order first, new ones after. */
export function unflattenKey(flat: FlatKey): string | null {
  const rids = [...flat.order.filter((r) => r in flat.records), ...Object.keys(flat.records).filter((r) => !flat.order.includes(r))];
  if (rids.length === 0) return flat.shape === "single" ? null : flat.shape === "array" ? "[]" : "{}";
  if (flat.shape === "single") return flat.records["*"] ?? null;
  if (flat.shape === "array") return JSON.stringify(rids.map((r) => JSON.parse(flat.records[r]!)));
  if (flat.shape === "map") return JSON.stringify(Object.fromEntries(rids.map((r) => [r, JSON.parse(flat.records[r]!)])));
  const out: Record<string, unknown[]> = {};
  for (const rid of rids) {
    const cut = rid.indexOf(SEP);
    const group = rid.slice(0, cut);
    out[group] = out[group] ?? [];
    if (rid.slice(cut + 1) !== "") out[group]!.push(JSON.parse(flat.records[rid]!));
  }
  return JSON.stringify(out);
}

/** FNV-1a (32 bit): enough to tell a changed record. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0") + text.length.toString(36);
}

/* ⚡ His Nov 10 2026 report «التطبيق صار يعمل دائمًا ببطء شديد» (every phone, every page): each link round (every
 * 8-30 s) cut ALL the stored data into records, sorted every object's keys and hashed every record again - most of a
 * mid phone's time with a few thousand operations, though almost nothing had changed. Now a store whose text is the
 * same as last round keeps its records (FLAT_CACHE), and a records object keeps its hashes (HASHES). Both are only
 * read, never changed in place: merge() copies a store before touching it. */
const FLAT_CACHE = new Map<string, { raw: string; prefer?: Shape; flat: FlatKey }>();
const HASHES = new WeakMap<FlatKey, Record<string, string>>();
/** A records object already found equal to a baseline entry (both are never changed in place). */
const IN_STEP = new WeakMap<FlatKey, Baseline[string]>();

/** A store's record hashes (kept with that records object). */
export function hashesOf(flat: FlatKey): Record<string, string> {
  let h = HASHES.get(flat);
  if (!h) {
    h = {};
    for (const [r, v] of Object.entries(flat.records)) h[r] = hashText(v);
    HASHES.set(flat, h);
  }
  return h;
}

/** Every store cut into records - a store unchanged since the last call keeps the same (read-only) records object. */
export function flattenAll(storage: Record<string, string>, baseline: Baseline = {}): FlatData {
  const out: FlatData = {};
  for (const [key, raw] of Object.entries(storage)) {
    const prefer = baseline[key]?.shape;
    const hit = FLAT_CACHE.get(key);
    if (hit && hit.raw === raw && hit.prefer === prefer) {
      out[key] = hit.flat;
      continue;
    }
    const flat = flattenKey(raw, prefer);
    FLAT_CACHE.set(key, { raw, prefer, flat });
    out[key] = flat;
  }
  for (const key of FLAT_CACHE.keys()) if (!(key in storage)) FLAT_CACHE.delete(key);
  return out;
}

/**
 * ⚡ Only these stores cut into records (his Dec 12 2026 «التطبيق يعلّق»: a round cut and hashed ALL the data on every
 * change). Like `flattenAll`, a store unchanged since the last call keeps its (read-only) records object, but the stores
 * not named here are left alone - their cache is NOT dropped.
 */
export function flattenSome(storage: Record<string, string>, baseline: Baseline = {}): FlatData {
  const out: FlatData = {};
  for (const [key, raw] of Object.entries(storage)) {
    const prefer = baseline[key]?.shape;
    const hit = FLAT_CACHE.get(key);
    if (hit && hit.raw === raw && hit.prefer === prefer) {
      out[key] = hit.flat;
      continue;
    }
    const flat = flattenKey(raw, prefer);
    FLAT_CACHE.set(key, { raw, prefer, flat });
    out[key] = flat;
  }
  return out;
}

/** Forgets the cut records of stores that are gone (what `flattenAll` does at its end) - for a scan that cut store by store. */
export function pruneFlatCache(present: Iterable<string>): void {
  const keep = new Set(present);
  for (const key of FLAT_CACHE.keys()) if (!keep.has(key)) FLAT_CACHE.delete(key);
}

export function baselineOf(data: FlatData): Baseline {
  const out: Baseline = {};
  for (const [key, flat] of Object.entries(data)) out[key] = { shape: flat.shape, hashes: { ...hashesOf(flat) } };
  return out;
}

/** Many records gone from one store at once - held until he confirms (a stale screen writing an old
 * list must never wipe the other device). */
export interface HeldDeletion {
  k: string;
  count: number;
  total: number;
}

export const MASS_DELETE_MIN = 20;
export const MASS_DELETE_SHARE = 0.3;

/** What changed here since the last round. `confirmed` keys may delete as much as they like. */
export function diff(baseline: Baseline, current: FlatData, at: string, confirmed: ReadonlySet<string> = new Set()): { ops: SyncOp[]; held: HeldDeletion[] } {
  const ops: SyncOp[] = [];
  const held: HeldDeletion[] = [];
  const keys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const k of keys) {
    const base = baseline[k];
    const flat = current[k];
    const shape = flat?.shape ?? base?.shape ?? "single";
    // ⚡ this very records object was already found equal to this very baseline entry: nothing to look at
    if (base && flat && IN_STEP.get(flat) === base) continue;
    const hashes = flat ? hashesOf(flat) : {};
    const before = ops.length;
    for (const [r, v] of Object.entries(flat?.records ?? {})) {
      if (base?.hashes[r] !== hashes[r]) ops.push({ k, s: shape, r, v, at });
    }
    const gone = Object.keys(base?.hashes ?? {}).filter((r) => !(flat && r in flat.records));
    const total = Object.keys(base?.hashes ?? {}).length;
    if (gone.length >= MASS_DELETE_MIN && gone.length > total * MASS_DELETE_SHARE && !confirmed.has(k)) {
      held.push({ k, count: gone.length, total });
      continue;
    }
    for (const r of gone) ops.push({ k, s: shape, r, v: null, at });
    if (base && flat && ops.length === before && gone.length === 0) IN_STEP.set(flat, base);
  }
  return { ops, held };
}

export interface MergeResult {
  data: FlatData;
  /** Local changes still to send (a local change that lost to a later remote one is dropped). */
  outgoing: SyncOp[];
  conflicts: SyncConflict[];
  /** Keys whose stored text must be rewritten. */
  changedKeys: string[];
  /** 🛡️ Changes from another phone refused by `rules.guard` (their record goes out again, corrected). */
  refused: SyncOp[];
  /** ⏪ Other phones' changes older than the version here - not applied (also in `conflicts`, `stale`). */
  stale: SyncOp[];
  /** ⏪ `rules.stamps` moved on by this round (what was sent from here and what was applied from there). */
  stamps: Stamps;
}

/** The other side's changes onto this side. Same record changed on both → the later wins. */
/**
 * Who wins when the same record changed here and there in one round. Default: the later change. `localWins` - this is
 * the main member (YAHYA, his Nov 6 2026 choice «في التعارض يفوز YAHYA»): its own change always stays. `remoteWins` -
 * this is another member, and that change came from the main one: it always wins here.
 */
export interface MergeRules {
  localWins?: boolean;
  remoteWins?: (op: SyncOp) => boolean;
  /** Decides a conflict before the rules above (null = no opinion) - see preferPaidD. */
  prefer?: (mine: SyncOp, theirs: SyncOp) => "mine" | "theirs" | null;
  /** 🛡️ Refuses another phone's change whatever happened here (lib/currencyPin.ts guardPinnedOp: a pinned rate). The
   * record as it stands here goes out again, at `now`, so the other phones are corrected. */
  guard?: (op: SyncOp, before: string | undefined) => "reject" | null;
  now?: string;
  /** ⏪ When each record here last changed: another phone's change older than that is refused (a paid D excepted -
   * `prefer`), whichever phone is the main one. Without it, nothing is refused for its age. */
  stamps?: Stamps;
  /** 🤝 A store kept as one record («single») changed here AND there: both changes together (combineSingle), or null to
   * decide as usual. The combined copy is sent at the later of `now` and theirs, so it is the newest everywhere. */
  combine?: (mine: SyncOp, theirs: SyncOp) => string | null;
}

export const LEDGER_KEY = "starnet_customer_ledger_v1";

/**
 * 💳 A paid D never comes back by itself (his Nov 19 2026 «D التي تزال عن الأجهزة لا تظهر»): when one phone paid a D
 * (starlinkCost settled) and another phone changed the same operation without knowing (an automatic bill read, a
 * travel fee, an old copy), the main phone used to keep its own unpaid copy - and sent it back to everyone. Now the
 * paid copy wins, unless the unpaid one is a real «إلغاء التسديد» made after the payment (`unsettledAt`).
 */
export function preferPaidD(mine: SyncOp, theirs: SyncOp): "mine" | "theirs" | null {
  if (mine.k !== LEDGER_KEY || mine.v === null || theirs.v === null) return null;
  type Cost = { status?: string; settledAt?: string; unsettledAt?: string };
  const costOf = (v: string): Cost | null => {
    try {
      return ((JSON.parse(v) as { starlinkCost?: Cost }).starlinkCost ?? null);
    } catch {
      return null;
    }
  };
  const a = costOf(mine.v);
  const b = costOf(theirs.v);
  if (!a || !b || a.status === b.status) return null;
  const paidSide = a.status === "settled" ? "mine" : b.status === "settled" ? "theirs" : null;
  if (!paidSide) return null;
  const paid = paidSide === "mine" ? a : b;
  const unpaid = paidSide === "mine" ? b : a;
  if (unpaid.unsettledAt && (!paid.settledAt || unpaid.unsettledAt > paid.settledAt)) return paidSide === "mine" ? "theirs" : "mine";
  return paidSide;
}

export function merge(current: FlatData, localOps: SyncOp[], remoteOps: SyncOp[], rules: MergeRules = {}): MergeResult {
  // copy-on-write: a store is copied only when an op changes it (the others keep their records - and cached hashes)
  const data: FlatData = { ...current };
  const copied = new Set<string>();
  const writable = (k: string, shape: Shape): FlatKey => {
    const f = data[k];
    if (!f) {
      copied.add(k);
      return (data[k] = { shape, records: {}, order: [] });
    }
    if (!copied.has(k)) {
      copied.add(k);
      data[k] = { shape: f.shape, records: { ...f.records }, order: [...f.order] };
    }
    return data[k]!;
  };
  const local = new Map(localOps.map((op) => [`${op.k}\u0000${op.r}`, op]));
  const combined = new Map<string, SyncOp>();
  const dropped = new Set<string>();
  const conflicts: SyncConflict[] = [];
  const changed = new Set<string>();
  const refused: SyncOp[] = [];
  const resend = new Map<string, SyncOp>();
  const stale: SyncOp[] = [];
  const staleAt = new Map<string, number>();
  const stamps: Stamps = { ...(rules.stamps ?? {}) };
  const touched = new Set<string>();
  const stamp = (k: string, r: string, t: number) => {
    if (!touched.has(k)) {
      touched.add(k);
      stamps[k] = { ...(stamps[k] ?? {}) };
    }
    if (t > (stamps[k]![r] ?? 0)) stamps[k]![r] = t;
  };
  for (const op of remoteOps) {
    const id = `${op.k}\u0000${op.r}`;
    const here = data[op.k]?.records[op.r];
    if (rules.guard?.(op, here) === "reject") {
      refused.push(op);
      if (here !== undefined && !local.has(id)) resend.set(id, { k: op.k, s: data[op.k]!.shape, r: op.r, v: here, at: rules.now ?? op.at });
      continue;
    }
    // ⏪ older than the version here (a late copy, or the whole history sent again): the version here stays
    const known = rules.stamps ? stamps[op.k]?.[op.r] : undefined;
    const t = stampOf(op.at);
    if (known !== undefined && t < known && (here ?? null) !== op.v) {
      const mineNow: SyncOp = { k: op.k, s: op.s, r: op.r, v: here ?? null, at: new Date(known * 1000).toISOString() };
      if (rules.prefer?.(mineNow, op) !== "theirs") {
        stale.push(op);
        // one line per record: the newest refused copy
        const at = staleAt.get(id);
        if (at === undefined || t >= at) {
          if (at !== undefined) conflicts.splice(conflicts.findIndex((c) => c.stale && `${c.k}\u0000${c.r}` === id), 1);
          staleAt.set(id, t);
          conflicts.push({ k: op.k, r: op.r, kept: "local", lost: op.v, at: op.at, stale: true });
        }
        continue;
      }
    }
    const mine = combined.get(id) ?? local.get(id);
    if (mine && !dropped.has(id)) {
      if (mine.v === op.v) {
        dropped.add(id); // the same change on both sides - nothing to send or keep
        continue;
      }
      // 🤝 one record holding a whole store (the money places book…): both phones' changes are kept, not one of them
      const together = op.s === "single" && mine.s === "single" && mine.v !== null && op.v !== null ? (rules.combine?.(mine, op) ?? null) : null;
      if (together !== null) {
        stamp(op.k, op.r, t);
        if (together === op.v) dropped.add(id); // theirs already holds what changed here
        else combined.set(id, { ...mine, v: together, at: [rules.now ?? mine.at, op.at].sort().pop()! });
        if (data[op.k]?.records[op.r] !== together) {
          writable(op.k, op.s).records[op.r] = together;
          changed.add(op.k);
        }
        continue;
      }
      const preferred = rules.prefer?.(mine, op) ?? null;
      const keepMine = preferred ? preferred === "mine" : rules.localWins ? true : rules.remoteWins?.(op) ? false : mine.at > op.at;
      if (keepMine) {
        conflicts.push({ k: op.k, r: op.r, kept: "local", lost: op.v, at: op.at });
        continue;
      }
      conflicts.push({ k: op.k, r: op.r, kept: "remote", lost: mine.v, at: mine.at });
      dropped.add(id);
    }
    const seen = data[op.k];
    stamp(op.k, op.r, t);
    if (op.v === null) {
      if (!seen || !(op.r in seen.records)) continue;
      delete writable(op.k, op.s).records[op.r];
    } else {
      if (seen?.records[op.r] === op.v) continue;
      writable(op.k, op.s).records[op.r] = op.v;
    }
    changed.add(op.k);
  }
  const outgoing = [...localOps.filter((op) => !dropped.has(`${op.k}\u0000${op.r}`)).map((op) => combined.get(`${op.k}\u0000${op.r}`) ?? op), ...resend.values()];
  for (const op of outgoing) stamp(op.k, op.r, stampOf(op.at));
  return { data, outgoing, conflicts, changedKeys: [...changed], refused, stale, stamps };
}

type Json = unknown;

/** The identity of each item of a list: its `id` (or `key`) when every item has a different one, else its text and how
 * many times that text came before (a list of plain values or of records without an id). */
function identities(list: Json[]): string[] {
  for (const field of ["id", "key"]) {
    const ids = list.map((x) => (isPlainObject(x) && (typeof x[field] === "string" || typeof x[field] === "number") ? `${field}:${String(x[field])}` : null));
    if (ids.every((x): x is string => x !== null) && new Set(ids).size === ids.length) return ids;
  }
  const seen = new Map<string, number>();
  return list.map((x) => {
    const c = canonical(x);
    const n = seen.get(c) ?? 0;
    seen.set(c, n + 1);
    return `=${c}#${n}`;
  });
}

/** Two copies of one JSON value put together against the last common one (see combineSingle; lib/pageMerge.ts uses it for the app's two pages). */
export function combineJson(base: Json | undefined, mine: Json, theirs: Json, mineNewer: boolean): Json {
  const m = canonical(mine);
  const t = canonical(theirs);
  if (m === t) return mine;
  if (base !== undefined) {
    const b = canonical(base);
    if (m === b) return theirs;
    if (t === b) return mine;
  }
  // an item / a field only one side has: kept, unless the other side removed it unchanged since the agreed copy
  const keepAlone = (was: Json | undefined, had: boolean, v: Json) => !had || canonical(was) !== canonical(v);
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [];
    const byId = (list: Json[]) => {
      const ids = identities(list);
      return new Map(ids.map((id, i) => [id, list[i]]));
    };
    const bm = byId(b);
    const mm = byId(mine);
    const tm = byId(theirs);
    // a list keyed by text on one side and by id on the other (rare): the later copy decides
    if ([...mm.keys(), ...tm.keys()].some((id) => id.startsWith("=")) && ![...mm.keys(), ...tm.keys()].every((id) => id.startsWith("="))) return mineNewer ? mine : theirs;
    const out: Json[] = [];
    for (const [id, v] of mm) {
      if (tm.has(id)) out.push(combineJson(bm.get(id), v, tm.get(id), mineNewer));
      else if (keepAlone(bm.get(id), bm.has(id), v)) out.push(v);
    }
    for (const [id, v] of tm) if (!mm.has(id) && keepAlone(bm.get(id), bm.has(id), v)) out.push(v);
    return out;
  }
  if (isPlainObject(mine) && isPlainObject(theirs)) {
    const b = isPlainObject(base) ? base : {};
    const out: Record<string, Json> = {};
    for (const f of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      if (f in mine && f in theirs) out[f] = combineJson(b[f], mine[f], theirs[f], mineNewer);
      else if (f in mine) {
        if (keepAlone(b[f], f in b, mine[f])) out[f] = mine[f];
      } else if (keepAlone(b[f], f in b, theirs[f])) out[f] = theirs[f];
    }
    return out;
  }
  return mineNewer ? mine : theirs;
}

/**
 * 🤝 A store kept as one record (the money places book with its flags, the list of moved operations, the used payment
 * references): the copy changed here and the one changed there, put together against the last agreed copy (`base`).
 * An item added on either side stays; an item removed on one side unchanged on the other goes; the same item changed
 * on both: the later change. Without `base` nothing is removed (an item is never lost for lack of it). Null = not JSON.
 * (The Dec 21 2026 audit's D3: two phones each recording a transfer between rounds kept only one of them, everywhere.)
 */
export function combineSingle(base: string | undefined, mine: string, theirs: string, mineNewer: boolean): string | null {
  try {
    const b = base === undefined ? undefined : (JSON.parse(base) as Json);
    return canonical(combineJson(b, JSON.parse(mine) as Json, JSON.parse(theirs) as Json, mineNewer));
  } catch {
    return null;
  }
}

/** 🕰️ When each change not yet sent was first seen here: key → record → "hash@time". */
export type ChangeTimes = Record<string, Record<string, string>>;

/**
 * 🕰️ A change carries the time it was first seen here, not the time a round could finally send it (the Dec 21 2026
 * audit's D2: an edit made offline at 10:00 and sent at 11:00 was stamped 11:00 and beat a teammate's 10:05 correction,
 * or brought back what he had deleted at 10:05). Each round notes the changes it finds; a record still holding the same
 * text keeps its first time. `looked` = the stores this round compared: their notes for records now in step are dropped.
 * A store kept as one record («single») keeps the round's time: two phones' changes to it are combined (combineSingle),
 * and the combined copy must be the newest.
 */
export function datedOps(ops: SyncOp[], times: ChangeTimes, looked: Iterable<string>): { ops: SyncOp[]; times: ChangeTimes; changed: boolean } {
  const out: ChangeTimes = { ...times };
  let changed = false;
  const byKey = new Map<string, SyncOp[]>();
  for (const op of ops) if (op.s !== "single") (byKey.get(op.k) ?? byKey.set(op.k, []).get(op.k)!).push(op);
  for (const k of looked) {
    if (!(k in out) || byKey.has(k)) continue;
    delete out[k];
    changed = true;
  }
  const dated = new Map<SyncOp, string>();
  for (const [k, list] of byKey) {
    const before = out[k] ?? {};
    const next: Record<string, string> = {};
    for (const op of list) {
      const h = op.v === null ? "-" : hashText(op.v);
      const note = before[op.r];
      const cut = note ? note.indexOf("@") : -1;
      if (note && note.slice(0, cut) === h && note.slice(cut + 1) < op.at) {
        next[op.r] = note;
        dated.set(op, note.slice(cut + 1));
      } else next[op.r] = `${h}@${op.at}`;
    }
    const same = Object.keys(next).length === Object.keys(before).length && Object.entries(next).every(([r, v]) => before[r] === v);
    if (!same) {
      out[k] = next;
      changed = true;
    }
  }
  return { ops: dated.size ? ops.map((op) => (dated.has(op) ? { ...op, at: dated.get(op)! } : op)) : ops, times: out, changed };
}

/** 🕰️ Changes the server answered (kept or refused): their notes are done. */
export function forgetChangeTimes(times: ChangeTimes, answered: Iterable<{ k: string; r: string }>): { times: ChangeTimes; changed: boolean } {
  let out = times;
  let changed = false;
  for (const { k, r } of answered) {
    if (!out[k] || !(r in out[k]!)) continue;
    if (!changed) out = { ...times };
    changed = true;
    const rest = { ...out[k]! };
    delete rest[r];
    if (Object.keys(rest).length) out[k] = rest;
    else delete out[k];
  }
  return { times: out, changed };
}

/**
 * 🧯 A store written here while a round was on the network: the round's decisions go onto the fresh copy. `before` is the
 * store as the round read it, `decided` as the merge left it, `fresh` as it is now. Only the records the merge changed
 * move, and a record also changed here meanwhile keeps the newer local text (it is sent next round). Before, every op of
 * theirs was replayed onto the fresh copy - including the ones that had lost the conflict (the Dec 21 2026 audit's D1).
 */
export function overlayDecided(before: FlatKey | undefined, decided: FlatKey, fresh: FlatKey): FlatKey {
  const out: FlatKey = { shape: fresh.shape, records: { ...fresh.records }, order: [...fresh.order] };
  const was = before?.records ?? {};
  for (const r of new Set([...Object.keys(was), ...Object.keys(decided.records)])) {
    const now = decided.records[r];
    if (was[r] === now) continue;
    if (fresh.records[r] !== was[r]) continue;
    if (now === undefined) delete out.records[r];
    else {
      if (!(r in out.records)) out.order.push(r);
      out.records[r] = now;
    }
  }
  return out;
}

/** The baseline after a round: everything as it now stands, except deletions still held. */
export function nextBaseline(data: FlatData, previous: Baseline, held: HeldDeletion[]): Baseline {
  const out = baselineOf(data);
  for (const { k } of held) {
    const base = previous[k];
    if (!base) continue;
    const entry = out[k] ?? (out[k] = { shape: base.shape, hashes: {} });
    for (const [r, h] of Object.entries(base.hashes)) if (!(r in entry.hashes)) entry.hashes[r] = h;
  }
  return out;
}
