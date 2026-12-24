/**
 * 🔗 The link over HIS Firebase (his Oct 24 2026 choice: two ways, his own project) - since Oct 31 2026 a **team**
 * («المسؤول 2»: his phone, the laptop and a second admin's phone, each a full copy, each change reaching all): the
 * pairing code, what each member remembers, and one round (`runLinkRound`) - send what changed here, apply what every
 * other member changed (lib/deviceSync.ts), all encrypted (lib/deviceSyncCrypto.ts).
 *
 * Firestore: starnet/{space}/link/{member} → { seq, ack, at } (that member's head),
 * starnet/{space}/link/{member}/batches/{seq} → { iv, data } (its changes, in order) and
 * starnet/{space}/team/members → { iv, data } (who is in the team, sealed). The first two members of an older link
 * are «phone» and «laptop» (their old paths). Settings live in `starnet.*` (never in a backup, never in the repo).
 */

import { timedFetch } from "./lowNet";
import { baselineOf, diff, flattenAll, flattenKey, merge, nextBaseline, overlayDecided, preferPaidD, stampOf, trimStamps, unflattenKey, type Baseline, type Stamps, type FlatData, type HeldDeletion, type MergeResult, type SyncConflict, type SyncOp } from "./deviceSync";
import { isLinkKey, newLinkKey, openText, sealText } from "./deviceSyncCrypto";
import { batchGetDocuments, readDocument, writeDocument, type FetchFn } from "./firestoreRest";
import { isQuotaError } from "./storageGuard";
import { cleanDeletedOps, DELETED_OPS_KEY, MAX_DELETED, teamDeletions } from "./deletedOps";
import { COUNTED_STORES, describeOp, isNotableStore, nextOrigins, type Origin, type TeamActivity } from "./teamActivity";
import { checkConfigInput, newSpaceId } from "./liveSyncConfig";
import { addRefusedChanges, guardPinnedOp, refusedChange } from "./currencyPin";
import { EMPTY_CURSOR, commit, countRecords, getDoc, myUid, newJoinCode, planCommits, putDoc, readSince, type CloudCursor } from "./cloudDb";

export type LinkRole = "phone" | "laptop";

export interface LinkConfig {
  apiKey: string;
  projectId: string;
  spaceId: string;
  key: string;
  /** This member's id - «phone» / «laptop» for the two of an older link, random for the others. */
  memberId: string;
  /** His name for it («هاتفي»، «اللابتوب»، «المسؤول 2») - shown on what it recorded. */
  name: string;
  /** The older link's role (kept so an older config still reads). */
  role?: LinkRole;
  enabled: boolean;
}

export interface TeamMember {
  id: string;
  name: string;
  /** When it joined (ISO). */
  at: string;
}

export interface LinkState {
  /** My last batch number. */
  seq: number;
  /** 🔗 The batch number my head last announced (a send-only round announces too - see linkRound). */
  headSeq?: number;
  /** The older link: the other side's last batch I applied (read into `cursors`). */
  cursor: number;
  /** Each other member's last batch I applied. */
  cursors: Record<string, number>;
  /** Stores whose mass deletion he confirmed (sent on the next round, then forgotten). */
  confirmed: string[];
  held: HeldDeletion[];
  lastAt?: string;
  lastOk?: boolean;
  lastMessage?: string;
  /** 📥 Receiving: batches read of all the other members' / how many they wrote (the copy's %). */
  progress?: { done: number; total: number };
  /** 🔢 How many records each counted store has here, and at each other member (from its head) - the copy's check. */
  counts?: Record<string, number>;
  theirCounts?: Record<string, { counts: Record<string, number>; at: string }>;
  /** 👀 The last sequence number each other member's head showed (what they have sent so far). */
  theirSeqs?: Record<string, number>;
  /** 👀 When the others' heads were last read (a busy round reads them again only this often - Firebase reads cost). */
  headsAt?: string;
  /** 💓 When this phone last wrote its head (its heartbeat: every HEARTBEAT_MS even when nothing changed). */
  headAt?: string;
}

/** ⭐ The main member: the phone that made the link (YAHYA) - his Nov 6 2026 choice. */
export const MAIN_MEMBER = "phone";

export function isMainMember(memberId: string): boolean {
  return memberId === MAIN_MEMBER;
}

/** 🗑️ A deletion another member made, held on YAHYA until he decides (his Nov 6 2026 choice «الحذف من المسؤول 2
 * يحتاج موافقتي»). One per round of that member: the deletions of things / money, with what was deleted along with
 * them (a payment's cash entries…). */
export interface PendingDeletion {
  /** `<member>|<at>` */
  id: string;
  by: string;
  byName: string;
  at: string;
  ops: SyncOp[];
  /** «📡 جهاز X» / «💵 عملية 5,000 أوقية» - what he reads. */
  labels: string[];
}

export interface StoredConflict extends SyncConflict {
  seenAt: string;
}

export interface LinkStorage {
  /** Every business store (`starnet_*`): key → stored text. */
  readAll(): Record<string, string>;
  read(key: string): string | null;
  write(key: string, value: string | null): void;
  /** Settings of the link itself (`starnet.deviceLink*`). */
  getSetting(key: string): string | null;
  setSetting(key: string, value: string | null): void;
}

const CONFIG = "starnet.deviceLink";
const STATE = "starnet.deviceLinkState";
const BASE = "starnet.deviceLinkBase";
const CONFLICTS = "starnet.deviceLinkConflicts";
const TEAM = "starnet.deviceLinkTeam";
const ORIGINS = "starnet.deviceLinkOrigins";
const LOG = "starnet.deviceLinkLog";
const PENDING = "starnet.deviceLinkPendingDeletes";
const CLOUD = "starnet.deviceLinkCloud";
const CLOUD_OUTBOX = "starnet.deviceLinkCloudOutbox";
/** ⏪ When each record here last changed (deviceSync `Stamps`) - an older copy from another phone is refused. */
const STAMPS = "starnet.deviceLinkStamps";
/** 🧹 The team link's notes stay small (his Dec 12 2026: on YAHYA 1 the log was 574 KB and the conflicts 340 KB, read and
 * rewritten whole at every round that brought something): the newest lines of the last 30 days only. */
export const LOG_SIZE = 800;
export const LOG_KEEP_DAYS = 30;
export const CONFLICTS_KEEP = 100;
/** 🧹 Each conflict keeps the lost record's text (~3.5 KB): 100 lines were 350 KB (his Dec 13 2026 report), so the
 * list also has a size budget (characters) - the newest lines first, the rest dropped. */
export const CONFLICTS_CHARS = 100_000;
export const LOG_CHARS = 150_000;
/** The team list is read again this often (Firebase's free reads are counted per day) - a member who just joined
 * is seen within a minute (his Nov 5 2026 «ليس بالسرعة المطلوبة»). */
const TEAM_EVERY_MS = 60_000;
const CODE_PREFIX = "STARNET-LINK-";
/** Firestore's document limit is 1 MiB - a batch's JSON stays well under it (base64 adds a third). */
const BATCH_CHARS = 550_000;
const MAX_BATCHES_PER_ROUND = 50;
/** ⚡ Batches asked for in one request (Firestore batchGet). */
const BATCHES_PER_REQUEST = 25;
/** One record bigger than this (a rep's «تسجيلاتي» file with its Starlink sessions) goes out in parts - a
 * single batch over Firestore's 1 MiB was refused, and the rep's devices never reached «المسؤول 2» (his
 * Nov 5 2026 report). */
const PART_CHARS = 400_000;
/** Reading never stops in the middle of a record's parts - up to this many batches more. */
const MAX_PART_BATCHES = 400;

const headPath = (c: LinkConfig, member: string) => `starnet/${c.spaceId}/link/${member}`;
const batchPath = (c: LinkConfig, member: string, seq: number) => `starnet/${c.spaceId}/link/${member}/batches/${seq}`;
const teamPath = (c: LinkConfig) => `starnet/${c.spaceId}/team/members`;
/** ☁️ The main phone's sealed note «the team is on Firebase now» (+ the join code) - read with the team list. */
const cloudNotePath = (c: LinkConfig) => `starnet/${c.spaceId}/team/cloud`;
/** An older link's two members, before anyone wrote the team list. */
const LEGACY_TEAM: TeamMember[] = [
  { id: "phone", name: "الهاتف", at: "" },
  { id: "laptop", name: "اللابتوب", at: "" },
];

/** A new member's id. */
function newMemberId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return "m" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function parse<T>(text: string | null, fallback: T): T {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadLinkConfig(s: LinkStorage): LinkConfig | null {
  const c = parse<Partial<LinkConfig> | null>(s.getSetting(CONFIG), null);
  if (!c || !c.apiKey || !c.projectId || !c.spaceId || !c.key) return null;
  // an older phone / laptop config: its role is its member id
  const memberId = c.memberId || (c.role === "phone" || c.role === "laptop" ? c.role : "");
  if (!memberId) return null;
  const name = c.name || (memberId === "phone" ? "الهاتف" : memberId === "laptop" ? "اللابتوب" : "عضو");
  return { ...(c as LinkConfig), memberId, name, enabled: c.enabled !== false };
}

export function saveLinkConfig(s: LinkStorage, config: LinkConfig | null): void {
  s.setSetting(CONFIG, config ? JSON.stringify(config) : null);
}

export function loadLinkState(s: LinkStorage): LinkState {
  const st: LinkState = { seq: 0, cursor: 0, cursors: {}, confirmed: [], held: [], ...parse<Partial<LinkState>>(s.getSetting(STATE), {}) };
  // the older link kept one cursor, for the other side
  if (st.cursor > 0 && Object.keys(st.cursors).length === 0) {
    const config = loadLinkConfig(s);
    const theirs = config?.memberId === "phone" ? "laptop" : config?.memberId === "laptop" ? "phone" : null;
    if (theirs) st.cursors = { [theirs]: st.cursor };
  }
  return st;
}

/** 🔗 «سجّله <name>»: what another member added or changed, by record (`<key>|<record id>`). */
export function loadOrigins(s: LinkStorage): Record<string, Origin> {
  return parse<Record<string, Origin>>(s.getSetting(ORIGINS), {});
}

/** «ماذا وصل منه»: the latest changes from the other members, newest first. */
export function loadActivityLog(s: LinkStorage): TeamActivity[] {
  return cachedList<TeamActivity>(logCache, s.getSetting(LOG));
}

/** The parsed notes stay in memory until their text changes (a read is a string compare, not a parse of 500 KB). */
type ListCache = { raw: string | null; value: unknown[] };
const logCache: ListCache = { raw: null, value: [] };
const conflictsCache: ListCache = { raw: null, value: [] };
function cachedList<T>(cache: ListCache, raw: string | null): T[] {
  if (raw === null) return [];
  if (cache.raw !== raw) {
    cache.raw = raw;
    const v = parse<unknown>(raw, []);
    cache.value = Array.isArray(v) ? v : [];
  }
  return (cache.value as T[]).slice();
}

const KEEP_MS = LOG_KEEP_DAYS * 24 * 3600_000;
const withinKeep = (at: string | undefined, now: number) => {
  const t = Date.parse(at ?? "");
  return Number.isNaN(t) || now - t <= KEEP_MS;
};

/** Newest first: the last 30 days, at most LOG_SIZE lines. */
export function capLog(list: TeamActivity[], now: number = Date.now()): TeamActivity[] {
  return withinBudget(list.filter((a) => withinKeep(a.at, now)).slice(0, LOG_SIZE), LOG_CHARS);
}

/** Keeps the newest lines (the list is newest first) while their text fits the budget; always keeps the first line. */
function withinBudget<T>(list: T[], budget: number): T[] {
  let used = 0;
  const out: T[] = [];
  for (const item of list) {
    used += JSON.stringify(item).length + 1;
    if (out.length > 0 && used > budget) break;
    out.push(item);
  }
  return out;
}

/** Newest first: the last 30 days, at most CONFLICTS_KEEP lines. */
export function capConflicts(list: StoredConflict[], now: number = Date.now()): StoredConflict[] {
  return withinBudget(list.filter((c) => withinKeep(c.seenAt ?? c.at, now)).slice(0, CONFLICTS_KEEP), CONFLICTS_CHARS);
}

/** Adds the lines of a round (oldest first in `incoming`) to the log. */
function appendLog(s: LinkStorage, incoming: TeamActivity[], now: number): void {
  s.setSetting(LOG, JSON.stringify(capLog([...[...incoming].reverse(), ...loadActivityLog(s)], now)));
}

function appendConflicts(s: LinkStorage, fresh: SyncConflict[], seenAt: string): void {
  s.setSetting(CONFLICTS, JSON.stringify(capConflicts([...fresh.map((c) => ({ ...c, seenAt })), ...loadConflicts(s)], Date.parse(seenAt) || Date.now())));
}

/** 🧹 Cuts what is already stored (an update brings the new limits to a phone whose notes grew before): only rewritten when it shrinks. */
export function trimLinkNotes(s: LinkStorage, now: number = Date.now()): { log: number; conflicts: number } {
  const log = loadActivityLog(s);
  const keptLog = capLog(log, now);
  if (keptLog.length < log.length) s.setSetting(LOG, JSON.stringify(keptLog));
  const conflicts = loadConflicts(s);
  const keptConflicts = capConflicts(conflicts, now);
  if (keptConflicts.length < conflicts.length) s.setSetting(CONFLICTS, JSON.stringify(keptConflicts));
  return { log: log.length - keptLog.length, conflicts: conflicts.length - keptConflicts.length };
}

/** The team as last read (this phone's copy). */
export function loadTeam(s: LinkStorage): TeamMember[] {
  return parse<{ members?: TeamMember[] }>(s.getSetting(TEAM), {}).members ?? [];
}

function saveLinkState(s: LinkStorage, state: LinkState): void {
  s.setSetting(STATE, JSON.stringify(state));
}

export function loadConflicts(s: LinkStorage): StoredConflict[] {
  return cachedList<StoredConflict>(conflictsCache, s.getSetting(CONFLICTS));
}

/** ⏪ When each record here last changed. The first time (a phone just updated): what the other members changed
 * («سجّله …» marks) is dated from those marks; the rest has no date yet and is dated by its next change. */
export function loadStamps(s: LinkStorage): Stamps {
  const raw = s.getSetting(STAMPS);
  if (raw !== null) return parse<Stamps>(raw, {});
  const out: Stamps = {};
  for (const [id, o] of Object.entries(loadOrigins(s))) {
    const cut = id.indexOf("|");
    const t = stampOf(o.at);
    if (cut > 0 && t > 0) (out[id.slice(0, cut)] ??= {})[id.slice(cut + 1)] = t;
  }
  return out;
}

export function clearConflicts(s: LinkStorage): void {
  s.setSetting(CONFLICTS, null);
}

/** 🗑️ Deletions from the other members waiting for YAHYA, oldest first. */
export function loadPendingDeletions(s: LinkStorage): PendingDeletion[] {
  return parse<PendingDeletion[]>(s.getSetting(PENDING), []);
}

/** ✓ «احذفها»: the held deletions go in here (and out to the rest of the team on the next round). Returns the stores
 * that changed (the page reloads them). */
export function approvePendingDeletion(s: LinkStorage, id: string): string[] {
  const all = loadPendingDeletions(s);
  const item = all.find((p) => p.id === id);
  if (!item) return [];
  const changed = new Set<string>();
  for (const op of item.ops) {
    const raw = s.read(op.k);
    if (raw === null) continue;
    const flat = flattenKey(raw, op.s);
    if (op.v === null) {
      if (!(op.r in flat.records)) continue;
      delete flat.records[op.r];
    } else {
      flat.records[op.r] = op.v;
      if (!flat.order.includes(op.r)) flat.order.push(op.r);
    }
    s.write(op.k, unflattenKey(flat));
    changed.add(op.k);
  }
  // he decided: a store's many deletions at once are not held again
  const st = loadLinkState(s);
  saveLinkState(s, { ...st, confirmed: [...new Set([...st.confirmed, ...changed])] });
  s.setSetting(PENDING, JSON.stringify(all.filter((p) => p.id !== id)));
  return [...changed];
}

/** ✗ «أبقِها»: nothing is deleted here, and these records go out again - the member who deleted them gets them back. */
export function rejectPendingDeletion(s: LinkStorage, id: string): void {
  const all = loadPendingDeletions(s);
  const item = all.find((p) => p.id === id);
  if (!item) return;
  // (no Firebase copy of the agreed state while Cloudflare runs - nothing to correct, and none is made up)
  if (s.getSetting(BASE) !== null) {
    const base = parse<Baseline>(s.getSetting(BASE), {});
    for (const op of item.ops) delete base[op.k]?.hashes[op.r];
    s.setSetting(BASE, JSON.stringify(base));
  }
  s.setSetting(PENDING, JSON.stringify(all.filter((p) => p.id !== id)));
}

/** Forget everything the link knew (unlink, or before a new pairing). */
export function resetLink(s: LinkStorage): void {
  // (the ☁️ Firebase state too: a new link is a new team space - the old cursor / outbox mean nothing there)
  for (const key of [CONFIG, STATE, BASE, CONFLICTS, TEAM, ORIGINS, LOG, PENDING, CLOUD, CLOUD_OUTBOX, STAMPS]) s.setSetting(key, null);
}

/** The phone makes the link (his Firebase + a new space + a new key). */
export function newPhoneLink(apiKey: string, projectId: string): { ok: true; config: LinkConfig } | { ok: false; message: string } {
  const checked = checkConfigInput(apiKey, projectId);
  if (!checked.ok) return checked;
  return { ok: true, config: { apiKey: checked.apiKey, projectId: checked.projectId, spaceId: newSpaceId(), key: newLinkKey(), memberId: "phone", name: "هاتفي", enabled: true } };
}

/** «📋 رمز الربط»: everything a new member (the laptop, «المسؤول 2»…) needs, in one line to paste. Any member can give it. */
export function linkCode(config: LinkConfig): string {
  const json = JSON.stringify({ a: config.apiKey, p: config.projectId, s: config.spaceId, k: config.key });
  return CODE_PREFIX + btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function readLinkCode(code: string): { ok: true; config: LinkConfig } | { ok: false; message: string } {
  const text = code.trim().replace(/\s+/g, "");
  if (!text.startsWith(CODE_PREFIX)) return { ok: false, message: "هذا ليس رمز ربط - انسخه من الهاتف: الإعدادات ← «🔗 ربط اللابتوب» ← «📋 نسخ رمز الربط»" };
  try {
    const b64 = text.slice(CODE_PREFIX.length).replace(/-/g, "+").replace(/_/g, "/");
    const v = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4))) as { a?: string; p?: string; s?: string; k?: string };
    const checked = checkConfigInput(v.a ?? "", v.p ?? "");
    if (!checked.ok || !v.s || !/^[0-9a-f]{24}$/.test(v.s) || !isLinkKey(v.k ?? "")) return { ok: false, message: "رمز الربط ناقص - انسخه كاملًا من الهاتف" };
    return { ok: true, config: { apiKey: checked.apiKey, projectId: checked.projectId, spaceId: v.s, key: v.k!, memberId: newMemberId(), name: "عضو جديد", enabled: true } };
  } catch {
    return { ok: false, message: "رمز الربط ناقص - انسخه كاملًا من الهاتف" };
  }
}

/** A change on the wire: a whole one, or one part of a big one (`p`: its parts' id, this part's index, how many). */
export type WireOp = SyncOp & { p?: { id: string; i: number; n: number } };

function partId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A change too big for one batch → its parts (in order); a small one stays as it is. */
export function splitOp(op: SyncOp, part = PART_CHARS, id: () => string = partId): WireOp[] {
  if (op.v === null || op.v.length <= part) return [op];
  const n = Math.ceil(op.v.length / part);
  const pid = id();
  return Array.from({ length: n }, (_, i) => ({ ...op, v: op.v!.slice(i * part, (i + 1) * part), p: { id: pid, i, n } }));
}

/** Splits changes into batches small enough for one Firestore document each (a big change in parts). */
export function chunkOps(ops: SyncOp[], limit = BATCH_CHARS, part = PART_CHARS): WireOp[][] {
  const out: WireOp[][] = [];
  let current: WireOp[] = [];
  let size = 2;
  for (const op of ops.flatMap((o) => splitOp(o, part))) {
    const len = JSON.stringify(op).length + 1;
    if (current.length > 0 && size + len > limit) {
      out.push(current);
      current = [];
      size = 2;
    }
    current.push(op);
    size += len;
  }
  if (current.length > 0) out.push(current);
  return out;
}

/**
 * One member's batches as read (each with its number) → whole changes: the parts of a big one joined back.
 * `complete`: every batch up to his head was read. A record whose parts are not all here yet is left for the
 * next round (`cursor` goes back to before its first part) - unless he finished writing (`complete`): then its
 * missing parts were never written (his round failed half way; it went out again whole, under a new id).
 */
export function joinParts(read: { seq: number; ops: WireOp[] }[], cursor: number, complete: boolean): { ops: SyncOp[]; cursor: number } {
  const groups = new Map<string, { first: number; parts: (string | undefined)[] }>();
  for (const b of read) {
    for (const op of b.ops) {
      if (!op.p) continue;
      const g = groups.get(op.p.id) ?? { first: b.seq, parts: Array.from({ length: op.p.n }) };
      g.parts[op.p.i] = op.v ?? "";
      groups.set(op.p.id, g);
    }
  }
  let until = cursor;
  if (!complete) {
    for (const g of groups.values()) if (g.parts.some((x) => x === undefined)) until = Math.min(until, g.first - 1);
  }
  const ops: SyncOp[] = [];
  for (const b of read) {
    if (b.seq > until) break;
    for (const op of b.ops) {
      if (!op.p) {
        ops.push(op);
        continue;
      }
      const g = groups.get(op.p.id)!;
      // the whole change, once - where its last part came
      if (op.p.i !== op.p.n - 1 || g.parts.some((x) => x === undefined)) continue;
      const { p: _p, ...whole } = op;
      ops.push({ ...whole, v: g.parts.join("") });
    }
  }
  return { ops, cursor: until };
}

/** A device going to the trash (`deletedAt` newly set) - a deletion to him. */
function isTrashing(op: SyncOp, before: string | undefined): boolean {
  if (op.k !== "starnet_demo_accounts_v1" || op.v === null || before === undefined) return false;
  try {
    return !(JSON.parse(before) as { deletedAt?: unknown }).deletedAt && Boolean((JSON.parse(op.v) as { deletedAt?: unknown }).deletedAt);
  } catch {
    return false;
  }
}

/**
 * 🗑️ On YAHYA: the other members' rounds that delete a thing or money here (or send a device to the trash) are held -
 * all their deletions together, what was deleted along with it too; their other changes go in as usual.
 */
export function holdDeletions(remoteOps: (SyncOp & { by: string })[], here: FlatData, nameOf: (id: string) => string): { apply: (SyncOp & { by: string })[]; held: PendingDeletion[] } {
  const groups = new Map<string, (SyncOp & { by: string })[]>();
  for (const op of remoteOps) {
    const id = `${op.by}|${op.at}`;
    groups.set(id, [...(groups.get(id) ?? []), op]);
  }
  const heldIds = new Set<string>();
  const held: PendingDeletion[] = [];
  for (const [id, ops] of groups) {
    const before = (op: SyncOp) => here[op.k]?.records[op.r];
    const notable = ops.filter((op) => (op.v === null && isNotableStore(op.k) && before(op) !== undefined) || isTrashing(op, before(op)));
    if (notable.length === 0 || isMainMember(ops[0]!.by)) continue;
    const hold = ops.filter((op) => op.v === null || isTrashing(op, before(op)));
    for (const op of hold) heldIds.add(`${id}|${op.k}|${op.r}`);
    // a record posted from another one (a payment's cash entry) goes with it, unnamed
    const posted = (op: SyncOp) => /"sourceId"\s*:\s*"[^"]/.test(before(op) ?? "");
    const labels = notable.filter((op) => !posted(op)).map((op) => describeOp({ ...op, v: null }, before(op), nameOf(op.by))?.label).filter((l): l is string => Boolean(l));
    held.push({ id, by: ops[0]!.by, byName: nameOf(ops[0]!.by), at: ops[0]!.at, ops: hold.map(({ by: _by, ...op }) => op), labels });
  }
  return { apply: remoteOps.filter((op) => !heldIds.has(`${op.by}|${op.at}|${op.k}|${op.r}`)), held };
}

/** 🔢 How many records each counted store has (a ledger's emptied-device marks don't count). */
export function storeCounts(data: FlatData): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { k } of COUNTED_STORES) {
    const flat = data[k];
    out[k] = flat ? Object.keys(flat.records).filter((r) => !r.endsWith("\u001f")).length : 0;
  }
  return out;
}

/** ✅ / ⚠️ This phone against another member's counts: the stores that differ. */
export function compareCounts(mine: Record<string, number>, theirs: Record<string, number>): { k: string; label: string; mine: number; theirs: number }[] {
  return COUNTED_STORES.filter(({ k }) => (mine[k] ?? 0) !== (theirs[k] ?? 0)).map(({ k, label }) => ({ k, label, mine: mine[k] ?? 0, theirs: theirs[k] ?? 0 }));
}

/** 💓 Each phone writes its head at least this often, so the others can tell it is alive and how fresh its counts are
 * (the head is free to write often enough: a few writes an hour per phone). */
export const HEARTBEAT_MS = 10 * 60_000;
/** 👀 While he is busy here, the others' heads are read at most this often (a busy round is every 8 s). */
export const BUSY_HEADS_EVERY_MS = 30_000;
/** A head older than this (two heartbeats and a margin) is not a live reading of that phone any more. */
export const STALE_AFTER_MS = 25 * 60_000;

/** 🕒 How old a member's last head is, in Arabic. Pure. `null` when there is no time to read. */
export function headAge(at: string | undefined, now: number): { minutes: number; stale: boolean; text: string } | null {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return null;
  const minutes = Math.max(0, Math.floor((now - t) / 60_000));
  const stale = now - t > STALE_AFTER_MS;
  if (minutes < 1) return { minutes, stale, text: "الآن" };
  if (minutes < 60) {
    const text = minutes === 1 ? "قبل دقيقة" : minutes === 2 ? "قبل دقيقتين" : minutes <= 10 ? `قبل ${minutes} دقائق` : `قبل ${minutes} دقيقة`;
    return { minutes, stale, text };
  }
  const hours = Math.floor(minutes / 60);
  const text = hours === 1 ? "قبل ساعة" : hours === 2 ? "قبل ساعتين" : `قبل ${hours} ساعات`;
  return { minutes, stale, text };
}

export interface RoundResult {
  ok: boolean;
  message: string;
  sent: number;
  applied: number;
  /** Stores whose text changed here - the app must reload them. */
  changedKeys: string[];
  conflicts: number;
  held: HeldDeletion[];
  /** 👥 What the other members' changes were (a notification for the notable ones). */
  incoming: TeamActivity[];
  /** 🗑️ New deletions waiting for YAHYA. */
  pending?: number;
  /** 🛡️ Changes to a pinned rate refused this round (lib/currencyPin.ts). */
  refused?: number;
  /** 📵 The phone's storage is full: nothing of the team's was written (and nothing marked received) - the runner
   * waits before trying again instead of every few seconds. */
  storageFull?: boolean;
  /** More of the team's changes wait on the server: the next round goes at once. */
  more?: boolean;
}

export const STORAGE_FULL_MESSAGE = "📵 ذاكرة التطبيق ممتلئة على هذا الهاتف - لم تُحفظ تغييرات الفريق هنا (لم يضع شيء، تصل حين تتوفر مساحة). الإعدادات ← 💽 مساحة التخزين";

const parsedBase: { raw: string | null; value: Baseline } = { raw: null, value: {} };

// ---- ☁️ Firebase as the main database (lib/cloudDb.ts) ----

/** 👥 Only the team list (who is in the team) - for the sessions / chat switch while the data is elsewhere (lib/teamFirebase.ts):
 * it is cached a minute, and I am added (with my name) when missing. No business data is read or written. */
export async function refreshTeam(s: LinkStorage, fetchFn: FetchFn = timedFetch, now: Date = new Date()): Promise<{ ok: true; members: TeamMember[] } | { ok: false; message: string }> {
  const config = loadLinkConfig(s);
  if (!config) return { ok: false, message: "لا يوجد إعداد Firebase للفريق على هذا الهاتف" };
  return readTeam(s, config, fetchFn, now, false); // no look at the older link's heads: nothing of the data is read
}

/** This phone on the team's Firebase database (phone-only: never in a backup, never in the link). */
export interface CloudState {
  on: boolean;
  /** The join code (the rules check it when a member joins). */
  code?: string;
  cursor: CloudCursor;
  /** When the team's note was last read (ms) - every TEAM_EVERY_MS while not on. */
  checkedAt?: number;
  /** The first upload (main phone): records sent / counted back by the server. */
  moved?: { at: string; sent: number; counted: number };
  lastAt?: string;
  lastMessage?: string;
  /** Records too big for one document (kept on the old link only). */
  tooBig?: string[];
}

export function loadCloud(s: LinkStorage): CloudState {
  return { on: false, cursor: EMPTY_CURSOR, ...parse<Partial<CloudState>>(s.getSetting(CLOUD), {}) };
}

function saveCloud(s: LinkStorage, c: CloudState): void {
  s.setSetting(CLOUD, JSON.stringify(c));
}

/** Only business records go to the readable database - the shared settings (reps' codes, passwords) stay sealed in
 * the old link. */
const isCloudKey = (k: string) => k.startsWith("starnet_");

/** A remote change that only repeats what this phone already has (the first full read) - nothing to apply. */
function sameAsHere(op: SyncOp, here: FlatData): boolean {
  const cur = here[op.k]?.records[op.r];
  return op.v === null ? cur === undefined : cur === op.v;
}

/** One round of the link. Never throws: a network / Firebase problem is the round's message. `sendOnly`: only
 * what changed here goes out (he is in the middle of something - nothing is written into his screens); the other
 * members' changes come in on the next full round. */
export async function runLinkRound(s: LinkStorage, fetchFn: FetchFn = timedFetch, now: Date = new Date(), opts: { sendOnly?: boolean } = {}): Promise<RoundResult> {
  try {
    return await linkRound(s, fetchFn, now, opts);
  } catch (err) {
    // 📵 a write refused (a full phone): nothing was marked received or agreed, so the next round brings it all again
    const full = isQuotaError(err);
    const message = full ? STORAGE_FULL_MESSAGE : "تعذّرت المزامنة هذه المرة - تُعاد وحدها";
    try {
      saveLinkState(s, { ...loadLinkState(s), lastAt: now.toISOString(), lastOk: false, lastMessage: message });
    } catch {
      // even the state could not be written
    }
    return { ok: false, message, sent: 0, applied: 0, changedKeys: [], conflicts: 0, held: [], incoming: [], storageFull: full };
  }
}

async function linkRound(s: LinkStorage, fetchFn: FetchFn, now: Date, opts: { sendOnly?: boolean }): Promise<RoundResult> {
  const config = loadLinkConfig(s);
  const fail = (message: string): RoundResult => ({ ok: false, message, sent: 0, applied: 0, changedKeys: [], conflicts: 0, held: [], incoming: [] });
  if (!config || !config.enabled) return fail("الربط غير مفعّل");
  const state = loadLinkState(s);
  const at = now.toISOString();
  const baselineRaw = s.getSetting(BASE);
  // ⚡ the baseline (every record's hash) is parsed once, again only when its text changed
  const baseline: Baseline = baselineRaw !== null && parsedBase.raw === baselineRaw ? parsedBase.value : parse<Baseline>(baselineRaw, {});
  parsedBase.raw = baselineRaw;
  parsedBase.value = baseline;
  const snapshot = s.readAll();
  const flat = flattenAll(snapshot, baseline);
  const confirmed = new Set(state.confirmed);
  const { ops: localOps, held } = diff(baseline, flat, at, confirmed);
  // 👀 Busy here and nothing to send: the others' heads are read at most every BUSY_HEADS_EVERY_MS - no Firebase call otherwise.
  const headsAt = state.headsAt ? Date.parse(state.headsAt) : 0;
  if (opts.sendOnly && localOps.length === 0 && now.getTime() - headsAt < BUSY_HEADS_EVERY_MS) {
    return { ok: state.lastOk !== false, message: state.lastMessage ?? "✓ متزامن", sent: 0, applied: 0, changedKeys: [], conflicts: 0, held, incoming: [] };
  }

  // 0. The team (read again every few minutes; I add myself once).
  const team = await readTeam(s, config, fetchFn, now);
  if (!team.ok) return finish(fail(team.message));
  // 👀 Even a send-only round (busy here) reads each member's head: its counts and its number, nothing else.
  const others = team.members.filter((m) => m.id !== config.memberId);

  // 1. What every other member sent since last time.
  const cursors: Record<string, number> = { ...state.cursors };
  const remoteOps: (SyncOp & { by: string })[] = [];
  const theirCounts = { ...(state.theirCounts ?? {}) };
  const theirSeqs: Record<string, number> = { ...(state.theirSeqs ?? {}) };
  let seqTotal = 0;
  let seqDone = 0;
  let behind = false;
  for (const member of others) {
    const head = await readDocument(config, headPath(config, member.id), fetchFn);
    if (!head.ok) {
      // busy here: a failed head read waits for the next round instead of stopping this one
      if (opts.sendOnly) continue;
      return finish(fail(head.message));
    }
    const theirSeq = Number(head.value?.seq ?? 0);
    theirSeqs[member.id] = theirSeq;
    if (head.value?.sti) {
      try {
        theirCounts[member.id] = { counts: JSON.parse(await openText({ iv: head.value.sti, data: head.value.std ?? "" }, config.key)) as Record<string, number>, at: head.value.at ?? "" };
      } catch {
        // counts sealed with an older key - not compared
      }
    }
    // busy here: the counts and the number are noted; the batches wait for a round when he is free
    if (opts.sendOnly) continue;
    seqTotal += theirSeq;
    let cursor = cursors[member.id] ?? 0;
    // A member that started over (a new link) restarts its numbering.
    if (theirSeq < cursor) cursor = 0;
    const startCursor = cursor;
    const read: { seq: number; ops: WireOp[] }[] = [];
    let openParts = 0;
    const more = () => cursor < theirSeq && (cursor - startCursor < MAX_BATCHES_PER_ROUND || (openParts > 0 && cursor - startCursor < MAX_BATCHES_PER_ROUND + MAX_PART_BATCHES));
    // ⚡ up to BATCHES_PER_REQUEST batches in one request, read in their order (was one request each)
    reading: while (more()) {
      const limit = openParts > 0 ? MAX_BATCHES_PER_ROUND + MAX_PART_BATCHES : MAX_BATCHES_PER_ROUND;
      const count = Math.min(BATCHES_PER_REQUEST, theirSeq - cursor, Math.max(1, startCursor + limit - cursor));
      const paths = Array.from({ length: count }, (_, i) => batchPath(config, member.id, cursor + 1 + i));
      const got = await batchGetDocuments(config, paths, fetchFn);
      if (!got.ok) break;
      for (const path of paths) {
        const doc = got.value[path] ?? null;
        if (doc) {
          try {
            const ops = JSON.parse(await openText({ iv: doc.iv ?? "", data: doc.data ?? "" }, config.key)) as WireOp[];
            read.push({ seq: cursor + 1, ops });
            for (const op of ops) if (op.p) openParts += op.p.i === op.p.n - 1 ? -(op.p.n - 1) : 1;
          } catch {
            return finish(fail("تعذّر فك تشفير بيانات عضو آخر - أعد الربط برمز جديد"));
          }
        }
        cursor += 1;
        if (!more()) break reading;
      }
    }
    const joined = joinParts(read, cursor, cursor >= theirSeq);
    for (const op of joined.ops) remoteOps.push({ ...op, by: member.id });
    cursor = joined.cursor;
    if (cursor < theirSeq) behind = true;
    cursors[member.id] = cursor;
    seqDone += Math.min(cursor, theirSeq);
  }
  // ☁️ The team's Firebase database: join it once the main phone moved the team, then read everyone's changes there.
  let cloud = loadCloud(s);
  if (!cloud.on && !isMainMember(config.memberId) && now.getTime() - (cloud.checkedAt ?? 0) >= TEAM_EVERY_MS) {
    cloud = { ...cloud, checkedAt: now.getTime() };
    const note = await readDocument(config, cloudNotePath(config), fetchFn);
    if (note.ok && note.value?.iv) {
      try {
        const opened = JSON.parse(await openText({ iv: note.value.iv, data: note.value.data ?? "" }, config.key)) as { code?: string };
        const uid = opened.code ? await myUid(config, fetchFn) : null;
        if (opened.code && uid?.ok) {
          const joined = await putDoc(config, `starnet/${config.spaceId}/members/${uid.value}`, {
            member: { stringValue: config.memberId },
            name: { stringValue: config.name },
            code: { stringValue: opened.code },
            at: { stringValue: at },
          }, fetchFn);
          if (joined.ok) cloud = { ...cloud, on: true, code: opened.code, cursor: EMPTY_CURSOR, lastMessage: "☁️ انضم إلى قاعدة Firebase" };
          else cloud = { ...cloud, lastMessage: joined.message };
        }
      } catch {
        // sealed with another key - not this team's
      }
    }
    saveCloud(s, cloud);
  }
  if (cloud.on && !opts.sendOnly) {
    const got = await readSince(config, config.spaceId, cloud.cursor, config.memberId, fetchFn);
    if (got.ok) {
      const have = new Set(remoteOps.map((o) => `${o.by}|${o.k}|${o.r}|${o.at}`));
      for (const op of got.value.ops) {
        if (have.has(`${op.by}|${op.k}|${op.r}|${op.at}`) || sameAsHere(op, flat)) continue;
        remoteOps.push({ k: op.k, s: op.s, r: op.r, v: op.v, at: op.at, by: op.by });
      }
      cloud = { ...cloud, cursor: got.value.cursor, lastAt: at, lastMessage: got.value.more ? "⏳ يستلم من Firebase…" : "☁️ متزامن مع Firebase" };
      if (got.value.more) behind = true;
    } else {
      cloud = { ...cloud, lastMessage: got.message };
      // refused: this phone's Firebase identity changed (a new sign-in) - it joins again with the code it holds
      const uid = cloud.code ? await myUid(config, fetchFn) : null;
      if (uid?.ok && cloud.code) {
        await putDoc(config, `starnet/${config.spaceId}/members/${uid.value}`, {
          member: { stringValue: config.memberId },
          name: { stringValue: config.name },
          code: { stringValue: cloud.code },
          at: { stringValue: at },
        }, fetchFn);
      }
    }
  }

  // Several members' changes: the later change of one record wins (each member's own order kept).
  remoteOps.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  // 2. Theirs onto ours, ours kept when later - on YAHYA his own always, elsewhere YAHYA's always. On YAHYA another
  // member's deletions of things / money wait for him.
  const nameOf = (id: string) => team.members.find((m) => m.id === id)?.name ?? "عضو";
  const main = isMainMember(config.memberId);
  // His Nov 26 2026 «عندما يحذفه يحذف من عندنا كلنا»: a deletion from another member is applied here at once (no waiting for
  // approval any more) - it shows in the log «📜 سجل العمليات» and as a clear notification instead. (holdDeletions and the
  // approval list stay for the ones that were waiting before.)
  const { apply: applyOps, held: newPending } = { apply: remoteOps, held: [] as PendingDeletion[] };
  if (newPending.length > 0) {
    const known = new Set(loadPendingDeletions(s).map((p) => p.id));
    s.setSetting(PENDING, JSON.stringify([...loadPendingDeletions(s), ...newPending.filter((p) => !known.has(p.id))]));
  }
  // 💳 a paid D wins over an unpaid copy of it, on every phone (preferPaidD)
  // 🛡️ a pinned rate is never moved / unpinned by another phone without «رمز العملات» (guardPinnedOp)
  // ⏪ another phone's copy older than the version here is refused (his Dec 12 2026 - a replayed history brought back
  // deleted devices and emptied paid / filled D): it shows in «⚖️ تعارضات» instead
  const stamps = loadStamps(s);
  const shared = { prefer: preferPaidD, guard: guardPinnedOp, now: at, stamps };
  const merged = merge(flat, localOps, applyOps, main ? { localWins: true, ...shared } : { remoteWins: (op) => isMainMember((op as SyncOp & { by?: string }).by ?? ""), ...shared });
  if (merged.refused.length) addRefusedChanges(merged.refused.map((op) => refusedChange(op, nameOf((op as SyncOp & { by?: string }).by ?? ""))));
  // A change he made while this round ran is never written over: the key is re-read and theirs re-applied.
  for (const k of merged.changedKeys) {
    const fresh = s.read(k);
    if (fresh !== (snapshot[k] ?? null)) {
      // 🧯 only what the round decided (deviceSync overlayDecided) - replaying theirs brought back ops that had lost
      merged.data[k] = overlayDecided(flat[k], merged.data[k]!, flattenKey(fresh ?? "null", merged.data[k]?.shape));
    }
    s.write(k, unflattenKey(merged.data[k]!));
  }

  // 3. Ours to them.
  let seq = state.seq;
  let sentOps = 0;
  const unsent: SyncOp[] = [];
  let sendError: string | null = null;
  for (const batch of chunkOps(merged.outgoing)) {
    if (sendError) {
      unsent.push(...batch);
      continue;
    }
    const sealed = await sealText(JSON.stringify(batch), config.key);
    const written = await writeDocument(config, batchPath(config, config.memberId, seq + 1), { iv: sealed.iv, data: sealed.data, at }, fetchFn);
    if (!written.ok) {
      sendError = written.message;
      unsent.push(...batch);
      continue;
    }
    seq += 1;
    sentOps += batch.length;
  }
  // ☁️ Ours to the team's Firebase database (what failed waits in its own outbox - the old link may have sent it).
  if (cloud.on) {
    const outbox = [...parse<SyncOp[]>(s.getSetting(CLOUD_OUTBOX), []), ...merged.outgoing.filter((o) => isCloudKey(o.k))];
    if (outbox.length) {
      const { commits, tooBig } = planCommits(config, config.spaceId, outbox, config.memberId);
      const left: SyncOp[] = [];
      let i = 0;
      let failed: string | null = null;
      for (const writes of commits) {
        const n = writes.length;
        if (!failed) {
          const done = await commit(config, writes, fetchFn);
          if (!done.ok) failed = done.message;
        }
        if (failed) left.push(...outbox.filter((o) => !tooBig.includes(o)).slice(i, i + n));
        i += n;
      }
      s.setSetting(CLOUD_OUTBOX, left.length ? JSON.stringify(left) : null);
      if (tooBig.length) cloud = { ...cloud, tooBig: [...new Set([...(cloud.tooBig ?? []), ...tooBig.map((o) => `${o.k}|${o.r}`)])].slice(-50) };
      if (failed) cloud = { ...cloud, lastMessage: `☁️ ${failed}` };
    }
    saveCloud(s, cloud);
  }

  // The head only when something moved (Firebase's free writes are counted per day). 🔗 New batches are announced on
  // EVERY round, a send-only one too (his Nov 20 2026 report «المسؤولون يعدّلون ولا يظهر عندي»): the others read only
  // up to the head's number and listen to the head - a change sent while he was busy, with nothing else moving after,
  // was written but never seen. `headSeq` = the number the head last carried (missing on older phones: written once).
  const cursorsMoved = Object.entries(cursors).some(([id, c]) => (state.cursors[id] ?? 0) !== c);
  const counts = storeCounts(merged.data);
  const countsMoved = JSON.stringify(counts) !== JSON.stringify(state.counts ?? {});
  const unannounced = seq !== (state.headSeq ?? -1);
  let headSeq = state.headSeq;
  let headAt = state.headAt;
  const heartbeatDue = !state.headAt || now.getTime() - Date.parse(state.headAt) >= HEARTBEAT_MS;
  if (unannounced || (!opts.sendOnly && (cursorsMoved || countsMoved || !state.lastAt || heartbeatDue))) {
    const sealedCounts = await sealText(JSON.stringify(counts), config.key);
    const headWritten = await writeDocument(config, headPath(config, config.memberId), { seq: String(seq), ack: JSON.stringify(cursors), at, sti: sealedCounts.iv, std: sealedCounts.data }, fetchFn);
    if (headWritten.ok) {
      headSeq = seq;
      headAt = at;
    }
    else if (!sendError) sendError = headWritten.message;
  }

  // 4. Remember: everything now agreed, except what is still to send or still held. (⚡ a round where nothing moved
  // either way leaves it as it was - not rebuilt and rewritten every few seconds.)
  if (localOps.length > 0 || merged.changedKeys.length > 0 || held.length > 0 || baselineRaw === null) {
    const base = nextBaseline(merged.data, baseline, held);
    for (const op of unsent) {
      const prev = baseline[op.k]?.hashes[op.r];
      const entry = base[op.k];
      if (!entry) continue;
      if (prev === undefined) delete entry.hashes[op.r];
      else entry.hashes[op.r] = prev;
    }
    s.setSetting(BASE, JSON.stringify(base));
  }
  if (merged.stamps !== stamps && (localOps.length > 0 || applyOps.length > 0 || s.getSetting(STAMPS) === null)) s.setSetting(STAMPS, JSON.stringify(trimStamps(merged.stamps)));
  if (merged.conflicts.length > 0) {
    appendConflicts(s, merged.conflicts, at);
  }
  // 👥 Who did what: marks on what they added / changed, and the log (a lost change of theirs is not theirs here).
  const lost = new Set([...merged.conflicts.filter((c) => c.kept === "local"), ...merged.refused, ...merged.stale].map((c) => `${c.k}|${c.r}|${c.at}`));
  // 🗑️ deletions from the other phones leave a line in «المحذوفات» here too (they were written raw before)
  logTeamDeletions(s, applyOps, lost, merged.stale, flat);
  const incoming: TeamActivity[] = [];
  for (const op of applyOps) {
    if (lost.has(`${op.k}|${op.r}|${op.at}`)) continue;
    const a = describeOp(op, flat[op.k]?.records[op.r], nameOf(op.by));
    if (a) incoming.push(a);
  }
  if (incoming.length > 0) {
    s.setSetting(ORIGINS, JSON.stringify(nextOrigins(loadOrigins(s), incoming)));
    appendLog(s, incoming, Date.parse(at) || Date.now());
  }
  const nextState: LinkState = {
    seq,
    headSeq,
    cursor: 0,
    cursors,
    confirmed: state.confirmed.filter((k) => held.some((h) => h.k === k)),
    held,
    lastAt: at,
    progress: opts.sendOnly ? state.progress : { done: seqDone, total: seqTotal },
    counts: opts.sendOnly ? state.counts : counts,
    theirCounts,
    theirSeqs,
    headsAt: at,
    headAt,
  };
  saveLinkState(s, nextState);
  const applied = applyOps.length - merged.conflicts.filter((c) => c.kept === "local" && !c.stale).length - merged.stale.length;
  // 👀 what the others have sent that is not here yet (a busy round only notes it; the full round brings it)
  const waitingNames = others.filter((m) => (theirSeqs[m.id] ?? 0) > (cursors[m.id] ?? 0)).map((m) => m.name);
  const result: RoundResult = {
    ok: !sendError,
    message: sendError ?? (behind ? `⏳ يستلم البيانات ${seqTotal ? Math.floor((seqDone / seqTotal) * 100) : 0}%` : waitingNames.length ? `⏳ عند ${waitingNames.join("، ")} تغييرات تصل حين تفرغ من الشاشة` : "✓ متزامن"),
    sent: sentOps,
    applied: Math.max(0, applied),
    changedKeys: merged.changedKeys,
    conflicts: merged.conflicts.length,
    held,
    incoming,
    pending: newPending.length,
    refused: merged.refused.length,
  };
  return finish(result);

  function finish(r: RoundResult): RoundResult {
    const st = loadLinkState(s);
    saveLinkState(s, { ...st, lastAt: at, lastOk: r.ok, lastMessage: r.message });
    return r;
  }
}

/** The team list: cached a few minutes; I am added (with my name) when missing or renamed. */
async function readTeam(s: LinkStorage, config: LinkConfig, fetchFn: FetchFn, now: Date, legacy = true): Promise<{ ok: true; members: TeamMember[] } | { ok: false; message: string }> {
  const cached = parse<{ members?: TeamMember[]; readAt?: number }>(s.getSetting(TEAM), {});
  const me = cached.members?.find((m) => m.id === config.memberId);
  // alone in the team: read it every round (the one pairing with it shows up at once)
  const alone = (cached.members?.length ?? 0) < 2;
  if (cached.members && me && me.name === config.name && !alone && now.getTime() - (cached.readAt ?? 0) < TEAM_EVERY_MS) return { ok: true, members: cached.members };
  const doc = await readDocument(config, teamPath(config), fetchFn);
  if (!doc.ok) return doc;
  let members: TeamMember[] = [];
  if (!doc.value?.iv) {
    // an older two-sided link: the other side counts only if it ever wrote its head
    for (const old of legacy ? LEGACY_TEAM : []) {
      if (old.id === config.memberId) continue;
      const head = await readDocument(config, headPath(config, old.id), fetchFn);
      if (head.ok && head.value) members.push(old);
    }
  } else {
    try {
      members = JSON.parse(await openText({ iv: doc.value.iv, data: doc.value.data ?? "" }, config.key)) as TeamMember[];
    } catch {
      return { ok: false, message: "تعذّر فك تشفير قائمة الفريق - أعد الربط برمز جديد" };
    }
  }
  const mine = members.find((m) => m.id === config.memberId);
  if (!mine || mine.name !== config.name || !doc.value?.iv) {
    members = [...members.filter((m) => m.id !== config.memberId), { id: config.memberId, name: config.name, at: mine?.at || now.toISOString() }];
    const sealed = await sealText(JSON.stringify(members), config.key);
    const written = await writeDocument(config, teamPath(config), { iv: sealed.iv, data: sealed.data }, fetchFn);
    if (!written.ok) return written;
  }
  s.setSetting(TEAM, JSON.stringify({ members, readAt: now.getTime() }));
  return { ok: true, members };
}

/** His name for this member (shown on what it records); the team list is updated on the next round. */
export function renameMember(s: LinkStorage, name: string): void {
  const config = loadLinkConfig(s);
  if (!config || !name.trim()) return;
  saveLinkConfig(s, { ...config, name: name.trim().slice(0, 40) });
}

/** He confirmed a store's mass deletion: it goes out on the next round. */
export function confirmHeldDeletion(s: LinkStorage, key: string): void {
  const st = loadLinkState(s);
  saveLinkState(s, { ...st, confirmed: [...new Set([...st.confirmed, key])] });
}

/** A new member joins (the laptop, «المسؤول 2»…) under his name for it: its own business data is replaced by the
 * team's (he confirmed). */
export function joinAsMember(s: LinkStorage, config: LinkConfig, name: string): void {
  joinAsLaptop(s, { ...config, name: name.trim().slice(0, 40) || config.name });
}

/** A member joins: its own business data is replaced by the team's (he confirmed). */
export function joinAsLaptop(s: LinkStorage, config: LinkConfig): void {
  resetLink(s);
  for (const key of Object.keys(s.readAll())) s.write(key, null);
  s.setSetting(BASE, JSON.stringify(baselineOf({})));
  saveLinkConfig(s, config);
}

/** The phone starts a link: everything it has goes out on the first round. */
export function startAsPhone(s: LinkStorage, config: LinkConfig): void {
  resetLink(s);
  saveLinkConfig(s, config);
}

/**
 * ☁️ «انقل الفريق إلى Firebase» - the main phone, once (his Nov 25 2026 choice). Safe order: the space is his, the
 * new rules are really published (the join code can't be read), the code, himself as a member, then EVERY business
 * record goes up and the server counts them back - only an exact count announces it to the team (the admins join on
 * their next round). The old link keeps running beside it until he decides to stop it. Can be run again: it continues.
 */
export async function moveTeamToCloud(
  s: LinkStorage,
  fetchFn: FetchFn = timedFetch,
  progress: (text: string) => void = () => undefined,
  now: Date = new Date(),
): Promise<{ ok: true; sent: number; counted: number } | { ok: false; message: string }> {
  const config = loadLinkConfig(s);
  if (!config || !config.enabled) return { ok: false, message: "فعّل ربط الفريق أولًا" };
  if (!isMainMember(config.memberId)) return { ok: false, message: "النقل من الهاتف الرئيسي فقط" };
  const at = now.toISOString();
  const space = `starnet/${config.spaceId}`;
  progress("🔐 التحقق من Firebase…");
  const uid = await myUid(config, fetchFn);
  if (!uid.ok) return uid;
  // 1. the space is his (created now, or already his from an earlier try)
  await putDoc(config, space, { owner: { stringValue: uid.value }, at: { stringValue: at } }, fetchFn, true);
  // 2. the new rules are published: a private document can be written by him but never read back
  const probe = await putDoc(config, `${space}/private/probe`, { at: { stringValue: at } }, fetchFn);
  if (!probe.ok) return { ok: false, message: `لم يُقبل - انشر القواعد الجديدة (${probe.message})` };
  const readBack = await getDoc(config, `${space}/private/probe`, fetchFn);
  if (readBack.ok) return { ok: false, message: `القواعد المنشورة في المشروع «${config.projectId}» ما زالت تسمح بقراءة ما يجب منعه. انشر القواعد الجديدة في هذا المشروع بالذات (Firestore ← Rules ← Publish)، وانتظر دقيقتين، ثم أعد المحاولة` };
  if (readBack.message !== "denied") return { ok: false, message: readBack.message };
  // 3. the join code, and himself as the first member
  let cloud = loadCloud(s);
  const code = cloud.code ?? newJoinCode();
  saveCloud(s, { ...cloud, code });
  const join = await putDoc(config, `${space}/private/join`, { code: { stringValue: code } }, fetchFn);
  if (!join.ok) return { ok: false, message: `هذا الهاتف ليس صاحب مساحة الفريق في Firebase (${join.message})` };
  const me = await putDoc(config, `${space}/members/${uid.value}`, {
    member: { stringValue: config.memberId },
    name: { stringValue: config.name },
    code: { stringValue: code },
    at: { stringValue: at },
  }, fetchFn);
  if (!me.ok) return me;
  // 4. every business record goes up
  const flat = flattenAll(s.readAll());
  const ops: SyncOp[] = [];
  for (const [k, fk] of Object.entries(flat)) {
    if (!isCloudKey(k)) continue;
    for (const [r, v] of Object.entries(fk.records)) ops.push({ k, s: fk.shape, r, v, at });
  }
  const { commits, tooBig } = planCommits(config, config.spaceId, ops, config.memberId);
  let sent = 0;
  for (const [i, writes] of commits.entries()) {
    progress(`☁️ رفع البيانات ${Math.floor((i / commits.length) * 100)}%`);
    const done = await commit(config, writes, fetchFn);
    if (!done.ok) return { ok: false, message: `توقف الرفع عند ${sent} سجل: ${done.message} - أعد المحاولة، يكمل` };
    sent += writes.length;
  }
  // 5. the server counts them back
  progress("🔢 الخادم يعدّ السجلات…");
  const counted = await countRecords(config, config.spaceId, fetchFn);
  if (!counted.ok) return counted;
  const expected = ops.length - tooBig.length;
  if (counted.value < expected) return { ok: false, message: `الخادم عدّ ${counted.value} من ${expected} سجل - أعد المحاولة` };
  // 6. announce it to the team (sealed with the team's key) and switch this phone on
  const sealed = await sealText(JSON.stringify({ code, at }), config.key);
  const note = await writeDocument(config, cloudNotePath(config), { iv: sealed.iv, data: sealed.data }, fetchFn);
  if (!note.ok) return note;
  cloud = loadCloud(s);
  saveCloud(s, {
    ...cloud,
    on: true,
    code,
    // from the start: his own records are skipped, nothing of an admin's is missed whatever this phone's clock says
    cursor: EMPTY_CURSOR,
    moved: { at, sent, counted: counted.value },
    tooBig: tooBig.map((o) => `${o.k}|${o.r}`),
    lastAt: at,
    lastMessage: "☁️ الفريق على Firebase",
  });
  return { ok: true, sent, counted: counted.value };
}

/**
 * Phone-only settings the team still shares (his Nov 5 2026 choice «الهاتفان» يوافقان على ما يرسله المندوبون): the
 * reps' codes (they open a rep's «تسجيلاتي» file), their bound phones, and since Nov 7 2026 their warnings / chat channels
 * (💬 every phone of the team talks with the reps - lib/chatTransport.ts). They travel only inside the link, sealed
 * with the team's key - never in a backup.
 */
// 📮🔑 his Nov 22 2026 «اجعله تلقائيًا في كل الأجهزة»: the mail domain and the activation password too (sealed in the link)
export const LINK_SHARED_SETTINGS = ["starnet.repDeviceCodes", "starnet.repPhoneKeys", "starnet.repSyncTokens", "starnet.repFlagChannels", "starnet.callTurn", "starnet.mailDomain", "starnet.activationPassword"] as const;

/** 💬 Stores that travel on their own channel, never in the link (the chat: lib/chatTransport.ts - in the link every
 * message would also remount the others' open page). */
export const LINK_EXCLUDED_KEYS = ["starnet_chat_v1", "starnet_cf_recovery_backup_v1"] as const;

/** What the link carries: every business store, and the shared settings above. */
export function isLinkedKey(key: string): boolean {
  if ((LINK_EXCLUDED_KEYS as readonly string[]).includes(key)) return false;
  return key.startsWith("starnet_") || (LINK_SHARED_SETTINGS as readonly string[]).includes(key);
}

/** The browser's localStorage as the link's storage. */
export function browserLinkStorage(): LinkStorage {
  const ls = window.localStorage;
  return {
    readAll() {
      const out: Record<string, string> = {};
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (key && isLinkedKey(key)) {
          const v = ls.getItem(key);
          if (v !== null) out[key] = v;
        }
      }
      return out;
    },
    read: (key) => ls.getItem(key),
    write: (key, value) => (value === null ? ls.removeItem(key) : ls.setItem(key, value)),
    getSetting: (key) => ls.getItem(key),
    setSetting: (key, value) => (value === null ? ls.removeItem(key) : ls.setItem(key, value)),
  };
}

export interface PendingOut {
  k: string;
  r: string;
  kind: "add" | "edit" | "del";
  label: string;
  /** The record's own date (an operation's day), when it has one. */
  date?: string;
  /** The device an operation belongs to. */
  device?: string;
}

export interface LinkPending {
  /** 📤 Changes made here that the team has not received yet (no round sent them: failed send, 429, safe mode…). */
  outgoing: PendingOut[];
  /** ☁️ Changes waiting in the Firebase database's outbox. */
  cloudOutbox: number;
  /** 📥 Per member: batches he announced that are not applied here yet. */
  incoming: { id: string; name: string; batches: number }[];
  /** When the others' numbers were last read (the 📥 part is as of then). */
  headsAt?: string;
}

/**
 * 📤📥 «ما في الطريق» (his Dec 12 2026: ten of a rep's operations of Dec 10-12, the 429 days, missing here - «هل هي على
 * هواتف الفريق ولم تصل؟»). Read only, no network: what this phone changed and has not sent yet (its records against the
 * last agreed copy), and what the others announced that is not applied here. Opened on each phone.
 */
export function linkPending(s: LinkStorage, baseKey: string = BASE): LinkPending {
  const state = loadLinkState(s);
  const baseline = parse<Baseline>(s.getSetting(baseKey), {});
  const flat = flattenAll(s.readAll(), baseline);
  const { ops } = diff(baseline, flat, new Date().toISOString(), new Set(state.confirmed));
  const devices = flat["starnet_demo_accounts_v1"]?.records ?? {};
  const deviceName = (id: string) => {
    try {
      return String((JSON.parse(devices[id] ?? "{}") as { name?: string }).name || id);
    } catch {
      return id;
    }
  };
  const outgoing: PendingOut[] = [];
  for (const op of ops) {
    const before = baseline[op.k]?.hashes[op.r] !== undefined ? "" : undefined;
    const a = describeOp(op, before, "");
    if (!a) continue;
    let date: string | undefined;
    try {
      const rec = JSON.parse(op.v ?? "null") as { date?: unknown } | null;
      if (typeof rec?.date === "string") date = rec.date;
    } catch {
      // not JSON
    }
    const device = op.k === "starnet_customer_ledger_v1" ? deviceName(op.r.split("\u001f")[0]!) : undefined;
    outgoing.push({ k: op.k, r: op.r, kind: a.kind, label: a.label, ...(date ? { date } : {}), ...(device ? { device } : {}) });
  }
  outgoing.sort((x, y) => ((y.date ?? "") < (x.date ?? "") ? -1 : (y.date ?? "") > (x.date ?? "") ? 1 : 0));
  const config = loadLinkConfig(s);
  const incoming = loadTeam(s)
    .filter((m) => m.id !== config?.memberId)
    .map((m) => ({ id: m.id, name: m.name, batches: Math.max(0, (state.theirSeqs?.[m.id] ?? 0) - (state.cursors?.[m.id] ?? 0)) }));
  return { outgoing, cloudOutbox: parse<SyncOp[]>(s.getSetting(CLOUD_OUTBOX), []).length, incoming, ...(state.headsAt ? { headsAt: state.headsAt } : {}) };
}

// ---- ☁️ Cloudflare rounds (lib/cfSync.ts) leave the same notes as a Firebase round ----

/** The stores whose mass deletion he confirmed (a Cloudflare round sends them, then forgets). */
export function confirmedKeys(s: LinkStorage): Set<string> {
  return new Set(loadLinkState(s).confirmed);
}

/** The other members' deletions this round, as lines in «المحذوفات» (a lost / stale deletion of theirs is not one here). */
function logTeamDeletions(s: LinkStorage, applyOps: SyncOp[], lost: Set<string>, stale: SyncOp[], flat: FlatData): void {
  try {
    const removed = applyOps.filter((op) => op.v === null && !lost.has(`${op.k}|${op.r}|${op.at}`) && !stale.includes(op));
    if (removed.length === 0) return;
    const log = cleanDeletedOps(parse<unknown>(s.read(DELETED_OPS_KEY), []));
    const added = teamDeletions(removed, (k, r) => flat[k]?.records[r], log);
    if (added.length > 0) s.write(DELETED_OPS_KEY, JSON.stringify([...added, ...log].slice(0, MAX_DELETED)));
  } catch {
    // a log line never breaks a round
  }
}

/** A clean join starts the record times again from the copy it took. */
export function replaceStamps(s: LinkStorage, stamps: Stamps): void {
  s.setSetting(STAMPS, JSON.stringify(trimStamps(stamps)));
}

/**
 * 🛑 What a round saw held, of the stores it looked at (`looked`, null = all): the line of another store stays as it was - a round about one
 * store used to wipe it. His «نعم حذفتها» holds until the deletion really went out (`unsent`: stores with something still to send).
 */
export function noteHeld(s: LinkStorage, held: HeldDeletion[], looked: ReadonlySet<string> | null, unsent: ReadonlySet<string> = new Set()): void {
  const st = loadLinkState(s);
  const next = heldAfter(st, held, looked, unsent);
  if (JSON.stringify([st.held, st.confirmed]) !== JSON.stringify([next.held, next.confirmed])) saveLinkState(s, { ...st, ...next });
}

function heldAfter(st: LinkState, held: HeldDeletion[], looked: ReadonlySet<string> | null, unsent: ReadonlySet<string>): Pick<LinkState, "held" | "confirmed"> {
  const seen = (k: string) => looked === null || looked.has(k);
  return {
    held: [...st.held.filter((h) => !seen(h.k)), ...held],
    confirmed: st.confirmed.filter((k) => !seen(k) || unsent.has(k) || held.some((h) => h.k === k)),
  };
}

/**
 * What a Cloudflare round leaves behind, exactly as the Firebase round does (so «⚖️ تعارضات», «سجّله …», the team log and
 * the status line read the same): the record times, the conflicts, who did what, the held deletions and the last result.
 * Returns what the other members did this round (the notification).
 */
export function recordCfRound(
  s: LinkStorage,
  r: { at: string; flat: FlatData; merged: MergeResult; localCount: number; applyOps: (SyncOp & { by: string })[]; stamps: Stamps; held: HeldDeletion[]; /** See `noteHeld`. */ looked?: ReadonlySet<string> | null; unsent?: ReadonlySet<string>; nameOf: (id: string) => string; ok: boolean; message: string },
): TeamActivity[] {
  const { merged, at } = r;
  if (merged.stamps !== r.stamps && (r.localCount > 0 || r.applyOps.length > 0 || s.getSetting(STAMPS) === null)) s.setSetting(STAMPS, JSON.stringify(trimStamps(merged.stamps)));
  if (merged.conflicts.length > 0) {
    appendConflicts(s, merged.conflicts, at);
  }
  const lost = new Set([...merged.conflicts.filter((c) => c.kept === "local"), ...merged.refused, ...merged.stale].map((c) => `${c.k}|${c.r}|${c.at}`));
  // 🗑️ a deletion from another phone leaves its line (and ↩️) in «المحذوفات» on Cloudflare too - before (Dec 21 2026
  // audit) it only did on Firebase, so a payment another member deleted just vanished here, and «أضف كل ما ينقصني» from
  // an older backup brought it back
  logTeamDeletions(s, r.applyOps, lost, merged.stale, r.flat);
  const incoming: TeamActivity[] = [];
  for (const op of r.applyOps) {
    if (lost.has(`${op.k}|${op.r}|${op.at}`)) continue;
    const a = describeOp(op, r.flat[op.k]?.records[op.r], r.nameOf(op.by));
    if (a) incoming.push(a);
  }
  if (incoming.length > 0) {
    s.setSetting(ORIGINS, JSON.stringify(nextOrigins(loadOrigins(s), incoming)));
    appendLog(s, incoming, Date.parse(at) || Date.now());
  }
  const st = loadLinkState(s);
  saveLinkState(s, { ...st, ...heldAfter(st, r.held, r.looked ?? null, r.unsent ?? new Set()), lastAt: at, lastOk: r.ok, lastMessage: r.message });
  return incoming;
}

/** The Firebase link's agreed copy (every record's hash) - big, and useless while Cloudflare runs. */
export const LINK_BASE_KEY = BASE;

/**
 * 🧹 His Dec 12 2026: «deviceLinkBase (354 KB) لا تُستعمل ما دام Cloudflare شغّالًا - احذفها». Only the Firebase round and
 * «ما في الطريق» (Firebase mode) read it; Cloudflare keeps its own (`starnet.cfBase`). Going back to Firebase rebuilds it
 * from Cloudflare's agreed copy (lib/cfSync.ts cfBackToFirebase). Returns true when something was removed.
 */
export function dropFirebaseBase(s: LinkStorage): boolean {
  if (s.getSetting(BASE) === null) return false;
  s.setSetting(BASE, null);
  parsedBase.raw = null;
  parsedBase.value = {};
  return true;
}

/** The record times' storage key (lib/cfSync.ts keeps the parsed copy in memory between rounds). */
export const LINK_STAMPS_KEY = STAMPS;
