"use client";

/**
 * 🧑‍💼 The OPERATOR's side of the reps' link, one round on any phone of the team (second version, his Dec 24 2026 «إصلاح شامل… دقيقة وبدون
 * البوت»). The rules: repLinkUp.ts (what a rep sends), repLinkDown.ts (what a rep gets); the server: packages/sync-cloud/src/repLink.ts.
 *
 * A round:
 *  1. takes what the reps sent and nobody handled yet - devices, their customers, renewal requests - and answers each one (taken, already
 *     here, refused and why) once the TEAM has it too. ONE phone at a time (a lease on the server), and only a phone that holds every
 *     change of the team;
 *  2. takes the sign-ins of the reps' devices - EVERY phone for itself, never over a working one (the app only: the background page can't
 *     reach the browsers), and reads the list of what each rep's phone holds;
 *  3. gives each rep what changed in his devices, settings, rates and accounts snapshot: compared record by record with what the server
 *     holds, so the phone that writes sends only what differs - any phone continues what another started.
 * The answers of the team's own round (every few seconds) say whether there is anything new (lib/cfHints.ts): a round with nothing to do asks
 * the server for nothing.
 *
 * Money has no record here in either direction (repLinkUp.ts, repLinkDown.ts); the first version (repSyncRun.ts) stays for a rep whose app is
 * not updated yet.
 */

import { announce } from "./appEvents";
import { savedToDisk } from "./bigStorage";
import { CURRENT_COMMIT } from "./appUpdate";
import { loadCallTurnText } from "./callIceLoad";
import { cfHints } from "./cfHints";
import { cfCall, cfOn, hasUnsent, loadCfConfig, loadCfState, recordsHere, unsentRecords, vanishedHere, type CfConfig, type CfResult } from "./cfSync";
import { businessSignature, refreshDue } from "./changeSignal";
import { loadClientStore } from "./clientStore";
import { loadDemoAccounts, loadLiveAccountIds } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { browserLinkStorage, loadLinkState, loadStamps, type LinkStorage } from "./deviceLink";
import { recordInGroup } from "./deviceSync";
import { sameDishAs } from "./duplicates";
import type { FetchFn } from "./firestoreRest";
import { checkAccountSession, exportAccountSessions, importAccountSessions, isRunningInAndroidApp } from "./localBrowser";
import { timedFetch } from "./lowNet";
import { makePacer, pagePace } from "./pacer";
import { applyIncoming } from "./repApply";
import { rejectedVersions } from "./repChanges";
import { repDeviceCode } from "./repDeviceTransfer";
import { RENEW_KEY, repInboxNow, takeRenewal } from "./repDownlinkRun";
import { loadRecentLog, RECENT_KEY } from "./recentDevices";
import { repDecisions } from "./repInbox";
import { contentHash, linkMark, openRec, recKey, repLinkKeys, sealRec, type RepLinkKeys } from "./repLinkCrypto";
import {
  changedAt, diffDown, DOWN_SOURCES, downLeaks, INBOX_NAME, INDEX_NAME, inOrder, KNOWN_NAME, tooManyLeave, wantedDeviceRecords, wantedInbox, wantedKnown, wantedSettings, whoWrites,
  type DownKind, type HeldDown, type WantedDown,
} from "./repLinkDown";
import type { PhoneReport } from "./repLinkPhone";
import { changesWord, devicesWord, extraOf, repSheet, type RepRow, type RepSheet } from "./repLinkSheet";
import {
  compareList, customerBase, devName, idOf, identityOf, LIST_NAME, payloadOf, readUpDevice, sesName, sessionStep, sessionTarget, sessionVersion, splitLeft, upOutcome,
  type DeviceCookies, type ListGaps, type UpDeviceRow, type UpKind, type UpList, type UpNote, type UpRenewal, type UpSession,
} from "./repLinkUp";
import { ACCOUNTS_CHANGED_EVENT } from "./repMenuRecords";
import { isRepWorkspace } from "./repMode";
import { listRepresentatives, loadRepresentativeStore, type Representative } from "./repStore";
import { acceptPayload, appendLog, logEntryOf, openedRecently, planIncoming, refusedDevices, refusedEntry, type RepSyncBase, type RepSyncLogEntry } from "./repSync";
import { hintsAgeMs } from "./repSyncPace";
import { loadRepSyncLog, loadRepSyncTokens, loadServerReps, saveRepSyncLog, saveServerReps, type ServerRepInfo } from "./repSyncStore";
import { ACCOUNTS_KEY, CLIENTS_KEY, readStores, type StoreValues } from "./repWorkspace";
import { isSignedInSession } from "./sessionTicket";
import { ticketFingerprint } from "./teamSessions";

/** How this app builds what a rep gets. A phone of the team with a lower number does not write for the reps while a higher one was seen. */
export const TEAM_LINK_FORMAT = 2;

const STATE_KEY = "starnet.repLinkTeam";
const DOWN_KEY = "starnet.repLinkDown";
const SES_KEY = "starnet.repLinkSes";
const LISTS_KEY = "starnet.repLinkLists";
const ANSWERS_KEY = "starnet.repLinkAnswers";
/** 👤 The reps' customers as last agreed (name + phone), one record each - business data: every phone of the team goes on from it. */
const BASE_KEY = "starnet_rep_base_v2";
const OLD_BASE_KEY = "starnet_rep_sync_base_v1";

export const REP_TEAM_EVENT = "starnet:rep-team";

const GROUP_RECS = 50;
/** One request must get through within its 60 seconds on a weak line too (as the server's own pages - packages/sync-cloud LINK_PAGE_CHARS). */
const GROUP_CHARS = 150_000;
const RECORD_CHARS = 1_200_000;
const MAX_PAGES = 40;
/** Devices written, logged and answered together. */
const BATCH = 50;
/** Without the team's hints (he is in the middle of something: no full round) the server is asked this often. */
const NO_HINTS_MS = 60_000;
/** The whole list of what a rep was given is read again this often, whatever this phone remembers. */
const WHOLE_MS = 24 * 3_600_000;
const INBOX_MS = 120_000;
const REBUILD_MS = 30 * 60_000;
const KNOWN_MS = 3 * 3_600_000;
const REPS_MS = 15 * 60_000;
/** This phone's own change should reach the team before it reaches a rep; after this long it goes anyway. */
const UNSENT_MAX_MS = 10 * 60_000;
const SESSION_SLICE = 25;
/** A phone whose app is older than another's asks again whether it may write for the reps this often. */
const OLDER_MS = 10 * 60_000;
/** Starlink is really asked (a hidden page) about this many devices in one round. */
const MAX_CHECKS = 4;
const LIVE_MS = 3 * 86_400_000;
const WAIT_SOON_MS = 60_000;
const WAIT_LATER_MS = 30 * 60_000;
const WAIT_MAX_MS = 7 * 86_400_000;
const GIVE_SESSIONS_MS = 30 * 60_000;

// ---------------------------------------------------------------- what this phone remembers

export interface TeamLinkState {
  /** Everything the reps sent up to this number was handled (by this phone or another) … */
  u?: number;
  /** … the reps whose links this phone held then: a rep linked since may have sent things before that number. */
  of?: string;
  askedAt?: number;
  lastTryAt?: string;
  lastOkAt?: string;
  error?: string;
  errorAt?: string;
  /** Devices about to leave a rep's phone, too many at once: they wait until the operator says yes. */
  leave?: Record<string, { n: number; had: number; at: string }>;
  leaveOk?: Record<string, string>;
  knownAt?: Record<string, string>;
  /** Another phone of the team runs a newer app: this one gives the reps nothing until it is updated (when it was last told so). */
  olderAt?: string;
  /** Many devices vanished on this phone at once, and he did not say yet whether he deleted them: it gives the reps nothing meanwhile. */
  lost?: { n: number; had: number };
  /** Devices a rep added whose record the server does not have, as last asked («قارن وأصلح»): only his phone can send them. */
  notSent?: Record<string, { ids: string[]; at: string }>;
}

interface DownCache {
  /** Everything given to the reps up to this number is in `reps` (-1 = never read). */
  seq: number;
  /** `mine`, `away`, `again`: repLinkDown.ts `whoWrites`. */
  reps: Record<string, { mark: string; at: string; k: HeldDown; mine: Record<string, string>; away: Record<string, number>; again?: Record<string, number> }>;
}

interface WaitItem {
  repId: string;
  k: string;
  id: string;
  i?: Record<string, unknown>;
  since: string;
  triedAt: string;
  /** device = not on this phone yet · check = Starlink was not asked yet · browser = the browsers did not answer. */
  why: "device" | "check" | "browser";
}

interface SesState {
  /** Every rep's sign-ins were read up to this number … */
  cur: number;
  /** … by the links this phone held: a rep linked after that (his link reached this phone later) is read on his own, `from` = as far as it got. */
  links: Record<string, { mark: string; from?: number }>;
  u?: number;
  askedAt?: number;
  wait: WaitItem[];
  /** Devices Starlink itself said are signed in here: the ticket it said so about, and when. */
  live: Record<string, { t: string; at: string }>;
  /** The reps' sign-ins that went into this phone (the last ones, by rep). */
  took: Record<string, { name: string; at: string }[]>;
  /** When this phone last looked for sign-ins to give a rep. */
  gaveAt: Record<string, string>;
}

export interface RepListSeen {
  list: UpList;
  at: string;
}

/** The parsed value of a store, read again only when its text changed. */
const parsed = new Map<string, { raw: string | null; value: unknown }>();
function readJson<T>(key: string, fallback: T): T {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return fallback;
  }
  const have = parsed.get(key);
  if (have && have.raw === raw) return (have.value ?? fallback) as T;
  let value: unknown = null;
  try {
    value = raw ? JSON.parse(raw) : null;
  } catch {
    value = null;
  }
  if (value !== null && (typeof value !== "object" || Array.isArray(value))) value = null;
  parsed.set(key, { raw, value });
  return (value ?? fallback) as T;
}

function writeJson(key: string, value: unknown): boolean {
  try {
    const raw = JSON.stringify(value);
    if (window.localStorage.getItem(key) !== raw) window.localStorage.setItem(key, raw);
    parsed.set(key, { raw, value });
    return true;
  } catch {
    return false;
  }
}

export const loadTeamLink = (): TeamLinkState => ({ ...readJson<TeamLinkState>(STATE_KEY, {}) });
function saveTeamLink(state: TeamLinkState): void {
  writeJson(STATE_KEY, state);
  window.dispatchEvent(new Event(REP_TEAM_EVENT));
}
const loadDown = (): DownCache => readJson<DownCache>(DOWN_KEY, { seq: -1, reps: {} });
const loadSes = (): SesState => ({ cur: 0, links: {}, wait: [], live: {}, took: {}, gaveAt: {}, ...readJson<Partial<SesState>>(SES_KEY, {}) });
export const loadRepLists = (): Record<string, RepListSeen> => readJson<Record<string, RepListSeen>>(LISTS_KEY, {});
export const sessionsTaken = (repId: string) => loadSes().took[repId] ?? [];

/** What was last agreed about the reps' customers (the first version's own is read once more where this one has nothing). */
function loadBase(): RepSyncBase {
  const old = readJson<{ base?: RepSyncBase }>(OLD_BASE_KEY, {}).base;
  return { ...customerBase(old ?? {}), ...customerBase(readJson<RepSyncBase>(BASE_KEY, {})) };
}

// ---------------------------------------------------------------- one round

export interface TeamRound {
  /** Records of the reps handled here. */
  handled: number;
  /** Sign-ins that went into this phone's browsers. */
  sessions: number;
  /** Records given to the reps … */
  given: number;
  /** … the devices among them, and the ones taken off their phones. */
  devices: number;
  left: number;
  changed: boolean;
  /** Nothing went wrong, but this phone could not do its part now (what «قارن وأصلح» must say instead of «✓»). */
  held?: "behind" | "busy" | "lost";
  skipped?: "rep" | "no-cloudflare" | "no-reps";
  error?: string;
}

export interface TeamRoundOptions {
  /** The background page: no browsers. */
  background?: boolean;
  /** «🔎 قارن وأصلح» for this rep: everything of his is compared now. */
  only?: string;
  /** He decided something a rep waits for (a renewal request): the snapshots are looked at now, not in two minutes. */
  soon?: boolean;
  /** The background page only: the app came to the screen - it goes on from here (asked before each request). */
  stop?: () => boolean;
  now?: Date;
  fetchFn?: FetchFn;
}

interface LinkedRep {
  id: string;
  name: string;
  rep: Representative;
  mark: string;
  keys: RepLinkKeys;
}

interface Ctx {
  cfg: CfConfig;
  storage: LinkStorage;
  now: Date;
  background: boolean;
  only?: string;
  soon: boolean;
  stop: () => boolean;
  fetchFn: FetchFn;
  reps: Map<string, LinkedRep>;
  state: TeamLinkState;
  leased: boolean;
  out: TeamRound;
}

type Fail = Extract<CfResult<unknown>, { ok: false }>;
class RoundStopped extends Error {
  constructor(readonly fail: Fail) {
    super(fail.message);
  }
}
/** The app in front took over: nothing went wrong. */
class Yielded extends Error {}

async function ask<T>(ctx: Ctx, method: "GET" | "POST", path: string, opts: { body?: Record<string, unknown>; query?: Record<string, string | number> } = {}): Promise<T> {
  if (ctx.stop()) throw new Yielded();
  const got = await cfCall<T>(ctx.cfg, method, path, ctx.fetchFn, opts);
  if (!got.ok) throw new RoundStopped(got);
  // the app came to the screen while this was read: it reads for itself, and nothing old is laid over what he does now
  if (method === "GET" && ctx.stop()) throw new Yielded();
  return got.value;
}

/** The last number of the team's records this phone holds. */
const teamCursor = (ctx: Ctx) => loadCfState(ctx.storage).cursor;

/** One hand at a time writes for the reps. */
async function lease(ctx: Ctx): Promise<boolean> {
  if (ctx.leased) return true;
  const { state, now } = ctx;
  if (state.olderAt && !ctx.only && now.getTime() - Date.parse(state.olderAt) < OLDER_MS) return false;
  const got = await ask<{ mine: boolean; older?: boolean }>(ctx, "POST", "/v1/r2/lease", { body: { by: ctx.cfg.memberId, ms: 300_000, v: TEAM_LINK_FORMAT } });
  if (got.older) state.olderAt = now.toISOString();
  else delete state.olderAt;
  ctx.leased = got.mine;
  return got.mine;
}

async function freeLease(ctx: Ctx): Promise<void> {
  if (!ctx.leased) return;
  ctx.leased = false;
  // what this phone took is not with the team yet: no other phone takes it again meanwhile
  if (loadAnswers().length > 0 || ctx.stop()) return;
  await cfCall(ctx.cfg, "POST", "/v1/r2/lease", ctx.fetchFn, { body: { by: ctx.cfg.memberId, free: true } }).catch(() => undefined);
}

/** The reps with a link: a token and a code on this phone. */
async function linkedReps(only?: string): Promise<Map<string, LinkedRep>> {
  const tokens = loadRepSyncTokens();
  const out = new Map<string, LinkedRep>();
  for (const rep of listRepresentatives(loadRepresentativeStore())) {
    const token = tokens[rep.id];
    const code = repDeviceCode(rep.id);
    if (!token || !code || (only && rep.id !== only)) continue;
    out.set(rep.id, { id: rep.id, name: rep.name, rep, mark: linkMark(token, code), keys: await repLinkKeys(rep.id, code, token) });
  }
  return out;
}

const names = (list: string[], max = 6) => (list.length <= max ? list.join("، ") : `${list.slice(0, max).join("، ")} و${list.length - max} غيرها`);

// ---------------------------------------------------------------- 1. what the reps sent

interface UpRow {
  repId: string;
  k: string;
  kind: UpKind;
  seq: number;
  h: string;
  at: string;
  d: boolean;
  done: boolean;
  data: string;
}

/** The last time (per rep) the operator was told that his code does not open what the rep's phone sent. */
const wrongCodeTold = new Map<string, number>();
/** «waiting» was refused because this phone lacks changes of the team: asked again when it read more (or a minute later). */
let behindAt: { cursor: number; at: number } | null = null;

const log = (entry: RepSyncLogEntry) => saveRepSyncLog(appendLog(loadRepSyncLog(), entry));

/** Taken on this phone, and not answered yet: the team does not have it. */
interface HeldAnswer {
  repId: string;
  k: string;
  h: string;
  note?: string;
  /** The records it wrote here («store|record»). */
  needs: string[];
}
/** The stores a rep's record can write in. */
const TAKEN_STORES = [ACCOUNTS_KEY, CLIENTS_KEY, BASE_KEY, RENEW_KEY];

/**
 * 💾 What was just taken is on the phone's disk, or nothing is answered: the big stores reach the disk a moment after the small notes, and a
 * phone switched off in between would remember «taken» about a device it does not have - and the rep was told so.
 */
async function onDisk(): Promise<void> {
  if (!(await savedToDisk())) throw new Error("ذاكرة الهاتف ممتلئة - لم يُحفظ ما أرسله المندوب، يُؤخذ من جديد وحده");
}

const loadAnswers = (): HeldAnswer[] => readJson<{ list?: HeldAnswer[] }>(ANSWERS_KEY, {}).list ?? [];
const saveAnswers = (list: HeldAnswer[]) => void writeJson(ANSWERS_KEY, { list });

/**
 * 🧾 «Taken» is told to the server - and to the rep - only once the team has what was taken: a phone that broke right after it installed his
 * devices would otherwise leave them nowhere, though no other phone would look for them. Until then the answer waits here, and this phone
 * keeps the lease (it ends by itself if the phone never comes back: another one then takes the records from the start).
 */
async function sendAnswers(ctx: Ctx): Promise<void> {
  let held = loadAnswers();
  if (held.length === 0) return;
  const needs = held.flatMap((a) => a.needs);
  const unsent = needs.length > 0 ? unsentRecords(ctx.storage, TAKEN_STORES) : new Set<string>();
  const here = needs.length > 0 ? recordsHere(ctx.storage, needs) : new Set<string>();
  // what it speaks of is neither here nor on its way out: this phone lost it. Nothing is answered - his record is taken from the start
  const kept = held.filter((a) => a.needs.every((n) => here.has(n) || unsent.has(n)));
  if (kept.length < held.length) {
    held = kept;
    saveAnswers(kept);
    delete ctx.state.u;
  }
  const ready = held.filter((a) => a.needs.every((n) => !unsent.has(n)));
  if (ready.length === 0 || !(await lease(ctx))) return;
  for (let i = 0; i < ready.length; i += 100) {
    const part = new Set(ready.slice(i, i + 100));
    await ask(ctx, "POST", "/v1/r2/done", { body: { by: ctx.cfg.memberId, items: [...part].map(({ repId, k, h, note }) => ({ repId, k, h, ...(note ? { note } : {}) })) } });
    saveAnswers(loadAnswers().filter((a) => ![...part].some((p) => p.repId === a.repId && p.k === a.k && p.h === a.h)));
  }
}

async function answer(ctx: Ctx, rep: LinkedRep, items: { row: UpRow; note?: UpNote; text?: string; needs?: string[] }[]): Promise<void> {
  if (items.length === 0) return;
  const next: HeldAnswer[] = [];
  // only what is really here is waited for (a customer the rules refused was never written)
  const here = recordsHere(ctx.storage, items.flatMap((x) => x.needs ?? []));
  for (const { row, note, text, needs } of items) next.push({ repId: rep.id, k: row.k, h: row.h, ...(text ? { note: text } : note ? { note: await sealRec(rep.keys, "note", note) } : {}), needs: (needs ?? []).filter((n) => here.has(n)) });
  const keys = new Set(next.map((a) => a.k));
  saveAnswers([...loadAnswers().filter((a) => a.repId !== rep.id || !keys.has(a.k)), ...next]);
  ctx.out.handled += items.length;
  await sendAnswers(ctx);
}

/** What a device record of his wrote here: the device, its customer, and what was agreed about that customer. */
function writtenBy(up: UpDeviceRow, note: UpNote): string[] {
  if (note.s === "no") return [];
  const client = up.value.client?.id;
  return [`${ACCOUNTS_KEY}|${note.as ?? up.id}`, ...(client ? [`${CLIENTS_KEY}|${client}`, `${BASE_KEY}|client:${client}`] : [])];
}

async function takeDevices(ctx: Ctx, rep: LinkedRep, batch: { row: UpRow; up: UpDeviceRow }[]): Promise<void> {
  const at = ctx.now.toISOString();
  const id = `v2-${rep.id}-${Math.max(...batch.map((b) => b.row.seq))}`;
  const accounts = loadDemoAccounts(demoAccounts);
  const { rows, left } = splitLeft(batch.map((b) => b.up), accounts, rep.id);
  const notes: Record<string, UpNote> = { ...left };
  if (rows.length > 0) {
    const accepted = acceptPayload(payloadOf(rows, rep.id, id, at), rep.id);
    if (!accepted.ok) {
      for (const r of rows) notes[r.id] = { s: "no", why: accepted.reason };
      log(refusedEntry(id, rep.id, at, accepted.reason));
    } else {
      // no session comes with a record: every device of his that is not here is installed, a known one is left as it is
      const incoming = planIncoming(accepted, accounts, new Set<string>(), loadBase(), rep.id, loadClientStore());
      const told = upOutcome(rows, incoming, accounts);
      applyIncoming({ id: rep.id, name: rep.name }, accepted.devices, incoming, ctx.now);
      if (Object.keys(accepted.clients).length > 0 && !writeJson(BASE_KEY, customerBase(incoming.edits.nextBase))) throw new Error("ذاكرة الهاتف ممتلئة - لم يُحفظ ما أرسله المندوب، يُؤخذ من جديد وحده");
      await onDisk();
      Object.assign(notes, told.notes);
      const o = told.outcome;
      const sentAt = batch.reduce((max, b) => (b.row.at > max ? b.row.at : max), "");
      log(logEntryOf(id, rep.id, sentAt || at, at, rows.length, o));
      if (o.installed.length + o.edited.length > 0) ctx.out.changed = true;
      const parts = [
        o.installed.length ? `📡 ثُبّت ${o.installed.length}: ${names(o.installed)}` : "",
        o.edited.length ? `👤 زبائن ${o.edited.length}: ${names(o.edited)}` : "",
        ...o.notices.slice(0, 5),
        ...o.rejected.slice(0, 5).map((r) => `⚠️ ${r.name}: ${r.reason}`),
        o.rejected.length > 5 ? `⚠️ و${o.rejected.length - 5} غيرها - التفاصيل في «🔄 مزامنة ${rep.name}»` : "",
      ].filter(Boolean);
      if (parts.length > 0) announce(`🔄 مزامنة ${rep.name}\n${parts.join("\n")}`, "/representatives", ctx.now.getTime());
    }
  }
  await answer(
    ctx,
    rep,
    batch.map(({ row, up }) => {
      const note: UpNote = notes[up.id] ?? { s: "ok" };
      return { row, note, needs: writtenBy(up, note) };
    }),
  );
}

async function takeRows(ctx: Ctx, rep: LinkedRep, rows: UpRow[]): Promise<void> {
  const devices: { row: UpRow; up: UpDeviceRow }[] = [];
  const renewals: { row: UpRow; value: UpRenewal }[] = [];
  const unread: UpRow[] = [];
  const strange: UpRow[] = [];
  const pacer = makePacer(ctx.background ? undefined : pagePace());
  for (const row of rows) {
    await pacer.tick();
    let opened: { name: string; value: unknown };
    try {
      opened = await openRec(rep.keys, row.data, row.k);
    } catch {
      unread.push(row);
      continue;
    }
    const up = row.kind === "dev" ? readUpDevice(opened.name, opened.value) : null;
    const ren = row.kind === "ren" ? (opened.value as Partial<UpRenewal> | null) : null;
    if (up) devices.push({ row, up });
    else if (ren && typeof ren.id === "string" && typeof ren.deviceId === "string" && typeof ren.at === "string" && idOf(opened.name) === ren.deviceId) renewals.push({ row, value: ren as UpRenewal });
    else strange.push(row);
  }
  // the same device added twice on his phone goes in two batches: the second one then finds the first here
  let left = devices;
  while (left.length > 0) {
    const batch: typeof devices = [];
    const later: typeof devices = [];
    for (const d of left) {
      const draft = { ...d.up.value.device, id: d.up.id } as never;
      if (batch.length >= BATCH || sameDishAs(draft, batch.map((b) => ({ ...b.up.value.device, id: b.up.id })) as never)) later.push(d);
      else batch.push(d);
    }
    await takeDevices(ctx, rep, batch);
    left = later;
    await pacer.now();
  }
  for (const { row, value } of renewals) {
    takeRenewal(rep.id, rep.name, { id: value.id, deviceId: value.deviceId, at: value.at }, ctx.now);
    await onDisk();
    await answer(ctx, rep, [{ row, needs: [`${RENEW_KEY}|${recordInGroup("requests", value.id)}`] }]);
  }
  if (unread.length > 0) {
    log(refusedEntry(`v2-key-${rep.id}`, rep.id, ctx.now.toISOString(), "رمز المندوب لا يفتح ما أرسله هاتفه - اربط هاتفه من جديد"));
    if (ctx.now.getTime() - (wrongCodeTold.get(rep.id) ?? 0) >= 3_600_000) {
      wrongCodeTold.set(rep.id, ctx.now.getTime());
      announce(`🚫 مزامنة ${rep.name}: ما أرسله هاتفه مختوم برمز غير رمزه عندك - اربط هاتفه من جديد (المندوبون ← «⋯» على بطاقته ← «مزامنة هاتفه»)`, "/representatives", ctx.now.getTime());
    }
    // his phone is told, and sends everything again after the new link
    await answer(ctx, rep, unread.map((row) => ({ row, text: "!key" })));
  }
  if (strange.length > 0) await answer(ctx, rep, strange.map((row) => ({ row, note: { s: "no", why: "سجل غير مفهوم" } })));
}

async function takeUp(ctx: Ctx): Promise<void> {
  const { state } = ctx;
  const nowMs = ctx.now.getTime();
  // a rep whose link reached this phone since the last look: what he sent before it is still to be looked at
  const of = [...ctx.reps.values()].map((r) => `${r.id}:${r.mark}`).sort().join(",");
  if (!ctx.only && state.of !== of) {
    state.of = of;
    delete state.u;
  }
  await sendAnswers(ctx);
  const hints = cfHints(hintsAgeMs(ctx.background), nowMs);
  if (!ctx.only) {
    if (hints ? hints.u === state.u : nowMs - (state.askedAt ?? 0) < NO_HINTS_MS) return;
    if (behindAt && behindAt.cursor === teamCursor(ctx) && nowMs - behindAt.at < NO_HINTS_MS) return;
  }
  // only the reps whose link this phone holds: another phone of the team takes the others
  const waiting = (after: number) => ask<{ rows: UpRow[]; more: boolean }>(ctx, "GET", "/v1/r2/waiting", { query: { by: ctx.cfg.memberId, team: teamCursor(ctx), reps: [...ctx.reps.keys()].join(","), after } });
  // taken here already, its answer waits for the team's round
  const fresh = (rows: UpRow[]) => {
    const held = new Map(loadAnswers().map((a) => [`${a.repId}|${a.k}`, a.h]));
    return rows.filter((r) => ctx.reps.has(r.repId) && held.get(`${r.repId}|${r.k}`) !== r.h);
  };
  try {
    state.askedAt = nowMs;
    let locked = false;
    let more = true;
    for (let page = 0, after = 0; more && page < MAX_PAGES; page++) {
      let got = await waiting(after);
      if (!locked && fresh(got.rows).length > 0) {
        // another phone is on it: looked at again next round
        if (!(await lease(ctx))) {
          ctx.out.held = "busy";
          return;
        }
        locked = true;
        // read again under the lease: what the other phone finished meanwhile is not taken twice
        got = await waiting(after);
      }
      const rows = fresh(got.rows);
      for (const id of new Set(rows.map((r) => r.repId))) await takeRows(ctx, ctx.reps.get(id)!, rows.filter((r) => r.repId === id));
      if (got.rows.length > 0) after = got.rows[got.rows.length - 1]!.seq;
      more = got.more;
    }
    behindAt = null;
    // («قارن وأصلح» looked at one rep: the others' records are not passed over)
    if (hints && !more && !ctx.only) state.u = hints.u;
  } catch (err) {
    if (err instanceof RoundStopped && err.fail.code === "behind") {
      behindAt = { cursor: teamCursor(ctx), at: nowMs };
      ctx.out.held = "behind";
      return;
    }
    throw err;
  } finally {
    if (ctx.out.changed) window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));
  }
}

// ---------------------------------------------------------------- 2. the reps' sign-ins, and the lists of what they hold

interface Offer {
  rep: LinkedRep;
  row: Pick<UpRow, "k">;
  id: string;
  value: UpSession;
}

/**
 * What waits is kept opened while the app is open: a phone whose browsers do not answer (or that cannot ask Starlink) tried a hundred sign-ins
 * again for hours, each one fetched anew from the server.
 */
const heldSignIns = new Map<string, Pick<Offer, "id" | "value"> & { mark: string }>();
const HELD_MAX = 300;
const waitKey = (w: Pick<WaitItem, "repId" | "k">) => `${w.repId}|${w.k}`;

/** Puts the reps' sign-ins into this phone's browsers where they are missing. What could not be settled now goes to `wait`. */
async function settleSessions(ctx: Ctx, st: SesState, offers: Offer[], checks: { left: number }): Promise<void> {
  const accounts = loadDemoAccounts(demoAccounts);
  const nameById = new Map(accounts.map((a) => [a.id, a.name || "جهاز"]));
  const at = ctx.now.toISOString();
  const later = (o: Offer, why: WaitItem["why"]) => {
    const before = st.wait.find((w) => w.repId === o.rep.id && w.k === o.row.k);
    st.wait = [...st.wait.filter((w) => w !== before), { repId: o.rep.id, k: o.row.k, id: o.id, ...(o.value.i ? { i: o.value.i } : {}), since: before?.since ?? at, triedAt: at, why }];
    const key = waitKey({ repId: o.rep.id, k: o.row.k });
    // (a newer sign-in of the same device always takes the place of the one kept)
    if (heldSignIns.has(key) || heldSignIns.size < HELD_MAX) heldSignIns.set(key, { id: o.id, value: o.value, mark: o.rep.mark });
  };
  const settled = (o: Offer) => {
    st.wait = st.wait.filter((w) => !(w.repId === o.rep.id && w.k === o.row.k));
  };
  const mine: { o: Offer; to: string }[] = [];
  for (const o of offers) {
    const to = sessionTarget(o.id, o.value.i, o.rep.id, accounts);
    if (to) mine.push({ o, to });
    else later(o, "device");
  }
  const took = new Map<string, string[]>();
  const pacer = makePacer(pagePace());
  for (let i = 0; i < mine.length; i += SESSION_SLICE) {
    const part = mine.slice(i, i + SESSION_SLICE);
    await pacer.now();
    let failed = false;
    const here = await exportAccountSessions(part.map((x) => x.to), false, { onError: () => (failed = true) });
    if (failed) {
      for (const x of part) later(x.o, "browser");
      continue;
    }
    const pack: Record<string, DeviceCookies> = {};
    const taking: { o: Offer; to: string }[] = [];
    for (const x of part) {
      let step = sessionStep(here[x.to], x.o.value);
      if (step === "ask") {
        const t = ticketFingerprint(here[x.to]);
        const known = st.live[x.to];
        if (known && known.t === t && ctx.now.getTime() - Date.parse(known.at) < LIVE_MS) step = "done";
        else if (checks.left <= 0) {
          later(x.o, "check");
          continue;
        } else {
          checks.left -= 1;
          const says = await checkAccountSession(x.to).catch(() => "unknown" as const);
          if (says === "loggedIn") {
            st.live[x.to] = { t, at };
            step = "done";
          } else if (says === "unknown") {
            later(x.o, "check");
            continue;
          } else step = "take";
        }
      }
      if (step === "done") {
        settled(x.o);
        continue;
      }
      pack[x.to] = x.o.value.c;
      if (x.o.value.m && Object.keys(x.o.value.m).length > 0) pack[`mail:${x.to}`] = x.o.value.m;
      taking.push(x);
    }
    if (taking.length === 0) continue;
    const ok = (await importAccountSessions(pack)).ok;
    for (const x of taking) {
      if (!ok) {
        later(x.o, "browser");
        continue;
      }
      settled(x.o);
      const name = nameById.get(x.to) ?? "جهاز";
      st.took[x.o.rep.id] = [{ name, at }, ...(st.took[x.o.rep.id] ?? [])].slice(0, 30);
      took.set(x.o.rep.name, [...(took.get(x.o.rep.name) ?? []), name]);
      ctx.out.sessions += 1;
    }
  }
  if (took.size > 0) {
    ctx.out.changed = true;
    for (const [rep, list] of took) announce(`🔄 مزامنة ${rep}\n🔑 جلسة ${list.length}: ${names(list)}`, "/representatives", ctx.now.getTime());
    window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));
  }
}

/** The devices' text the waiting sign-ins were last looked up in: looked up again only when it changed. */
let lookedIn: string | null = null;

/** The sign-ins that waited: their device arrived with the team's round, or Starlink can be asked now. */
async function retrySessions(ctx: Ctx, st: SesState, checks: { left: number }): Promise<void> {
  const nowMs = ctx.now.getTime();
  st.wait = st.wait.filter((w) => nowMs - Date.parse(w.since) < WAIT_MAX_MS && (ctx.only !== undefined || ctx.reps.has(w.repId)));
  const still = new Set(st.wait.map(waitKey));
  for (const key of [...heldSignIns.keys()]) if (!still.has(key)) heldSignIns.delete(key);
  if (st.wait.length === 0) return;
  const text = ctx.storage.read(ACCOUNTS_KEY);
  const devicesMoved = lookedIn !== text;
  lookedIn = text;
  const accounts = devicesMoved ? loadDemoAccounts(demoAccounts) : [];
  const due = st.wait.filter((w) => {
    if (!ctx.reps.has(w.repId)) return false;
    // no request is made for a device that is still not here
    if (w.why === "device") return devicesMoved && sessionTarget(w.id, w.i, w.repId, accounts) !== null;
    const age = nowMs - Date.parse(w.triedAt);
    return age >= (nowMs - Date.parse(w.since) < 10 * WAIT_SOON_MS ? WAIT_SOON_MS : WAIT_LATER_MS);
  });
  const offers: Offer[] = [];
  let asks = checks.left;
  for (const w of due) {
    if (offers.length >= 10) {
      // the rest at the next round: the devices are looked up again
      lookedIn = null;
      break;
    }
    if (w.why === "check" && asks-- <= 0) continue;
    const rep = ctx.reps.get(w.repId)!;
    const kept = heldSignIns.get(waitKey(w));
    if (kept?.mark === rep.mark) {
      offers.push({ rep, row: { k: w.k }, id: kept.id, value: kept.value });
      continue;
    }
    const { row } = await ask<{ row: UpRow | null }>(ctx, "GET", "/v1/r2/rec", { query: { repId: w.repId, k: w.k } }).catch((err: unknown) => {
      // not read: looked up again at the next round, though no device moved meanwhile
      lookedIn = null;
      throw err;
    });
    if (!row || row.d) {
      st.wait = st.wait.filter((x) => x !== w);
      continue;
    }
    try {
      const { name, value } = await openRec<UpSession>(rep.keys, row.data, row.k);
      offers.push({ rep, row, id: idOf(name), value });
    } catch {
      st.wait = st.wait.filter((x) => x !== w);
    }
  }
  if (offers.length > 0) await settleSessions(ctx, st, offers, checks);
}

/** One page of what the reps sent: the lists of what their phones hold are kept, the sign-ins come back to be put in. */
async function readUpRows(st: SesState, linked: Map<string, LinkedRep>, rows: UpRow[]): Promise<Offer[]> {
  const offers: Offer[] = [];
  const lists = { ...loadRepLists() };
  let listed = false;
  for (const row of rows) {
    const rep = linked.get(row.repId);
    if (!rep || (row.kind !== "ses" && row.kind !== "lst")) continue;
    if (row.d) {
      st.wait = st.wait.filter((w) => !(w.repId === row.repId && w.k === row.k));
      continue;
    }
    try {
      const { name, value } = await openRec(rep.keys, row.data, row.k);
      if (row.kind === "lst" && name === LIST_NAME) {
        lists[rep.id] = { list: value as UpList, at: row.at };
        listed = true;
      } else if (row.kind === "ses" && name.startsWith("ses:")) offers.push({ rep, row, id: idOf(name), value: value as UpSession });
    } catch {
      // sealed with another code: his devices say so already (takeRows)
    }
  }
  if (listed) {
    writeJson(LISTS_KEY, lists);
    window.dispatchEvent(new Event(REP_TEAM_EVENT));
  }
  return offers;
}

/**
 * 🔗 The records of all the reps are read by ONE number. A rep whose link reached this phone after his sign-ins were passed (a phone that was
 * closed while he was linked, a link made anew) would never be looked at again: each new link is noted here, and read from the first record.
 */
function noteLinks(st: SesState, linked: Map<string, LinkedRep>): void {
  const links: SesState["links"] = {};
  for (const rep of linked.values()) {
    const have = st.links[rep.id];
    links[rep.id] = have?.mark === rep.mark ? have : { mark: rep.mark, ...(st.cur > 0 ? { from: 0 } : {}) };
  }
  if (JSON.stringify(links) !== JSON.stringify(st.links)) st.links = links;
}

async function takeSessions(ctx: Ctx): Promise<void> {
  if (ctx.background || !isRunningInAndroidApp()) return;
  const nowMs = ctx.now.getTime();
  const hints = cfHints(hintsAgeMs(ctx.background), nowMs);
  const st = loadSes();
  const checks = { left: MAX_CHECKS };
  const before = JSON.stringify(st);
  const save = () => {
    if (JSON.stringify(st) !== before) writeJson(SES_KEY, st);
  };
  const page = (query: Record<string, string | number>) => ask<{ rows: UpRow[]; seq: number; more: boolean; reset?: boolean }>(ctx, "GET", "/v1/r2/up", { query: { ...query, skip: "dev" } });
  try {
    // «🔎 قارن وأصلح» looks at one rep, but the number passes everyone's records: all are read
    const linked = ctx.only ? await linkedReps() : ctx.reps;
    noteLinks(st, linked);
    for (const [repId, link] of Object.entries(st.links)) {
      if (link.from === undefined) continue;
      for (let n = 0; link.from !== undefined && n < MAX_PAGES; n++) {
        const got = await page({ after: link.from, repId });
        const offers = await readUpRows(st, linked, got.rows);
        if (offers.length > 0) await settleSessions(ctx, st, offers, checks);
        // what came after the common number is read with everyone's
        if (got.reset || !got.more || got.seq >= st.cur) delete link.from;
        else link.from = got.seq;
        save();
      }
    }
    if (ctx.only || (hints ? hints.u !== st.u : nowMs - (st.askedAt ?? 0) >= NO_HINTS_MS)) {
      st.askedAt = nowMs;
      let more = true;
      for (let n = 0; more && n < MAX_PAGES; n++) {
        const got = await page({ after: st.cur });
        if (got.reset) {
          st.cur = 0;
          continue;
        }
        const offers = await readUpRows(st, linked, got.rows);
        if (offers.length > 0) await settleSessions(ctx, st, offers, checks);
        st.cur = got.seq;
        more = got.more;
        save();
      }
      if (hints && !more) st.u = hints.u;
    }
    await retrySessions(ctx, st, checks);
  } finally {
    save();
  }
}

// ---------------------------------------------------------------- 3. what the reps get

interface Item {
  name: string;
  k: string;
  h: string;
  kind: DownKind;
}

/** A content's hash is made once per content (283 devices are looked at after every save of his). */
const hashes = new Map<string, { text: string; h: string }>();
async function hashOf(rep: LinkedRep, name: string, text: string): Promise<string> {
  const key = `${rep.mark}|${name}`;
  const have = hashes.get(key);
  if (have && have.text === text) return have.h;
  const h = await contentHash(rep.keys, text);
  if (hashes.size > 8_000) hashes.clear();
  hashes.set(key, { text, h });
  return h;
}

interface RepPlan {
  mark: string;
  /** The stores' texts the records were made from. */
  from: (string | null)[];
  items: Item[];
  /** `at`: when it was made (it is not made anew at every change). */
  inbox?: { item: Item; value: WantedDown; at: number };
  known?: { item: Item; at: number };
}
/** What each rep should have, as this page last worked it out. */
const plans = new Map<string, RepPlan>();
let inboxBuilt: { signal: Map<string, string>; at: number } | null = null;
let inboxTry = 0;
let unsentSince = 0;
let digestAt = 0;

/** Tests only: this page forgets everything it worked out (a phone started again). */
export function resetRepTeamMemory(): void {
  parsed.clear();
  unsendable.clear();
  hashes.clear();
  plans.clear();
  wrongCodeTold.clear();
  behindAt = null;
  lookedIn = null;
  heldSignIns.clear();
  sesLooked = null;
  devicesSeen = null;
  inboxBuilt = null;
  inboxTry = 0;
  unsentSince = 0;
  digestAt = 0;
}

function settingsOf(rep: LinkedRep, stores: StoreValues): Record<string, WantedDown> {
  const callTurn = loadCallTurnText();
  return wantedSettings({ rep: rep.rep, stores, ...(callTurn ? { callTurn } : {}), rejected: rejectedVersions(repDecisions(rep.id)) });
}

async function itemsOf(rep: LinkedRep, wanted: Record<string, WantedDown>, tick: () => Promise<void>): Promise<Item[]> {
  const out: Item[] = [];
  for (const [name, w] of Object.entries(wanted)) {
    out.push({ name, k: await recKey(rep.keys, name), h: await hashOf(rep, name, w.text), kind: w.kind });
    await tick();
  }
  return out;
}

/** Works out again only what a changed store can change. False = this phone has no devices at all (a broken store): nothing is judged. */
async function planReps(ctx: Ctx): Promise<boolean> {
  const { state, now } = ctx;
  const pacer = makePacer(ctx.background ? undefined : pagePace());
  const texts = [...DOWN_SOURCES.map((key) => ctx.storage.read(key)), loadCallTurnText()];
  let stores: StoreValues | null = null;
  const read = () => (stores ??= readStores());
  const stale = [...ctx.reps.values()].filter((rep) => {
    const plan = plans.get(rep.id);
    return !plan || plan.mark !== rep.mark || plan.from.some((t, i) => t !== texts[i]);
  });
  if (stale.length > 0 && !(Array.isArray(read()[ACCOUNTS_KEY]) && (read()[ACCOUNTS_KEY] as unknown[]).length > 0)) return false;
  for (const rep of stale) {
    await pacer.now();
    const items = await itemsOf(rep, { ...settingsOf(rep, read()), ...wantedDeviceRecords(read(), rep.id) }, pacer.tick);
    const before = plans.get(rep.id);
    plans.set(rep.id, { ...(before && before.mark === rep.mark ? { inbox: before.inbox, known: before.known } : {}), mark: rep.mark, from: texts, items });
  }
  // the fingerprints of his other devices: a few times a day (a new device anywhere changes them)
  for (const rep of ctx.reps.values()) {
    const plan = plans.get(rep.id)!;
    const last = Math.max(plan.known?.at ?? 0, state.knownAt?.[rep.id] ? Date.parse(state.knownAt[rep.id]!) : 0);
    if (!ctx.only && now.getTime() - last < KNOWN_MS) continue;
    await pacer.now();
    plan.known = { item: (await itemsOf(rep, { [KNOWN_NAME]: wantedKnown(read(), rep.id) }, pacer.tick))[0]!, at: now.getTime() };
  }
  // his accounts snapshot is made from all the data: only when a store changed, and not at every save
  if (!ctx.only && !ctx.soon && now.getTime() - inboxTry < INBOX_MS) return true;
  if (!ctx.only) inboxTry = now.getTime();
  const signal = businessSignature(window.localStorage, { reps: [...ctx.reps.values()].map((r) => `${r.id}:${r.mark}`).sort().join(",") });
  if (!ctx.only && !refreshDue(inboxBuilt, signal, now.getTime(), REBUILD_MS)) return true;
  const all = listRepresentatives(loadRepresentativeStore());
  for (const rep of ctx.reps.values()) {
    await pacer.now();
    let wanted: WantedDown | null = null;
    try {
      wanted = wantedInbox(repInboxNow(rep.rep, all, now));
    } catch {
      // one rep's snapshot that can't be made never stops the others
    }
    if (wanted) plans.get(rep.id)!.inbox = { item: (await itemsOf(rep, { [INBOX_NAME]: wanted }, pacer.tick))[0]!, value: wanted, at: now.getTime() };
  }
  if (!ctx.only) inboxBuilt = { signal, at: now.getTime() };
  return true;
}

interface DigestRow {
  repId: string;
  k: string;
  kind: DownKind;
  h: string;
  d: boolean;
  seq: number;
  /** When it was written (seconds). */
  t?: number;
}

/** What the server holds for each rep: read whole the first time (and once a day), then only what moved. */
async function readDigest(ctx: Ctx, fresh: boolean): Promise<DownCache> {
  const old = loadDown();
  const cache: DownCache = { seq: old.seq, reps: { ...old.reps } };
  const nowMs = ctx.now.getTime();
  const at = ctx.now.toISOString();
  const hints = cfHints(hintsAgeMs(ctx.background), nowMs);
  let changed = false;
  const lay = (rows: Omit<DigestRow, "repId">[], into: HeldDown) => {
    for (const r of rows) into[r.k] = [r.h, r.d ? 1 : 0, r.kind, ...(r.t ? ([r.t] as const) : [])] as HeldDown[string];
  };
  if (cache.seq >= 0 && (fresh || (hints ? hints.w !== cache.seq : nowMs - digestAt >= NO_HINTS_MS))) {
    digestAt = nowMs;
    for (let page = 0; page < MAX_PAGES; page++) {
      const got = await ask<{ rows: DigestRow[]; seq: number; more: boolean; reset?: boolean }>(ctx, "GET", "/v1/r2/digest", { query: { after: cache.seq } });
      if (got.reset) {
        // the server's database was made anew: everything is read again, and given again
        cache.seq = -1;
        cache.reps = {};
        changed = true;
        break;
      }
      for (const repId of new Set(got.rows.map((r) => r.repId))) {
        const entry = cache.reps[repId];
        if (!entry) continue;
        const k = { ...entry.k };
        lay(got.rows.filter((r) => r.repId === repId), k);
        cache.reps[repId] = { ...entry, k };
      }
      if (cache.seq !== got.seq) changed = true;
      cache.seq = got.seq;
      if (!got.more) break;
    }
  }
  let from = cache.seq >= 0 ? cache.seq : (hints?.w ?? null);
  for (const rep of ctx.reps.values()) {
    const entry = cache.reps[rep.id];
    if (entry && entry.mark === rep.mark && nowMs - Date.parse(entry.at) < WHOLE_MS && ctx.only !== rep.id) continue;
    const got = await ask<{ down: Omit<DigestRow, "repId">[] }>(ctx, "GET", "/v1/r2/digest", { query: { repId: rep.id } });
    const k: HeldDown = {};
    lay(got.down, k);
    const same = entry?.mark === rep.mark ? entry : null;
    cache.reps[rep.id] = { mark: rep.mark, at, k, mine: same?.mine ?? {}, away: same?.away ?? {}, ...(same?.again ? { again: same.again } : {}) };
    // read whole the first time: what is written after the FIRST of them was read is read again (never a gap between two reps)
    from ??= got.down.reduce((max, r) => Math.max(max, r.seq), 0);
    changed = true;
  }
  if (cache.seq < 0) cache.seq = from ?? -1;
  // a rep whose link was cancelled
  if (!ctx.only) for (const id of Object.keys(cache.reps)) if (!ctx.reps.has(id)) delete cache.reps[id];
  if (changed) writeJson(DOWN_KEY, cache);
  return cache;
}

/**
 * 🧳 Devices he added himself and that are here, but not his any more: moved to another rep, deleted or put in the archive before the operator's
 * version of them ever reached his phone. They are in no list he was given, so his phone would keep them (with their sign-in) for ever: they are
 * taken away by name, like the others.
 */
async function straysOf(rep: LinkedRep, held: HeldDown): Promise<string[]> {
  const own = Object.entries(loadRepLists()[rep.id]?.list?.d ?? {}).filter(([, row]) => row[2] === 1);
  if (own.length === 0) return [];
  const { all, byRep } = devicesNow();
  const his = byRep.get(rep.id);
  const keys = await Promise.all(own.filter(([id]) => all.has(id) && !his?.has(id)).map(([id]) => recKey(rep.keys, devName(id))));
  // (live on the server = it goes with the others; already taken away = his phone is about to read it)
  return keys.filter((k) => !held[k]);
}

/** When the data behind these records last changed on this phone (repLinkDown.ts `whoWrites`: a value that came back). */
async function changeTimes(ctx: Ctx, rep: LinkedRep, items: Item[], keys: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (keys.length === 0) return out;
  const nameAt = new Map(items.map((i) => [i.k, i.name]));
  // a device that is not his here has no record of its own in the plan: its name is found among all the devices
  if (keys.some((k) => !nameAt.has(k))) for (const id of devicesNow().all.keys()) nameAt.set(await recKey(rep.keys, devName(id)), devName(id));
  const stamps = loadStamps(ctx.storage);
  const inbox = plans.get(rep.id)?.inbox;
  for (const k of keys) {
    const name = nameAt.get(k);
    const at = name ? changedAt(name, stamps, rep.id) : 0;
    // his snapshot is made a few minutes late: one from before the change says nothing about it
    if (name === INBOX_NAME && (inbox?.at ?? 0) < at * 1000) continue;
    out.set(k, at);
  }
  return out;
}

/** The records of one rep that this phone should write now. */
async function toGive(ctx: Ctx, rep: LinkedRep, cache: DownCache): Promise<{ put: Item[]; gone: string[]; times: Map<string, number>; entry: DownCache["reps"][string] }> {
  const plan = plans.get(rep.id)!;
  const entry = cache.reps[rep.id]!;
  const items = [...plan.items, ...(plan.known ? [plan.known.item] : []), ...(plan.inbox ? [plan.inbox.item] : [])];
  const diff = diffDown(items, entry.k, true);
  const idx = await recKey(rep.keys, INDEX_NAME);
  const { state } = ctx;
  let put = diff.put.filter((p) => unsendable.get(`${rep.id}|${p.name}`) !== p.h);
  let gone = [...diff.gone, ...(await straysOf(rep, entry.k))];
  // the list was given once under this code: from then on a device that leaves is judged (records of an older code just go)
  const had = Object.values(entry.k).filter(([, d, kind]) => kind === "dev" && d === 0).length;
  const ok = state.leaveOk?.[rep.id];
  if (entry.k[idx]?.[1] === 0 && tooManyLeave(gone.length, had) && !(ok && ctx.now.getTime() - Date.parse(ok) < 3_600_000)) {
    if (!state.leave?.[rep.id]) announce(`🛑 ${gone.length} جهازًا من ${had} ستخرج من هاتف ${rep.name} دفعة واحدة - لم تخرج بعد. أكّد من «🔄 مزامنة ${rep.name}» إن كنت تقصد ذلك`, "/representatives", ctx.now.getTime());
    state.leave = { ...state.leave, [rep.id]: { n: gone.length, had, at: state.leave?.[rep.id]?.at ?? ctx.now.toISOString() } };
    gone = [];
    put = put.filter((p) => p.kind !== "idx");
  } else if (state.leave?.[rep.id]) {
    const { [rep.id]: _done, ...rest } = state.leave;
    void _done;
    state.leave = rest;
  }
  // agreed on before in this very version, and the server holds another one now
  const back = [...put.filter((p) => entry.k[p.k] && entry.mine[p.k] === p.h).map((p) => p.k), ...gone.filter((k) => entry.k[k] && entry.mine[k] === "")];
  const times = await changeTimes(ctx, rep, items, back);
  const decided = whoWrites({ put, gone }, items, entry, ctx.cfg.role === "owner", ctx.now.getTime(), (k) => times.get(k) ?? 0);
  const same = decided.mine === entry.mine && decided.away === entry.away;
  // «🔎 قارن وأصلح»: he asked this very phone - what it has is what his rep gets
  return { ...(ctx.only === rep.id ? { put, gone } : decided.diff), times, entry: same ? entry : { ...entry, mine: decided.mine, away: decided.away } };
}

async function push(ctx: Ctx, rep: LinkedRep, recs: { item: Item; data: string }[], touch: string[] = [], times: ReadonlyMap<string, number> = new Map()): Promise<void> {
  let group: { item: Item; data: string }[] = [];
  let chars = 0;
  const flush = async (withTouch: string[] = []) => {
    if (group.length === 0 && withTouch.length === 0) return;
    await ask(ctx, "POST", "/v1/r2/down", {
      body: {
        by: ctx.cfg.memberId,
        repId: rep.id,
        team: teamCursor(ctx),
        recs: group.map(({ item, data }) => ({ k: item.k, kind: item.kind, h: item.h, data, ...(data === "" ? { d: true } : {}) })),
        ...(withTouch.length ? { touch: withTouch } : {}),
      },
    });
    const cache = loadDown();
    const entry = cache.reps[rep.id];
    if (entry) {
      const k = { ...entry.k };
      const mine = { ...entry.mine };
      const away = { ...entry.away };
      const again = { ...entry.again };
      for (const { item, data } of group) {
        k[item.k] = [item.h, data === "" ? 1 : 0, item.kind, Math.floor(ctx.now.getTime() / 1000)];
        mine[item.k] = data === "" ? "" : item.h;
        delete away[item.k];
        // a value that came back is written once for that change, whatever another phone writes after it
        if (times.has(item.k)) again[item.k] = times.get(item.k)!;
      }
      writeJson(DOWN_KEY, { ...cache, reps: { ...cache.reps, [rep.id]: { ...entry, k, mine, away, ...(Object.keys(again).length > 0 ? { again } : {}) } } });
    }
    ctx.out.given += group.length;
    const devices = group.filter(({ item }) => item.kind === "dev");
    ctx.out.left += devices.filter(({ data }) => data === "").length;
    ctx.out.devices += devices.filter(({ data }) => data !== "").length;
    group = [];
    chars = 0;
  };
  for (const r of recs) {
    if (r.data.length > RECORD_CHARS) {
      unsendable.set(`${rep.id}|${r.item.name}`, r.item.h);
      continue;
    }
    if (group.length >= GROUP_RECS || (group.length > 0 && chars + r.data.length > GROUP_CHARS)) await flush();
    group.push(r);
    chars += r.data.length + 200;
  }
  await flush();
  for (let i = 0; i < touch.length; i += 80) await flush(touch.slice(i, i + 80));
}

/** Told once per record (a field someone added without deciding whether a rep may see it). */
const leaked = new Set<string>();
/** Records that are never sent in this very version (too big, or with something he may not see): they ask for no request until they change. */
const unsendable = new Map<string, string>();

/** Seals and sends what differs - a group at a time, each remembered once confirmed; the list of his devices last. */
async function give(ctx: Ctx, rep: LinkedRep, todo: { put: Item[]; gone: string[]; times: Map<string, number> }): Promise<void> {
  const stores = readStores();
  const plan = plans.get(rep.id)!;
  const values: Record<string, WantedDown> = { ...settingsOf(rep, stores), ...wantedDeviceRecords(stores, rep.id) };
  if (todo.put.some((p) => p.name === KNOWN_NAME)) values[KNOWN_NAME] = wantedKnown(stores, rep.id);
  if (plan.inbox) values[INBOX_NAME] = plan.inbox.value;
  const pacer = makePacer(ctx.background ? undefined : pagePace());
  let recs: { item: Item; data: string }[] = [];
  const add = async (rec: { item: Item; data: string }) => {
    recs.push(rec);
    if (recs.length < GROUP_RECS) return;
    await push(ctx, rep, recs, [], todo.times);
    recs = [];
  };
  let whole = true;
  for (const item of inOrder(todo.put)) {
    await pacer.tick();
    const w = values[item.name];
    // it changed while this round ran: the next one sends it as it is then - and the list only once every device of it went
    if (!w || (await hashOf(rep, item.name, w.text)) !== item.h || (item.kind === "idx" && !whole)) {
      whole = false;
      continue;
    }
    const leaks = downLeaks(item.name, w.value);
    if (leaks.length > 0) {
      unsendable.set(`${rep.id}|${item.name}`, item.h);
      if (!leaked.has(`${rep.id}|${item.name}`)) announce(`🔒 سجل لم يُرسل إلى ${rep.name}: فيه ما لا يحق له (${leaks[0]})`, "/representatives", ctx.now.getTime());
      leaked.add(`${rep.id}|${item.name}`);
      continue;
    }
    await add({ item, data: await sealRec(rep.keys, item.name, w.value) });
  }
  if (whole) {
    const gone = await contentHash(rep.keys, "gone");
    for (const k of todo.gone) await add({ item: { name: "", k, h: gone, kind: "dev" }, data: "" });
  }
  await push(ctx, rep, recs, [], todo.times);
  if (todo.put.some((p) => p.name === KNOWN_NAME)) ctx.state.knownAt = { ...ctx.state.knownAt, [rep.id]: ctx.now.toISOString() };
}

async function giveDown(ctx: Ctx): Promise<void> {
  if (ctx.reps.size === 0) return;
  // a phone that lost part of its devices (an old screen's save, a restored backup) must not take them from the reps: he is asked first
  const lost = vanishedHere(ctx.storage, ACCOUNTS_KEY);
  if (lost) {
    ctx.state.lost = { n: lost.count, had: lost.total };
    ctx.out.held = "lost";
    return;
  }
  delete ctx.state.lost;
  if (!(await planReps(ctx))) return;
  let cache = await readDigest(ctx, false);
  const look = async () => {
    const out: { rep: LinkedRep; put: Item[]; gone: string[]; times: Map<string, number> }[] = [];
    const reps = { ...cache.reps };
    let moved = false;
    for (const rep of ctx.reps.values()) {
      const todo = await toGive(ctx, rep, cache);
      if (reps[rep.id] !== todo.entry) moved = true;
      reps[rep.id] = todo.entry;
      if (todo.put.length + todo.gone.length > 0) out.push({ rep, put: todo.put, gone: todo.gone, times: todo.times });
    }
    if (moved) {
      cache = { ...cache, reps };
      writeJson(DOWN_KEY, cache);
    }
    return out;
  };
  let todo = await look();
  if (todo.length === 0) return;
  // a change made here reaches the team first (or its other phones would take the reps' new records for a mistake)
  if (hasUnsent(ctx.storage, DOWN_SOURCES)) {
    unsentSince ||= ctx.now.getTime();
    if (ctx.now.getTime() - unsentSince < UNSENT_MAX_MS && !ctx.only) return;
  } else unsentSince = 0;
  if (!(await lease(ctx))) {
    ctx.out.held = "busy";
    return;
  }
  cache = await readDigest(ctx, true);
  todo = await look();
  for (const { rep, ...what } of todo) await give(ctx, rep, what);
}

/** What the last look at the sign-ins to give was made from: nothing of it changed = nothing to give. */
let sesLooked: (string | null)[] | null = null;

interface DevicesSeen {
  raw: string | null;
  /** Every device on this phone, whatever its state: is it there at all? */
  all: Set<string>;
  /** Each rep's live devices, what names each one. */
  byRep: Map<string, Map<string, Record<string, unknown>>>;
}
/** Worked out again only when the devices' text (megabytes) changed. */
let devicesSeen: DevicesSeen | null = null;
function devicesNow(): DevicesSeen {
  const raw = window.localStorage.getItem(ACCOUNTS_KEY);
  if (devicesSeen?.raw === raw) return devicesSeen;
  const all = new Set<string>();
  const byRep: DevicesSeen["byRep"] = new Map();
  for (const a of loadDemoAccounts(demoAccounts)) {
    all.add(a.id);
    if (!a.representativeId || a.deletedAt || a.archivedAt) continue;
    if (!byRep.has(a.representativeId)) byRep.set(a.representativeId, new Map());
    byRep.get(a.representativeId)!.set(a.id, identityOf(a as unknown as Record<string, unknown>));
  }
  return (devicesSeen = { raw, all, byRep });
}

/** 🔑 A sign-in of this phone for a rep's device that is signed out on his (his list says so): given once; taken away when he has one. */
async function giveSessions(ctx: Ctx): Promise<void> {
  if (ctx.background || !isRunningInAndroidApp()) return;
  const st = loadSes();
  const lists = loadRepLists();
  const cache = loadDown();
  if (![...ctx.reps.keys()].some((id) => lists[id])) return;
  const texts = [ACCOUNTS_KEY, LISTS_KEY, DOWN_KEY, RECENT_KEY].map((key) => window.localStorage.getItem(key));
  const someDue = [...ctx.reps.keys()].some((id) => lists[id] && (!st.gaveAt[id] || ctx.now.getTime() - Date.parse(st.gaveAt[id]!) >= GIVE_SESSIONS_MS));
  const recent = loadRecentLog();
  // a device he opened here a moment ago: he may be signing in to it now (no store says when he is done)
  const opened = new Set(openedRecently(Object.keys(recent), recent, ctx.now));
  if (!ctx.only && !someDue && opened.size === 0 && sesLooked?.every((t, i) => t === texts[i])) return;
  const devices = devicesNow().byRep;
  const pacer = makePacer(pagePace());
  for (const rep of ctx.reps.values()) {
    const seen = lists[rep.id];
    const entry = cache.reps[rep.id];
    if (!seen || !entry) continue;
    const his = devices.get(rep.id) ?? new Map<string, Record<string, unknown>>();
    const byKey = new Map<string, string>();
    for (const id of new Set([...his.keys(), ...Object.keys(seen.list.d)])) byKey.set(await recKey(rep.keys, sesName(id)), id);
    const live = Object.entries(entry.k).filter(([, [, d, kind]]) => kind === "ses" && d === 0).map(([k]) => k);
    // his phone has one now, or the device is not his any more
    const over = live.filter((k) => {
      const id = byKey.get(k);
      return !id || !his.has(id) || seen.list.d[id]?.[1] === 1;
    });
    const waits = new Set(live);
    const wanted: { id: string; k: string }[] = [];
    for (const [k, id] of byKey) if (his.has(id) && seen.list.d[id]?.[1] === 0 && !waits.has(k)) wanted.push({ id, k });
    // the browsers of all of them are read twice an hour; a device he just opened here (and signed into) goes at once
    const gaveAt = st.gaveAt[rep.id];
    const due = ctx.only === rep.id || !gaveAt || ctx.now.getTime() - Date.parse(gaveAt) >= GIVE_SESSIONS_MS;
    const look = due ? wanted : wanted.filter((w) => opened.has(w.id));
    if (over.length === 0 && look.length === 0) continue;
    const recs: { item: Item; data: string }[] = [];
    const gone = await contentHash(rep.keys, "gone");
    for (const k of over) recs.push({ item: { name: "", k, h: gone, kind: "ses" }, data: "" });
    for (let i = 0; i < look.length; i += SESSION_SLICE) {
      const part = look.slice(i, i + SESSION_SLICE);
      await pacer.now();
      const mine = await exportAccountSessions(part.map((x) => x.id), true);
      for (const { id, k } of part) {
        const c = mine[id];
        if (!isSignedInSession(c)) continue;
        const mail = mine[`mail:${id}`];
        const value: UpSession = { c: c!, ...(mail && Object.keys(mail).length > 0 ? { m: mail } : {}), i: his.get(id)! };
        recs.push({ item: { name: sesName(id), k, h: await contentHash(rep.keys, sessionVersion(c, mail)), kind: "ses" }, data: await sealRec(rep.keys, sesName(id), value) });
      }
    }
    if (recs.length > 0) {
      if (!(await lease(ctx))) return;
      await push(ctx, rep, recs);
    }
    if (due) {
      st.gaveAt[rep.id] = ctx.now.toISOString();
      writeJson(SES_KEY, { ...loadSes(), gaveAt: st.gaveAt });
    }
  }
  if (!ctx.only) sesLooked = texts;
}

// ---------------------------------------------------------------- the reps as the server sees them

async function refreshServerReps(ctx: Pick<Ctx, "cfg" | "fetchFn" | "now">): Promise<ServerRepInfo[]> {
  const got = await cfCall<{ reps: ServerRepInfo[] }>(ctx.cfg, "GET", "/v1/r2/reps", ctx.fetchFn);
  if (!got.ok) throw new RoundStopped(got);
  saveServerReps({ at: ctx.now.toISOString(), reps: got.value.reps });
  return got.value.reps;
}

/** The sheet opened: how each rep's phone is doing, as the server knows it now. Never throws (false = the last known stays). */
export async function askServerReps(opts: { now?: Date; fetchFn?: FetchFn } = {}): Promise<boolean> {
  const storage = browserLinkStorage();
  const cfg = loadCfConfig(storage);
  if (!cfg || !cfOn(storage)) return false;
  return refreshServerReps({ cfg, now: opts.now ?? new Date(), fetchFn: opts.fetchFn ?? timedFetch }).then(
    () => true,
    () => false,
  );
}

let line: Promise<unknown> = Promise.resolve();
/** One thing at a time on this phone: a button never runs beside the app's own round. */
function inLine<T>(run: () => Promise<T>): Promise<T> {
  const next = line.then(run);
  line = next.catch(() => undefined);
  return next;
}

/** One round, after the one that is running. Never throws. */
export const runRepTeamRound = (opts: TeamRoundOptions = {}): Promise<TeamRound> => inLine(() => teamRound(opts));

async function teamRound(opts: TeamRoundOptions): Promise<TeamRound> {
  const out: TeamRound = { handled: 0, sessions: 0, given: 0, devices: 0, left: 0, changed: false };
  if (typeof window === "undefined" || isRepWorkspace()) return { ...out, skipped: "rep" };
  const storage = browserLinkStorage();
  const cfg = loadCfConfig(storage);
  if (!cfg || !cfOn(storage)) return { ...out, skipped: "no-cloudflare" };
  const now = opts.now ?? new Date();
  const reps = await linkedReps(opts.only);
  if (reps.size === 0) return { ...out, skipped: "no-reps" };
  const state = loadTeamLink();
  const ctx: Ctx = { cfg, storage, now, background: Boolean(opts.background), ...(opts.only ? { only: opts.only } : {}), soon: Boolean(opts.soon), stop: opts.stop ?? (() => false), fetchFn: opts.fetchFn ?? timedFetch, reps, state, leased: false, out };
  const before = JSON.stringify(state);
  let error: string | undefined;
  // each part on its own: one that fails never stops the others
  const part = async (run: () => Promise<void>) => {
    try {
      await run();
    } catch (err) {
      if (err instanceof Yielded) return;
      // an older server has no such address: the first version goes on
      if (err instanceof RoundStopped && (err.fail.code === "not_found" || err.fail.code === "behind" || err.fail.code === "no_lease")) {
        if (err.fail.code !== "not_found") out.held = err.fail.code === "behind" ? "behind" : "busy";
        return;
      }
      error ??= err instanceof Error && err.message ? err.message : "تعذّرت الجولة - تُعاد وحدها";
    }
  };
  await part(() => takeUp(ctx));
  await part(() => takeSessions(ctx));
  await part(() => giveDown(ctx));
  await part(() => giveSessions(ctx));
  await freeLease(ctx);
  const info = loadServerReps();
  if (opts.only || !info || now.getTime() - Date.parse(info.at) >= REPS_MS) await part(() => refreshServerReps(ctx).then(() => undefined));
  if (error) Object.assign(state, { error, errorAt: state.error === error && state.errorAt ? state.errorAt : now.toISOString() });
  else {
    delete state.error;
    delete state.errorAt;
  }
  // the line «آخر جولة» is written once a minute, not at every round
  if (!error && (!state.lastOkAt || now.getTime() - Date.parse(state.lastOkAt) >= 60_000 || out.handled + out.given + out.sessions > 0)) state.lastOkAt = now.toISOString();
  if (JSON.stringify(state) !== before) saveTeamLink(state);
  return { ...out, ...(error ? { error } : {}) };
}

// ---------------------------------------------------------------- the sheet of one rep

/** Yes: these devices may leave his phone (asked on the sheet - repLinkDown.ts `tooManyLeave`). After the round that is running: it writes its
 * own notes at its end, and his word would be lost under them. */
export const allowLeave = (repId: string, now: Date = new Date()): Promise<void> =>
  inLine(async () => {
    const state = loadTeamLink();
    const { [repId]: _held, ...rest } = state.leave ?? {};
    void _held;
    saveTeamLink({ ...state, leave: rest, leaveOk: { ...state.leaveOk, [repId]: now.toISOString() } });
  });

export interface RepLinkView {
  /** The devices of this rep on this phone. */
  mine: { id: string; name: string }[];
  gaps: ListGaps | null;
  /** When his phone last sent its list. */
  listAt: string | null;
  server: ServerRepInfo | null;
  serverAt: string | null;
  report: PhoneReport | null;
  /** Records given to him that his phone did not take yet (0 = it has everything). */
  untaken: number;
  /** Devices changed here that are not on the server in this version yet (they go within a round or two). */
  notGiven: number;
  /** Devices waiting for a sign-in on this phone. */
  waitingSessions: number;
  leave: { n: number; had: number; at: string } | null;
  /** On his phone, and not his here any more although they were: they leave it when it connects. */
  left: string[];
}

/** Everything the sheet says about one rep, from what this phone last read (no request). */
export async function repLinkView(repId: string): Promise<RepLinkView | null> {
  const rep = (await linkedReps(repId)).get(repId);
  if (!rep) return null;
  const stores = readStores();
  const wanted = wantedDeviceRecords(stores, repId);
  const byId: Record<string, string> = {};
  for (const [name, w] of Object.entries(wanted)) if (name.startsWith("dev:")) byId[idOf(name)] = await hashOf(rep, name, w.text);
  const accounts = new Map(loadDemoAccounts(demoAccounts).map((a) => [a.id, a.name || "جهاز"]));
  const refused = refusedDevices(loadRepSyncLog(), repId);
  const info = loadServerReps();
  const server = info?.reps.find((r) => r.repId === repId) ?? null;
  let report: PhoneReport | null = null;
  if (server?.state) report = await openRec<PhoneReport>(rep.keys, server.state).then((r) => r.value).catch(() => null);
  const seen = loadRepLists()[repId];
  const gaps = compareList(seen?.list ?? null, byId);
  const held = loadDown().reps[repId]?.k ?? {};
  let notGiven = 0;
  for (const [id, h] of Object.entries(byId)) {
    const there = held[await recKey(rep.keys, devName(id))];
    if (!there || there[1] === 1 || there[0] !== h) notGiven += 1;
  }
  const left: string[] = [];
  for (const id of gaps?.extra ?? []) if (held[await recKey(rep.keys, devName(id))]) left.push(id);
  // a list from before the last record given to him says nothing about its version: his phone sends a list of new versions minutes later
  const judged = Boolean(seen && server?.topAt && seen.at > server.topAt);
  return {
    mine: Object.keys(byId).map((id) => ({ id, name: accounts.get(id) ?? "جهاز" })),
    gaps: gaps && !judged ? { ...gaps, old: [] } : gaps,
    listAt: seen?.at ?? null,
    server,
    serverAt: info?.at ?? null,
    report,
    untaken: server && server.top > server.got ? server.top - server.got : 0,
    notGiven,
    // (one for a device that will not come - refused, or here and not his any more - waits for nothing)
    waitingSessions: loadSes().wait.filter((w) => w.repId === repId && (w.why !== "device" || (!accounts.has(w.id) && !refused.has(w.id)))).length,
    leave: loadTeamLink().leave?.[repId] ?? null,
    left,
  };
}

/** 🛑 Many devices vanished on this phone at once and wait for his word: what the team's round noted (it looks first), or the reps' round after it. */
const lostNoted = (team: TeamLinkState): TeamLinkState["lost"] => {
  const held = loadLinkState(browserLinkStorage()).held.find((h) => h.k === ACCOUNTS_KEY);
  return held ? { n: held.count, had: held.total } : team.lost;
};
/** … and as it is this moment (the sheet). */
const lostNow = (): TeamLinkState["lost"] => {
  const held = vanishedHere(browserLinkStorage(), ACCOUNTS_KEY);
  return held ? { n: held.count, had: held.total } : undefined;
};

/** What the server did not have of his when last asked - until his phone sends a newer list (it sends what it holds before its list). */
const notSentOf = (repId: string, team: TeamLinkState, listAt: string | null | undefined): ReadonlySet<string> => {
  const n = team.notSent?.[repId];
  return new Set(n && listAt && n.at >= listAt ? n.ids : []);
};

/** What «🔄 مزامنة» on his card says now, from what this phone knows. `asked`: the server answered just before. */
export async function readRepSheet(repId: string, opts: { asked?: boolean; now?: Date } = {}): Promise<RepSheet> {
  const view = await repLinkView(repId).catch(() => null);
  const accounts = loadDemoAccounts(demoAccounts);
  const team = loadTeamLink();
  const cloudflare = cfOn(browserLinkStorage());
  return repSheet({
    now: opts.now ?? new Date(),
    repName: loadRepresentativeStore()[repId]?.name ?? "المندوب",
    cloudflare,
    asked: opts.asked ?? true,
    linked: Boolean(loadRepSyncTokens()[repId]),
    server: loadServerReps()?.reps.find((r) => r.repId === repId) ?? null,
    view,
    team: { ...team, lost: cloudflare ? lostNow() : undefined },
    notSent: notSentOf(repId, team, view?.listAt),
    commit: CURRENT_COMMIT,
    archivedHere: accounts.filter((a) => a.representativeId === repId && a.archivedAt && !a.deletedAt).length,
    extra: extraOf(view?.gaps?.extra ?? [], loadRepLists()[repId]?.list ?? null, accounts, refusedDevices(loadRepSyncLog(), repId), view?.left),
  });
}

/** One rep's line, for his card and for «حالة مزامنة المندوبين» (`here`: the devices on his card). */
export function repRow(repId: string, here: string[]): RepRow {
  const seen = loadRepLists()[repId];
  const mine = new Set(here);
  // the devices he added that are not his here: refused when they came, or in the operator's list under another name
  const own = Object.entries(seen?.list?.d ?? {}).filter(([id, row]) => row[2] === 1 && !mine.has(id));
  const settled = own.length > 0 ? new Set([...refusedDevices(loadRepSyncLog(), repId).keys(), ...loadLiveAccountIds(demoAccounts)]) : undefined;
  const team = loadTeamLink();
  return {
    linked: Boolean(loadRepSyncTokens()[repId]),
    server: loadServerReps()?.reps.find((r) => r.repId === repId) ?? null,
    list: seen?.list ?? null,
    listAt: seen?.at ?? null,
    here,
    leave: team.leave?.[repId]?.n,
    vanished: Boolean(lostNoted(team)),
    settled,
    notSent: notSentOf(repId, team, seen?.at),
  };
}

/**
 * 🔎 «قارن وأصلح»: this rep, now - what he sent is taken, what he should have is compared record by record with the server and completed, and a
 * record his phone's list still lacks although the server has it gets a new number (his phone reads it again at its next round).
 */
export const repairRep = (repId: string, opts: { now?: Date; fetchFn?: FetchFn } = {}): Promise<{ ok: boolean; message: string; round: TeamRound }> => inLine(() => repair(repId, opts));

/** One press reads at most this many of his records one by one (the next press goes on). */
const MAX_LOST = 60;

/**
 * 🧲 Devices he added that his phone holds and this one knows nothing of. The server has them as taken: a phone of the team took them and they are
 * nowhere here, or it refused them and only it knows why - taken (or refused, with the reason) again. It has no such record: only his phone can
 * send it, and that is what the sheet says.
 */
async function takeLost(ctx: Ctx, rep: LinkedRep): Promise<void> {
  const { all } = devicesNow();
  const refused = refusedDevices(loadRepSyncLog(), rep.id);
  const his = Object.entries(loadRepLists()[rep.id]?.list?.d ?? {}).filter(([id, row]) => row[2] === 1 && !all.has(id) && !refused.has(id)).map(([id]) => id);
  const { [rep.id]: _before, ...others } = ctx.state.notSent ?? {};
  void _before;
  ctx.state.notSent = others;
  if (his.length === 0) return;
  const { up, down } = await ask<{ up: Pick<UpRow, "k" | "d" | "done">[]; down: { k: string }[] }>(ctx, "GET", "/v1/r2/digest", { query: { repId: rep.id, up: 1 } });
  const there = new Map(up.map((r) => [r.k, r]));
  // given back to him once = the team had it, and somebody deleted it here since: it leaves his phone, it is not taken again
  const wasOurs = new Set(down.map((r) => r.k));
  const answered = new Set(loadAnswers().filter((a) => a.repId === rep.id).map((a) => a.k));
  const absent: string[] = [];
  const found: { id: string; row: UpRow }[] = [];
  for (const id of his) {
    const k = await recKey(rep.keys, devName(id));
    if (wasOurs.has(k)) continue;
    const row = there.get(k);
    if (!row) absent.push(id);
    // (not taken yet = the round before this one was to take it · gone = he removed it since, and his next list says so)
    if (!row || !row.done || row.d || answered.has(k) || found.length >= MAX_LOST) continue;
    const got = await ask<{ row: UpRow | null }>(ctx, "GET", "/v1/r2/rec", { query: { repId: rep.id, k } });
    if (got.row && !got.row.d) found.push({ id, row: got.row });
  }
  if (absent.length > 0) ctx.state.notSent = { ...others, [rep.id]: { ids: absent, at: ctx.now.toISOString() } };
  if (found.length === 0) return;
  if (!(await lease(ctx))) {
    ctx.out.held = "busy";
    return;
  }
  await takeRows(ctx, rep, found.map((f) => f.row));
  // their sign-ins were passed while there was no device for them: looked at again, at the next round
  const st = loadSes();
  const at = ctx.now.toISOString();
  const wait = [...st.wait];
  for (const { id } of found) {
    const k = await recKey(rep.keys, sesName(id));
    if (there.has(k) && !there.get(k)!.d && !wait.some((w) => w.repId === rep.id && w.k === k)) wait.push({ repId: rep.id, k, id, since: at, triedAt: at, why: "device" });
  }
  if (wait.length > st.wait.length) {
    writeJson(SES_KEY, { ...st, wait });
    lookedIn = null;
  }
  if (ctx.out.changed) window.dispatchEvent(new Event(ACCOUNTS_CHANGED_EVENT));
}

/** Nothing went wrong, and yet not all of it could be done now: what he reads instead of «✓». */
function heldWords(held: NonNullable<TeamRound["held"]>, lost: TeamLinkState["lost"]): string {
  if (held === "lost") return `اختفت من هذا الهاتف ${lost ? `${devicesWord(lost.n)} من ${lost.had}` : "أجهزة كثيرة"} دفعة واحدة، فلا يُرسَل منه للمندوبين شيء حتى تقول إن كنت حذفتها`;
  if (held === "behind") return "هذا الهاتف لم يستلم بعد كل تغييرات الفريق - أعد الضغط بعد دقيقة";
  return "هاتف آخر من هواتفك يعمل له الآن - أعد الضغط بعد دقيقة";
}

async function repair(repId: string, opts: { now?: Date; fetchFn?: FetchFn }): Promise<{ ok: boolean; message: string; round: TeamRound }> {
  const now = opts.now ?? new Date();
  const fetchFn = opts.fetchFn ?? timedFetch;
  const round = await teamRound({ only: repId, now, fetchFn });
  if (round.skipped) return { ok: false, round, message: round.skipped === "no-reps" ? "لا ربط لهذا المندوب على هذا الهاتف" : "مزامنة Cloudflare غير مفعّلة على هذا الهاتف" };
  if (round.error) return { ok: false, round, message: round.error };
  const storage = browserLinkStorage();
  const rep = (await linkedReps(repId)).get(repId)!;
  const state = loadTeamLink();
  const before = JSON.stringify(state);
  const ctx: Ctx = { cfg: loadCfConfig(storage)!, storage, now, background: false, only: repId, soon: false, stop: () => false, fetchFn, reps: new Map([[repId, rep]]), state, leased: false, out: round };
  let again = 0;
  try {
    if (!round.held) await takeLost(ctx, rep);
    const view = await repLinkView(repId);
    const lacking = !round.held && view?.gaps && view.untaken === 0 ? [...view.gaps.missing, ...view.gaps.old] : [];
    if (lacking.length > 0) {
      const keys = await Promise.all(lacking.map((id) => recKey(rep.keys, devName(id))));
      const held = loadDown().reps[repId]?.k ?? {};
      const touch = keys.filter((k) => held[k]?.[1] === 0);
      if (touch.length > 0) {
        if (await lease(ctx)) {
          await push(ctx, rep, [], touch);
          again = touch.length;
        } else round.held = "busy";
      }
    }
  } catch (err) {
    const code = err instanceof RoundStopped ? err.fail.code : "";
    if (code !== "behind" && code !== "no_lease") return { ok: false, round, message: err instanceof Error && err.message ? err.message : "تعذّر الإصلاح" };
    round.held = code === "behind" ? "behind" : "busy";
  } finally {
    await freeLease(ctx);
    if (JSON.stringify(state) !== before) saveTeamLink(state);
  }
  const did = [
    round.handled ? `أُخذ منه ${changesWord(round.handled)}` : "",
    round.sessions ? `دخلت جلسات منه: ${round.sessions}` : "",
    round.devices ? `أُرسل له ${devicesWord(round.devices)}` : "",
    round.left ? `يخرج من هاتفه ${devicesWord(round.left)}` : "",
    again ? `أُعيد له ${devicesWord(again)}` : "",
  ].filter(Boolean);
  let sent = round.devices + round.left + again > 0;
  if (did.length === 0 && round.given > 0) {
    did.push("أُرسلت له آخر الأسعار والإعدادات");
    sent = true;
  }
  if (round.held) return { ok: false, round, message: `${did.length ? `${did.join(" · ")} - لكن ` : ""}${heldWords(round.held, state.lost)}` };
  const absent = state.notSent?.[repId]?.ids.length ?? 0;
  const arrives = sent ? " - يصل هاتفه عند فتح التطبيق أو خلال دقائق" : "";
  const rest = absent ? `${did.length ? ". " : "✓ كل ما عند الخادم عندك. "}على هاتفه ${devicesWord(absent)} لم يرسلها بعد - تصل حين يفتح تطبيقه` : "";
  return { ok: true, round, message: did.length ? `✓ ${did.join(" · ")}${arrives}${rest}` : rest || "✓ كل شيء مرسل - لا نقص عند الخادم" };
}
