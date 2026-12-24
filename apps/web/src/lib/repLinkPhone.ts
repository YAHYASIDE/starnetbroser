"use client";

/**
 * 📱 The REP's phone, one round of the link (second version, his Dec 24 2026 «إصلاح شامل… دقيقة وبدون البوت»). The rules are in
 * repLinkUp.ts (what he sends) and repLinkDown.ts (what the operator gives him); the server is packages/sync-cloud/src/repLink.ts.
 *
 * A round:
 *  1. takes what the operator changed (only while he is not in the middle of something - his screens are never written under him);
 *  2. sends what is new here: a device, a customer's name, a renewal request - each confirmed on its own, so closing the app in the middle
 *     loses nothing and starts nothing over;
 *  3. sends the sign-ins of his devices (the app only: the background page can't reach the browsers), a few devices at a time;
 *  4. sends the list of what is on this phone, and how it is doing;
 *  5. every half hour compares both sides with the server, record by record, and repairs what differs.
 *
 * The first version (repSyncRun.ts) keeps working until the operator's phone speaks this one: `v2: false`.
 */

import { announce } from "./appEvents";
import { CURRENT_COMMIT } from "./appUpdate";
import { bigStore } from "./bigStorage";
import { cfCall, type CfResult } from "./cfSync";
import type { FetchFn } from "./firestoreRest";
import { deleteIsolatedAccountSession, exportAccountSessions, importAccountSessions, isRunningInAndroidApp } from "./localBrowser";
import { loadLinkBackgroundWanted } from "./linkBackground";
import { markLiveSyncRebaseline } from "./liveSync";
import { timedFetch } from "./lowNet";
import { makePacer, pagePace } from "./pacer";
import { loadRecentLog } from "./recentDevices";
import { loadRepCopy, saveRepCopy, type RepCopy } from "./repCopy";
import { REP_WORKSPACE_EVENT } from "./repCopyApply";
import { ensureRepPhoneKey, loadRepModeDevices, saveRepModeDevices } from "./repDeviceTransfer";
import { loadRenewStates, RENEW_STATES_KEY, storeInbox } from "./repDownlinkRun";
import { contentHash, linkMark, openRec, recKey, repLinkKeys, sealRec, type RepLinkKeys } from "./repLinkCrypto";
import { absorbTwins, foldDown, INBOX_NAME, INDEX_NAME, KNOWN_NAME, MAIN_NAME, RATES_NAME, readAgainFrom, type DownKind, type DownRow, type Folded } from "./repLinkDown";
import { freshRepLink, loadRepLink, loadRepLinkTick, phoneLink, repPhoneId, saveRepLink, saveRepLinkTick, type PhoneLink, type RepLinkState } from "./repLinkState";
import {
  devicesHere, devName, idOf, LIST_NAME, listMembers, lostHere, planPut, renName, reviewHeld, sesName, sessionsToPut, signedOf, wantedDevices, wantedList, wantedRenewals, identityOf,
  type DeviceCookies, type HeldUp, type UpDevice, type UpKind, type UpNote, type UpSession, type WantedUp,
} from "./repLinkUp";
import { moveModeDevices } from "./repModeMove";
import { EDIT_FIELDS, openedRecently } from "./repSync";
import { ACCOUNTS_KEY, applyRepWorkspace, CLIENTS_KEY, readStores, recordHash, REP_BASE_KEY, type StoreValues } from "./repWorkspace";
import { isSignedInSession } from "./sessionTicket";

const GROUP_RECS = 50;
const GROUP_CHARS = 650_000;
/** The server's limit of one sealed record (packages/sync-cloud/src/base.ts MAX_DATA_CHARS). */
const RECORD_CHARS = 1_200_000;
const MAX_PAGES = 60;
/** Both sides compared with the server, and every session read, this often. */
const REVIEW_MS = 30 * 60_000;
const SESSIONS_MS = 30 * 60_000;
/** … and this soon after a device of his went out: the operator's answer comes with it. */
const ANSWER_MS = 90_000;
const SESSION_SLICE = 25;
/** The devices he opened a moment ago are read again this often (at once when he comes back to the app). */
const OPENED_MS = 40_000;
/** The list goes at once when a device came, went, or was signed into; when only the operator's versions moved, this often. */
const LIST_MS = 5 * 60_000;
const REPORT_MS = 30 * 60_000;
const REPORT_MIN_MS = 2 * 60_000;
/** A cancelled link (or another phone took his name) is asked again this often - never every few seconds. */
const STOPPED_MS = 30 * 60_000;

export interface PhoneRound {
  /** The operator's side speaks the second version: the first one is not used on this phone any more. */
  v2: boolean;
  /** His data changed here: the open page reads it again. */
  changed: boolean;
  /** Records that went out. */
  sent: number;
  skipped?: "no-link" | "stopped";
  error?: string;
}

export interface PhoneRoundOptions {
  /** The background page (the app is closed): no browsers, no screen. */
  background?: boolean;
  /** He is not in the middle of something: his data may be written. */
  idle?: () => boolean;
  /** «أرسل الآن»: everything is looked at now. */
  force?: boolean;
  /** Weak internet (his button): the long read of all the sign-ins waits; what he just did goes. */
  light?: boolean;
  /** He came back to the app (from a device's browser, say): what he opened is read now. */
  back?: boolean;
  /** The background page only: the app came to the screen - it goes on from here (asked before each request). */
  stop?: () => boolean;
  now?: Date;
  fetchFn?: FetchFn;
}

interface Ctx {
  link: PhoneLink;
  phone: string;
  keys: RepLinkKeys;
  state: RepLinkState;
  now: Date;
  background: boolean;
  force: boolean;
  light: boolean;
  back: boolean;
  stop: () => boolean;
  idle: () => boolean;
  fetchFn: FetchFn;
  sent: number;
  changed: boolean;
}

type Fail = Extract<CfResult<unknown>, { ok: false }>;
class RoundStopped extends Error {
  constructor(readonly fail: Fail) {
    super(fail.message);
  }
}
/** The app in front took over: nothing went wrong. */
class Yielded extends Error {}

const due = (at: string | undefined, ms: number, now: Date) => {
  const age = at ? now.getTime() - Date.parse(at) : Infinity;
  // a time in the future (the phone's clock was wrong) is no reason to wait for it
  return !(age >= -60_000 && age < ms);
};

async function ask<T>(ctx: Ctx, method: "GET" | "POST", path: string, opts: { body?: unknown; query?: Record<string, string | number> } = {}): Promise<T> {
  if (ctx.stop()) throw new Yielded();
  const got = await cfCall<T>({ url: ctx.link.url, secret: ctx.link.token }, method, path, ctx.fetchFn, { ...opts, query: { ...opts.query, p: ctx.phone } });
  if (!got.ok) throw new RoundStopped(got);
  return got.value;
}

const textOf = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** A store as it is now, parsed again only when its text changed - READ ONLY (a round every few seconds that finds nothing must cost nothing). */
const seen = new Map<string, { raw: string | null; value: unknown }>();
function storeOf(key: string): unknown {
  const raw = textOf(key);
  const have = seen.get(key);
  if (have && have.raw === raw) return have.value;
  let value: unknown;
  try {
    value = raw ? JSON.parse(raw) : undefined;
  } catch {
    value = undefined;
  }
  seen.set(key, { raw, value });
  return value;
}
/** The stores what he sends is made from. */
const hisStores = (): StoreValues => ({ [ACCOUNTS_KEY]: storeOf(ACCOUNTS_KEY), [CLIENTS_KEY]: storeOf(CLIENTS_KEY) });
/** What the operator last gave him. */
const givenBase = (): StoreValues | null => {
  const base = storeOf(REP_BASE_KEY);
  return base && typeof base === "object" && !Array.isArray(base) ? (base as StoreValues) : null;
};

type DeviceRec = { id: string; name?: string; deletedAt?: string; archivedAt?: string } & Record<string, unknown>;
const devicesNow = (): DeviceRec[] => {
  const list = storeOf(ACCOUNTS_KEY);
  return (Array.isArray(list) ? (list as DeviceRec[]) : []).filter((a) => a && typeof a.id === "string" && !a.deletedAt);
};
const liveIds = (): Set<string> => new Set(devicesNow().map((a) => a.id));

/**
 * 💾 What was just written must be on the phone's disk before the note «applied» is: a phone killed in between would remember that it has what
 * it lost (the big stores go to the disk a moment later than the small notes - bigStorage.ts).
 */
async function onDisk(): Promise<void> {
  const store = bigStore();
  if (store && !(await store.flush().catch(() => false))) throw new Error("تعذّر الحفظ على ذاكرة الهاتف - تُعاد وحدها");
}

// ---------------------------------------------------------------- what the operator gave him

interface PulledRow {
  k: string;
  kind: DownKind;
  seq: number;
  h: string;
  at: string;
  d: boolean;
  data: string;
}

/** Every record after `after`. A page that fails leaves the ones before it (they are applied; the next round goes on from there). */
async function pullAll(ctx: Ctx, after: number, query: Record<string, string>): Promise<{ rows: PulledRow[]; seq: number; reset: boolean; failed?: RoundStopped }> {
  const rows: PulledRow[] = [];
  let seq = after;
  for (let page = 0; page < MAX_PAGES; page++) {
    try {
      const got = await ask<{ rows: PulledRow[]; seq: number; more: boolean; reset?: boolean }>(ctx, "GET", "/v1/r2/pull", { query: { after: seq, got: ctx.state.cur, ...query } });
      if (got.reset) return { rows: [], seq: 0, reset: true };
      rows.push(...got.rows);
      seq = got.seq;
      if (!got.more) return { rows, seq, reset: false };
    } catch (err) {
      if (err instanceof RoundStopped && rows.length > 0) return { rows, seq, reset: false, failed: err };
      throw err;
    }
  }
  return { rows, seq, reset: false };
}

/** Every record name this phone can speak of, by its key on the server (a name itself is never there). */
async function keysOfNames(ctx: Ctx): Promise<Map<string, string>> {
  const names = new Set<string>([LIST_NAME, INDEX_NAME, MAIN_NAME, RATES_NAME, KNOWN_NAME, INBOX_NAME, ...Object.keys(ctx.state.sent), ...Object.keys(ctx.state.have)]);
  for (const id of liveIds()) for (const name of [devName(id), sesName(id), renName(id)]) names.add(name);
  const out = new Map<string, string>();
  for (const name of names) out.set(name, await recKey(ctx.keys, name));
  return out;
}

async function openRows(ctx: Ctx, rows: PulledRow[]): Promise<{ opened: DownRow[]; unread: number }> {
  if (rows.length === 0) return { opened: [], unread: 0 };
  const nameAt = new Map([...(await keysOfNames(ctx))].map(([name, k]) => [k, name]));
  const pacer = makePacer(ctx.background ? undefined : pagePace());
  const opened: DownRow[] = [];
  let unread = 0;
  for (const r of rows) {
    await pacer.tick();
    const base = { kind: r.kind, seq: r.seq, h: r.h };
    if (r.d) {
      opened.push({ ...base, name: nameAt.get(r.k) ?? null, d: true, value: null });
      continue;
    }
    try {
      const got = await openRec(ctx.keys, r.data, r.k);
      opened.push({ ...base, name: got.name, d: false, value: got.value });
    } catch {
      unread += 1;
    }
  }
  return { opened, unread };
}

/** His app's copy (name, percent, permissions, the add form's fingerprints) follows the records; the link itself stays. */
function followCopy(fold: Folded, at: string): void {
  const copy = loadRepCopy();
  if (!copy) return;
  const accounts = fold.base ? devicesNow() : null;
  const rates = fold.base ? Object.fromEntries(Object.entries((fold.base.starnet_currencies_v1 ?? {}) as Record<string, { rateFromUsd?: number }>).flatMap(([code, c]) => (typeof c?.rateFromUsd === "number" ? [[code, c.rateFromUsd]] : []))) : null;
  const next: RepCopy = {
    ...copy,
    ...(fold.main ? { repName: fold.main.repName, commissionPercent: fold.main.commissionPercent, permissions: fold.main.permissions, ...(fold.main.callTurn ? { callTurn: fold.main.callTurn } : {}) } : {}),
    ...(fold.known ? { known: fold.known } : {}),
    // names only: the devices themselves are in the app's own store
    ...(accounts ? { devices: accounts.map((a) => ({ account: { id: a.id, name: a.name ?? "" } as RepCopy["devices"][number]["account"], entries: [] })) } : {}),
    ...(rates ? { rates } : {}),
    sentAt: at > copy.sentAt ? at : copy.sentAt,
  };
  saveRepCopy(next);
}

/** Lays what came over this phone's data. Throws when the phone has no room (nothing is counted as applied then). */
function applyFold(ctx: Ctx, fold: Folded, newest: string): void {
  const { state } = ctx;
  const rejected = fold.main?.rejected ?? state.rejected ?? {};
  if (fold.base) {
    if (!applyRepWorkspace(fold.base, rejected, EDIT_FIELDS)) throw new Error("ذاكرة الهاتف ممتلئة - لم يُحفظ ما أرسله المسؤول");
    const given = new Set((fold.base[ACCOUNTS_KEY] as { id: string }[]).map((a) => a.id));
    // 👯 a device of his that the operator gave him too: one of the two stays
    const twins = absorbTwins(readStores(), given);
    if (twins.moved.length > 0) {
      for (const [key, value] of Object.entries(twins.stores)) window.localStorage.setItem(key, JSON.stringify(value));
      state.moves = [...(state.moves ?? []), ...twins.moved.map(({ from, to }) => ({ from, to }))];
      announce(`👯 ${twins.moved.length === 1 ? `الجهاز «${twins.moved[0]!.name}» كان` : `${twins.moved.length} أجهزة كانت`} عندك مرتين - بقي جهاز المسؤول ومعه زبونك`);
    }
    // the operator's values are not the rep's changes (lib/liveSync.ts)
    markLiveSyncRebaseline();
    if (fold.removed.length > 0) state.gone = [...new Set([...(state.gone ?? []), ...fold.removed])];
    ctx.changed = true;
  }
  if (fold.main) state.rejected = fold.main.rejected;
  if (fold.base || fold.main || fold.known) followCopy(fold, newest);
  if (fold.inbox) {
    if (!storeInbox(fold.inbox, newest, ctx.now)) throw new Error("ذاكرة الهاتف ممتلئة - لم يُحفظ ما أرسله المسؤول");
    ctx.changed = true;
  }
  for (const [name, h] of Object.entries(fold.applied)) {
    if (h) state.have[name] = h;
    else delete state.have[name];
  }
  // a device that left with the list has no version here any more (its own «gone» record may come later, or never)
  for (const id of fold.removed) delete state.have[devName(id)];
  if (fold.listed) state.listed = true;
  if (!fold.base) return;
  state.base = recordHash(textOf(REP_BASE_KEY));
  window.dispatchEvent(new Event(REP_WORKSPACE_EVENT));
}

let baseChecked = false;
/**
 * 🧾 Once per start of the app: the note says up to where the operator's records were laid down - is what they were laid on still here? A disk
 * that lost the last save would otherwise go on with older data for ever, «everything applied». It is read whole again then.
 */
function checkBase(state: RepLinkState): void {
  if (baseChecked) return;
  baseChecked = true;
  if (state.base !== undefined && state.base !== recordHash(textOf(REP_BASE_KEY))) Object.assign(state, { cur: 0, have: {} });
}

/** 🩹 A device of the operator's that is not on this phone any more though it was given (he restored an old backup, say): it comes back. */
function bringBack(ctx: Ctx): void {
  const base = givenBase();
  if (!base || !ctx.state.listed || lostHere({ [ACCOUNTS_KEY]: storeOf(ACCOUNTS_KEY) }, base).length === 0) return;
  if (!applyRepWorkspace(base, ctx.state.rejected ?? {}, EDIT_FIELDS)) throw new Error("ذاكرة الهاتف ممتلئة - لم تُحفظ أجهزتك");
  ctx.changed = true;
  window.dispatchEvent(new Event(REP_WORKSPACE_EVENT));
}

/** 📥 What changed for him since the last round. */
async function takeDown(ctx: Ctx): Promise<void> {
  const { state } = ctx;
  checkBase(state);
  let got = await pullAll(ctx, state.cur, ctx.background ? { skip: "ses" } : {});
  if (got.reset) {
    // the server's database is new: everything is read, and sent, from the first record
    Object.assign(state, { cur: 0, curSes: 0, have: {}, sent: {}, sesAt: {}, notes: {} });
    got = await pullAll(ctx, 0, ctx.background ? { skip: "ses" } : {});
  }
  // the sign-ins the background page left for the app
  const late = !ctx.background && state.curSes < state.cur ? (await pullAll(ctx, state.curSes, { only: "ses" })).rows : [];
  const main = got.rows.filter((r) => r.kind !== "ses");
  const { opened, unread } = await openRows(ctx, main);
  if (main.length > 0) {
    const fold = foldDown(opened, givenBase(), ctx.link.repId);
    applyFold(ctx, fold, main.reduce((max, r) => (r.at > max ? r.at : max), ""));
    if (unread > 0) state.unread = unread;
    else if (opened.some((r) => !r.d)) delete state.unread;
  }
  bringBack(ctx);
  if (ctx.changed) await onDisk();
  const from = state.cur;
  state.cur = got.seq;
  if (!ctx.background) {
    const bySession = new Map([...late, ...got.rows.filter((r) => r.kind === "ses")].map((r) => [r.k, r]));
    if (bySession.size === 0 || (await takeSessions(ctx, [...bySession.values()]))) state.curSes = got.seq;
    else state.curSes = Math.min(state.curSes, from);
  }
  saveRepLink(state);
  if (got.failed) throw got.failed;
}

/** 🔑 The sign-ins the operator gave: only into a device that is signed out here. False = the browsers did not answer (tried again). */
async function takeSessions(ctx: Ctx, rows: PulledRow[]): Promise<boolean> {
  if (!isRunningInAndroidApp()) return true;
  const { opened } = await openRows(ctx, rows.filter((r) => !r.d));
  const here = liveIds();
  const wanted = opened.flatMap((r) => (r.name && here.has(idOf(r.name)) ? [{ id: idOf(r.name), s: r.value as UpSession }] : [])).filter((x) => isSignedInSession(x.s?.c));
  for (let i = 0; i < wanted.length; i += SESSION_SLICE) {
    const part = wanted.slice(i, i + SESSION_SLICE);
    let failed = false;
    const mine = await exportAccountSessions(part.map((x) => x.id), false, { onError: () => (failed = true) });
    if (failed) return false;
    const take = part.filter((x) => !isSignedInSession(mine[x.id]));
    if (take.length === 0) continue;
    const pack: Record<string, DeviceCookies> = {};
    for (const { id, s } of take) {
      pack[id] = s.c;
      if (s.m && Object.keys(s.m).length > 0) pack[`mail:${id}`] = s.m;
    }
    if (!(await importAccountSessions(pack)).ok) return false;
    for (const { id } of take) ctx.state.signed[id] = 1;
  }
  return true;
}

/** 🧹 The browsers the background page could not reach: a device that left loses its sign-in; a twin's sign-in moves to the one that stayed. */
async function tidyBrowsers(ctx: Ctx): Promise<void> {
  const { state } = ctx;
  if (ctx.background || !isRunningInAndroidApp() || (!state.gone?.length && !state.moves?.length)) return;
  const here = liveIds();
  for (const { from, to } of state.moves ?? []) {
    const both = await exportAccountSessions([from, to], true);
    if (here.has(to) && isSignedInSession(both[from]) && !isSignedInSession(both[to])) {
      const pack: Record<string, DeviceCookies> = { [to]: both[from]! };
      if (both[`mail:${from}`]) pack[`mail:${to}`] = both[`mail:${from}`]!;
      if (!(await importAccountSessions(pack)).ok) return;
      state.signed[to] = 1;
    }
    if (!here.has(from)) await deleteIsolatedAccountSession(from);
    delete state.signed[from];
  }
  for (const id of state.gone ?? []) {
    // back again meanwhile: its sign-in stays
    if (here.has(id)) continue;
    await deleteIsolatedAccountSession(id);
    delete state.signed[id];
    delete state.sesAt[id];
  }
  delete state.gone;
  delete state.moves;
  saveRepLink(state);
}

// ---------------------------------------------------------------- what he sends

interface OutRec {
  /** Null = a record this phone has no name for (only taken away). */
  name: string | null;
  k: string;
  kind: UpKind;
  v: string;
  /** Absent = taken away. */
  value?: unknown;
}

/** Sends records in small groups; each group confirmed is remembered at once. Throws on the first group that fails. */
async function putRecs(ctx: Ctx, recs: OutRec[]): Promise<void> {
  if (recs.length === 0) return;
  const { state, keys } = ctx;
  if (state.pausedUntil && ctx.now.toISOString() < state.pausedUntil) return;
  const pacer = makePacer(ctx.background ? undefined : pagePace());
  let group: { rec: OutRec; h: string; wire: Record<string, unknown> }[] = [];
  let chars = 0;
  const flush = async () => {
    if (group.length === 0) return;
    try {
      await ask(ctx, "POST", "/v1/r2/put", { body: { recs: group.map((g) => g.wire) } });
    } catch (err) {
      if (err instanceof RoundStopped && err.fail.code === "day_limit") state.pausedUntil = `${new Date(ctx.now.getTime() + 86_400_000).toISOString().slice(0, 10)}T00:05:00.000Z`;
      saveRepLink(state);
      throw err;
    }
    delete state.pausedUntil;
    for (const { rec, h } of group) {
      if (rec.name === null) continue;
      if (rec.value === undefined) delete state.sent[rec.name];
      else state.sent[rec.name] = { h, v: rec.v };
      if (rec.kind === "ses" && rec.value !== undefined) state.sesAt[idOf(rec.name)] = ctx.now.toISOString();
      // his device went out: the operator's answer is read soon
      if (rec.kind === "dev" && rec.value !== undefined) state.mineAt = new Date(ctx.now.getTime() - REVIEW_MS + ANSWER_MS).toISOString();
    }
    ctx.sent += group.length;
    saveRepLink(state);
    group = [];
    chars = 0;
  };
  for (const rec of recs) {
    await pacer.tick();
    const gone = rec.value === undefined;
    const data = gone ? "" : await sealRec(keys, rec.name!, rec.value);
    // one record the server could never take must not stop the others
    if (data.length > RECORD_CHARS) continue;
    const h = await contentHash(keys, gone ? "gone" : rec.v);
    if (group.length >= GROUP_RECS || (group.length > 0 && chars + data.length > GROUP_CHARS)) await flush();
    group.push({ rec, h, wire: { k: rec.k, kind: rec.kind, h, data, ...(gone ? { d: true } : {}) } });
    chars += data.length + 200;
  }
  await flush();
}

async function outOf(ctx: Ctx, wanted: Record<string, WantedUp>, kinds: UpKind[]): Promise<OutRec[]> {
  const plan = planPut(wanted, ctx.state.sent, kinds);
  const out: OutRec[] = [];
  for (const name of plan.put) out.push({ name, k: await recKey(ctx.keys, name), kind: wanted[name]!.kind, v: wanted[name]!.v, value: wanted[name]!.value });
  for (const name of plan.gone) out.push({ name, k: await recKey(ctx.keys, name), kind: (name === LIST_NAME ? "lst" : name.slice(0, name.indexOf(":"))) as UpKind, v: "" });
  return out;
}

/** 📱 What he typed in «📱 أجهزة للإرسال» (it went out only as files through the bot) joins his app's own devices (repModeMove.ts). */
async function takeOldSender(ctx: Ctx): Promise<void> {
  const list = loadRepModeDevices();
  if (!list.some((d) => !d.sentAt) || !(ctx.background || ctx.force || ctx.idle())) return;
  const got = moveModeDevices(readStores(), list, ctx.now);
  if (!got) return;
  for (const [key, value] of Object.entries(got.stores)) window.localStorage.setItem(key, JSON.stringify(value));
  await onDisk();
  saveRepModeDevices(got.left);
  if (got.moved.length > 0) ctx.changed = true;
}

/** 📤 His devices, his customers' names, his renewal requests. */
async function sendRecords(ctx: Ctx): Promise<void> {
  const wanted = { ...wantedDevices(hisStores(), givenBase()), ...wantedRenewals(loadRenewStates()) };
  await putRecs(ctx, await outOf(ctx, wanted, ["dev", "ren"]));
}

let openedRead = 0;

/** 🔑 The sign-ins: the devices he opened now, and all of them every half hour - in slices, going on after the app was closed. */
async function sendSessions(ctx: Ctx): Promise<void> {
  if (ctx.background || !isRunningInAndroidApp()) return;
  const { state } = ctx;
  const devices = new Map(devicesNow().filter((a) => !a.archivedAt).map((a) => [a.id, a]));
  const again = ctx.back || ctx.force || Math.abs(ctx.now.getTime() - openedRead) >= OPENED_MS;
  const opened = again ? openedRecently([...devices.keys()], loadRecentLog(), ctx.now) : [];
  if (opened.length > 0) openedRead = ctx.now.getTime();
  if (!state.walk?.length && (ctx.force || due(state.sessAt, SESSIONS_MS, ctx.now))) state.walk = [...devices.keys()];
  const first = new Set(opened);
  const queue = [...opened, ...(state.walk ?? []).filter((id) => devices.has(id) && !first.has(id))];
  // signed out, or gone from this phone: the operator's phones must not take an old sign-in
  const over = Object.keys(state.sent).filter((name) => name.startsWith("ses:") && (!devices.has(idOf(name)) || state.signed[idOf(name)] === 0));
  await putRecs(ctx, await Promise.all(over.map(async (name) => ({ name, k: await recKey(ctx.keys, name), kind: "ses" as const, v: "" }))));
  for (let i = 0; i < queue.length; i += SESSION_SLICE) {
    // the devices he just opened go now; the long read waits while he uses the app (and for a better internet)
    if (i >= opened.length && !ctx.force && (ctx.light || !ctx.idle())) break;
    const ids = queue.slice(i, i + SESSION_SLICE);
    let failed = false;
    const read = await exportAccountSessions(ids, true, { onError: () => (failed = true) });
    if (failed) break;
    const picks = sessionsToPut(read, state.sent, state.sesAt, state.signed, first, ctx.now);
    state.signed = signedOf(ids, read, state.signed);
    const recs: OutRec[] = [];
    for (const p of picks) {
      const mail = read[`mail:${p.id}`];
      const value: UpSession = { c: read[p.id]!, ...(mail && Object.keys(mail).length > 0 ? { m: mail } : {}), i: identityOf(devices.get(p.id)!), ...(p.fresh ? { f: 1 } : {}) };
      recs.push({ name: sesName(p.id), k: await recKey(ctx.keys, sesName(p.id)), kind: "ses", v: p.v, value });
    }
    await putRecs(ctx, recs);
    if (state.walk) {
      const did = new Set(ids);
      state.walk = state.walk.filter((id) => !did.has(id) && devices.has(id));
      if (state.walk.length === 0) {
        delete state.walk;
        state.sessAt = ctx.now.toISOString();
      }
    }
    saveRepLink(state);
  }
}

/** 📋 The list of what is on this phone. False = it differs from the one sent, and waits. */
async function sendList(ctx: Ctx): Promise<boolean> {
  const { state } = ctx;
  const list = wantedList(devicesHere(hisStores(), givenBase()), state.have, state.signed);
  const members = listMembers(list);
  if (state.sent[LIST_NAME]?.v === list.v) return true;
  if (state.sent[LIST_NAME] && state.listMembers === members && !ctx.force && !due(state.listAt, LIST_MS, ctx.now)) return false;
  await putRecs(ctx, [{ name: LIST_NAME, k: await recKey(ctx.keys, LIST_NAME), kind: "lst", v: list.v, value: list.value }]);
  if (state.sent[LIST_NAME]?.v !== list.v) return false;
  state.listMembers = members;
  state.listAt = ctx.now.toISOString();
  saveRepLink(state);
  return true;
}

/** What the last round that had nothing left to send was made from: the same again = nothing to look at. */
let settled: { texts: (string | null)[]; state: string } | null = null;
const madeFrom = () => [ACCOUNTS_KEY, CLIENTS_KEY, REP_BASE_KEY, RENEW_STATES_KEY].map(textOf);

/** 🔎 Both sides against the server, record by record: what is missing there goes again, what is missing here is read again. */
async function review(ctx: Ctx): Promise<void> {
  const { state } = ctx;
  if (!ctx.force && !due(state.mineAt, REVIEW_MS, ctx.now)) return;
  const got = await ask<{ up: HeldUp[]; down: { k: string; kind: DownKind; h: string; d: boolean; seq: number }[] }>(ctx, "GET", "/v1/r2/mine");
  const names = await keysOfNames(ctx);
  const { forget, strangers } = reviewHeld(got.up, state.sent, names);
  for (const name of forget) delete state.sent[name];
  // the operator's answers
  const nameAt = new Map([...names].map(([name, k]) => [k, name]));
  const notes: Record<string, UpNote> = {};
  let badKey = false;
  for (const r of got.up) {
    const name = nameAt.get(r.k);
    if (!r.note) continue;
    if (r.note === "!key") {
      badKey = true;
      continue;
    }
    if (!name?.startsWith("dev:")) continue;
    try {
      notes[idOf(name)] = (await openRec<UpNote>(ctx.keys, r.note)).value;
    } catch {
      // an answer sealed with an older code: the next one replaces it
    }
  }
  state.notes = notes;
  if (badKey) state.badKey = true;
  else delete state.badKey;
  // what the operator gave that is not here (or in another version)
  const mine: Record<string, string> = {};
  for (const [name, h] of Object.entries(state.have)) mine[names.get(name) ?? (await recKey(ctx.keys, name))] = h;
  const from = readAgainFrom(got.down, mine);
  if (from !== null) state.cur = Math.min(state.cur, from);
  state.mineAt = ctx.now.toISOString();
  saveRepLink(state);
  if (strangers.length > 0) await putRecs(ctx, strangers.map((s) => ({ name: null, k: s.k, kind: s.kind, v: "" })));
}

/** How this phone is doing - the operator's sheet shows it (sealed: only his phones read it). */
export interface PhoneReport {
  app: string;
  at: string;
  devices: number;
  own: number;
  signed: number;
  /** Not looked at yet (the app was not opened since). */
  unknown: number;
  /** Still to read / to send. */
  left: number;
  /** Made by the background page. */
  bg: boolean;
  /** His phone syncs with the app closed too. */
  on?: boolean;
  /** This phone's own key: a copy file (the reserve way) opens on it alone. */
  pk: string;
  unread?: number;
  err?: string;
  errAt?: string;
}
export const REPORT_NAME = "state";

/** An error worth telling the operator: it lasted, and it is not just «no internet» (his phone could not tell it then either). */
const lasting = (tick: { error?: string; errorAt?: string }, now: Date) => Boolean(tick.error && !tick.error.startsWith("لا اتصال") && due(tick.errorAt, REPORT_MIN_MS, now));

async function sendReport(ctx: Ctx): Promise<void> {
  const { state } = ctx;
  // (the devices are counted only when the report is due)
  if (!due(state.reportAt, REPORT_MIN_MS, ctx.now)) return;
  const here = devicesHere(hisStores(), givenBase()).filter((d) => !d.archived);
  const tick = loadRepLinkTick();
  const report: PhoneReport = {
    app: CURRENT_COMMIT,
    at: ctx.now.toISOString(),
    devices: here.length,
    own: here.filter((d) => d.own).length,
    signed: here.filter((d) => state.signed[d.id] === 1).length,
    unknown: here.filter((d) => state.signed[d.id] === undefined).length,
    left: state.walk?.length ?? 0,
    bg: ctx.background,
    on: ctx.background || loadLinkBackgroundWanted(),
    pk: ensureRepPhoneKey(),
    ...(state.unread ? { unread: state.unread } : {}),
    ...(lasting(tick, ctx.now) ? { err: tick.error, errAt: tick.errorAt } : {}),
  };
  const { at: _at, bg: _bg, left: _left, ...steady } = report;
  void [_at, _bg, _left];
  const sig = recordHash(steady);
  if (state.report === sig && !due(state.reportAt, REPORT_MS, ctx.now)) return;
  await ask(ctx, "POST", "/v1/r2/state", { body: { data: await sealRec(ctx.keys, REPORT_NAME, report) } });
  state.report = sig;
  state.reportAt = ctx.now.toISOString();
  saveRepLink(state);
}

// ---------------------------------------------------------------- the round

const STOP_WORDS: Record<NonNullable<RepLinkState["stopped"]>, string> = {
  revoked: "أُلغي ربط هاتفك من المسؤول - اطلب منه ربطًا جديدًا",
  other_phone: "رُبط هاتف آخر باسمك فتوقف هذا الهاتف - إن كان هذا هاتفك اطلب من المسؤول ربطًا جديدًا",
};
export const stopWords = (why: NonNullable<RepLinkState["stopped"]>) => STOP_WORDS[why];
const WRONG_CODE = "رمز هاتفك ليس رمزك عند المسؤول - اطلب منه ربطًا جديدًا";

/** Something only the operator can fix (his link stopped, or his code is another one), in words - cheap enough for his home page. */
export function phoneLinkTrouble(): string | null {
  const link = phoneLink();
  const state = loadRepLink();
  if (!link || state.mark !== linkMark(link.token, link.code)) return null;
  if (state.stopped) return STOP_WORDS[state.stopped];
  return state.unread || state.badKey ? WRONG_CODE : null;
}

/** 📱 What the chip on a device says while the operator does not have it from him yet, or did not accept it. Not in it = nothing to say. */
export function phonePending(): Map<string, string> {
  const { notes, sent } = loadRepLink();
  const out = new Map<string, string>();
  for (const [name, w] of Object.entries(wantedDevices(hisStores(), givenBase()))) {
    const id = idOf(name);
    const note = notes[id];
    if (note?.s === "no") out.set(id, `🚫 لم يقبله المسؤول${note.why ? `: ${note.why}` : ""}`);
    else if (sent[name]?.v !== w.v) out.set(id, "⏳ في الطريق إلى المسؤول");
    else if (!note && (w.value as UpDevice).g !== 1) out.set(id, "⏳ ينتظر هاتف المسؤول");
  }
  return out;
}

/** What the rep's own screen says about his link (from what this phone holds - no request). */
export interface PhoneLinkView {
  linked: boolean;
  /** Why it stopped, in words. */
  stopped: string | null;
  /** The operator's side speaks this version: his devices came over it. */
  listed: boolean;
  /** His code is not the one the operator has for him. */
  wrongCode: boolean;
  devices: number;
  /** Names of the devices that are signed out here. */
  signedOut: string[];
  /** Sign-ins still to read. */
  left: number;
  /** Devices and requests of his that the server does not have yet. */
  waiting: number;
  refused: { name: string; why: string }[];
  /** This phone last took everything of the operator's / the last round without an error. */
  lastOkAt: string | null;
  error: string | null;
  errorAt: string | null;
}

export function phoneLinkView(): PhoneLinkView {
  const link = phoneLink();
  const state = loadRepLink();
  const tick = loadRepLinkTick();
  const mine = Boolean(link && state.mark === linkMark(link.token, link.code));
  const listed = mine && state.listed === true;
  const names = new Map(devicesNow().map((a) => [a.id, String(a.name || "جهاز")]));
  const here = link ? devicesHere(hisStores(), givenBase()).filter((d) => !d.archived) : [];
  const plan = listed ? planPut({ ...wantedDevices(hisStores(), givenBase()), ...wantedRenewals(loadRenewStates()) }, state.sent, ["dev", "ren"]) : { put: [], gone: [] };
  return {
    linked: link !== null,
    stopped: mine && state.stopped ? STOP_WORDS[state.stopped] : null,
    listed,
    wrongCode: mine && Boolean(state.unread || state.badKey),
    devices: here.length,
    signedOut: here.filter((d) => state.signed[d.id] === 0).map((d) => names.get(d.id) ?? "جهاز"),
    left: listed ? (state.walk?.length ?? 0) : 0,
    waiting: plan.put.length + plan.gone.length,
    refused: listed ? Object.entries(state.notes).flatMap(([id, n]) => (n.s === "no" && names.has(id) ? [{ name: names.get(id)!, why: n.why ?? "" }] : [])).sort((a, b) => a.name.localeCompare(b.name, "ar")) : [],
    lastOkAt: mine ? (tick.lastOkAt ?? null) : null,
    error: mine ? (tick.error ?? null) : null,
    errorAt: mine ? (tick.errorAt ?? null) : null,
  };
}

let line: Promise<unknown> = Promise.resolve();

/** One round, after the one that is running (a button never runs beside the app's own round). Never throws. */
export function runRepLinkRound(opts: PhoneRoundOptions = {}): Promise<PhoneRound> {
  const next = line.then(() => round(opts));
  line = next.catch(() => undefined);
  return next;
}

async function round(opts: PhoneRoundOptions): Promise<PhoneRound> {
  const link = phoneLink();
  if (!link) return { v2: false, changed: false, sent: 0, skipped: "no-link" };
  const now = opts.now ?? new Date();
  const mark = linkMark(link.token, link.code);
  let state = loadRepLink();
  if (state.mark !== mark) state = freshRepLink(mark, state);
  if (state.stopped && !opts.force && !due(state.stoppedAt, STOPPED_MS, now)) return { v2: state.listed === true || state.stopped === "other_phone", changed: false, sent: 0, skipped: "stopped", error: STOP_WORDS[state.stopped] };
  const phone = await repPhoneId();
  if (!phone) return { v2: state.listed === true, changed: false, sent: 0, error: "ذاكرة الهاتف لا تحفظ شيئًا - أفرغ مساحة ثم افتح التطبيق" };
  const background = Boolean(opts.background);
  const ctx: Ctx = {
    link,
    phone,
    keys: await repLinkKeys(link.repId, link.code, link.token),
    state,
    now,
    background,
    force: Boolean(opts.force),
    light: Boolean(opts.light),
    back: Boolean(opts.back),
    stop: opts.stop ?? (() => false),
    idle: opts.idle ?? (() => true),
    fetchFn: opts.fetchFn ?? timedFetch,
    sent: 0,
    changed: false,
  };
  const tick = { ...loadRepLinkTick(), lastTryAt: now.toISOString() };
  const done = (error?: string): PhoneRound => {
    const { error: _e, errorAt: _a, ...rest } = tick;
    void [_e, _a];
    saveRepLinkTick(error ? { ...tick, error, errorAt: tick.error === error && tick.errorAt ? tick.errorAt : now.toISOString() } : { ...rest, lastOkAt: now.toISOString() });
    return { v2: ctx.state.listed === true, changed: ctx.changed, sent: ctx.sent, ...(error ? { error } : {}) };
  };
  try {
    // his screens are written only while he is not in the middle of something (a new phone has no screens yet)
    if (background || ctx.force || ctx.idle() || !givenBase()) await takeDown(ctx);
    if (state.stopped) {
      delete state.stopped;
      delete state.stoppedAt;
      saveRepLink(state);
    }
    // the operator's phone does not speak this version yet: the first one goes on (repSyncRun.ts)
    if (!state.listed) return done(state.unread ? WRONG_CODE : undefined);
    await tidyBrowsers(ctx);
    await takeOldSender(ctx);
    const quiet = () => {
      const texts = madeFrom();
      return !ctx.force && settled !== null && settled.state === JSON.stringify(state) && settled.texts.every((t, i) => t === texts[i]);
    };
    if (!quiet()) await sendRecords(ctx);
    await review(ctx);
    await sendSessions(ctx);
    if (!quiet()) {
      const texts = madeFrom();
      settled = (await sendList(ctx)) && !state.pausedUntil ? { texts, state: JSON.stringify(state) } : null;
    }
    await sendReport(ctx);
    return done(state.unread || state.badKey ? WRONG_CODE : undefined);
  } catch (err) {
    if (err instanceof Yielded) return { v2: state.listed === true, changed: ctx.changed, sent: ctx.sent };
    if (err instanceof RoundStopped) {
      const code = err.fail.code;
      // «replaced» = a new link was made for him. An older server knows nothing of these addresses and answers «unauthorized»: no cancelled link
      const why = code === "revoked" || code === "replaced" || (code === "unauthorized" && state.listed) ? "revoked" : code === "other_phone" ? "other_phone" : null;
      if (why) {
        // said once: his devices stay on his phone, and nothing on the screen would tell him that they stopped moving
        if (state.stopped !== why) announce(`🔗 توقفت المزامنة مع المسؤول\n${STOP_WORDS[why]}`, "/settings", now.getTime());
        state.stopped = why;
        state.stoppedAt = now.toISOString();
        saveRepLink(state);
        return { ...done(STOP_WORDS[why]), v2: state.listed === true || why === "other_phone" };
      }
      if ((code === "not_found" || code === "unauthorized") && !state.listed) return { v2: false, changed: ctx.changed, sent: ctx.sent };
      return done(err.fail.message);
    }
    return done(err instanceof Error && err.message ? err.message : "تعذّرت الجولة - تُعاد وحدها");
  }
}
