/**
 * 📤 What a rep's phone gives the operator over the reps' link, second version (his Dec 24 2026 «إصلاح شامل… لتكون دقيقة وبدون البوت»).
 * Nothing here is a message: each thing is ONE RECORD the phone keeps up to date on the server -
 *   `dev:<id>`  a device he added himself (whole), or an operator's device with the rep's own customer on it (name + phone only);
 *   `ses:<id>`  the Starlink sign-in of a device (and its mailbox's);
 *   `lst`       the list of what his phone holds: per device, the version of the operator's data it applied, signed in or not, his own or not;
 *   `ren:<id>`  his open renewal request on a device.
 * MONEY HAS NO RECORD HERE (his decision: «المال يبقى في بوت المال») - the server refuses any other kind too.
 *
 * The phone remembers the version of each record the server confirmed (`sent`): closing the app in the middle loses nothing - the next
 * round goes on from the first record not confirmed yet.
 *
 * Second half: what the operator's phone does with them - the same rules as before (repSync.ts): every new device is taken under the rep,
 * a device's data is never edited from here, a customer passes with name + phone only, his trash and other reps' devices are refused.
 *
 * Pure (tested). The network part: repLinkPhone.ts (the rep) and repLinkTeam.ts (the operator).
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { deviceEmails, sameDishAs } from "./duplicates";
import type { RepChangesPayload } from "./repChanges";
import type { InboxRenewal } from "./repDownlink";
import {
  EDIT_FIELDS, FIELD_WORDS, IN_ARCHIVE, offeredClients, offeredDevices,
  type IncomingPlan, type MessageOutcome, type RepSyncBase, type RepSyncClient,
} from "./repSync";
import { ACCOUNTS_KEY, recordHash, repDeviceVersion, type StoreValues } from "./repWorkspace";
import { isSignedInSession } from "./sessionTicket";
import { ticketFingerprint } from "./teamSessions";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const nameOf = (r: Rec | undefined) => str(r?.name).trim() || "جهاز";
const blank = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

export type UpKind = "dev" | "ses" | "lst" | "ren";
export type DeviceCookies = Record<string, string>;

export const LIST_NAME = "lst";
export const devName = (id: string) => `dev:${id}`;
export const sesName = (id: string) => `ses:${id}`;
export const renName = (deviceId: string) => `ren:${deviceId}`;
/** The part after «kind:». */
export const idOf = (name: string) => name.slice(name.indexOf(":") + 1);

// ---------------------------------------------------------------- the rep's phone: what it should have on the server

export interface UpDevice {
  /** His own device: all of it (its customer link and money fields removed). An operator's device: only what names it. */
  device: Rec;
  /** The device's customer on his phone - an id, a name, a phone, nothing else ever. */
  client?: RepSyncClient;
  /** 1 = the operator gave him this device (its record here only names it): never installed as a new one from here. */
  g?: 1;
  /** Fields of an OPERATOR's device that differ on his phone: refused there, only reported. */
  edits?: string[];
}

export interface UpSession {
  c: DeviceCookies;
  /** The mailbox's. */
  m?: DeviceCookies;
  /** What names the device (the operator may hold it under another id). */
  i: Rec;
  /** He signed in just now (it was signed out, or he opened it): the operator's phones look whether theirs still works. */
  f?: 1;
}

export interface UpRenewal {
  id: string;
  deviceId: string;
  at: string;
}

/** One record his phone wants on the server: `v` = its version text (the same text = nothing to send). */
export interface WantedUp {
  kind: UpKind;
  v: string;
  value: unknown;
}

/** What the server confirmed, by record name: the hash it holds and the version text here. `o` (a device of his own): the operator's fields
 * of it as they FIRST went out (`fieldsMark`) - another mark now = he corrected something since. */
export type SentMap = Record<string, { h: string; v: string; o?: string }>;

/** What names a device - enough for the operator's phone to find it under another id. */
export function identityOf(device: Rec): Rec {
  const out: Rec = { id: device.id, name: device.name };
  for (const f of ["kitNumber", "expectedEmail", "starlinkAccountEmail", "extraEmails"]) {
    if (blank(device[f])) continue;
    // an extra email's password is not needed to recognise a device
    out[f] = f === "extraEmails" && Array.isArray(device[f]) ? (device[f] as Rec[]).filter(isRec).map((e) => ({ address: str(e.address) })) : device[f];
  }
  return out;
}

/** Fields the app itself fills on his phone (his customer's name on the card, the country read from Starlink) are no edit of his. */
const NOT_EDITS = new Set<string>(["repClientName", "serviceCountry"]);

/** The operator's fields that differ on his phone from what the operator gave him. */
export function editedFields(device: Rec, given: Rec): string[] {
  return EDIT_FIELDS.filter((f) => !NOT_EDITS.has(f) && !(blank(device[f]) && blank(given[f])) && JSON.stringify(device[f] ?? null) !== JSON.stringify(given[f] ?? null));
}

/** The fields only the operator changes, as they are on a device now. */
export const fieldsMark = (device: Rec): string => recordHash(EDIT_FIELDS.map((f) => (blank(device[f]) ? null : device[f])));

/**
 * ✏️ A device he added himself, at the moment the operator's version of it takes its place: the fields he corrected after it went out, and that
 * version does not have («بيانات الجهاز يعدّلها المسؤول فقط» - his correction is not applied, but it must not vanish without a word). A field he
 * left empty is no correction.
 */
export function correctedFields(his: Rec, given: Rec, firstSent: string | undefined): string[] {
  if (firstSent !== undefined && firstSent === fieldsMark(his)) return [];
  return editedFields(his, given).filter((f) => !blank(his[f]));
}

const DEVICE_VERSION_FIX = "f:";
/** A device's record tells one of these corrections (`v` = its version text). */
export const tellsFix = (v: string | undefined) => v?.startsWith(DEVICE_VERSION_FIX) === true;

/** The device records with what is still to be told (`fixes`: repLinkState.ts). A device that is his own again goes whole - it says it all. */
export function withFixes(wanted: Record<string, WantedUp>, fixes: Record<string, { f: string[]; d: Rec }> | undefined): Record<string, WantedUp> {
  if (!fixes) return wanted;
  const out = { ...wanted };
  for (const [id, fix] of Object.entries(fixes)) {
    const now = wanted[devName(id)];
    const value = now?.value as UpDevice | undefined;
    if (value && value.g !== 1) continue;
    out[devName(id)] = {
      kind: "dev",
      v: `${DEVICE_VERSION_FIX}${recordHash([fix.f, fix.d])}|${now?.v ?? ""}`,
      value: { ...value, device: fix.d, g: 1, edits: [...new Set([...(value?.edits ?? []), ...fix.f])] } satisfies UpDevice,
    };
  }
  return out;
}

export const givenDevices = (base: StoreValues | null): Map<string, Rec> => new Map((Array.isArray(base?.[ACCOUNTS_KEY]) ? (base![ACCOUNTS_KEY] as unknown[]) : []).filter(isRec).map((a) => [String(a.id), a]));

export interface DeviceHere {
  id: string;
  /** His own: the operator did not give it back yet. */
  own: boolean;
  /** One of the operator's that he put in the archive of his phone: there, though he does not see it in his list. */
  archived?: true;
}

/** The devices on his phone (not the deleted ones). */
export function devicesHere(stores: StoreValues, base: StoreValues | null): DeviceHere[] {
  const given = givenDevices(base);
  const out: DeviceHere[] = [];
  for (const a of Array.isArray(stores[ACCOUNTS_KEY]) ? (stores[ACCOUNTS_KEY] as unknown[]) : []) {
    if (!isRec(a) || typeof a.id !== "string" || !a.id || a.deletedAt) continue;
    if (!a.archivedAt) out.push({ id: a.id, own: !given.has(a.id) });
    else if (given.has(a.id)) out.push({ id: a.id, own: false, archived: true });
  }
  return out;
}

/** The operator's devices that are not on this phone any more (an old backup was restored, a deletion from before): they come back. */
export function lostHere(stores: StoreValues, base: StoreValues | null): string[] {
  const here = new Set(devicesHere(stores, base).map((d) => d.id));
  return [...givenDevices(base).keys()].filter((id) => !here.has(id));
}

/**
 * The device records: every device he added himself, and an operator's device only when the rep's phone has something to say about it (his
 * customer, or a changed field). An operator's untouched device is never sent back - the list (`lst`) already says it is here.
 */
export function wantedDevices(stores: StoreValues, base: StoreValues | null): Record<string, WantedUp> {
  const given = givenDevices(base);
  const clients = offeredClients(stores);
  const out: Record<string, WantedUp> = {};
  for (const [id, device] of Object.entries(offeredDevices(stores))) {
    const client = clients[id];
    const who = client ? `${client.id}|${client.name}|${client.phone ?? ""}` : "";
    const theirs = given.get(id);
    if (!theirs) {
      out[devName(id)] = { kind: "dev", v: `n:${repDeviceVersion(device)}|${who}`, value: { device, ...(client ? { client } : {}) } satisfies UpDevice };
      continue;
    }
    const edits = editedFields(device, theirs);
    if (!client && edits.length === 0) continue;
    out[devName(id)] = {
      kind: "dev",
      v: `b:${edits.length ? recordHash(edits.map((f) => [f, device[f]])) : 0}|${who}`,
      value: { device: identityOf(device), g: 1, ...(client ? { client } : {}), ...(edits.length ? { edits } : {}) } satisfies UpDevice,
    };
  }
  return out;
}

/** His open renewal requests: a record stays until the operator decided it. */
export function wantedRenewals(states: Record<string, InboxRenewal>): Record<string, WantedUp> {
  const out: Record<string, WantedUp> = {};
  for (const [deviceId, r] of Object.entries(states)) {
    if (r.state === "sent") out[renName(deviceId)] = { kind: "ren", v: r.id, value: { id: r.id, deviceId, at: r.at } satisfies UpRenewal };
  }
  return out;
}

/** Signed in here: 1 yes, 0 no, 2 not looked at yet (the background page can't reach the browsers). */
export type SignedFlag = 0 | 1 | 2;
/** Per device: the first 8 signs of the operator's version applied here («» = none), signed in, his own, in the archive of his phone. */
export type ListRow = [applied: string, signed: SignedFlag, own: 0 | 1, archived?: 1];
export interface UpList {
  d: Record<string, ListRow>;
}

export function wantedList(here: DeviceHere[], applied: Record<string, string>, signed: Record<string, 0 | 1>): WantedUp {
  const d: Record<string, ListRow> = {};
  for (const { id, own, archived } of [...here].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const version = (applied[devName(id)] ?? "").slice(0, 8);
    // an archived device's browser is not looked at
    d[id] = archived ? [version, 2, 0, 1] : [version, signed[id] ?? 2, own ? 1 : 0];
  }
  return { kind: "lst", v: recordHash(d), value: { d } satisfies UpList };
}

/** The list without the versions applied: which devices, signed in or not, his or not. A change here goes at once; a change of the
 * applied versions alone (every status read of the operator's makes one) can wait a few minutes. */
export const listMembers = (wanted: WantedUp) => recordHash(Object.entries((wanted.value as UpList).d).map(([id, [, ...rest]]) => [id, ...rest]));

/** What must change on the server: records never confirmed or in another version, and confirmed ones no longer wanted. */
export function planPut(wanted: Record<string, WantedUp>, sent: SentMap, kinds: readonly UpKind[]): { put: string[]; gone: string[] } {
  const mine = (name: string) => kinds.includes((name === LIST_NAME ? "lst" : name.slice(0, name.indexOf(":"))) as UpKind);
  return {
    put: Object.keys(wanted).filter((name) => mine(name) && sent[name]?.v !== wanted[name]!.v),
    gone: Object.keys(sent).filter((name) => mine(name) && !(name in wanted)),
  };
}

/**
 * May the record of this device be taken back from the server, now that this phone has nothing to say in it? Only for a reason that is known: the
 * operator has the device (it is among the ones he gave) or answered about it, or the rep deleted or archived it here. A device that is just NOT
 * HERE - a full phone that never saved it, an old backup restored - may live nowhere else: its record stays until the operator's phone took it.
 */
export function mayTakeBack(id: string, stores: StoreValues, base: StoreValues | null, notes: Record<string, UpNote>): boolean {
  if (notes[id] || givenDevices(base).has(id)) return true;
  const here = (Array.isArray(stores[ACCOUNTS_KEY]) ? (stores[ACCOUNTS_KEY] as unknown[]) : []).find((a): a is Rec => isRec(a) && a.id === id);
  return Boolean(here && (here.deletedAt || here.archivedAt));
}

// ---- 🔎 the comparison with the server: what it really holds from this phone ----

/** One record the server holds from him: its key, its hash, and what the operator answered. */
export interface HeldUp {
  k: string;
  kind: UpKind;
  h: string;
  d: boolean;
  done: boolean;
  note?: string;
}

/**
 * What this phone believes it sent, against what is there (every half hour, and on «أرسل الآن»): a record that is missing or differs is
 * forgotten here, so it goes out again; a record this phone knows nothing of (his old phone, an app installed again) is taken away -
 * except a device the operator has not handled yet: it may live nowhere else.
 * `keyOf`: every name this phone can have, by its key on the server. Pure.
 */
export function reviewHeld(held: HeldUp[], sent: SentMap, keyOf: ReadonlyMap<string, string>): { forget: string[]; strangers: { k: string; kind: UpKind }[] } {
  const there = new Map(held.map((r) => [r.k, r]));
  const nameAt = new Map([...keyOf].map(([name, k]) => [k, name]));
  const forget = Object.keys(sent).filter((name) => {
    const row = there.get(keyOf.get(name) ?? "");
    return !row || row.d || row.h !== sent[name]!.h;
  });
  const strangers = held.filter((r) => !r.d && !nameAt.has(r.k) && !(r.kind === "dev" && !r.done)).map((r) => ({ k: r.k, kind: r.kind }));
  return { forget, strangers };
}

// ---- the sessions ----

/** A changed ticket of a device he did not just open goes out at most this often (Starlink renews the ticket at every visit). */
export const SESSION_AGAIN_MS = 24 * 3_600_000;
/** … and one he opened now, at most this often. */
export const SESSION_OPENED_MS = 10 * 60_000;

/** The version of a session: its sign-in ticket (the other cookies change at every visit), and whether the mailbox's is with it. */
export const sessionVersion = (c: DeviceCookies | undefined, m?: DeviceCookies) => `${ticketFingerprint(c)}${m && Object.keys(m).length > 0 ? "|m" : ""}`;

export interface SessionPick {
  id: string;
  v: string;
  fresh: boolean;
}

/**
 * Which of the sessions just read go out now. `signedBefore`: what the last read said (a device that was signed out and is signed in now was
 * signed into by him: at once). `opened`: the devices he opened in the last minutes.
 */
export function sessionsToPut(read: Record<string, DeviceCookies>, sent: SentMap, sentAt: Record<string, string>, signedBefore: Record<string, 0 | 1>, opened: ReadonlySet<string>, now: Date): SessionPick[] {
  const out: SessionPick[] = [];
  for (const [id, c] of Object.entries(read)) {
    if (id.startsWith("mail:") || !isSignedInSession(c)) continue;
    const v = sessionVersion(c, read[`mail:${id}`]);
    const before = sent[sesName(id)];
    if (before?.v === v) continue;
    const fresh = signedBefore[id] === 0 || (opened.has(id) && Boolean(before));
    const age = sentAt[id] ? now.getTime() - Date.parse(sentAt[id]!) : Infinity;
    if (!before || signedBefore[id] === 0 || age >= (opened.has(id) ? SESSION_OPENED_MS : SESSION_AGAIN_MS)) out.push({ id, v, fresh });
  }
  return out;
}

/** Signed in or not, as just read (a device not in `read` keeps what was known). */
export function signedOf(ids: string[], read: Record<string, DeviceCookies>, before: Record<string, 0 | 1>): Record<string, 0 | 1> {
  const next = { ...before };
  for (const id of ids) next[id] = isSignedInSession(read[id]) ? 1 : 0;
  return next;
}

// ---------------------------------------------------------------- the operator's phone: what it does with them

/** The answer that goes back on a device record (sealed): taken, already there, or refused with the reason. */
export interface UpNote {
  s: "in" | "ok" | "no";
  /** The operator holds it under this id. */
  as?: string;
  why?: string;
}

export interface UpDeviceRow {
  id: string;
  value: UpDevice;
}

/** A record of `dev:<id>` as it was opened, or null when it is not one (never thrown on). */
export function readUpDevice(name: string, value: unknown): UpDeviceRow | null {
  if (!name.startsWith("dev:") || !isRec(value) || !isRec(value.device)) return null;
  const id = idOf(name);
  if (!id || (value.device.id !== undefined && value.device.id !== id)) return null;
  const client = isRec(value.client) ? (value.client as unknown as RepSyncClient) : undefined;
  return { id, value: { device: { ...value.device, id }, ...(value.g === 1 ? { g: 1 as const } : {}), ...(client ? { client } : {}), ...(Array.isArray(value.edits) ? { edits: value.edits.filter((x): x is string => typeof x === "string").slice(0, 20) } : {}) } };
}

/** The devices as the file the operator's rules already read (repSync.ts `acceptPayload`): no money, no session, no other store. */
export function payloadOf(rows: UpDeviceRow[], repId: string, id: string, at: string): RepChangesPayload {
  const syncClients: Record<string, RepSyncClient> = {};
  const syncDeviceClients: Record<string, string> = {};
  for (const r of rows) {
    if (!r.value.client || typeof r.value.client.id !== "string") continue;
    syncClients[r.value.client.id] = r.value.client;
    syncDeviceClients[r.id] = r.value.client.id;
  }
  return { id, repId, sentAt: at, changes: {}, sessions: {}, deviceIds: [], devices: Object.fromEntries(rows.map((r) => [r.id, r.value.device])), syncClients, syncDeviceClients };
}

export const WHY = {
  trashed: "الجهاز في محذوفات المسؤول - لا يعود إلا إذا استرجعه هو",
  archived: "الجهاز في أرشيف المسؤول - يعود إليك إذا أعاده هو من أرشيفه",
  foreign: "الجهاز مسجّل عند المسؤول من قبل وليس باسمك",
  left: "الجهاز لم يعد باسمك عند المسؤول",
};

/**
 * 🚪 A record about a device the OPERATOR gave him, when the operator has it no more under his name (deleted, moved, taken back): nothing is
 * done with it - above all it is never installed as a new device - and nothing is told to the operator: his phone is about to lose it.
 */
export function splitLeft(rows: UpDeviceRow[], owners: StarlinkAccountSummary[], repId: string): { rows: UpDeviceRow[]; left: Record<string, UpNote> } {
  const his = new Set(owners.filter((a) => a.representativeId === repId && !a.deletedAt && !a.archivedAt).map((a) => a.id));
  const left: Record<string, UpNote> = {};
  const kept = rows.filter((r) => {
    if (r.value.g !== 1 || his.has(r.id)) return true;
    left[r.id] = { s: "no", why: WHY.left };
    return false;
  });
  return { rows: kept, left };
}

/** Another device of the operator's on the same e-mail as one just installed (its KIT is another one - or it would have been the same dish). */
function sameEmailOther(device: StarlinkAccountSummary, owners: StarlinkAccountSummary[]): StarlinkAccountSummary | undefined {
  const mine = new Set(deviceEmails(device));
  if (mine.size === 0) return undefined;
  return owners.find((a) => a.id !== device.id && !a.deletedAt && !a.archivedAt && !a.notDuplicateOf?.includes(device.id) && !device.notDuplicateOf?.includes(a.id) && deviceEmails(a).some((e) => mine.has(e)));
}

/** The answers to the rep, and what the operator reads in the log - from the plan the rules made. */
export function upOutcome(rows: UpDeviceRow[], plan: IncomingPlan, owners: StarlinkAccountSummary[]): { notes: Record<string, UpNote>; outcome: MessageOutcome } {
  const installed = new Set(plan.plan.install.map((d) => d.id));
  const trashed = new Set(plan.plan.trashed.map((d) => d.id));
  const foreign = new Set(plan.foreign.map((d) => d.id));
  const archived = new Set(plan.archived.map((d) => d.id));
  const byId = new Map(owners.map((a) => [a.id, a]));
  const notes: Record<string, UpNote> = {};
  const o: MessageOutcome = { installed: [], lent: [], kept: [], edited: [...plan.customers.creates.map((c) => c.name), ...plan.customers.patches.map((p) => p.name)], rejected: [], notices: [], refused: 0, no: [], lines: [] };
  const refuse = (id: string, name: string, why: string) => {
    o.refused += 1;
    o.rejected.push({ name, reason: why });
    o.no!.push({ id, name, why });
  };
  for (const { id, value } of rows) {
    const name = nameOf(value.device);
    if (installed.has(id)) {
      notes[id] = { s: "in" };
      o.installed.push(name);
      // one e-mail, two dishes: both are here now, and he is told (the card offers «دمج» if they are one)
      const twin = sameEmailOther({ ...(value.device as unknown as StarlinkAccountSummary), id }, owners);
      o.lines.push(`📡 ${name}: ثُبّت عندك باسمه${twin ? ` - إيميله عندك أيضًا على «${nameOf(twin as unknown as Rec)}» برقم KIT آخر` : ""}`);
      if (twin) o.notices.push(`👯 «${name}» إيميله عندك أيضًا على «${nameOf(twin as unknown as Rec)}» برقم KIT آخر - ثُبّت جهازًا ثانيًا. إن كانا جهازًا واحدًا فادمجهما من بطاقته`);
    } else if (trashed.has(id)) {
      notes[id] = { s: "no", why: WHY.trashed };
      refuse(id, name, "في محذوفاتك - لا يعود إلا بـ«↩️ استرجاع»");
      o.lines.push(`🗑️ ${name}: رُفض - في محذوفاتك`);
    } else if (foreign.has(id)) {
      const theirs = byId.get(plan.matches[id]?.ownerId ?? "");
      const why = theirs?.representativeId ? "الجهاز عندك لمندوب آخر" : `عندك باسم «${nameOf(theirs as unknown as Rec)}» وليس مربوطًا بهذا المندوب - اربطه به إن كان له`;
      notes[id] = { s: "no", why: WHY.foreign };
      refuse(id, name, why);
      o.lines.push(`⛔ ${name}: رُفض - ${why}`);
    } else if (archived.has(id)) {
      notes[id] = { s: "no", why: WHY.archived };
      refuse(id, name, IN_ARCHIVE);
      o.lines.push(`📦 ${name}: رُفض - ${IN_ARCHIVE}`);
    } else {
      const ownerId = plan.matches[id]?.ownerId ?? id;
      const owner = byId.get(ownerId);
      notes[id] = { s: "ok", ...(ownerId !== id ? { as: ownerId } : {}) };
      o.kept.push(name);
      const how = ownerId === id || !owner ? "" : sameDishAs({ ...(value.device as unknown as StarlinkAccountSummary), id }, [owner])?.field === "kit" ? " (نفس الـKIT)" : " (نفس الإيميل)";
      o.lines.push(ownerId === id ? `= ${name}: عندك من قبل` : `= ${name}: عندك باسم «${nameOf(owner as unknown as Rec)}»${how}`);
    }
    // 🚫 a device's data is the operator's: his phone's version of it is never taken, only told
    if (value.edits?.length && !trashed.has(id) && !foreign.has(id) && !archived.has(id)) {
      const owner = byId.get(plan.matches[id]?.ownerId ?? id) as unknown as Rec | undefined;
      // what he wrote is shown where it is no secret: he may be right, and one tap away from the device
      const word = (f: string) => ((f === "name" || f === "kitNumber") && !blank(value.device[f]) && value.device[f] !== owner?.[f] ? `${FIELD_WORDS[f]}: كتب «${str(value.device[f])}»` : (FIELD_WORDS[f] ?? f));
      o.rejected.push({ name: owner ? nameOf(owner) : name, reason: `تعديل بيانات الجهاز (${value.edits.map(word).join("، ")}) مرفوض - بيانات الجهاز تعدّلها أنت فقط` });
    }
  }
  o.rejected.push(...plan.customers.rejected);
  o.notices.push(...plan.customers.conflicts.map((c) => `✏️ ${c.name}: عدّلتَ «${c.field}» بعد تعديله فبقيت قيمتك`));
  return { notes, outcome: o };
}

const CLIENT_BASE = "client:";
/** Only the customers' last agreed values are kept between rounds (a device is never judged against an old copy any more). */
export function customerBase(base: RepSyncBase): RepSyncBase {
  return Object.fromEntries(Object.entries(base).filter(([k]) => k.startsWith(CLIENT_BASE)));
}

// ---- a session that came from a rep, on one team phone ----

export type SessionStep = "take" | "done" | "ask";

/**
 * What this phone does with it (his rule: the reps' sessions reach every phone, and a working one is never written over): signed out here →
 * taken; the same ticket → nothing; signed in here with another ticket → only when the rep JUST signed in is it worth asking Starlink
 * whether ours still works (`ask`) - a ticket renewed by a visit replaces nothing.
 */
export function sessionStep(mine: DeviceCookies | undefined, theirs: UpSession): SessionStep {
  if (!isRec(theirs.c) || !isSignedInSession(theirs.c)) return "done";
  if (!isSignedInSession(mine)) return "take";
  if (ticketFingerprint(mine) === ticketFingerprint(theirs.c)) return "done";
  return theirs.f === 1 ? "ask" : "done";
}

/** The operator's device a rep's session belongs to: the same id, else the same KIT / email - only a live device of THIS rep. */
export function sessionTarget(id: string, identity: Rec | undefined, repId: string, accounts: StarlinkAccountSummary[]): string | null {
  const usable = (a: StarlinkAccountSummary | undefined) => Boolean(a && !a.deletedAt && !a.archivedAt && a.representativeId === repId);
  const byId = accounts.find((a) => a.id === id);
  if (byId) return usable(byId) ? byId.id : null;
  if (!identity) return null;
  const same = sameDishAs({ ...(identity as unknown as StarlinkAccountSummary), id }, accounts.filter((a) => !a.deletedAt && !a.archivedAt));
  return same && usable(same.account) ? same.account.id : null;
}

// ---- the list his phone sent, read on the operator's ----

export interface ListGaps {
  /** Devices the operator has under his name that are not on his phone. */
  missing: string[];
  /** Devices on his phone the operator does not have under his name (his own, not taken yet or refused). */
  extra: string[];
  /** On his phone, but with an older version of the operator's data. */
  old: string[];
  /** On his phone, in its archive (he does not see them in his list). */
  archived: string[];
  signedIn: number;
  signedOut: string[];
  /** The operator's devices of his / the ones in his list (the archived ones apart). */
  here: number;
  there: number;
}

/** Compares the operator's devices of this rep (`wanted`: id → the hash of the version he should have) with his phone's list. */
export function compareList(list: UpList | null, wanted: Record<string, string>): ListGaps | null {
  if (!list || !isRec(list.d)) return null;
  const theirs = list.d;
  const missing: string[] = [];
  const old: string[] = [];
  const archived: string[] = [];
  const signedOut: string[] = [];
  let signedIn = 0;
  for (const [id, h] of Object.entries(wanted)) {
    const row = theirs[id];
    if (!row) missing.push(id);
    else if (row[0] !== h.slice(0, 8)) old.push(id);
  }
  for (const [id, row] of Object.entries(theirs)) {
    if (row[3] === 1) archived.push(id);
    else if (row[1] === 1) signedIn += 1;
    else if (row[1] === 0) signedOut.push(id);
  }
  return { missing, extra: Object.keys(theirs).filter((id) => !(id in wanted)), old, archived, signedIn, signedOut, here: Object.keys(wanted).length, there: Object.keys(theirs).length - archived.length };
}
