/**
 * ☁️ The team sync on Cloudflare (his Dec 12 2026 decision: Workers + D1, free, instead of Firebase; the server is
 * packages/sync-cloud). The phone seals every record BEFORE it leaves (AES-256-GCM, lib/deviceSyncCrypto.ts); the
 * server sees an opaque id (a keyed hash of the store + record id), the time, the sender and the ciphertext. His rule:
 * the encryption key stays on the team's phones only (in the join code and, later, the encrypted backups) - never on
 * Cloudflare, never in GitHub.
 *
 * His order of the move:
 *  1. the team link is OFF on every phone until Cloudflare is ready;
 *  2. the FIRST upload comes from YAHYA 1 only (after YOUBE was merged into it): `cfSeed` - sent in chunks (resumable,
 *     every acknowledged chunk is remembered), then «sealed» with a count the server checks against its own;
 *  3. every other phone JOINS FRESH (`cfJoin`): it takes a clean copy from Cloudflare and replaces its old local data
 *     (an automatic copy of the old data is kept on the phone first), instead of merging it;
 *  4. from then on `runCfRound` (every few seconds while the app is open): what changed here goes up, what others
 *     changed comes down, with the same rules as the old link (a paid D wins, a pinned rate is guarded, and a version
 *     older than the one here is NOT applied - it is logged in «⚖️ تعارضات»).
 * Everything the phone decides is pure and tested (cfSync.test.ts runs the real Worker over sqlite).
 */

import { baselineOf, combineSingle, datedOps, diff, flattenAll, flattenKey, flattenSome, forgetChangeTimes, hashesOf, hashText, merge, nextBaseline, overlayDecided, preferPaidD, pruneFlatCache, stampOf, unflattenKey, type Baseline, type ChangeTimes, type FlatData, type FlatKey, type HeldDeletion, type Shape, type Stamps, type SyncOp } from "./deviceSync";
import { openText, sealText } from "./deviceSyncCrypto";
import { CF_CONFIG_KEY, clearCfRecovered, loadCfRecovered } from "./cfRecovery";
import { bytesToBase64 } from "./base64";
import { confirmedKeys, dropFirebaseBase, isLinkedKey, LINK_BASE_KEY, LINK_STAMPS_KEY, loadLinkConfig, noteHeld, recordCfRound, replaceStamps, saveLinkConfig, loadStamps, STORAGE_FULL_MESSAGE, type LinkStorage, type RoundResult } from "./deviceLink";
import { addRefusedChanges, guardPinnedOp, refusedChange } from "./currencyPin";
import { isQuotaError } from "./storageGuard";
import { lowNetOn, timedFetch } from "./lowNet";
import { savedToDisk } from "./bigStorage";
import { noteCfHints } from "./cfHints";
import { noteDayLimit } from "./repSyncPace";
import type { FetchFn } from "./firestoreRest";

// ---- limits (the same numbers as the Worker) ----

export const OPS_PER_PUSH = 100;
/** Characters of sealed data in one push: it must get through a slow line within one request's 60 seconds (the Worker refuses over 1.6 M). */
export const PUSH_CHARS = 300_000;
/** One sealed record bigger than this can't be stored (D1's row limit) - kept on this phone, said in the screen. */
export const MAX_SEALED_CHARS = 1_200_000;
/** One page of the team's changes, for the same reason - and a smaller one right after a page that did not get through (or with «📶 إنترنت ضعيف»). */
const PAGE = { chars: 300_000, limit: 500 };
const SMALL_PAGE = { chars: 80_000, limit: 120 };
/** A small page that came this fast: the line is good again. */
const FAST_PAGE_MS = 3_000;
/** The whole copy (joining, the self-check) is read on from the same place after a page that failed - until this many fail one after the other. */
const WHOLE_TRIES = 3;
/** Pages in one round; the rest comes with the next one, at once (`RoundResult.more`). */
export const PAGES_PER_ROUND = 8;
/** The daily counter is asked for at most this often by a round. */
export const USAGE_EVERY_MS = 15 * 60_000;
/** The counter warns from this share of a free limit. */
export const WARN_SHARE = 0.7;
export const CODE_PREFIX = "STARNET-CF-";

const CONFIG = CF_CONFIG_KEY;
const STATE = "starnet.cfState";
const BASE = "starnet.cfBase";
/** Cloudflare's agreed copy (the screens' «ما في الطريق» reads it while this link runs). */
export const CF_BASE_KEY = BASE;
/** A copy of this phone's data as it was before a clean join (phone-only: never in a backup, never synced). */
export const PRE_JOIN = "starnet.cfPreJoin";

// ---- config and state (phone-only) ----

export interface CfConfig {
  /** The Worker's address (https://….workers.dev). */
  url: string;
  /** What this phone sends as its secret: the owner's (YAHYA 1) or the team's (members). */
  secret: string;
  role: "owner" | "member";
  /** The team's encryption key (64 hex) - on the phones only. */
  key: string;
  /** Owner only: the team's secret, to build the join code. */
  memberSecret?: string;
  memberId: string;
  name: string;
  /** The server's epoch this phone joined (a reset starts a new one). */
  epoch: number;
  /** Owner: the first upload is sealed. Member: the clean copy was taken. Rounds run only when true. */
  ready: boolean;
  enabled: boolean;
}

export interface CfUsage {
  day: string;
  reads: number;
  writes: number;
  requests: number;
  readLimit: number;
  writeLimit: number;
}

export interface CfState {
  /** The last server number applied (own writes included). */
  cursor: number;
  lastAt?: string;
  lastOk?: boolean;
  lastMessage?: string;
  /** Rows read since the last push that carried the count to the server's daily counter. */
  readsPending: number;
  usage?: CfUsage;
  usageAt?: string;
  /** Records too big to store (kept here only): `store|record`. */
  tooBig?: string[];
  /** The server refused our version of these (it held a newer one): the next full round compares everything with the server. */
  rejected?: string[];
  /** 🔎 The last self-check against the server (lib/cfSync.ts `auditRecords`). */
  audit?: CfAudit;
}

/** 🔎 «مزامنة الآن» compares every record of this phone with the server's copy (his Dec 15 2026 report: an operation was
 * «✓ متزامن» here and never reached the others). */
export interface CfAudit {
  at: string;
  /** Records here / live records at the server. */
  local: number;
  server: number;
  /** Records the server lacked (or held older) that were sent now. */
  sent: number;
  /** Of those, the server refused (it holds a newer version) - not sent. */
  refused: number;
  /** Records the server holds newer than this phone's - applied here now. */
  pulled: number;
  /** Differ from the server and no way to tell which is newer: left as they are. */
  unresolved: number;
  /** Live at the server, absent here (left alone: it may be a deletion made here). */
  serverOnly: number;
  /** The stores that had a difference (the first ones). */
  stores: { k: string; local: number; server: number; sent: number; pulled: number }[];
}

function parse<T>(text: string | null, fallback: T): T {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadCfConfig(s: LinkStorage): CfConfig | null {
  const c = parse<Partial<CfConfig> | null>(s.getSetting(CONFIG), null);
  if (!c || typeof c.url !== "string" || typeof c.secret !== "string" || typeof c.key !== "string" || typeof c.memberId !== "string") return null;
  return { role: "member", name: "", epoch: 1, ready: false, enabled: false, ...c } as CfConfig;
}

export function saveCfConfig(s: LinkStorage, c: CfConfig | null): void {
  s.setSetting(CONFIG, c ? JSON.stringify(c) : null);
}

export function loadCfState(s: LinkStorage): CfState {
  return { cursor: 0, readsPending: 0, ...parse<Partial<CfState>>(s.getSetting(STATE), {}) };
}

function saveCfState(s: LinkStorage, st: CfState): void {
  s.setSetting(STATE, JSON.stringify(st));
}

/** Is the Cloudflare link the one running on this phone? */
export function cfOn(s: LinkStorage): boolean {
  const c = loadCfConfig(s);
  return !!c && c.enabled && c.ready;
}

// ---- the join code ----

function toB64Url(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(text: string): string {
  const b = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b + "=".repeat((4 - (b.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

const isHex = (v: unknown, n: number): v is string => typeof v === "string" && new RegExp(`^[0-9a-f]{${n}}$`).test(v);

/** The code a new phone types: the Worker's address, the team's secret and the encryption key. */
export function cfJoinCode(c: Pick<CfConfig, "url" | "key"> & { memberSecret: string }): string {
  return CODE_PREFIX + toB64Url(JSON.stringify({ u: c.url, s: c.memberSecret, k: c.key }));
}

export function readCfJoinCode(code: string): { ok: true; url: string; secret: string; key: string } | { ok: false; message: string } {
  const text = code.trim();
  if (!text.startsWith(CODE_PREFIX)) return { ok: false, message: "هذا ليس رمز ربط Cloudflare (يبدأ بـ STARNET-CF-)" };
  try {
    const j = JSON.parse(fromB64Url(text.slice(CODE_PREFIX.length))) as { u?: unknown; s?: unknown; k?: unknown };
    if (typeof j.u !== "string" || !/^https:\/\/[a-z0-9.-]+$/i.test(j.u)) return { ok: false, message: "عنوان الخادم في الرمز غير صالح" };
    if (!isHex(j.s, 64) || !isHex(j.k, 64)) return { ok: false, message: "الرمز ناقص أو تالف - انسخه كاملًا" };
    return { ok: true, url: j.u, secret: j.s, key: j.k };
  } catch {
    return { ok: false, message: "الرمز ناقص أو تالف - انسخه كاملًا" };
  }
}

/** A Worker address as typed (with or without https://, with a trailing slash...) → https://host. */
export function cleanWorkerUrl(input: string): string | null {
  let t = input.trim().replace(/\/+$/, "");
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) t = `https://${t}`;
  t = t.replace(/^http:\/\//i, "https://");
  return /^https:\/\/[a-z0-9.-]+$/i.test(t) ? t : null;
}

const randomHex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---- sealing ----

function hexBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const hmacKeys = new Map<string, Promise<CryptoKey>>();

/** A record's id on the server: a keyed hash of its store and record id (the server can't read or guess them). */
export async function recordIdOf(k: string, r: string, keyHex: string): Promise<string> {
  let key = hmacKeys.get(keyHex);
  if (!key) {
    key = crypto.subtle.importKey("raw", hexBytes(keyHex) as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    hmacKeys.set(keyHex, key);
  }
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await key, new TextEncoder().encode(`starnet-cf-id\u001f${k}\u001f${r}`)));
  return Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SealedOp {
  id: string;
  at: string;
  d: boolean;
  iv: string;
  data: string;
}

/** One change → what the server stores (the store, shape, record id, JSON and the sender's name are inside the seal). */
export async function sealOp(op: SyncOp, keyHex: string, senderName: string): Promise<SealedOp> {
  const sealed = await sealText(JSON.stringify({ k: op.k, s: op.s, r: op.r, v: op.v, n: senderName }), keyHex);
  return { id: await recordIdOf(op.k, op.r, keyHex), at: op.at, d: op.v === null, iv: sealed.iv, data: sealed.data };
}

export interface ServerRow {
  id: string;
  seq: number;
  at: string;
  by: string;
  d: boolean;
  iv: string;
  data: string;
}

export type OpenOp = SyncOp & { by: string; name: string; seq: number };

/** A server row → the change. Throws on a wrong key or tampered data. */
export async function openRow(row: ServerRow, keyHex: string): Promise<OpenOp> {
  const j = JSON.parse(await openText({ iv: row.iv, data: row.data }, keyHex)) as { k: string; s: Shape; r: string; v: string | null; n?: string };
  return { k: j.k, s: j.s, r: j.r, v: row.d ? null : j.v, at: row.at, by: row.by, name: j.n || "عضو", seq: row.seq };
}

/** Sealed changes cut into pushes (≤ OPS_PER_PUSH changes, ≤ PUSH_CHARS characters); a too-big one is set aside. */
export function chunkSealed(ops: SealedOp[], maxOps = OPS_PER_PUSH, maxChars = PUSH_CHARS): { chunks: SealedOp[][]; tooBig: SealedOp[] } {
  const chunks: SealedOp[][] = [];
  const tooBig: SealedOp[] = [];
  let cur: SealedOp[] = [];
  let chars = 0;
  for (const op of ops) {
    const size = op.data.length + 200;
    if (op.data.length > MAX_SEALED_CHARS) {
      tooBig.push(op);
      continue;
    }
    if (cur.length >= maxOps || (cur.length > 0 && chars + size > maxChars)) {
      chunks.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(op);
    chars += size;
  }
  if (cur.length) chunks.push(cur);
  return { chunks, tooBig };
}

// ---- the server ----

export type CfResult<T> = { ok: true; value: T } | { ok: false; message: string; code: string; status: number; data?: Record<string, unknown> };

export const DAY_LIMIT_MESSAGE = "⛔ انتهى حدّ الخادم المجاني لهذا اليوم - تكمل المزامنة وحدها بعد منتصف الليل (توقيت UTC)";

const WORDS: Record<string, string> = {
  unauthorized: "رمز الفريق مرفوض - انسخ رمز الربط من هاتف YAHYA 1 من جديد",
  not_open: "الرفع الأول لم يكتمل بعد - انتظر حتى يختمه هاتف YAHYA 1",
  no_space: "فريق Cloudflare لم يُنشأ بعد",
  too_big: "الطلب أكبر من المسموح",
  server_error: "تعذّر على الخادم الرد - يعاد وحده",
  // the reps' link (second version)
  revoked: "أُلغي هذا الربط من المسؤول",
  other_phone: "رُبط هاتف آخر باسم هذا المندوب",
  behind: "هذا الهاتف ينتظر آخر تغييرات الفريق",
  no_lease: "هاتف آخر من الفريق يعمل عليها الآن",
  no_token: "لا ربط فعّال لهذا المندوب",
  no_pair: "الرمز غير موجود أو أُرسل بعده رمز أحدث - اطلب رمزًا جديدًا",
  pair_expired: "انتهت صلاحية الرمز - اطلب رمزًا جديدًا",
  pair_taken: "استُعمل هذا الرمز على هاتف آخر - اطلب رمزًا جديدًا",
  day_limit: "بلغ هذا الهاتف حدّه اليومي - يكمل غدًا وحده",
  limit: DAY_LIMIT_MESSAGE,
};

/** One call to the Worker. Never throws: a network problem is a result with code "network". */
export async function cfCall<T = Record<string, unknown>>(
  cfg: Pick<CfConfig, "url" | "secret">,
  method: "GET" | "POST",
  path: string,
  fetchFn: FetchFn,
  opts: { body?: unknown; query?: Record<string, string | number> } = {},
): Promise<CfResult<T>> {
  const qs = opts.query ? "?" + new URLSearchParams(Object.entries(opts.query).map(([k, v]) => [k, String(v)])).toString() : "";
  let status = 0;
  let json: Record<string, unknown> = {};
  try {
    const res = await fetchFn(`${cfg.url}${path}${qs}`, {
      method,
      headers: { Authorization: `Bearer ${cfg.secret}`, ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    });
    status = res.status;
    json = (await res.json()) as Record<string, unknown>;
  } catch (err) {
    // a line that is slow or was cut is not a missing one: he reads which of them it was
    const name = (err as { name?: string } | null)?.name;
    // Cloudflare answers itself, with a page and not the Worker's words: the free plan's requests of this day are used up
    if (status === 429) {
      noteDayLimit();
      return { ok: false, code: "limit", status, message: DAY_LIMIT_MESSAGE };
    }
    const why = name === "TimeoutError" || name === "AbortError" ? "الإنترنت بطيء - لم يكتمل الردّ في وقته" : !status ? "لا اتصال بخادم Cloudflare" : name === "SyntaxError" ? "ردّ الخادم بشيء غير مفهوم" : "انقطع الاتصال قبل أن يكتمل الردّ";
    return { ok: false, code: "network", status, message: why };
  }
  if (status === 200 && json.ok !== false) return { ok: true, value: json as T };
  const code = String(json.code ?? "error");
  if (code === "limit") noteDayLimit();
  return { ok: false, code, status, message: WORDS[code] ?? String(json.message ?? `رفض الخادم (${status})`), data: json };
}

interface Pulled {
  ops: OpenOp[];
  /** Highest server number read (the cursor). */
  cursor: number;
  rows: number;
  more: boolean;
  epoch: number;
}

let slowLine = false;

/**
 * Pages of changes after `after`, opened. A wrong key stops everything (nothing is applied half-way). A page that does not get through: what came
 * before it is kept and the rest comes with the next round (`more`) - or, when the whole copy is wanted, it is asked for again in small pages.
 */
async function pull(cfg: CfConfig, after: number, fetchFn: FetchFn, opts: { maxPages?: number; whole?: boolean } = {}): Promise<CfResult<Pulled>> {
  const ops: OpenOp[] = [];
  let cursor = after;
  let rows = 0;
  let epoch = cfg.epoch;
  let failed = 0;
  for (let page = 0; page < (opts.maxPages ?? PAGES_PER_ROUND); page++) {
    const started = performance.now();
    const got = await cfCall<{ rows: ServerRow[]; maxSeq: number; more: boolean; epoch: number }>(cfg, "GET", "/v1/pull", fetchFn, { query: { after: cursor, ...(slowLine || lowNetOn() ? SMALL_PAGE : PAGE) } });
    if (!got.ok) {
      if (got.code !== "network") return got;
      slowLine = true;
      if (opts.whole && ++failed < WHOLE_TRIES) continue;
      return opts.whole || page === 0 ? got : { ok: true, value: { ops, cursor, rows, more: true, epoch } };
    }
    failed = 0;
    if (performance.now() - started < FAST_PAGE_MS) slowLine = false;
    // 🔔 what else is new for this phone's other jobs (lib/cfHints.ts)
    noteCfHints((got.value as { x?: unknown }).x);
    epoch = got.value.epoch;
    if (epoch !== cfg.epoch) return { ok: true, value: { ops: [], cursor: after, rows, more: false, epoch } };
    for (const row of got.value.rows) {
      try {
        ops.push(await openRow(row, cfg.key));
      } catch {
        return { ok: false, code: "wrong_key", status: 200, message: "تعذّر فك تشفير بيانات الفريق - مفتاح التشفير في هذا الهاتف غير مفتاح الفريق (انضم برمز جديد)" };
      }
    }
    rows += got.value.rows.length;
    cursor = got.value.maxSeq;
    if (!got.value.more) return { ok: true, value: { ops, cursor, rows, more: false, epoch } };
  }
  return { ok: true, value: { ops, cursor, rows, more: true, epoch } };
}

// ---- 🆕 create the team on Cloudflare (YAHYA 1 only) ----

export async function cfCreate(s: LinkStorage, rawUrl: string, name: string, fetchFn: FetchFn = timedFetch): Promise<{ ok: true; code: string } | { ok: false; message: string }> {
  const url = cleanWorkerUrl(rawUrl);
  if (!url) return { ok: false, message: "عنوان الخادم غير صحيح (مثل https://starnet-sync.اسمك.workers.dev)" };
  const ownerSecret = randomHex(32);
  const memberSecret = randomHex(32);
  const made = await cfCall(
    { url, secret: "" },
    "POST",
    "/v1/space",
    fetchFn,
    { body: { ownerHash: await sha256Hex(ownerSecret), memberHash: await sha256Hex(memberSecret) } },
  );
  if (!made.ok) return { ok: false, message: made.code === "exists" ? "فريق Cloudflare موجود من قبل على هذا الخادم - لا يُنشأ مرة ثانية. إن أردت البدء من جديد استعمل «♻️ ابدأ من جديد» من الهاتف الذي أنشأه." : made.message };
  const cfg: CfConfig = { url, secret: ownerSecret, memberSecret, role: "owner", key: randomHex(32), memberId: "m" + randomHex(6), name: name.trim() || "YAHYA 1", epoch: 1, ready: false, enabled: false };
  saveCfConfig(s, cfg);
  saveCfState(s, { cursor: 0, readsPending: 0 });
  s.setSetting(BASE, null);
  s.setSetting(CF_CHANGE_TIMES_KEY, null);
  s.setSetting(CF_SINGLE_BASE_KEY, null);
  return { ok: true, code: cfJoinCode({ url, key: cfg.key, memberSecret }) };
}

/** The code to give another phone (owner only; the owner's own secret never leaves this phone). */
export function cfShareCode(s: LinkStorage): string | null {
  const c = loadCfConfig(s);
  if (!c || c.role !== "owner" || !c.memberSecret) return null;
  return cfJoinCode({ url: c.url, key: c.key, memberSecret: c.memberSecret });
}

// ---- 🌱 the first upload (YAHYA 1 only) ----

export interface SeedResult {
  ok: boolean;
  message: string;
  sent: number;
  /** Records of this phone / counted by the server (the comparison). */
  local?: number;
  server?: number;
  done?: boolean;
}

/**
 * Sends every record of this phone, chunk after chunk (each acknowledged chunk is remembered, so a stop - the daily
 * limit, no network, the app closed - resumes where it was), then seals the upload with the number of records sent; the
 * server counts its own: equal → open to the team, different → nothing opens and both numbers are said.
 */
export async function cfSeed(s: LinkStorage, fetchFn: FetchFn = timedFetch, now: Date = new Date(), onProgress?: (done: number, total: number) => void): Promise<SeedResult> {
  const cfg = loadCfConfig(s);
  if (!cfg || cfg.role !== "owner") return { ok: false, message: "الرفع الأول من هاتف YAHYA 1 فقط (الذي أنشأ الفريق)", sent: 0 };
  if (cfg.ready) return { ok: false, message: "الرفع الأول تم وخُتم من قبل", sent: 0 };
  const at = now.toISOString();
  const baseline = parse<Baseline>(s.getSetting(BASE), {});
  const flat = flattenAll(s.readAll(), baseline);
  const { ops } = diff(baseline, flat, at, new Set());
  const total = Object.values(flat).reduce((n, f) => n + Object.keys(f.records).length, 0);
  let sent = 0;
  const sealed: { op: SyncOp; wire: SealedOp }[] = [];
  for (const op of ops) sealed.push({ op, wire: await sealOp(op, cfg.key, cfg.name) });
  const { chunks, tooBig } = chunkSealed(sealed.map((x) => x.wire));
  const byId = new Map(sealed.map((x) => [x.wire.id, x.op]));
  const base: Baseline = { ...baseline };
  const copied = new Set<string>();
  const state = loadCfState(s);
  // what is about to be noted as «the server has it» is on this phone's disk
  if (!(await savedToDisk())) return { ok: false, message: STORAGE_FULL_MESSAGE, sent: 0 };
  for (const chunk of chunks) {
    const r = await cfCall<{ applied: boolean[] }>(cfg, "POST", "/v1/push", fetchFn, { body: { ops: chunk, by: cfg.memberId, reads: 0 } });
    if (!r.ok) {
      s.setSetting(BASE, JSON.stringify(base));
      return { ok: false, message: `${r.message} - ما رُفع محفوظ، اضغط «⬆️ ارفع» ثانية لإكمال الباقي`, sent, local: total, done: false };
    }
    for (const w of chunk) {
      const op = byId.get(w.id)!;
      if (!copied.has(op.k)) {
        copied.add(op.k);
        base[op.k] = { shape: op.s, hashes: { ...(base[op.k]?.hashes ?? {}) } };
      }
      const entry = base[op.k]!;
      if (op.v === null) delete entry.hashes[op.r];
      else entry.hashes[op.r] = hashesOf(flat[op.k]!)[op.r]!;
    }
    sent += chunk.length;
    s.setSetting(BASE, JSON.stringify(base));
    onProgress?.(sent, ops.length);
  }
  if (tooBig.length > 0) {
    saveCfState(s, { ...state, tooBig: tooBig.map((w) => byId.get(w.id)).filter((o): o is SyncOp => !!o).map((o) => `${o.k}|${o.r}`) });
    return { ok: false, message: `⚠️ ${tooBig.length} سجل أكبر من أن يُخزَّن (يبقى في هذا الهاتف فقط) - لم يُختم الرفع. أرسل لي الأمر.`, sent, local: total, done: false };
  }
  // the comparison: every record this phone holds must now be on the server
  const sealedNow = await cfCall<{ epoch: number; count: number }>(cfg, "POST", "/v1/seal", fetchFn, { body: { count: total } });
  if (!sealedNow.ok) {
    if (sealedNow.code === "count_differs") {
      const d = sealedNow.data ?? {};
      return { ok: false, message: `⚠️ العدد لا يطابق: في هذا الهاتف ${total} سجل وعند الخادم ${String(d.server)}. لم يُفتح الفريق - لا تنضم هواتف قبل التطابق.`, sent, local: total, server: Number(d.server), done: false };
    }
    return { ok: false, message: sealedNow.message, sent, local: total, done: false };
  }
  const info = await cfCall<{ maxSeq: number }>(cfg, "GET", "/v1/info", fetchFn);
  saveCfConfig(s, { ...cfg, ready: true, enabled: true, epoch: sealedNow.value.epoch });
  saveCfState(s, { cursor: info.ok ? info.value.maxSeq : 0, readsPending: 0, lastAt: at, lastOk: true, lastMessage: "☁️ تم الرفع الأول وتطابق العدد" });
  // the link of the old way stays off while this one runs (his order: only one at a time)
  const old = loadLinkConfig(s);
  if (old?.enabled) saveLinkConfig(s, { ...old, enabled: false });
  dropFirebaseBase(s);
  return { ok: true, message: `✅ رُفع ${total} سجل وعدّها الخادم ${sealedNow.value.count} - تطابق. الفريق مفتوح لبقية الهواتف.`, sent, local: total, server: sealedNow.value.count, done: true };
}

// ---- 📥 a clean join (every phone but YAHYA 1) ----

export interface JoinResult {
  ok: boolean;
  message: string;
  records?: number;
}

/**
 * Takes the team's copy from Cloudflare and REPLACES this phone's business data with it (his order: a clean start, not a
 * merge of the old local data). Safe in this order: read everything → decrypt → compare the count with the server's →
 * keep a copy of the old data on the phone → only then write. Any failure before the write leaves the phone as it was.
 */
export async function cfJoin(s: LinkStorage, code: string, name: string, fetchFn: FetchFn = timedFetch, now: Date = new Date()): Promise<JoinResult> {
  const parsed = readCfJoinCode(code);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const cfg: CfConfig = { url: parsed.url, secret: parsed.secret, role: "member", key: parsed.key, memberId: "m" + randomHex(6), name: name.trim() || "عضو", epoch: 1, ready: false, enabled: false };
  const info = await cfCall<{ state: string; epoch: number; maxSeq: number; live: number }>(cfg, "GET", "/v1/info", fetchFn, { query: { count: 1 } });
  if (!info.ok) return { ok: false, message: info.message };
  if (info.value.state !== "open") return { ok: false, message: "الفريق غير مفتوح بعد - هاتف YAHYA 1 لم يختم الرفع الأول" };
  const epoch = info.value.epoch;
  const joined: CfConfig = { ...cfg, epoch };
  const got = await pull(joined, 0, fetchFn, { whole: true, maxPages: 2_000 });
  if (!got.ok) return { ok: false, message: got.message };
  if (got.value.more) return { ok: false, message: "البيانات أكبر من أن تُنزَّل دفعة واحدة - أعد المحاولة" };
  // newest version of each record wins (the server keeps one row per record, in order); a deletion removes it
  const stores: Record<string, { shape: Shape; records: Record<string, string>; order: string[] }> = {};
  const stamps: Stamps = {};
  let live = 0;
  for (const op of got.value.ops) {
    const st = (stores[op.k] ??= { shape: op.s, records: {}, order: [] });
    if (op.v === null) {
      delete st.records[op.r];
    } else {
      if (!(op.r in st.records)) st.order.push(op.r);
      st.records[op.r] = op.v;
    }
    (stamps[op.k] ??= {})[op.r] = stampOf(op.at);
  }
  for (const st of Object.values(stores)) live += Object.keys(st.records).length;
  if (live !== info.value.live) return { ok: false, message: `⚠️ العدد لا يطابق: نزل ${live} سجل والخادم يقول ${info.value.live}. لم يُغيَّر شيء في هذا الهاتف - أعد المحاولة.` };
  // the old data is kept first (a failed write here leaves the phone untouched)
  const before = s.readAll();
  if (Object.keys(before).length > 0) s.setSetting(PRE_JOIN, JSON.stringify({ at: now.toISOString(), data: before }));
  for (const k of Object.keys(before)) if (!(k in stores) || Object.keys(stores[k]!.records).length === 0) s.write(k, null);
  for (const [k, st] of Object.entries(stores)) {
    if (Object.keys(st.records).length === 0) continue;
    s.write(k, unflattenKey({ shape: st.shape, records: st.records, order: st.order }));
  }
  // 💾 the team's data first, then the note that this phone has it: a phone killed in between would take what it lost for deleted here
  if (!(await savedToDisk())) return { ok: false, message: `${STORAGE_FULL_MESSAGE} - لم ينضم هذا الهاتف` };
  const flat = flattenAll(s.readAll(), {});
  const joinedBase = baselineOf(flat);
  s.setSetting(BASE, JSON.stringify(joinedBase));
  const singles: Record<string, string> = {};
  rememberSingles(singles, flat, joinedBase);
  saveSingleBases(s, singles);
  replaceStamps(s, stamps);
  saveCfConfig(s, { ...joined, ready: true, enabled: true });
  saveCfState(s, { cursor: got.value.cursor, readsPending: 0, lastAt: now.toISOString(), lastOk: true, lastMessage: `☁️ انضم بنسخة نظيفة (${live} سجل)` });
  const old = loadLinkConfig(s);
  if (old?.enabled) saveLinkConfig(s, { ...old, enabled: false });
  dropFirebaseBase(s);
  return { ok: true, message: `✅ انضم هذا الهاتف: أُخذت نسخة نظيفة من Cloudflare (${live} سجل) وتطابق العدد. نسخة بياناته القديمة محفوظة في الهاتف.`, records: live };
}

/** ↩️ Back to the old Firebase link: this one stops (its settings stay), the old link is switched on if it exists. */
export function cfBackToFirebase(s: LinkStorage): { ok: boolean; message: string } {
  const c = loadCfConfig(s);
  if (c) saveCfConfig(s, { ...c, enabled: false });
  const old = loadLinkConfig(s);
  if (!old) return { ok: true, message: "أُوقف ربط Cloudflare. لا يوجد ربط Firebase قديم على هذا الهاتف - اربطه من «🔗 ربط الأجهزة»." };
  // the Firebase copy of «ما اتُّفق عليه» was removed while Cloudflare ran: it is rebuilt from Cloudflare's agreed copy (the
  // same record hashes), else from what is here now - so going back sends only what changes AFTER this moment
  if (s.getSetting(LINK_BASE_KEY) === null) s.setSetting(LINK_BASE_KEY, s.getSetting(BASE) ?? JSON.stringify(baselineOf(flattenAll(s.readAll()))));
  saveLinkConfig(s, { ...old, enabled: true });
  return { ok: true, message: "رجع الربط القديم (Firebase) وأُوقف ربط Cloudflare. بياناتك لم تُحذف." };
}

/** ▶️ Switch the Cloudflare link on again (and the old one off). */
export function cfResume(s: LinkStorage): { ok: boolean; message: string } {
  const c = loadCfConfig(s);
  if (!c || !c.ready) return { ok: false, message: "هذا الهاتف لم ينضم إلى Cloudflare بعد" };
  saveCfConfig(s, { ...c, enabled: true });
  const old = loadLinkConfig(s);
  if (old?.enabled) saveLinkConfig(s, { ...old, enabled: false });
  dropFirebaseBase(s);
  return { ok: true, message: "ربط Cloudflare شغّال، والربط القديم متوقف." };
}

/** ♻️ Owner only: empties Cloudflare (typed confirmation in the screen) and starts the first upload again. */
export async function cfReset(s: LinkStorage, fetchFn: FetchFn = timedFetch): Promise<{ ok: boolean; message: string }> {
  const cfg = loadCfConfig(s);
  if (!cfg || cfg.role !== "owner") return { ok: false, message: "من هاتف YAHYA 1 فقط" };
  const r = await cfCall<{ epoch: number }>(cfg, "POST", "/v1/reset", fetchFn, { body: { confirm: "WIPE" } });
  if (!r.ok) return { ok: false, message: r.message };
  saveCfConfig(s, { ...cfg, ready: false, enabled: false, epoch: r.value.epoch });
  saveCfState(s, { cursor: 0, readsPending: 0 });
  s.setSetting(BASE, null);
  s.setSetting(CF_CHANGE_TIMES_KEY, null);
  s.setSetting(CF_SINGLE_BASE_KEY, null);
  return { ok: true, message: "أُفرغ Cloudflare. ارفع من جديد، وكل الهواتف الأخرى تنضم من جديد." };
}

// ---- 📊 the daily counter ----

export async function cfUsage(s: LinkStorage, fetchFn: FetchFn = timedFetch): Promise<CfResult<CfUsage>> {
  const cfg = loadCfConfig(s);
  if (!cfg) return { ok: false, code: "none", status: 0, message: "لا ربط Cloudflare على هذا الهاتف" };
  const r = await cfCall<CfUsage & { ok: true }>(cfg, "GET", "/v1/usage", fetchFn);
  if (!r.ok) return r;
  const usage: CfUsage = { day: r.value.day, reads: r.value.reads, writes: r.value.writes, requests: r.value.requests, readLimit: r.value.readLimit, writeLimit: r.value.writeLimit };
  saveCfState(s, { ...loadCfState(s), usage, usageAt: new Date().toISOString() });
  return { ok: true, value: usage };
}

/** The share of a free daily limit used (the larger of reads / writes) and a line in his words. */
export function usageLine(u: CfUsage): { share: number; text: string; level: "ok" | "warn" | "full" } {
  const rs = u.reads / u.readLimit;
  const ws = u.writes / u.writeLimit;
  const share = Math.max(rs, ws);
  const pct = (x: number) => `${Math.min(100, Math.round(x * 1000) / 10)}%`;
  const text = `الكتابة ${u.writes.toLocaleString("en")} من ${u.writeLimit.toLocaleString("en")} (${pct(ws)}) · القراءة ${u.reads.toLocaleString("en")} من ${u.readLimit.toLocaleString("en")} (${pct(rs)}) · طلبات ${u.requests.toLocaleString("en")}`;
  return { share, text, level: share >= 1 ? "full" : share >= WARN_SHARE ? "warn" : "ok" };
}

// ---- 🔄 one round ----

const ROUND_FAIL = (message: string): RoundResult => ({ ok: false, message, sent: 0, applied: 0, changedKeys: [], conflicts: 0, held: [], incoming: [] });

/** What a round may be asked (all optional - nothing given = the whole thing, as the tests and «🔄 مزامنة الآن» do). */
export interface CfRoundOptions {
  /** He is busy: only what changed here goes up. */
  sendOnly?: boolean;
  /**
   * ⚡ The stores written here since the last round (lib/linkDirty.ts): only these are read, cut into records and
   * compared. Absent = every store (a full scan). Empty + nothing new from the server = the round never touches the data.
   */
  keys?: string[];
  /** The round wrote this store itself (it is agreed, not a local change) - the runner stops counting it as written. */
  onWrote?: (key: string) => void;
  /** 🔎 «مزامنة الآن»: read the server's whole copy and compare it with this phone's, record by record (needs a full scan). */
  audit?: boolean;
  /** The background page only: the app came to the screen - it goes on from here (asked once the server answered, before anything is written). */
  stop?: () => boolean;
}

/** The self-check is asked again after this long (a quiet daily safety net on top of «مزامنة الآن»). */
export const AUDIT_EVERY_MS = 24 * 60 * 60_000;
/** A second «مزامنة الآن» within this time does not read the whole server copy again. */
export const AUDIT_MIN_GAP_MS = 30_000;
const AUDIT_PAGES = 500;

/** Should this round also compare everything with the server? «مزامنة الآن» always (not twice within half a minute), and once a day by itself. */
export function auditWanted(s: LinkStorage, force: boolean, nowMs: number = Date.now()): boolean {
  const last = loadCfState(s).audit?.at;
  const age = last ? nowMs - Date.parse(last) : Infinity;
  return force ? age >= AUDIT_MIN_GAP_MS : age >= AUDIT_EVERY_MS;
}

/** The server's whole copy (one row per record), opened. */
async function pullAll(cfg: CfConfig, fetchFn: FetchFn): Promise<CfResult<{ ops: OpenOp[]; rows: number }>> {
  const got = await pull(cfg, 0, fetchFn, { whole: true, maxPages: AUDIT_PAGES });
  if (!got.ok) return got;
  if (got.value.more || got.value.epoch !== cfg.epoch) return { ok: false, code: "too_many", status: 200, message: "نسخة الخادم أكبر من أن تُقارَن دفعة واحدة" };
  return { ok: true, value: { ops: got.value.ops, rows: got.value.rows } };
}

const recKey = (k: string, r: string) => `${k}\u0000${r}`;

/**
 * 🔎 Compares this phone's records with the server's copy (his Dec 15 2026): a record the server lacks (or holds a different
 * version of) is sent even when the agreed copy says «متفق». Which side is newer is decided by what the phone KNOWS, never
 * by guessing: the server refused our version earlier (`rejected`) → the server's wins; the record's time here (`stamps`)
 * is older than the server's row → the server's is applied; not older → ours is sent; no time known and different → left
 * alone and counted. A record only the server has: the agreed copy knows it → it was deleted here, and that is on its way; it does not → this
 * phone never had it (a phone that was killed right after it read it, before the Dec 24 2026 fix) → it comes in, unless something newer
 * happened to it here. Pure.
 */
export function auditRecords(
  flat: FlatData,
  serverOps: OpenOp[],
  inFlight: ReadonlySet<string>,
  stamps: Stamps,
  rejected: ReadonlySet<string>,
  at: string,
  agreed: Baseline,
): { send: SyncOp[]; pull: OpenOp[]; report: CfAudit } {
  const server = new Map<string, OpenOp>();
  for (const op of serverOps) server.set(recKey(op.k, op.r), op);
  const send: SyncOp[] = [];
  const pulled: OpenOp[] = [];
  const perStore = new Map<string, { local: number; server: number; sent: number; pulled: number }>();
  const store = (k: string) => perStore.get(k) ?? perStore.set(k, { local: 0, server: 0, sent: 0, pulled: 0 }).get(k)!;
  let local = 0;
  let live = 0;
  let unresolved = 0;
  let serverOnly = 0;
  for (const op of serverOps) if (server.get(recKey(op.k, op.r)) === op && op.v !== null) {
    live += 1;
    store(op.k).server += 1;
  }
  for (const [k, f] of Object.entries(flat)) {
    for (const [r, v] of Object.entries(f.records)) {
      local += 1;
      store(k).local += 1;
      const id = recKey(k, r);
      if (inFlight.has(id)) continue;
      const row = server.get(id);
      if (row && row.v === v) continue;
      const stamp = stamps[k]?.[r];
      const rowAt = row ? stampOf(row.at) : undefined;
      let side: "send" | "pull" | "unknown";
      if (rejected.has(`${k}|${r}`) && row && row.v !== null) side = "pull";
      else if (!row) side = "send";
      else if (stamp === undefined) side = "unknown";
      else side = rowAt! > stamp ? "pull" : "send";
      if (side === "send") {
        send.push({ k, s: f.shape, r, v, at });
        store(k).sent += 1;
      } else if (side === "pull" && row) {
        pulled.push(row);
        store(k).pulled += 1;
      } else unresolved += 1;
    }
  }
  for (const [id, row] of server) {
    if (row.v === null || inFlight.has(id) || flat[row.k]?.records[row.r] !== undefined) continue;
    if (agreed[row.k]?.hashes[row.r] === undefined && stampOf(row.at) >= (stamps[row.k]?.[row.r] ?? 0)) {
      pulled.push(row);
      store(row.k).pulled += 1;
    } else serverOnly += 1;
  }
  const stores = [...perStore.entries()]
    .filter(([, c]) => c.sent > 0 || c.pulled > 0 || c.local !== c.server)
    .map(([k, c]) => ({ k, ...c }))
    .slice(0, 12);
  return { send, pull: pulled, report: { at, local, server: live, sent: send.length, refused: 0, pulled: pulled.length, unresolved, serverOnly, stores } };
}

/** The round's message after a self-check (his words: «⚠️ X سجل كان ناقصًا وأُرسل الآن»). */
export function auditLine(a: CfAudit): string {
  const parts: string[] = [];
  if (a.sent > 0) parts.push(`⚠️ ${a.sent} سجل كان ناقصًا عند الخادم وأُرسل الآن`);
  if (a.pulled > 0) parts.push(`⬇️ ${a.pulled} سجل كان أقدم من الخادم وحُدّث هنا`);
  if (a.refused > 0) parts.push(`⛔ ${a.refused} رفضه الخادم (عنده أحدث)`);
  if (a.unresolved > 0) parts.push(`❔ ${a.unresolved} سجل يختلف ولا يُعرف أيهما الأحدث (لم يُغيَّر)`);
  if (parts.length === 0) return `✓ تطابق: ${a.local.toLocaleString("en")} سجل هنا و${a.server.toLocaleString("en")} عند الخادم`;
  return parts.join(" · ");
}

/** One round of the Cloudflare link. Never throws. */
export async function runCfRound(s: LinkStorage, fetchFn: FetchFn = timedFetch, now: Date = new Date(), opts: CfRoundOptions = {}): Promise<RoundResult & { audit?: CfAudit }> {
  try {
    return await cfRound(s, fetchFn, now, opts);
  } catch (err) {
    const full = isQuotaError(err);
    const message = full ? STORAGE_FULL_MESSAGE : "تعذّرت المزامنة هذه المرة - تُعاد وحدها";
    try {
      saveCfState(s, { ...loadCfState(s), lastAt: now.toISOString(), lastOk: false, lastMessage: message });
    } catch {
      // not even the state could be written
    }
    return { ...ROUND_FAIL(message), storageFull: full };
  }
}

// ⚡ The parsed baseline and record times stay in memory between rounds (re-parsed only when their text changed): a round
// used to parse ~350 KB of JSON every 8 seconds just to find out nothing happened.
const parsedBase: { raw: string | null; value: Baseline } = { raw: null, value: {} };
const parsedStamps: { raw: string | null; value: Stamps } = { raw: null, value: {} };

function cachedBaseline(s: LinkStorage): Baseline {
  const raw = s.getSetting(BASE);
  if (raw === null) return {};
  if (parsedBase.raw !== raw) {
    parsedBase.raw = raw;
    parsedBase.value = parse<Baseline>(raw, {});
  }
  return parsedBase.value;
}

function cachedStamps(s: LinkStorage): Stamps {
  const raw = s.getSetting(LINK_STAMPS_KEY);
  if (raw === null) return loadStamps(s);
  if (parsedStamps.raw !== raw) {
    parsedStamps.raw = raw;
    parsedStamps.value = parse<Stamps>(raw, {});
  }
  return parsedStamps.value;
}

function saveBaseline(s: LinkStorage, base: Baseline): void {
  const raw = JSON.stringify(base);
  s.setSetting(BASE, raw);
  parsedBase.raw = raw;
  parsedBase.value = base;
}

/** The records of these stores the team does not have yet as they stand here (compared with the agreed copy): «store|record». */
export function unsentRecords(s: LinkStorage, keys: readonly string[]): Set<string> {
  const baseline = cachedBaseline(s);
  const snapshot: Record<string, string> = {};
  for (const k of keys) {
    const v = s.read(k);
    if (v !== null) snapshot[k] = v;
  }
  const scoped = Object.fromEntries(keys.filter((k) => baseline[k]).map((k) => [k, baseline[k]!]));
  return new Set(diff(scoped, flattenSome(snapshot, baseline), new Date().toISOString(), confirmedKeys(s)).ops.map((o) => `${o.k}|${o.r}`));
}

/** Which of these records («store|record») this phone holds now. */
export function recordsHere(s: LinkStorage, names: Iterable<string>): Set<string> {
  const byStore = new Map<string, string[]>();
  for (const n of names) {
    const k = n.slice(0, n.indexOf("|"));
    byStore.set(k, [...(byStore.get(k) ?? []), n]);
  }
  const baseline = cachedBaseline(s);
  const out = new Set<string>();
  for (const [k, list] of byStore) {
    const raw = s.read(k);
    if (raw === null) continue;
    const { records } = flattenSome({ [k]: raw }, baseline)[k]!;
    for (const n of list) if (n.slice(k.length + 1) in records) out.add(n);
  }
  return out;
}

/** 🛑 So many records of this store vanished here at once that the link waits for his word before the team is told (deviceSync.ts `diff`). */
export function vanishedHere(s: LinkStorage, k: string): HeldDeletion | null {
  const baseline = cachedBaseline(s);
  if (!baseline[k]) return null;
  const raw = s.read(k);
  return diff({ [k]: baseline[k]! }, flattenSome(raw === null ? {} : { [k]: raw }, baseline), "", confirmedKeys(s)).held[0] ?? null;
}

/**
 * ↩️ «لا، أعدها»: he did not delete what vanished here. The team still has it (nothing of a held deletion was ever sent): those records are read from
 * the server's copy and put back in their store - and only once they are here does the link stop asking, so nothing leaves the team or the reps'
 * phones in between.
 */
export async function bringBackHeld(s: LinkStorage, k: string, fetchFn: FetchFn = timedFetch): Promise<{ ok: boolean; n: number; message: string }> {
  const fail = (message: string) => ({ ok: false, n: 0, message });
  const cfg = loadCfConfig(s);
  if (!cfg?.enabled || !cfg.ready) return fail("ربط Cloudflare غير مفعّل على هذا الهاتف");
  const all = await pullAll(cfg, fetchFn);
  if (!all.ok) return fail(all.message);
  // (read after the network, in one go with the write: whatever a round or a screen wrote meanwhile stays)
  const baseline = cachedBaseline(s);
  const agreed = baseline[k];
  if (!agreed) return fail("لا شيء محفوظ عن هذه القائمة على هذا الهاتف");
  const raw = s.read(k);
  const flat = raw === null ? undefined : flattenSome({ [k]: raw }, baseline)[k];
  const whole: FlatKey = { shape: flat?.shape ?? agreed.shape, records: { ...flat?.records }, order: [...(flat?.order ?? [])] };
  const hashes = { ...agreed.hashes };
  let n = 0;
  for (const op of all.value.ops) {
    if (op.k !== k || op.v === null || op.r in whole.records || !(op.r in hashes)) continue;
    whole.records[op.r] = op.v;
    whole.order.push(op.r);
    hashes[op.r] = hashText(op.v);
    n += 1;
  }
  if (n === 0) return fail("ليس عند الفريق أيضًا - لا شيء يعود منه");
  s.write(k, unflattenKey(whole));
  if (!(await savedToDisk())) return fail(STORAGE_FULL_MESSAGE);
  saveBaseline(s, { ...cachedBaseline(s), [k]: { ...agreed, hashes } });
  const still = vanishedHere(s, k);
  noteHeld(s, still ? [still] : [], new Set([k]));
  return { ok: true, n, message: `✓ عاد ${n}` };
}

/** Does this phone still hold a change of these stores that the team did not get yet? */
export const hasUnsent = (s: LinkStorage, keys: readonly string[]): boolean => unsentRecords(s, keys).size > 0;

/** Lets the screen paint between the heavy steps of a round (a macrotask, not a microtask). */
const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A slice of work this long, then the screen gets a turn (his Dec 12 2026: the full scan at open froze YAHYA 1's screen). */
export const SLICE_MS = 12;

/**
 * ⚡ The full scan (at the start of the app, «مزامنة الآن», every 5 minutes) store by store: each store is cut into
 * records and compared on its own, and after every SLICE_MS of work the screen gets a turn - never one long block
 * over all the data. Same result as cutting and comparing everything at once (`diff` looks at each store alone).
 */
export async function scanSliced(
  snapshot: Record<string, string>,
  baseline: Baseline,
  at: string,
  confirmed: ReadonlySet<string>,
  now: () => number = () => performance.now(),
  pause: () => Promise<void> = yieldToUi,
): Promise<{ flat: FlatData; ops: SyncOp[]; held: HeldDeletion[] }> {
  const flat: FlatData = {};
  const ops: SyncOp[] = [];
  const held: HeldDeletion[] = [];
  let sliceStart = now();
  for (const k of new Set([...Object.keys(snapshot), ...Object.keys(baseline)])) {
    const raw = snapshot[k];
    if (raw !== undefined) Object.assign(flat, flattenSome({ [k]: raw }, baseline));
    const one = diff(baseline[k] ? { [k]: baseline[k]! } : {}, flat[k] ? { [k]: flat[k]! } : {}, at, confirmed);
    ops.push(...one.ops);
    held.push(...one.held);
    if (now() - sliceStart >= SLICE_MS) {
      await pause();
      sliceStart = now();
    }
  }
  pruneFlatCache(Object.keys(snapshot));
  return { flat, ops, held };
}

/** The baseline after a round that looked at `keys` only: those stores as they now stand, the others untouched. */
function nextBaselineFor(data: FlatData, previous: Baseline, held: HeldDeletion[], keys: Iterable<string>): Baseline {
  const out: Baseline = { ...previous };
  const looked = [...keys];
  const sub = baselineOf(Object.fromEntries(looked.filter((k) => data[k]).map((k) => [k, data[k]!])));
  for (const k of looked) {
    if (sub[k]) out[k] = sub[k]!;
    else delete out[k];
  }
  for (const { k } of held) {
    const base = previous[k];
    if (!base) continue;
    const entry = out[k] ?? (out[k] = { shape: base.shape, hashes: {} });
    for (const [r, h] of Object.entries(base.hashes)) if (!(r in entry.hashes)) entry.hashes[r] = h;
  }
  return out;
}

/** 🤝 The last agreed text of each store kept as one record (deviceSync `combineSingle` needs it) - this phone's own. */
export const CF_SINGLE_BASE_KEY = "starnet.cfSingleBase";

const parsedSingles: { raw: string | null | undefined; value: Record<string, string> } = { raw: undefined, value: {} };

/** A copy each call (rememberSingles changes it in place); the text is parsed again only when it changed. */
function loadSingleBases(s: LinkStorage): Record<string, string> {
  const raw = s.getSetting(CF_SINGLE_BASE_KEY);
  if (parsedSingles.raw !== raw) {
    parsedSingles.raw = raw;
    parsedSingles.value = parse<Record<string, string>>(raw, {});
  }
  return { ...parsedSingles.value };
}

function saveSingleBases(s: LinkStorage, singles: Record<string, string>): void {
  const raw = Object.keys(singles).length ? JSON.stringify(singles) : null;
  s.setSetting(CF_SINGLE_BASE_KEY, raw);
  parsedSingles.raw = raw;
  parsedSingles.value = { ...singles };
}

/** Notes the agreed text of each one-record store found in step with the agreed copy (`whole`: also forgets the ones gone
 * from it). Changes `singles` in place; true when something moved. */
export function rememberSingles(singles: Record<string, string>, data: FlatData, base: Baseline, whole = false): boolean {
  let moved = false;
  for (const [k, f] of Object.entries(data)) {
    if (f.shape !== "single") continue;
    const text = f.records["*"];
    if (text === undefined || singles[k] === text || base[k]?.hashes["*"] !== hashesOf(f)["*"]) continue;
    singles[k] = text;
    moved = true;
  }
  if (whole) {
    for (const k of Object.keys(singles)) {
      if (base[k]?.shape === "single" && base[k]!.hashes["*"] !== undefined) continue;
      delete singles[k];
      moved = true;
    }
  }
  return moved;
}

/** 🕰️ When each unsent change was first seen here (deviceSync `datedOps`) - this phone's own, never sent or backed up. */
export const CF_CHANGE_TIMES_KEY = "starnet.cfChangeTimes";

function loadChangeTimes(s: LinkStorage): ChangeTimes {
  return parse<ChangeTimes>(s.getSetting(CF_CHANGE_TIMES_KEY), {});
}

function saveChangeTimes(s: LinkStorage, times: ChangeTimes): void {
  s.setSetting(CF_CHANGE_TIMES_KEY, Object.keys(times).length ? JSON.stringify(times) : null);
}

function noteChangeTimes(s: LinkStorage, ops: SyncOp[], looked: Iterable<string>): SyncOp[] {
  const r = datedOps(ops, loadChangeTimes(s), looked);
  if (r.changed) saveChangeTimes(s, r.times);
  return r.ops;
}

async function cfRound(s: LinkStorage, fetchFn: FetchFn, now: Date, opts: CfRoundOptions): Promise<RoundResult & { audit?: CfAudit }> {
  const cfg = loadCfConfig(s);
  if (!cfg || !cfg.enabled || !cfg.ready) return ROUND_FAIL("ربط Cloudflare غير مفعّل");
  const at = now.toISOString();
  const state = loadCfState(s);
  const baseline = cachedBaseline(s);
  // ⚡ which stores to look at: all of them (a full scan), or only the ones written here since the last round
  const scope = opts.keys === undefined ? null : new Set(opts.keys.filter(isLinkedKey));
  const snapshot: Record<string, string> = {};
  let flat: FlatData;
  let localOps: SyncOp[] = [];
  let held: HeldDeletion[] = [];
  if (scope === null) {
    Object.assign(snapshot, s.readAll());
    ({ flat, ops: localOps, held } = await scanSliced(snapshot, baseline, at, confirmedKeys(s)));
  } else {
    for (const k of scope) {
      const v = s.read(k);
      if (v !== null) snapshot[k] = v;
    }
    flat = flattenSome(snapshot, baseline);
  }
  if (scope !== null && scope.size > 0) {
    const scoped = Object.fromEntries([...scope].filter((k) => baseline[k]).map((k) => [k, baseline[k]!]));
    ({ ops: localOps, held } = diff(scoped, flat, at, confirmedKeys(s)));
  }
  // 🕰️ each change keeps the time it was first seen here - noted before the network, so a round that fails still keeps it
  localOps = noteChangeTimes(s, localOps, scope === null ? Object.keys(snapshot) : scope);
  // 🤝 … and each one-record store still in step with the agreed copy has its text noted (combineSingle's base)
  const singles = loadSingleBases(s);
  if (rememberSingles(singles, flat, baseline)) saveSingleBases(s, singles);
  const done = (r: RoundResult, st: Partial<CfState> = {}): RoundResult => {
    saveCfState(s, { ...loadCfState(s), ...st, lastAt: at, lastOk: r.ok, lastMessage: r.message });
    return r;
  };

  // 1. what the others changed (not while he is busy: his screens are never written under him)
  let remote: OpenOp[] = [];
  let cursor = state.cursor;
  let rowsRead = 0;
  let behind = false;
  if (!opts.sendOnly) {
    const got = await pull(cfg, state.cursor, fetchFn);
    // the team was emptied and is being uploaded again (a reset): this phone's copy belongs to the old one
    if (!got.ok && got.code === "not_open") return done(ROUND_FAIL("أُعيدت تهيئة فريق Cloudflare - انضم من جديد بالرمز الجديد (الإعدادات ← ربط Cloudflare)"));
    if (!got.ok) return done(ROUND_FAIL(got.message));
    if (got.value.epoch !== cfg.epoch) return done(ROUND_FAIL("أُعيدت تهيئة فريق Cloudflare - انضم من جديد بالرمز الجديد (الإعدادات ← ربط Cloudflare)"));
    cursor = got.value.cursor;
    rowsRead = got.value.rows + 1;
    behind = got.value.more;
    // its own changes come back once - except one the agreed copy here knows nothing of: this phone was killed after it sent it and before its
    // disk had it (the team has it, this phone lost it)
    remote = got.value.ops.filter((o) => o.by !== cfg.memberId || baseline[o.k]?.hashes[o.r] !== (o.v === null ? undefined : hashText(o.v)));
  } else if (localOps.length === 0) {
    return { ok: state.lastOk !== false, message: state.lastMessage ?? "✓ متزامن", sent: 0, applied: 0, changedKeys: [], conflicts: 0, held, incoming: [] };
  }
  // 🕳️ a change from the server may land in a store that was not looked at: it is read AND compared with the agreed copy now.
  // (Before, it was only read for the merge - a record written here and never marked was then taken for «agreed» and never sent.)
  if (scope !== null && remote.length > 0) {
    const extra: Record<string, string> = {};
    for (const op of remote) {
      if (!(op.k in flat) && !(op.k in extra)) {
        const v = s.read(op.k);
        if (v !== null) extra[op.k] = v;
      }
    }
    if (Object.keys(extra).length > 0) {
      const more = flattenSome(extra, baseline);
      Object.assign(flat, more);
      Object.assign(snapshot, extra);
      const scopedBase = Object.fromEntries(Object.keys(extra).filter((k) => baseline[k]).map((k) => [k, baseline[k]!]));
      const found = diff(scopedBase, more, at, confirmedKeys(s));
      localOps = [...localOps, ...noteChangeTimes(s, found.ops, Object.keys(extra))];
      held = [...held, ...found.held];
    }
  }
  // one of its own that changed again here since: what is here is the newer one, and goes out
  if (remote.some((o) => o.by === cfg.memberId)) {
    const sending = new Set(localOps.map((o) => recKey(o.k, o.r)));
    remote = remote.filter((o) => o.by !== cfg.memberId || !sending.has(recKey(o.k, o.r)));
  }
  // 🔎 the self-check: «مزامنة الآن» (or a record the server refused) reads the server's whole copy and compares it record by record
  let audit: CfAudit | undefined;
  const auditSent = new Set<string>();
  const wasRejected = new Set(state.rejected ?? []);
  if (scope === null && !opts.sendOnly && (opts.audit || wasRejected.size > 0)) {
    const all = await pullAll(cfg, fetchFn);
    if (all.ok) {
      rowsRead += all.value.rows;
      // 🤝 a one-record store the server refused is read back and put together with the copy here (not skipped as «in flight»)
      const inFlight = new Set([...localOps.filter((o) => !(o.s === "single" && wasRejected.has(`${o.k}|${o.r}`))).map((o) => recKey(o.k, o.r)), ...remote.map((o) => recKey(o.k, o.r))]);
      const found = auditRecords(flat, all.value.ops, inFlight, cachedStamps(s), wasRejected, at, baseline);
      localOps = [...localOps, ...found.send];
      remote = [...remote, ...found.pull];
      for (const op of found.send) auditSent.add(`${op.k}|${op.r}`);
      audit = found.report;
    }
  }
  // the app came to the screen while the server was answering: nothing was written yet, its own round does all of it
  if (opts.stop?.()) return { ok: true, message: state.lastMessage ?? "✓ متزامن (Cloudflare)", sent: 0, applied: 0, changedKeys: [], conflicts: 0, held, incoming: [] };
  // 😴 nothing written here, nothing new from the server: the round never touches the data (only the cursor is kept)
  if (localOps.length === 0 && held.length === 0 && remote.length === 0 && !behind) {
    // (what was held may be back: the list was written again as it was)
    if (scope === null || scope.size > 0) noteHeld(s, held, scope);
    const quiet: RoundResult & { audit?: CfAudit } = { ok: true, message: audit ? auditLine(audit) : state.lastOk === false || !state.lastMessage ? "✓ متزامن (Cloudflare)" : state.lastMessage, sent: 0, applied: 0, changedKeys: [], conflicts: 0, held, incoming: [], ...(audit ? { audit } : {}) };
    if (audit) {
      saveCfState(s, { ...state, cursor, readsPending: state.readsPending + rowsRead, lastAt: at, lastOk: true, lastMessage: quiet.message, audit, rejected: [] });
    } else if (state.lastOk === false || !state.lastMessage) {
      saveCfState(s, { ...state, cursor, readsPending: state.readsPending + rowsRead, lastAt: at, lastOk: true, lastMessage: quiet.message });
    } else {
      // the small state is written only when something in it moved (the reads counter, the cursor) - nothing else
      saveCfState(s, { ...state, cursor, readsPending: state.readsPending + rowsRead, lastAt: at });
    }
    return quiet;
  }
  remote.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const names = new Map(remote.map((o) => [o.by, o.name]));
  const nameOf = (id: string) => names.get(id) ?? "عضو";

  if (localOps.length > 0 || remote.length > 0) await yieldToUi();

  // 2. theirs onto ours - the same rules as the old link: a paid D wins, a pinned rate is guarded, and a version older
  // than the one here is not applied (it is logged in «⚖️ تعارضات»)
  const stamps = cachedStamps(s);
  // 🤝 a store kept as one record, changed here and there: both changes are kept (against its last agreed copy)
  let singlesMoved = false;
  const combine = (mine: SyncOp, theirs: SyncOp) => combineSingle(singles[mine.k], mine.v!, theirs.v!, mine.at >= theirs.at);
  const merged = merge(flat, localOps, remote, { prefer: preferPaidD, guard: guardPinnedOp, now: at, stamps, combine });
  if (merged.refused.length) addRefusedChanges(merged.refused.map((op) => refusedChange(op, nameOf((op as OpenOp).by ?? ""))));
  // a change made here while this round ran is never written over: the key is re-read and theirs re-applied
  // 🕳️ … and what was written meanwhile is NOT agreed: it was never compared with the baseline, so it is kept apart (`late`) and
  // taken out of the agreed copy below - the next round sends it (before, it was absorbed into the agreed copy and never sent)
  const late = new Map<string, FlatKey>();
  for (const k of merged.changedKeys) {
    const fresh = s.read(k);
    let wroteMeanwhile = false;
    if (fresh !== (snapshot[k] ?? null)) {
      wroteMeanwhile = true;
      const freshFlat = flattenKey(fresh ?? "null", merged.data[k]?.shape);
      late.set(k, freshFlat);
      // 🧯 only what the round DECIDED goes onto the fresh copy (the audit's D1: replaying every op of theirs brought back
      // the ones that had lost - a paid D unpaid again, an edit undone by the deletion it beat)
      merged.data[k] = overlayDecided(flat[k], merged.data[k]!, freshFlat);
    }
    s.write(k, unflattenKey(merged.data[k]!));
    // a store written meanwhile stays marked: it still has something to send
    if (!wroteMeanwhile) opts.onWrote?.(k);
  }

  // 3. ours to the server: sealed, in chunks; what fails waits (it is still different from the baseline)
  let sent = 0;
  let sendError: string | null = null;
  const unsent: SyncOp[] = [];
  const rejectedNow = new Set(audit ? [] : state.rejected ?? []);
  let auditApplied = 0;
  let auditRefused = 0;
  const tooBig: string[] = [];
  const answered: SyncOp[] = [];
  const refusedSingles: SyncOp[] = [];
  if (merged.outgoing.length > 0) {
    const sealed: { op: SyncOp; wire: SealedOp }[] = [];
    for (const op of merged.outgoing) sealed.push({ op, wire: await sealOp(op, cfg.key, cfg.name) });
    const byId = new Map(sealed.map((x) => [x.wire.id, x.op]));
    const { chunks, tooBig: big } = chunkSealed(sealed.map((x) => x.wire));
    for (const w of big) {
      const op = byId.get(w.id)!;
      tooBig.push(`${op.k}|${op.r}`);
    }
    let reads = state.readsPending + rowsRead;
    for (const chunk of chunks) {
      if (sendError) {
        unsent.push(...chunk.map((w) => byId.get(w.id)!));
        continue;
      }
      const r = await cfCall<{ applied: boolean[] }>(cfg, "POST", "/v1/push", fetchFn, { body: { ops: chunk, by: cfg.memberId, reads } });
      if (!r.ok) {
        sendError = r.message;
        unsent.push(...chunk.map((w) => byId.get(w.id)!));
        continue;
      }
      reads = 0;
      rowsRead = 0;
      state.readsPending = 0;
      sent += chunk.length;
      // the server holds a NEWER version of these (a clock behind, a phone that was off): ours is not kept - the newer one
      // comes down at the next read, and the line is in «⚖️ تعارضات»
      r.value.applied.forEach((ok, i) => {
        const op = byId.get(chunk[i]!.id)!;
        answered.push(op);
        const key = `${op.k}|${op.r}`;
        if (ok) {
          rejectedNow.delete(key);
          if (auditSent.has(key)) auditApplied += 1;
          return;
        }
        // the server refused it: its row is newer. The next full round compares everything with the server and takes its version.
        if (auditSent.has(key)) auditRefused += 1;
        if (!wasRejected.has(key)) merged.conflicts.push({ k: op.k, r: op.r, kept: "remote", lost: op.v, at: op.at });
        rejectedNow.add(key);
        // 🤝 a one-record store stays «to send»: the next full round reads the server's copy and puts both together
        if (op.s === "single") refusedSingles.push(op);
      });
    }
    state.readsPending = reads;
  } else {
    state.readsPending += rowsRead;
  }

  // 4. remember what is agreed: everything as it stands, except what is still to send or still held.
  // 💾 The data goes to the disk first, then the agreed copy, then the number «read up to here» - never the other way round. The small notes are
  // on the disk at once and the big stores a moment later: a phone killed in between believed it had what it lost (it never asked for it again),
  // or took it for deleted here - and deleted it from the whole team (the Dec 24 2026 review).
  const noRoom = () => done({ ...ROUND_FAIL(STORAGE_FULL_MESSAGE), sent, storageFull: true });
  if (localOps.length > 0 || merged.changedKeys.length > 0 || held.length > 0 || s.getSetting(BASE) === null) {
    if (!(await savedToDisk())) return noRoom();
    const base = scope === null || s.getSetting(BASE) === null ? nextBaseline(merged.data, baseline, held) : nextBaselineFor(merged.data, baseline, held, new Set([...Object.keys(snapshot), ...scope, ...merged.changedKeys]));
    for (const [k, freshFlat] of late) {
      const looked = flat[k];
      for (const r of new Set([...Object.keys(looked?.records ?? {}), ...Object.keys(freshFlat.records)])) {
        if (looked?.records[r] === freshFlat.records[r]) continue;
        const prev = baseline[k]?.hashes[r] ?? (looked?.records[r] !== undefined && freshFlat.records[r] === undefined ? hashText(looked.records[r]!) : undefined);
        const entry = (base[k] ??= { shape: freshFlat.shape, hashes: {} });
        if (prev === undefined) delete entry.hashes[r];
        else entry.hashes[r] = prev;
      }
    }
    for (const op of [...unsent, ...refusedSingles, ...tooBig.map((id) => ({ k: id.split("|")[0]!, r: id.slice(id.indexOf("|") + 1) }))]) {
      const prev = baseline[op.k]?.hashes[op.r];
      const entry = base[op.k];
      if (!entry) continue;
      if (prev === undefined) delete entry.hashes[op.r];
      else entry.hashes[op.r] = prev;
    }
    saveBaseline(s, base);
    singlesMoved = rememberSingles(singles, merged.data, base, true) || singlesMoved;
  }
  if (singlesMoved) saveSingleBases(s, singles);
  // 🕰️ … and only now is the time of each change that went out forgotten (sent again after a cut save, it keeps its own time)
  const forgot = forgetChangeTimes(loadChangeTimes(s), answered);
  if (forgot.changed) saveChangeTimes(s, forgot.times);
  if (!(await savedToDisk())) return noRoom();

  // 5. a daily counter reading now and then (the warning before the free limit)
  let usage = state.usage;
  let usageAt = state.usageAt;
  if (!opts.sendOnly && (!usageAt || now.getTime() - Date.parse(usageAt) >= USAGE_EVERY_MS)) {
    const u = await cfCall<CfUsage & { ok: true }>(cfg, "GET", "/v1/usage", fetchFn);
    if (u.ok) {
      usage = { day: u.value.day, reads: u.value.reads, writes: u.value.writes, requests: u.value.requests, readLimit: u.value.readLimit, writeLimit: u.value.writeLimit };
      usageAt = at;
    }
  }
  const level = usage ? usageLine(usage).level : "ok";

  const applied = remote.length - merged.conflicts.filter((c) => c.kept === "local").length - merged.stale.length;
  if (audit) {
    audit.sent = auditApplied;
    audit.refused = auditRefused;
  }
  const base0 =
    sendError ?? (behind ? "⏳ يستلم البيانات…" : tooBig.length ? `⚠️ ${tooBig.length} سجل أكبر من أن يُخزَّن (يبقى في هذا الهاتف)` : level === "full" ? "⛔ بلغ الحد المجاني اليومي في Cloudflare - يتوقف حتى منتصف الليل (UTC)" : level === "warn" ? "⚠️ اقترب من الحد المجاني اليومي في Cloudflare" : "✓ متزامن (Cloudflare)");
  const message = audit && !sendError ? (base0.startsWith("✓") ? auditLine(audit) : `${auditLine(audit)} · ${base0}`) : base0;
  const incoming = recordCfRound(s, { at, flat, merged, localCount: localOps.length, applyOps: remote, stamps, held, looked: scope === null ? null : new Set([...scope, ...Object.keys(flat)]), unsent: new Set(unsent.map((o) => o.k)), nameOf, ok: !sendError, message });
  const result: RoundResult & { audit?: CfAudit } = {
    ok: !sendError,
    message,
    sent,
    applied: Math.max(0, applied),
    changedKeys: merged.changedKeys,
    conflicts: merged.conflicts.length,
    held,
    incoming,
    refused: merged.refused.length,
    ...(behind ? { more: true } : {}),
    ...(audit ? { audit } : {}),
  };
  saveCfState(s, { ...state, cursor, lastAt: at, lastOk: result.ok, lastMessage: message, rejected: [...rejectedNow].slice(-200), ...(audit && !sendError ? { audit } : {}), ...(usage ? { usage, usageAt } : {}), ...(tooBig.length ? { tooBig: [...new Set([...(state.tooBig ?? []), ...tooBig])].slice(-50) } : {}) });
  return result;
}

// ---- 🔑 joining with the key a restored backup brought back (lib/cfRecovery.ts) ----

/**
 * «🔑 انضم بالمفتاح المستعاد»: the same clean join as any other phone, with the team's address / key / secret the backup
 * carried. A backup of YAHYA 1 also carries the owner secret: after the join this phone is the owner again. The restored
 * settings are forgotten only when the join succeeded.
 */
export async function cfJoinRecovered(s: LinkStorage, name: string, fetchFn: FetchFn = timedFetch, now: Date = new Date()): Promise<JoinResult> {
  const rec = loadCfRecovered({ getItem: (k) => s.getSetting(k) });
  if (!rec) return { ok: false, message: "لا مفتاح مستعاد على هذا الهاتف" };
  const joined = await cfJoin(s, cfJoinCode({ url: rec.url, memberSecret: rec.memberSecret, key: rec.key }), name || rec.name || "", fetchFn, now);
  if (!joined.ok) return joined;
  if (rec.ownerSecret) {
    const cfg = loadCfConfig(s);
    if (cfg) saveCfConfig(s, { ...cfg, role: "owner", secret: rec.ownerSecret, memberSecret: rec.memberSecret });
  }
  clearCfRecovered({ removeItem: (k) => s.setSetting(k, null) });
  return joined;
}
