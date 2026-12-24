/**
 * 🔄 «مزامنة المندوبين عبر Cloudflare» - phase 1 (his Dec 20 2026 decision, references/business.md): every device a rep registers or
 * edits, with its Starlink session (and the mailbox's), reaches the operator's phone by itself and goes in without his approval -
 * under the rules of «🔑 الأجهزة والجلسات فقط»: it never writes over a valid session here, never changes a customer, never touches
 * money. MONEY NEVER TRAVELS THIS WAY: the message is a devices file (`changes` always empty), the operator's side refuses anything
 * else, and the money stays with the money bot.
 *
 * His FINAL rule for the rep's app (Dec 20 2026, business.md): the rep never edits a device's data (the operator REFUSES any device edit
 * that arrives), never records money, never deletes. What passes besides devices + sessions: the customer of a device - NAME and PHONE only
 * (3-way: a field the operator changed after the rep's last change keeps his value). A customer never carries a balance, a limit, a
 * currency, a category or an owner through here.
 *
 * Pure part (tested): what the rep sends, what the operator accepts, and the log lines. The network / storage part is repSyncRun.ts.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { isSignedInSession } from "./sessionTicket";
import { sameDeviceAs, sameDishAs } from "./duplicates";
import { buildRepChangesFile, type RepChangesPayload } from "./repChanges";
import { repDevicesOf, planRepDevices, matchOwners, type DeviceMatch, type RepDevicesPlan } from "./repDevices";
import { currentRepOfClient } from "./repClients";
import { ACCOUNTS_KEY, CLIENTS_KEY, MONEY_DEVICE_FIELDS, recordHash, repDeviceVersion, type StoreValues } from "./repWorkspace";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const nameOf = (r: Rec | undefined) => str(r?.name) || "جهاز";

/** What the operator's phone needs to reach the Worker for a rep (travels inside the rep's copy). */
export interface RepSyncConfig {
  url: string;
  token: string;
}

// ---------------------------------------------------------------- the rep's side

/** What the rep's phone already sent: per device, the version of its record and of its session. */
export type RepSyncSent = Record<string, { rec: string; sess?: string }>;

/** Stable fingerprint of a session (the order of cookies never matters). */
export function sessionHash(session: Record<string, string> | undefined): string {
  if (!session) return "";
  return recordHash(Object.fromEntries(Object.entries(session).sort(([a], [b]) => (a < b ? -1 : 1))));
}

/** A customer as it travels: an id, a name and a phone - nothing else ever (no balance, limit, currency, category, owner). */
export interface RepSyncClient {
  id: string;
  name: string;
  phone?: string;
}

export interface SendPick {
  id: string;
  device: Rec;
  rec: string;
  sess?: string;
  /** The device's customer (name + phone only) - travels with the device. */
  client?: RepSyncClient;
  /** The device's session (and mailbox's) - only a signed-in one travels. */
  sessions: Record<string, Record<string, string>>;
}

/**
 * Which devices go out now: the ones never sent, whose record changed, or whose signed-in session changed. `sessions` = the
 * sessions read now (may hold only some devices: a device not in it keeps what it had sent).
 */
export function planSend(devices: Record<string, Rec>, sessions: Record<string, Record<string, string>>, sent: RepSyncSent, clients: Record<string, RepSyncClient> = {}): SendPick[] {
  const out: SendPick[] = [];
  for (const [id, device] of Object.entries(devices)) {
    const client = clients[id];
    const rec = repDeviceVersion(device) + (client ? `|${client.id}|${client.name}|${client.phone ?? ""}` : "");
    const mine = sessions[id];
    const signedIn = isSignedInSession(mine);
    const sess = signedIn ? sessionHash(mine) : undefined;
    const before = sent[id];
    const recChanged = !before || before.rec !== rec;
    const sessChanged = signedIn && before?.sess !== sess;
    if (!recChanged && !sessChanged) continue;
    const pack: Record<string, Record<string, string>> = {};
    if (signedIn && mine) pack[id] = mine;
    const mail = sessions[`mail:${id}`];
    if (signedIn && mail && Object.keys(mail).length > 0) pack[`mail:${id}`] = mail;
    out.push({ id, device, rec, ...(sess ? { sess } : {}), ...(client ? { client } : {}), sessions: pack });
  }
  return out;
}

/** How long after he opened a device's browser its session is read on every round (he signs in there, then comes back). */
export const OPENED_READ_MS = 30 * 60_000;
export const OPENED_READ_MAX = 10;

/**
 * 🔑 The devices whose session is read now although the 15-minute round is not due (his Dec 22 2026 report «أي جهاز أرسله ثبته… لا
 * تأتيني جلسته»): the ones he opened on this phone in the last 30 minutes - he signed in there, and the session goes as soon as he is
 * back in the app. Newest first, at most 10. Pure.
 */
export function openedRecently(ids: string[], opened: Record<string, string>, now: Date, windowMs = OPENED_READ_MS, max = OPENED_READ_MAX): string[] {
  const live = new Set(ids);
  return Object.entries(opened)
    .filter(([id, at]) => live.has(id) && now.getTime() - Date.parse(at) <= windowMs && Date.parse(at) <= now.getTime() + 60_000)
    .sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0))
    .slice(0, max)
    .map(([id]) => id);
}

/**
 * 🔔 What goes out for each pick (Dec 21 2026 «مسار واحد في الخلفية»): a changed record goes ALONE first (the operator's background
 * page applies it with the app closed), and its session in a second message that waits for his app (only the app reaches the
 * browsers). A pick whose record did not change sends only its session. Pure.
 */
export function splitPicks(picks: SendPick[], sent: RepSyncSent): SendPick[] {
  const out: SendPick[] = [];
  for (const p of picks) {
    const hasSessions = Object.keys(p.sessions).length > 0;
    const recChanged = sent[p.id]?.rec !== p.rec;
    if (!hasSessions) out.push(p);
    else {
      if (recChanged) {
        const { sess: _sess, ...record } = p;
        out.push({ ...record, sessions: {} });
      }
      out.push(p);
    }
  }
  return out;
}

/** The sent-state after these picks went out (a session already sent stays recorded when only the record changed). */
export function markSent(sent: RepSyncSent, picks: SendPick[]): RepSyncSent {
  const next = { ...sent };
  for (const p of picks) next[p.id] = { rec: p.rec, ...(p.sess ? { sess: p.sess } : next[p.id]?.sess ? { sess: next[p.id]!.sess } : {}) };
  return next;
}

export interface BoxMessage {
  id: string;
  /** «sessions»: the message carries a Starlink session (only the app can put it in a browser - the background page leaves it). */
  kind: "devices" | "gone" | "sessions";
  at: string;
  iv: string;
  data: string;
}

function messageId(now: Date, n: number): string {
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "").slice(0, 12) : Math.random().toString(36).slice(2, 14);
  return `rs-${now.getTime().toString(36)}-${n}-${rand}`;
}

/**
 * One sealed message per device (a session can be big), each a devices file - `changes` empty, no customer, no money - with the list
 * of every live device id (so the operator can tell a device the rep removed). Sealed with the rep's code: Cloudflare sees ciphertext.
 */
export async function buildMessages(repId: string, picks: SendPick[], allIds: string[], code: string, now: Date = new Date()): Promise<BoxMessage[]> {
  const out: BoxMessage[] = [];
  let n = 0;
  for (const pick of picks) {
    const id = messageId(now, n++);
    const payload: RepChangesPayload = {
      id,
      repId,
      sentAt: now.toISOString(),
      changes: {},
      sessions: pick.sessions,
      deviceIds: allIds,
      devices: { [pick.id]: pick.device },
      ...(pick.client ? { syncClients: { [pick.client.id]: pick.client }, syncDeviceClients: { [pick.id]: pick.client.id } } : {}),
    };
    out.push({ id, kind: Object.keys(pick.sessions).length > 0 ? "sessions" : "devices", at: now.toISOString(), iv: "-", data: await buildRepChangesFile(payload, code) });
  }
  return out;
}

/** The customer (name + phone) of each live device on the rep's phone, by device id. Nothing else of the customer goes. */
export function offeredClients(stores: StoreValues): Record<string, RepSyncClient> {
  const out: Record<string, RepSyncClient> = {};
  const clients = isRec(stores[CLIENTS_KEY]) ? (stores[CLIENTS_KEY] as Record<string, unknown>) : {};
  const list = Array.isArray(stores[ACCOUNTS_KEY]) ? (stores[ACCOUNTS_KEY] as unknown[]) : [];
  for (const raw of list) {
    if (!isRec(raw) || raw.deletedAt || raw.archivedAt || typeof raw.id !== "string" || typeof raw.clientId !== "string") continue;
    const c = clients[raw.clientId];
    if (!isRec(c) || !str(c.name).trim()) continue;
    const phone = str(c.phone).trim();
    out[raw.id] = { id: raw.clientId, name: str(c.name).trim().slice(0, 120), ...(phone ? { phone: phone.slice(0, 40) } : {}) };
  }
  return out;
}

/** The devices a rep's phone offers: live ones, each without its customer link and money fields (repDevicesOf). */
export function offeredDevices(stores: StoreValues): Record<string, Rec> {
  return repDevicesOf(stores);
}

// ---------------------------------------------------------------- the operator's side

/** The fields a rep's edit may change on a device the operator already has. NOTHING else - never the customer, the rep, money. */
export const EDIT_FIELDS = ["name", "kitNumber", "expectedEmail", "expectedEmailPassword", "extraEmails", "repClientName", "phone", "serviceCountry"] as const;

/** What the screens read as text without asking: one device a rep's phone wrote wrongly would stop the operator's home page on every phone. */
const TEXT_FIELDS = ["name", "deviceName", "kitNumber", "serialNumber", "standbyDate", "rechargeDate", "balanceDue", "currency", "alertReason", "planName", "lastUpdated"] as const;

const OWNER_ONLY = ["clientId", "representativeId", "deletedAt", "archivedAt", "addedByRepId", "addedByRepAt", ...MONEY_DEVICE_FIELDS];

export type Accepted =
  | { ok: true; devices: Record<string, Rec>; sessions: Record<string, Record<string, string>>; deviceIds: string[]; clients: Record<string, RepSyncClient>; deviceClients: Record<string, string> }
  | { ok: false; reason: string };

/**
 * What the operator accepts from the box. A file that is not a devices file - or carries any record of another store (a
 * payment, a shipment, a customer: `changes` must be empty) - is refused whole. The fields only the operator decides are removed.
 */
export function acceptPayload(payload: RepChangesPayload, boxRepId: string): Accepted {
  if (payload.repId !== boxRepId) return { ok: false, reason: "الملف باسم مندوب غير صاحب الصندوق" };
  if (!isRec(payload.changes) || Object.keys(payload.changes).length > 0) return { ok: false, reason: "يحمل بيانات غير الأجهزة وبيانات الزبون (مال أو غيره) - مرفوض" };
  if (!isRec(payload.devices) || Object.keys(payload.devices).length === 0) return { ok: false, reason: "لا أجهزة في الملف" };
  if (Object.keys(payload.devices).length > 200) return { ok: false, reason: "أجهزة أكثر من المسموح" };
  const devices: Record<string, Rec> = {};
  for (const [id, raw] of Object.entries(payload.devices)) {
    if (!isRec(raw) || !id) return { ok: false, reason: "سجل جهاز غير صالح" };
    const copy: Rec = { ...raw, id };
    for (const f of OWNER_ONLY) delete copy[f];
    for (const f of TEXT_FIELDS) if (typeof copy[f] !== "string") copy[f] = typeof copy[f] === "number" ? String(copy[f]) : "";
    devices[id] = copy;
  }
  const sessions: Record<string, Record<string, string>> = {};
  for (const [key, value] of Object.entries(isRec(payload.sessions) ? payload.sessions : {})) {
    const id = key.startsWith("mail:") ? key.slice(5) : key;
    if (!devices[id] || !isRec(value)) continue;
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(value)) if (typeof v === "string") clean[k] = v;
    sessions[key] = clean;
  }
  // the customers: ONLY id, name and phone are read (a balance, limit, currency, category or owner inside is dropped, never applied)
  const clients: Record<string, RepSyncClient> = {};
  for (const [key, raw] of Object.entries(isRec(payload.syncClients) ? payload.syncClients : {})) {
    if (!ID_OK.test(key) || !isRec(raw)) continue;
    const name = str(raw.name).trim().slice(0, 120);
    if (!name) continue;
    const phone = str(raw.phone).trim().slice(0, 40);
    clients[key] = { id: key, name, ...(phone ? { phone } : {}) };
  }
  const deviceClients: Record<string, string> = {};
  for (const [deviceId, clientId] of Object.entries(isRec(payload.syncDeviceClients) ? payload.syncDeviceClients : {})) {
    if (devices[deviceId] && typeof clientId === "string" && clients[clientId]) deviceClients[deviceId] = clientId;
  }
  return { ok: true, devices, sessions, deviceIds: Array.isArray(payload.deviceIds) ? payload.deviceIds.filter((x): x is string => typeof x === "string") : [], clients, deviceClients };
}

const ID_OK = /^[A-Za-z0-9_-]{1,64}$/;

/** The editable fields of a device, as they are now. */
export function editFieldsOf(device: Rec | undefined): Rec {
  const out: Rec = {};
  if (!device) return out;
  for (const f of EDIT_FIELDS) if (device[f] !== undefined && device[f] !== "") out[f] = device[f];
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const empty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/** For each operator's device: what the rep's version of its editable fields was when last applied (the 3-way base). */
export type RepSyncBase = Record<string, Rec>;

export interface EditPlan {
  /** A rep's edit of a device the operator already has: ALWAYS refused (his Dec 20 2026 rule) - only reported. */
  rejected: { ownerId: string; name: string; fields: string[] }[];
  nextBase: RepSyncBase;
}

export const FIELD_WORDS: Record<string, string> = {
  name: "الاسم",
  kitNumber: "KIT",
  expectedEmail: "الإيميل",
  expectedEmailPassword: "كلمة السر",
  extraEmails: "إيميلات إضافية",
  repClientName: "اسم الزبون",
  phone: "الرقم",
  serviceCountry: "البلد",
};

/**
 * 🚫 His FINAL rule (Dec 20 2026): the rep's device data is read-only; his phone's version of a device the operator already has is
 * NEVER applied. Here only a tampered field is noticed (a value that is neither what the rep last had nor what the operator has) so it
 * shows in the rep's card as a refusal. First contact (no base yet): the rep's version becomes the base, nothing is judged. Only the
 * rep's own devices are looked at.
 */
export function planEdits(owner: Record<string, Rec>, matches: Record<string, DeviceMatch>, devices: Record<string, Rec>, base: RepSyncBase, repId: string): EditPlan {
  const plan: EditPlan = { rejected: [], nextBase: { ...base } };
  for (const [fileId, theirs] of Object.entries(devices)) {
    const ownerId = matches[fileId]?.ownerId;
    const mine = ownerId ? owner[ownerId] : undefined;
    if (!ownerId || !mine || mine.deletedAt || mine.representativeId !== repId) continue;
    const rep = editFieldsOf(theirs);
    const before = base[ownerId];
    if (!before) {
      plan.nextBase[ownerId] = rep;
      continue;
    }
    const nextBase: Rec = { ...before };
    const fields: string[] = [];
    for (const f of EDIT_FIELDS) {
      const r = rep[f];
      if (same(r, before[f])) continue;
      nextBase[f] = r;
      if (!same(r, mine[f])) fields.push(FIELD_WORDS[f] ?? f);
    }
    plan.nextBase[ownerId] = nextBase;
    if (fields.length > 0) plan.rejected.push({ ownerId, name: nameOf(mine), fields });
  }
  return plan;
}

// ---- the customers (name + phone only) ----

export interface OwnerClient {
  id: string;
  name: string;
  phone?: string;
  repSegments?: { repId?: string }[];
}

export interface CustomerPlan {
  /** New customers (the rep's): they get the rep as owner, no balance. */
  creates: RepSyncClient[];
  /** Name / phone of a customer the operator has for this rep, changed only where he did not change it since. */
  patches: { id: string; name: string; patch: { name?: string; phone?: string } }[];
  /** The operator's device (id) that takes the customer: only a device with no customer yet. */
  links: { deviceId: string; clientId: string }[];
  rejected: Rejection[];
  conflicts: { name: string; field: string }[];
  nextBase: RepSyncBase;
}

const CLIENT_FIELDS = ["name", "phone"] as const;
const BASE_PREFIX = "client:";

/**
 * 👤 What the rep's customers do on the operator's phone: a NEW customer is created (the rep's); an existing one of THIS rep changes
 * only in name / phone and only where the operator did not change that field since the rep's last change; a customer that is the
 * operator's own or another rep's is refused. The customer is attached only to a device that has none (new here, or customer-less).
 * `deviceTargets`: file device id -> the operator's device id it lands on (a new one keeps its id), for devices that are usable.
 */
export function planCustomers(
  accepted: Extract<Accepted, { ok: true }>,
  ownerClients: Record<string, OwnerClient>,
  ownerDeviceClient: Record<string, string | undefined>,
  deviceTargets: Record<string, string>,
  base: RepSyncBase,
  repId: string,
): CustomerPlan {
  const plan: CustomerPlan = { creates: [], patches: [], links: [], rejected: [], conflicts: [], nextBase: { ...base } };
  const done = new Set<string>();
  const acceptable = new Set<string>();
  for (const [fileId, clientId] of Object.entries(accepted.deviceClients)) {
    const target = deviceTargets[fileId];
    const theirs = accepted.clients[clientId];
    if (!target || !theirs) continue;
    const mine = ownerClients[clientId];
    if (mine && currentRepOfClient(mine as never) !== repId) {
      if (!done.has(clientId)) plan.rejected.push({ name: theirs.name, reason: "الزبون عندك ليس لهذا المندوب - لم يُغيَّر" });
      done.add(clientId);
      continue;
    }
    if (!done.has(clientId)) {
      done.add(clientId);
      acceptable.add(clientId);
      if (!mine) {
        plan.creates.push(theirs);
        plan.nextBase[BASE_PREFIX + clientId] = { name: theirs.name, ...(theirs.phone ? { phone: theirs.phone } : {}) };
      } else {
        const before = base[BASE_PREFIX + clientId];
        const patch: { name?: string; phone?: string } = {};
        const next: Rec = { ...(before ?? {}) };
        for (const f of CLIENT_FIELDS) {
          const r = theirs[f];
          const o = mine[f];
          if (!before) {
            // first contact: only an empty field is filled, nothing of his is replaced
            if (!empty(r) && empty(o)) patch[f] = r;
            if (!empty(r)) next[f] = r;
            continue;
          }
          const b = before[f];
          if (same(r, b)) continue;
          if (same(o, b)) {
            if (!empty(r)) patch[f] = r as string;
            next[f] = r;
          } else {
            if (!same(o, r)) plan.conflicts.push({ name: mine.name, field: f === "name" ? "الاسم" : "الرقم" });
            next[f] = r;
          }
        }
        plan.nextBase[BASE_PREFIX + clientId] = next;
        if (Object.keys(patch).length > 0) plan.patches.push({ id: clientId, name: mine.name, patch });
      }
    }
    if (acceptable.has(clientId) && !ownerDeviceClient[target]) plan.links.push({ deviceId: target, clientId });
  }
  return plan;
}

/** A device brand new here takes the rep's editable fields as its base (so his next edit is judged against them). */
export function baseForInstalled(base: RepSyncBase, installedIds: string[], devices: Record<string, Rec>): RepSyncBase {
  const next = { ...base };
  for (const id of installedIds) if (devices[id]) next[id] = editFieldsOf(devices[id]);
  return next;
}

/** Devices he reported before and no longer lists, which the operator still has live: only a notice, nothing is deleted. */
export function goneDevices(seen: string[] | undefined, listed: string[], ownerLiveOfRep: { id: string; name: string }[]): { id: string; name: string }[] {
  if (!seen || listed.length === 0) return [];
  const now = new Set(listed);
  const mine = new Map(ownerLiveOfRep.map((d) => [d.id, d.name]));
  return seen.filter((id) => !now.has(id) && mine.has(id)).map((id) => ({ id, name: mine.get(id)! }));
}

// ---- the operator's plan for one message, and its log line ----

export interface Rejection {
  name: string;
  reason: string;
}

export interface MessageOutcome {
  installed: string[];
  lent: string[];
  kept: string[];
  /** Customers changed (name / phone) or created. */
  edited: string[];
  rejected: Rejection[];
  notices: string[];
  /** Devices refused whole (his trash, another rep's). */
  refused: number;
  /** … each of them by its id on the rep's phone. */
  no?: RefusedDevice[];
  /** One line per device that arrived - every one of them, whatever happened to it. */
  lines: string[];
}

export interface RefusedDevice {
  id: string;
  name: string;
  why: string;
}

/**
 * 🔑 A session message another phone of the team already applied (his Dec 22 2026 «كل هواتف الفريق»: the rep's session goes into
 * EVERY phone): this phone puts in ONLY the session - never the device record or its customer again (an older message must not undo
 * a newer change). A device this phone does not have yet waits for the team sync (`wait`: tried again next round); one signed in
 * here keeps its own session (`keep`). Pure.
 */
export function sharedSessionPlan(plan: RepDevicesPlan): { wait: boolean; plan: RepDevicesPlan } {
  return { wait: plan.install.length > 0, plan: { ...plan, install: [] } };
}

/** He added again a device the operator put away: the operator decides whether it comes back. */
export const IN_ARCHIVE = "في أرشيفك - أعِده من «الأرشيف» إن رجع إلى العمل";

/**
 * The reasons a device is not taken, in his words - for the rep's card («كم رُفض ولماذا»). `foreign`: the operator has the device
 * for another rep (the rep never moves or touches it).
 */
export function outcomeOf(plan: RepDevicesPlan, edits: EditPlan, customers: CustomerPlan, foreign: { id: string; name: string }[], gone: { id: string; name: string }[], archived: { id: string; name: string }[] = []): MessageOutcome {
  const rejected: Rejection[] = [
    ...plan.trashed.map((d) => ({ name: d.name, reason: "في محذوفاتك - لا يعود إلا بـ«↩️ استرجاع»" })),
    ...archived.map((d) => ({ name: d.name, reason: IN_ARCHIVE })),
    ...foreign.map((d) => ({ name: d.name, reason: "الجهاز عندك لمندوب آخر" })),
    ...edits.rejected.map((e) => ({ name: e.name, reason: `تعديل بيانات الجهاز (${e.fields.join("، ")}) مرفوض - بيانات الجهاز تعدّلها أنت فقط` })),
    ...customers.rejected,
  ];
  const notices = [
    ...plan.install.filter((d) => d.bare).map((d) => `📡 ثُبّت «${d.name}» بلا جلسة - يسجّل المندوب الدخول عليه ثم تصل جلسته`),
    ...customers.conflicts.map((c) => `✏️ ${c.name}: عدّلتَ «${c.field}» بعد تعديله فبقيت قيمتك`),
    ...gone.map((d) => `🗑️ حذف الجهاز «${d.name}» من تطبيقه - لم يُحذف عندك`),
  ];
  return {
    installed: plan.install.map((d) => d.name),
    lent: plan.lend.map((d) => d.name),
    kept: [...plan.keep.map((d) => d.name), ...plan.noSession.filter((d) => d.onOwner).map((d) => d.name)],
    edited: [...customers.creates.map((c) => c.name), ...customers.patches.map((p) => p.name)],
    rejected,
    notices,
    refused: plan.trashed.length + foreign.length + archived.length,
    lines: [],
  };
}

/**
 * One line per device in the message (his Dec 20 2026 ask: the count is always complete - arrived = installed + session + unchanged
 * + refused - and every refusal has its name and reason). A device that matched one of the operator's says by what and which.
 */
export function deviceLines(
  devices: Record<string, Rec>,
  matches: Record<string, DeviceMatch>,
  owners: StarlinkAccountSummary[],
  plan: RepDevicesPlan,
  foreign: { id: string; name: string }[],
): string[] {
  const installed = new Map(plan.install.map((d) => [d.id, d]));
  const lent = new Map(plan.lend.map((d) => [d.fileId, d]));
  const trashed = new Set(plan.trashed.map((d) => d.id));
  const foreignIds = new Set(foreign.map((d) => d.id));
  const noSessionOnOwner = new Set(plan.noSession.filter((d) => d.onOwner).map((d) => d.id));
  const out: string[] = [];
  for (const [id, device] of Object.entries(devices)) {
    const name = nameOf(device);
    const inst = installed.get(id);
    const match = matches[id];
    const owner = match?.ownerId ? owners.find((a) => a.id === match.ownerId) : undefined;
    const how = !owner ? "" : owner.id === id ? "نفس المعرّف" : sameDishAs({ ...(device as unknown as StarlinkAccountSummary), id }, [owner])?.field === "kit" ? "نفس الـKIT" : "نفس الإيميل";
    const ownerText = owner ? `«${owner.name || "جهاز"}»${owner.representativeId ? "" : " (ليس مربوطًا بمندوب)"}` : "";
    if (inst) out.push(inst.bare ? `📡 ${name}: ثُبّت عندك بلا جلسة` : `📡 ${name}: ثُبّت عندك مع جلسته`);
    else if (lent.has(id)) out.push(`🔑 ${name}: أخذ جهازك ${ownerText} جلسته (${how})`);
    else if (trashed.has(id)) out.push(`🗑️ ${name}: رُفض - في محذوفاتك`);
    else if (foreignIds.has(id)) out.push(`⛔ ${name}: رُفض - الجهاز عندك لمندوب آخر`);
    else if (match?.archived) out.push(`📦 ${name}: رُفض - ${IN_ARCHIVE}`);
    else if (noSessionOnOwner.has(id)) out.push(`= ${name}: عندك ${ownerText} (${how}) وخارج الجلسة وملفه بلا جلسة - بلا تغيير`);
    else out.push(`= ${name}: عندك ${ownerText} (${how}) وجلسته سليمة - بلا تغيير`);
  }
  return out;
}

export interface RepSyncLogEntry {
  id: string;
  repId: string;
  /** When the rep sent it / when this phone applied it. */
  sentAt: string;
  appliedAt: string;
  devices: number;
  installed: number;
  lent: number;
  kept: number;
  edited: number;
  rejected: Rejection[];
  notices: string[];
  /** Devices refused whole (absent in older entries: then every rejection counts). */
  refused?: number;
  /** One line per device that arrived. */
  lines?: string[];
  /** 🚫 The devices refused, by their id on his phone: his sheet says why they are there and not here. */
  no?: RefusedDevice[];
}

export function logEntryOf(id: string, repId: string, sentAt: string, appliedAt: string, devices: number, o: MessageOutcome): RepSyncLogEntry {
  return { id, repId, sentAt, appliedAt, devices, installed: o.installed.length, lent: o.lent.length, kept: o.kept.length, edited: o.edited.length, rejected: o.rejected, notices: o.notices, refused: o.refused, lines: o.lines.slice(0, 60), ...(o.no?.length ? { no: o.no.slice(0, 60) } : {}) };
}

/** A message that could not be used at all (wrong code, not a devices file, money inside…). */
export function refusedEntry(id: string, repId: string, appliedAt: string, reason: string): RepSyncLogEntry {
  return { id, repId, sentAt: appliedAt, appliedAt, devices: 0, installed: 0, lent: 0, kept: 0, edited: 0, rejected: [{ name: "ملف", reason }], notices: [] };
}

/** The last entries of EACH rep. (One limit for all of them pushed a quiet rep's entries out: his sheet said «لم يصلك منه شيء بعد» while his
 * devices had arrived - his Dec 24 2026 report.) */
export const LOG_MAX_PER_REP = 50;
export function appendLog(log: RepSyncLogEntry[], entry: RepSyncLogEntry): RepSyncLogEntry[] {
  const next = [...log.filter((e) => e.id !== entry.id), entry];
  let over = next.filter((e) => e.repId === entry.repId).length - LOG_MAX_PER_REP;
  return over <= 0 ? next : next.filter((e) => e.repId !== entry.repId || over-- <= 0);
}

/** Why each device on his phone was not taken (his last word on it: one taken later is not here). */
export function refusedDevices(log: RepSyncLogEntry[], repId: string): Map<string, RefusedDevice> {
  const out = new Map<string, RefusedDevice>();
  for (const e of log) if (e.repId === repId) for (const d of e.no ?? []) out.set(d.id, d);
  return out;
}

/** «آخر مزامنة: …» for the rep's card: since the last one, the sums of what arrived. */
export function summarizeLog(log: RepSyncLogEntry[], repId: string, now: Date = new Date()): { at: string; line: string; rejected: Rejection[] } | null {
  const mine = log.filter((e) => e.repId === repId);
  if (mine.length === 0) return null;
  const last = mine[mine.length - 1]!;
  const since = Date.parse(last.appliedAt) - 6 * 3_600_000;
  const recent = mine.filter((e) => Date.parse(e.appliedAt) >= since);
  const sum = (f: (e: RepSyncLogEntry) => number) => recent.reduce((n, e) => n + f(e), 0);
  const rejected = recent.flatMap((e) => e.rejected);
  // arrived = installed + took a session + unchanged + refused (a device edit / customer refusal is counted apart)
  const refused = sum((e) => e.refused ?? e.rejected.length);
  const other = Math.max(0, rejected.length - refused);
  const line = `وصل ${sum((e) => e.devices)} جهازًا = ثُبّت ${sum((e) => e.installed)} + أخذ جلسة ${sum((e) => e.lent)} + بلا تغيير ${sum((e) => e.kept)} + رُفض ${refused}${other ? ` · تعديلات مرفوضة ${other}` : ""} · زبائن ${sum((e) => e.edited)}`;
  void now;
  return { at: last.appliedAt, line, rejected };
}

// ---- matching a message against the operator's devices (pure, so tests need no storage) ----

export interface IncomingPlan {
  plan: RepDevicesPlan;
  edits: EditPlan;
  customers: CustomerPlan;
  foreign: { id: string; name: string }[];
  /** His device that the operator has in his archive (under him): not installed twice, and told. */
  archived: { id: string; name: string }[];
  matches: Record<string, DeviceMatch>;
}

/**
 * Everything one accepted message would do on the operator's phone. `ownerSignedIn` = his devices that are signed in here now
 * (their session is never replaced). A device he has for ANOTHER rep is neither installed nor lent a session nor given a customer.
 */
export function planIncoming(
  accepted: Extract<Accepted, { ok: true }>,
  ownerAccounts: StarlinkAccountSummary[],
  ownerSignedIn: Set<string>,
  base: RepSyncBase,
  repId: string,
  ownerClients: Record<string, OwnerClient> = {},
): IncomingPlan {
  const matches = matchOwners(accepted.devices, ownerAccounts);
  const foreign: { id: string; name: string }[] = [];
  const archived: { id: string; name: string }[] = [];
  const usable: Record<string, Rec> = {};
  for (const [id, device] of Object.entries(accepted.devices)) {
    const owner = matches[id]?.ownerId ? ownerAccounts.find((a) => a.id === matches[id]!.ownerId) : undefined;
    if (owner && owner.representativeId !== repId) {
      foreign.push({ id, name: nameOf(device) });
      continue;
    }
    if (matches[id]?.archived) {
      archived.push({ id, name: nameOf(device) });
      continue;
    }
    usable[id] = device;
  }
  // 📡 the sync keeps EVERY new device (his Dec 20 2026 rule) - without a session it is only marked «بلا جلسة»
  const plan = planRepDevices(usable, accepted.sessions, matches, ownerSignedIn, { installBare: true });
  const ownerById = Object.fromEntries(ownerAccounts.map((a) => [a.id, a as unknown as Rec]));
  const edits = planEdits(ownerById, matches, usable, base, repId);
  // where each device's customer would land: a new device keeps its id; a device the operator has (the rep's, not in the trash) is that one
  const targets: Record<string, string> = {};
  for (const d of plan.install) targets[d.id] = d.id;
  for (const id of Object.keys(usable)) {
    const m = matches[id];
    if (m?.ownerId && !m.trashed) targets[id] = m.ownerId;
  }
  const ownerDeviceClient = Object.fromEntries(ownerAccounts.map((a) => [a.id, a.clientId]));
  const customers = planCustomers(accepted, ownerClients, ownerDeviceClient, targets, edits.nextBase, repId);
  return { plan, edits: { ...edits, nextBase: customers.nextBase }, customers, foreign, archived, matches };
}

/** Kept for the guard test: the store key a devices message may ever touch. */
export const ONLY_STORE = ACCOUNTS_KEY;
export { sameDeviceAs };
