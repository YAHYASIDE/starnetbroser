"use client";

/**
 * 🔄 The network / storage part of the reps' Cloudflare sync (phase 1) - the rules are in repSync.ts (tested). Three jobs:
 *  - the REP's phone sends changed devices (+ their sessions) into his own box (`runRepSend`);
 *  - the OPERATOR's phone takes them out, claims, applies and acknowledges (`runOwnerPull`);
 *  - the operator issues / cancels a rep's token (`issueRepSync`, `revokeRepSync`) - the token travels to the rep inside his copy.
 * Money never passes here (repSync.ts `acceptPayload`).
 */

import { hashText } from "./deviceSync";
import { WrongPasswordError } from "./backupCrypto";
import { cfCall, loadCfConfig, sha256Hex } from "./cfSync";
import { commitClientStore, loadClientStore } from "./clientStore";
import { loadDemoAccounts, commitDemoAccounts } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { announce } from "./appEvents";
import { exportAccountSessions, importAccountSessions } from "./localBrowser";
import { partRuns } from "./backgroundParts";
import { lowNetOn, timedFetch } from "./lowNet";
import { browserLinkStorage } from "./deviceLink";
import { applyRepChangeSet, readRepChangesFile, sessionsFor } from "./repChanges";
import { loadRepCopy } from "./repCopy";
import { sendRepCopy } from "./repCopySend";
import { loadRepMode, repDeviceCode } from "./repDeviceTransfer";
import { devicesChangeSet, matchOwners, sessionsToImport } from "./repDevices";
import { ACCOUNTS_CHANGED_EVENT } from "./repMenuRecords";
import { handleRenewRow, pullRepInbox, pushInboxes } from "./repDownlinkRun";
import { isRepWorkspace } from "./repMode";
import { loadRepresentativeStore } from "./repStore";
import { repsOverview, repSyncChecklist, type CheckLine, type OwnerPullState, type ServerRep, type ServerView } from "./repSyncCheck";
import { readStores } from "./repWorkspace";
import { loadRecentLog } from "./recentDevices";
import {
  acceptPayload, appendLog, baseForInstalled, buildMessages, deviceLines, goneDevices, logEntryOf, markSent, offeredClients, offeredDevices, openedRecently, outcomeOf, planIncoming, planSend, refusedEntry, sharedSessionPlan, splitPicks, summarizeLog,
  type BoxMessage, type RepSyncBase, type RepSyncConfig, type RepSyncLogEntry, type RepSyncSent,
} from "./repSync";

// ---------------------------------------------------------------- storage

const STATE_KEY = "starnet.repSyncState";
const TOKENS_KEY = "starnet.repSyncTokens";
const LOG_KEY = "starnet_rep_sync_log_v1";
const BASE_KEY = "starnet_rep_sync_base_v1";
export const REP_SYNC_EVENT = "starnet:rep-sync";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export interface RepSyncState {
  sent: RepSyncSent;
  /** When the sessions were last read from the browsers (they are read at most every 15 minutes). */
  sessAt?: string;
  lastTryAt?: string;
  lastOkAt?: string;
  lastError?: string;
  /** The last problem reading his inbox from the operator. */
  inboxError?: string;
  /** The operator cancelled this phone's token. */
  revoked?: boolean;
  /** 🔑 Which link (a mark of the token + his code, never the token) `revoked` and `sent` belong to: a new one clears both. */
  tokenFor?: string;
  /** The version of the operator's side this phone last sent for: a newer one makes everything go out once more. */
  format?: number;
  /** 🔎 When this phone last told the Worker it is alive (the operator's «آخر اتصال من هاتفه», even with nothing to send). */
  meAt?: string;
}

/** 2 = Dec 20 2026: the operator keeps every new device (even bare) and logs every device; what was sent before is sent again once. */
export const SEND_FORMAT = 2;

export function loadRepSyncState(): RepSyncState {
  return { sent: {}, ...readJson<Partial<RepSyncState>>(STATE_KEY, {}) };
}

/** 🔑 A short mark of his link - the token and his code (to know either changed; neither is stored twice). */
export function linkMark(token: string, code: string): string {
  return hashText(`rep-link:${token}\n${code}`);
}

/**
 * 🔑 The state for the link in the copy he opened (the Dec 21 2026 audit):
 *  - once cancelled, a phone stayed «cancelled» even after the operator sent a new copy with a new token;
 *  - what he sent sealed with an old code (the operator could not open it, so it was dropped) was never sent again.
 * A new token or code: not cancelled, and everything goes out once more, sessions included. Pure.
 */
export function stateForLink(state: RepSyncState, token: string, code: string): RepSyncState {
  const mark = linkMark(token, code);
  if (state.tokenFor === mark) return state;
  return { ...state, tokenFor: mark, revoked: undefined, sent: {}, sessAt: undefined };
}

function saveState(state: RepSyncState): void {
  writeJson(STATE_KEY, state);
  window.dispatchEvent(new Event(REP_SYNC_EVENT));
}

/** The operator's phone: each rep's token (phone-only setting, shared with his other phone like the reps' codes). */
export function loadRepSyncTokens(): Record<string, string> {
  return readJson<Record<string, string>>(TOKENS_KEY, {});
}

export function repSyncFor(repId: string): RepSyncConfig | undefined {
  const token = loadRepSyncTokens()[repId];
  const cfg = loadCfConfig(browserLinkStorage());
  return token && cfg?.url ? { url: cfg.url, token } : undefined;
}

export function loadRepSyncLog(): RepSyncLogEntry[] {
  const parsed = readJson<{ entries?: RepSyncLogEntry[] }>(LOG_KEY, {});
  return Array.isArray(parsed.entries) ? parsed.entries : [];
}

function saveLog(entries: RepSyncLogEntry[]): void {
  writeJson(LOG_KEY, { entries });
  window.dispatchEvent(new Event(REP_SYNC_EVENT));
}

interface BaseStore {
  base: RepSyncBase;
  seen: Record<string, string[]>;
}

function loadBase(): BaseStore {
  const parsed = readJson<Partial<BaseStore>>(BASE_KEY, {});
  return { base: parsed.base ?? {}, seen: parsed.seen ?? {} };
}

/** The device ids this rep has sent through his sync - he holds them (and their sessions) himself. */
export function repSeenDevices(repId: string): string[] | undefined {
  return loadBase().seen[repId];
}

export function lastSyncOf(repId: string) {
  return summarizeLog(loadRepSyncLog(), repId);
}

// ---------------------------------------------------------------- the rep's phone

const SESSION_EVERY_MS = 15 * 60_000;
const CHUNK_CHARS = 1_000_000;
const MAX_MESSAGE_CHARS = 1_100_000;

export type RepSendResult = { sent: number; skipped?: string; error?: string };

function chunks(messages: BoxMessage[]): BoxMessage[][] {
  const out: BoxMessage[][] = [];
  let current: BoxMessage[] = [];
  let chars = 0;
  for (const m of messages) {
    if (current.length > 0 && (current.length >= 20 || chars + m.data.length > CHUNK_CHARS)) {
      out.push(current);
      current = [];
      chars = 0;
    }
    current.push(m);
    chars += m.data.length;
  }
  if (current.length > 0) out.push(current);
  return out;
}

/**
 * 📤 The rep's phone: what changed on his devices (a record, or a signed-in session) goes into his box. Sessions are read from
 * the browsers at most every 15 minutes (and at once for a device whose record changed). Nothing is sent when nothing changed.
 */
export async function runRepSend(force = false, now: Date = new Date(), opts: { background?: boolean } = {}): Promise<RepSendResult> {
  const mode = loadRepMode();
  const copy = loadRepCopy();
  const cfg = copy?.repSync;
  if (!mode || !copy || !cfg) return { sent: 0, skipped: "no-link" };
  let state = stateForLink(loadRepSyncState(), cfg.token, mode.code);
  if (state.revoked) return { sent: 0, skipped: "revoked" };
  // 🔁 the earlier messages were applied by an older operator version (and lost): everything goes out once more, sessions included
  const resend = state.format !== SEND_FORMAT;
  if (resend) state = { ...state, sent: {}, sessAt: undefined, format: SEND_FORMAT };
  const stores = readStores();
  const devices = offeredDevices(stores);
  const clients = offeredClients(stores);
  const ids = Object.keys(devices);
  if (ids.length === 0) return { sent: 0, skipped: "no-devices" };

  const changedIds = planSend(devices, {}, state.sent, clients).map((p) => p.id);
  // 🔔 the background page has no bridge to the browsers: the records go now, the sessions when he opens the app
  const sessionsDue = !opts.background && (force || !state.sessAt || now.getTime() - Date.parse(state.sessAt) >= SESSION_EVERY_MS);
  // 🔑 a device he just opened (and signed into) has its session read at once - not 15 minutes later (his Dec 22 2026 report)
  const readIds = sessionsDue ? ids : [...new Set([...changedIds, ...(opts.background ? [] : openedRecently(ids, loadRecentLog(), now))])];
  if (readIds.length === 0) return { sent: 0, skipped: "nothing" };
  let sessions: Record<string, Record<string, string>> = {};
  if (!opts.background) {
    try {
      sessions = await exportAccountSessions(readIds, true);
    } catch {
      // no browser read: the records still go
    }
  }
  const picks = splitPicks(planSend(devices, sessions, state.sent, clients), state.sent);
  const base: RepSyncState = { ...state, lastTryAt: now.toISOString(), ...(sessionsDue ? { sessAt: now.toISOString() } : {}) };
  if (picks.length === 0) {
    saveState(base);
    return { sent: 0, skipped: "nothing" };
  }
  // one sealed message per device; a message that is too big for the box is skipped (and told, not retried forever)
  const pairs: { pick: (typeof picks)[number]; msg: BoxMessage }[] = [];
  for (const pick of picks) {
    const [msg] = await buildMessages(copy.repId, [pick], ids, mode.code, now);
    if (msg && msg.data.length <= MAX_MESSAGE_CHARS) pairs.push({ pick, msg });
  }
  let sentState = state.sent;
  let sent = 0;
  for (const group of chunks(pairs.map((p) => p.msg))) {
    const got = await cfCall<{ accepted: string[] }>({ url: cfg.url, secret: cfg.token }, "POST", "/v1/rep/send", timedFetch, { body: { msgs: group } });
    if (!got.ok) {
      saveState({ ...base, sent: sentState, lastError: got.code === "revoked" ? "أُلغي ربط هاتفك من المسؤول" : got.message, ...(got.code === "revoked" ? { revoked: true } : {}) });
      return { sent, error: got.message };
    }
    const done = new Set(group.map((m) => m.id));
    sentState = markSent(sentState, pairs.filter((p) => done.has(p.msg.id)).map((p) => p.pick));
    sent += group.length;
  }
  saveState({ ...base, sent: sentState, lastOkAt: now.toISOString(), lastError: undefined });
  return { sent };
}

// ---------------------------------------------------------------- the operator's phone

export type OwnerPullResult = { handled: number; skipped?: string; error?: string };

/** Never touched twice: «retry» leaves the message unacknowledged (this phone keeps the claim, so it is tried again). */
type Processed = "done" | "retry";

/** The last time (per rep) the operator was told his code does not open the rep's messages. */
const wrongCodeTold = new Map<string, number>();

/** 🔔 Messages the background page opened and found carrying a session (an older rep app sends them as «devices»): left for the
 * app, and not opened again by this page. */
const leftForApp = new Set<string>();

async function processRow(row: { id: string; repId: string; data: string; at: string; kind?: string; taken?: number }, now: Date, background = false): Promise<Processed> {
  const reps = loadRepresentativeStore();
  const repName = reps[row.repId]?.name ?? "مندوب";
  const log = (entry: RepSyncLogEntry) => saveLog(appendLog(loadRepSyncLog(), entry));
  const at = now.toISOString();
  const code = repDeviceCode(row.repId);
  if (!code || !reps[row.repId]) {
    log(refusedEntry(row.id, row.repId, at, "لا رمز مسجّل لهذا المندوب عندي"));
    return "done";
  }
  let payload;
  try {
    payload = await readRepChangesFile(row.data, code);
  } catch (err) {
    const wrongCode = err instanceof WrongPasswordError;
    log(refusedEntry(row.id, row.repId, at, wrongCode ? "رمز المندوب لا يفتح الملف - أرسل له نسخته من جديد" : "ملف غير صالح"));
    // 🔑 told once an hour (one message per device would flood): a new copy makes his phone send everything again (stateForLink)
    if (wrongCode && now.getTime() - (wrongCodeTold.get(row.repId) ?? 0) >= 3_600_000) {
      wrongCodeTold.set(row.repId, now.getTime());
      announce(`🚫 مزامنة ${repName}: ما أرسله مختوم برمز غير رمزه عندك فلم يُقرأ - أرسل له نسخته من جديد ليعيد هاتفه إرسال كل شيء`, "/representatives", now.getTime());
    }
    return "done";
  }
  const accepted = acceptPayload(payload, row.repId);
  if (!accepted.ok) {
    log(refusedEntry(row.id, row.repId, at, accepted.reason));
    announce(`🚫 مزامنة ${repName}: رُفض ملف - ${accepted.reason}`, "/representatives", now.getTime());
    return "done";
  }
  const hasSessions = Object.keys(accepted.sessions).length > 0;
  // 🔔 the background page can't reach the browsers: a message with a session waits for the app (nothing applied, nothing lost)
  if (background && hasSessions) {
    leftForApp.add(row.id);
    return "retry";
  }
  const accounts = loadDemoAccounts(demoAccounts);
  const store = loadBase();
  const matches = matchOwners(accepted.devices, accounts);
  const ownerIds = [...new Set(Object.values(matches).flatMap((m) => (m.ownerId ? [m.ownerId] : [])))];
  // which of his devices are signed in matters only when a session came (to never replace a valid one)
  const signedIn = new Set(hasSessions && ownerIds.length ? sessionsFor(ownerIds, await exportAccountSessions(ownerIds)).withSession : []);
  const clientStore = loadClientStore();
  const incoming = planIncoming(accepted, accounts, signedIn, store.base, row.repId, clientStore);
  const { plan, edits, customers } = incoming;

  // 🔑 another phone of the team took this session message first (his Dec 22 2026 «كل هواتف الفريق»): only the session goes in here
  if (row.kind === "sessions" && (row.taken ?? 0) > 0) {
    const shared = sharedSessionPlan(plan);
    if (shared.wait) return "retry";
    const mine = sessionsToImport(shared.plan, accepted.sessions);
    if (Object.keys(mine).length === 0) return "done";
    if (!(await importAccountSessions(mine)).ok) return "retry";
    const outcome = outcomeOf(shared.plan, { rejected: [], nextBase: store.base }, { creates: [], patches: [], links: [], rejected: [], conflicts: [], nextBase: store.base }, [], []);
    outcome.lines = deviceLines(accepted.devices, incoming.matches, accounts, shared.plan, incoming.foreign);
    log(logEntryOf(row.id, row.repId, payload.sentAt, at, Object.keys(accepted.devices).length, outcome));
    window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));
    announce(`🔄 مزامنة ${repName}\n🔑 جلسة ${outcome.lent.length}: ${outcome.lent.join("، ")}`, "/representatives", now.getTime());
    return "done";
  }

  // 1. new devices (with a session) - under the rep, no customer, no money (the same path as «🔑 الأجهزة والجلسات فقط»)
  if (plan.install.length > 0) {
    const result = applyRepChangeSet(readStores(), devicesChangeSet(accepted.devices, plan.install.map((d) => d.id)), row.repId, now);
    try {
      for (const [key, value] of Object.entries(result.stores)) window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      return "retry";
    }
  }
  // 2. his customers (name + phone only): created for the rep, or changed only where the operator did not change it since;
  //    attached only to a device that has no customer yet. Device data is never edited from here (repSync.ts planEdits only reports).
  if (customers.creates.length > 0 || customers.patches.length > 0) {
    const next = { ...clientStore };
    for (const c of customers.creates) {
      // ✍️ his customer carries his name, not this phone's (lib/authorMark.ts)
      next[c.id] = { id: c.id, name: c.name, ...(c.phone ? { phone: c.phone } : {}), repSegments: [{ repId: row.repId, from: at, carry: false }], createdAt: at, updatedAt: at, ...(reps[row.repId]?.name ? { by: reps[row.repId]!.name } : {}) };
    }
    for (const p of customers.patches) {
      const before = next[p.id];
      if (before) next[p.id] = { ...before, ...p.patch, updatedAt: at };
    }
    commitClientStore(clientStore, next);
  }
  if (customers.links.length > 0) {
    const current = loadDemoAccounts(demoAccounts);
    const link = new Map(customers.links.map((l) => [l.deviceId, l.clientId]));
    commitDemoAccounts(current, current.map((a) => (link.has(a.id) && !a.clientId ? { ...a, clientId: link.get(a.id) } : a)), "rep-sync");
  }
  // 3. the sessions: a new device's own, a signed-out one of his takes the rep's; a valid session here is never replaced
  const sessions = sessionsToImport(plan, accepted.sessions);
  let imported = true;
  if (Object.keys(sessions).length > 0) imported = (await importAccountSessions(sessions)).ok;

  const liveOfRep = loadDemoAccounts(demoAccounts).filter((a) => a.representativeId === row.repId && !a.deletedAt).map((a) => ({ id: a.id, name: a.name || "جهاز" }));
  const gone = goneDevices(store.seen[row.repId], accepted.deviceIds, liveOfRep);
  const outcome = outcomeOf(plan, edits, customers, incoming.foreign, gone);
  outcome.lines = deviceLines(accepted.devices, incoming.matches, accounts, plan, incoming.foreign);
  if (!imported) outcome.rejected.push({ name: "الجلسات", reason: "تعذّر إدخال بعض الجلسات" });
  writeJson(BASE_KEY, {
    base: baseForInstalled(edits.nextBase, plan.install.map((d) => d.id), accepted.devices),
    seen: { ...store.seen, ...(accepted.deviceIds.length > 0 ? { [row.repId]: accepted.deviceIds } : {}) },
  });
  log(logEntryOf(row.id, row.repId, payload.sentAt, at, Object.keys(accepted.devices).length, outcome));
  window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));

  const parts = [
    outcome.installed.length ? `📡 ثُبّت ${outcome.installed.length}: ${outcome.installed.join("، ")}` : "",
    outcome.lent.length ? `🔑 جلسة ${outcome.lent.length}: ${outcome.lent.join("، ")}` : "",
    outcome.edited.length ? `👤 زبائن ${outcome.edited.join("، ")}` : "",
    ...outcome.notices,
    ...outcome.rejected.map((r) => `⚠️ ${r.name}: ${r.reason}`),
  ].filter(Boolean);
  if (parts.length > 0) announce(`🔄 مزامنة ${repName}\n${parts.join("\n")}`, "/representatives", now.getTime());
  return "done";
}

/**
 * 📥 The operator's phone (either of the two): takes what the reps sent. A message is CLAIMED first - the other phone skips it - then
 * applied, then acknowledged (deleted from the Worker). A claim that dies (the phone closed mid-way) frees itself after 10 minutes.
 */
export async function runOwnerPull(now: Date = new Date(), opts: { background?: boolean } = {}): Promise<OwnerPullResult> {
  if (typeof window === "undefined" || isRepWorkspace()) return { handled: 0, skipped: "rep" };
  const cfg = loadCfConfig(browserLinkStorage());
  if (!cfg?.url || !cfg.secret || !cfg.enabled) return { handled: 0, skipped: "no-cloudflare" };
  const background = Boolean(opts.background);
  // 🔔 the background page takes everything but the sessions (they wait in the box for the app - lib/sync-cloud `skip`)
  const box = await cfCall<{ rows: { id: string; repId: string; kind: string; at: string; data: string; taken?: number }[] }>(cfg, "GET", "/v1/rep/box", timedFetch, {
    query: { by: cfg.memberId, ...(background ? { skip: "sessions" } : {}) },
  });
  if (!box.ok) {
    notePull({ at: now.toISOString(), error: box.message });
    return { handled: 0, error: box.message };
  }
  // an older Worker ignores `skip`: the background page leaves session messages (and those it already found carrying one) alone
  const rows = box.value.rows.filter((r) => !background || (r.kind !== "sessions" && !leftForApp.has(r.id)));
  // 📥 the reps' read-only inboxes (phase 2): the changed snapshots go out each round, whether or not anything came in
  await pushInboxes(cfg, loadRepSyncTokens(), now).catch(() => []);
  if (rows.length === 0) {
    notePull({ at: now.toISOString(), handled: 0, waiting: 0 });
    return { handled: 0 };
  }
  const claim = await cfCall<{ claimed: string[] }>(cfg, "POST", "/v1/rep/claim", timedFetch, { body: { by: cfg.memberId, ids: rows.map((r) => r.id) } });
  if (!claim.ok) {
    notePull({ at: now.toISOString(), error: claim.message, waiting: rows.length });
    return { handled: 0, error: claim.message };
  }
  const mine = new Set(claim.value.claimed);
  const finished: string[] = [];
  for (const row of rows.filter((r) => mine.has(r.id))) {
    try {
      const result = row.kind === "renew" ? await handleRenewRow(row, now) : await processRow(row, now, background);
      if (result === "done") finished.push(row.id);
    } catch {
      // left for the next round (this phone keeps the claim)
    }
  }
  // 🔑 named by this phone: a session stays for the team's other phones (lib/sync-cloud `rep_taken`), the rest goes
  if (finished.length > 0) await cfCall(cfg, "POST", "/v1/rep/ack", timedFetch, { body: { ids: finished, by: cfg.memberId } });
  notePull({ at: now.toISOString(), handled: finished.length, waiting: rows.length });
  return { handled: finished.length };
}

const PULL_KEY = "starnet.repPullState";

/** 🔎 What this phone last saw when it pulled the reps' box (shown by «افحص المزامنة»; a phone-only note, not backed up). */
export function loadOwnerPullState(): OwnerPullState | null {
  const got = readJson<Partial<OwnerPullState>>(PULL_KEY, {});
  return typeof got.at === "string" ? (got as OwnerPullState) : null;
}

function notePull(state: OwnerPullState): void {
  writeJson(PULL_KEY, state);
}

/** 🤝 Every rep's sync in one place (the team link section): the Worker's list, by name. */
export async function checkAllReps(now: Date = new Date()): Promise<{ ok: true; lines: CheckLine[] } | { ok: false; message: string }> {
  const cfg = loadCfConfig(browserLinkStorage());
  if (!cfg?.url || !cfg.secret) return { ok: false, message: "مزامنة Cloudflare غير مفعّلة على هذا الهاتف" };
  const got = await cfCall<{ reps: ServerRep[] }>(cfg, "GET", "/v1/rep/list", timedFetch);
  if (!got.ok) return { ok: false, message: got.message };
  const names = Object.fromEntries(Object.values(loadRepresentativeStore()).map((r) => [r.id, r.name]));
  return { ok: true, lines: repsOverview(got.value.reps ?? [], names, now) };
}

/**
 * 🔎 «افحص المزامنة» (his Dec 21 2026 report «مازالت المزامنة لا تعمل بيني وبين المندوبين»): this phone, the Worker's view of the
 * rep (his link, when his phone last reached it, what waits in his box) and this phone's last pull - as lines (lib/repSyncCheck.ts).
 */
export async function checkRepSync(repId: string, now: Date = new Date()): Promise<CheckLine[]> {
  const cfg = loadCfConfig(browserLinkStorage());
  const cloudflare = Boolean(cfg?.url && cfg.secret && cfg.enabled);
  let server: ServerView = { error: "مزامنة Cloudflare غير مفعّلة على هذا الهاتف" };
  if (cfg?.url && cfg.secret) {
    const got = await cfCall<{ reps: { repId: string; created?: string; revoked: boolean; lastSeen: string | null; pending: number }[] }>(cfg, "GET", "/v1/rep/list", timedFetch);
    if (!got.ok) server = { error: got.message };
    else {
      const row = (got.value.reps ?? []).find((r) => r.repId === repId);
      server = row ? { found: true, revoked: row.revoked, ...(row.created ? { created: row.created } : {}), lastSeen: row.lastSeen, pending: row.pending } : { found: false };
    }
  }
  const last = lastSyncOf(repId);
  return repSyncChecklist({
    now,
    repName: loadRepresentativeStore()[repId]?.name ?? "المندوب",
    cloudflare,
    partOn: partRuns("reps"),
    lowNet: lowNetOn(),
    tokenHere: Boolean(loadRepSyncTokens()[repId]),
    server,
    pull: loadOwnerPullState(),
    ...(last ? { lastArrived: last.at } : {}),
  });
}

// ---------------------------------------------------------------- the operator: issue / cancel a rep's token

function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A rep's link made (or renewed): the token goes to the Worker as a hash, stays here, and his next copy carries it. */
export async function issueRepSync(repId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const cfg = loadCfConfig(browserLinkStorage());
  if (!cfg?.url || !cfg.secret) return { ok: false, message: "فعّل مزامنة Cloudflare على هذا الهاتف أولًا (الإعدادات ← النسخ)" };
  const token = randomToken();
  const got = await cfCall(cfg, "POST", "/v1/rep/token", timedFetch, { body: { repId, tokenHash: await sha256Hex(token) } });
  if (!got.ok) return { ok: false, message: got.message };
  writeJson(TOKENS_KEY, { ...loadRepSyncTokens(), [repId]: token });
  window.dispatchEvent(new Event(REP_SYNC_EVENT));
  return { ok: true };
}

/** One tap: the token stops working at once and his waiting messages are deleted. */
export async function revokeRepSync(repId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const cfg = loadCfConfig(browserLinkStorage());
  if (!cfg?.url || !cfg.secret) return { ok: false, message: "مزامنة Cloudflare غير مفعّلة على هذا الهاتف" };
  const got = await cfCall(cfg, "POST", "/v1/rep/revoke", timedFetch, { body: { repId } });
  if (!got.ok) return { ok: false, message: got.message };
  const tokens = { ...loadRepSyncTokens() };
  delete tokens[repId];
  writeJson(TOKENS_KEY, tokens);
  window.dispatchEvent(new Event(REP_SYNC_EVENT));
  return { ok: true };
}

/** Issues the token and sends the rep's copy that carries it (he needs the updated app, then opens that copy). */
export async function issueAndSend(repId: string, accounts: Parameters<typeof sendRepCopy>[1]): Promise<{ ok: boolean; message: string }> {
  const rep = loadRepresentativeStore()[repId];
  if (!rep) return { ok: false, message: "المندوب غير موجود" };
  const made = await issueRepSync(repId);
  if (!made.ok) return made;
  const copy = await sendRepCopy(rep, accounts);
  return copy.ok ? { ok: true, message: `✓ صدر رمز المزامنة وأُرسلت نسخة ${rep.name} وفيها الرمز - يحدّث تطبيقه ثم يفتح النسخة` } : { ok: false, message: `صدر الرمز لكن النسخة لم تُرسل: ${copy.message}` };
}

/** 📲 The rep's round: his changed devices (and customers) go out, and his inbox from the operator is read. */
export async function runRepTick(opts: { background?: boolean } = {}): Promise<{ changed: boolean }> {
  await runRepSend(false, new Date(), opts).catch(() => undefined);
  const mode = loadRepMode();
  const copy = loadRepCopy();
  if (!mode || !copy?.repSync || stateForLink(loadRepSyncState(), copy.repSync.token, mode.code).revoked) return { changed: false };
  const got = await pullRepInbox(copy.repSync, mode.code, copy.repId).catch(() => ({ changed: false, error: "لا اتصال" }));
  if (got.error) saveState({ ...loadRepSyncState(), inboxError: got.error });
  else if (loadRepSyncState().inboxError) saveState({ ...loadRepSyncState(), inboxError: undefined });
  // 🔎 a round with nothing to send still tells the Worker this phone is alive - every 30 minutes (one small write)
  const meAt = loadRepSyncState().meAt;
  if (!meAt || Date.now() - Date.parse(meAt) >= ME_EVERY_MS) {
    const me = await cfCall({ url: copy.repSync.url, secret: copy.repSync.token }, "GET", "/v1/rep/me", timedFetch).catch(() => null);
    if (me?.ok) saveState({ ...loadRepSyncState(), meAt: new Date().toISOString() });
  }
  return { changed: got.changed };
}

const ME_EVERY_MS = 30 * 60_000;

/** 🔄 «أرسل الآن» on the rep's phone: what happened, in his words (it used to say nothing at all). Pure. */
export function sendResultText(r: RepSendResult): string {
  if (r.error) return `⚠️ لم يُرسل: ${r.error}`;
  if (r.sent > 0) return `✓ أُرسل ${r.sent} جهاز إلى المسؤول`;
  switch (r.skipped) {
    case "no-link":
      return "لا ربط مزامنة في نسختك - اطلب من المسؤول «🔑 تفعيل المزامنة وإرسال نسخة» ثم افتح النسخة";
    case "revoked":
      return "🚫 أُلغي ربطك - اطلب من المسؤول نسخة جديدة";
    case "no-devices":
      return "لا أجهزة عندك لإرسالها";
    default:
      return "✓ لا جديد - كل أجهزتك وجلساتها عند المسؤول";
  }
}
