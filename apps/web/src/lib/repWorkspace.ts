/**
 * 📱 The rep's phone as a full STAR NET (rep workspace): the operator's copy (lib/repCopy.ts)
 * carries the rep's slice of the business stores - his devices, their operations, his customers,
 * the rates - and the rep's app writes them into the very same `starnet_` keys the app always
 * reads, so every page and card looks and works exactly like the operator's.
 *
 * What the rep records himself (a payment, a device, a customer…) is a change against the last
 * copy ("the base"). It stays ⏳ pending - shown on its card - and is never lost: when a newer
 * copy arrives, the rep's changes are re-applied on top of it (a rebase). Values the operator
 * alone controls (rates, message templates…) are simply replaced.
 *
 * Pure functions + a small impure layer over localStorage at the bottom.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";

/** How a store's records are laid out, so they can be compared one record at a time. */
export type Shape =
  /** [{ id }] */
  | "list"
  /** { id: record } */
  | "map"
  /** { group: [{ id }] } - e.g. ledger entries per device */
  | "groups"
  /** owned by the operator: replaced whole, never edited by the rep */
  | "value";

export const ACCOUNTS_KEY = "starnet_demo_accounts_v1";
export const LEDGER_KEY = "starnet_customer_ledger_v1";
export const ALLOCATIONS_KEY = "starnet_payment_allocations_v1";
export const CLIENTS_KEY = "starnet_clients_v1";
export const ADJUSTMENTS_KEY = "starnet_party_adjustments_v1";
export const NOTES_KEY = "starnet_client_notes_v1";
export const PROMISES_KEY = "starnet_payment_promises_v1";
export const PREVIOUS_DEBTS_KEY = "starnet_previous_debts_v1";
const CURRENCIES_KEY = "starnet_currencies_v1";
const TEMPLATES_KEY = "starnet_message_templates_v1";
const PROFILE_KEY = "starnet_business_profile_v1";
const REPS_KEY = "starnet_representatives_v1";
const INVOICES_KEY = "starnet_store_invoices_v1";
const SETTLEMENTS_KEY = "starnet_rep_settlements_v1";
export const REP_BOOK_KEY = "starnet_rep_book_v1";
/** 🚨 The persistent alerts on devices (lib/deviceAlerts.ts): {accountId: [alert]} - a copy carries those of the rep's own devices, read-only. */
export const DEVICE_ALERTS_STORE_KEY = "starnet_device_alerts_v1";
/** His share's operations on devices no longer his (moved, deleted): only the entries carrying
 * his share, with the device's name - so «تقاريري» matches the operator's statement of him. */
export const PAST_LEDGER_KEY = "starnet_rep_past_ledger_v1";

export const REP_STORES: { key: string; shape: Shape }[] = [
  { key: ACCOUNTS_KEY, shape: "list" },
  { key: LEDGER_KEY, shape: "groups" },
  { key: ALLOCATIONS_KEY, shape: "groups" },
  { key: CLIENTS_KEY, shape: "map" },
  { key: ADJUSTMENTS_KEY, shape: "list" },
  { key: NOTES_KEY, shape: "groups" },
  { key: PROMISES_KEY, shape: "list" },
  { key: PREVIOUS_DEBTS_KEY, shape: "list" },
  { key: CURRENCIES_KEY, shape: "value" },
  { key: TEMPLATES_KEY, shape: "value" },
  { key: PROFILE_KEY, shape: "value" },
  { key: REPS_KEY, shape: "value" },
  { key: INVOICES_KEY, shape: "value" },
  // 📊 «تقاريري»: his settlements with the operator and his customers' book - the operator's.
  { key: SETTLEMENTS_KEY, shape: "value" },
  { key: REP_BOOK_KEY, shape: "value" },
  { key: PAST_LEDGER_KEY, shape: "value" },
  { key: DEVICE_ALERTS_STORE_KEY, shape: "groups" },
];

/**
 * 👥 The rep's customers are his alone (his Oct 2026 rule: «النسخة فيها الأجهزة فقط… تتوقف نسختي
 * ونسخته من الزبائن»): no copy carries the operator's customers, and the rep's own customers (and
 * their notes, balance adjustments, payment promises) never travel back. These stores on the rep's
 * phone are his - a copy never touches them.
 */
export const CUSTOMER_STORES = new Set([CLIENTS_KEY, ADJUSTMENTS_KEY, NOTES_KEY, PROMISES_KEY]);

/** Device fields that belong to the rep's phone: his customer on the device. Never compared, never
 * sent, never replaced by a copy. */
const LOCAL_FIELDS = ["clientId"];

export type StoreValues = Record<string, unknown>;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const asList = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
const asMap = (v: unknown): Record<string, unknown> => (isRec(v) ? v : {});

/**
 * 💼 Each one keeps his own debts (his Oct 13 2026 rule: «ديون زبائنه لا تتغير عنده ولا عندي، كل له عنده
 * ديونه»). A copy carries his devices and the shared settings only - never an operation, a debt, a D,
 * a store sale, a settlement or his book: what is on the rep's phone stays as he recorded it.
 */
export const COPY_STORES = new Set([ACCOUNTS_KEY, CURRENCIES_KEY, TEMPLATES_KEY, PROFILE_KEY, REPS_KEY, DEVICE_ALERTS_STORE_KEY]);

/**
 * 📤 What a rep's «تسجيلاتي» may change on the operator's phone (same rule, his choices «الاسم +
 * الأجهزة الجديدة» and «اسم زبونه على الجهاز للعلم»): a device he added, and on his other devices
 * only their name and his customer's name (`repClientName`). Renewals, D, payments, debts, prices and
 * currencies never travel. `reference` = the devices the rep's version is compared with (the
 * operator's, or the rep's last copy).
 */
export const REP_SENT_FIELDS = ["name", "repClientName"];

export const MONEY_DEVICE_FIELDS = ["renewalPlan", "travelRegistrationPrice"];

export function limitDeviceChanges(changes: StoreChanges, reference: unknown): StoreChanges {
  const ref = flatten(reference, "list");
  const out: StoreChanges = { set: new Map(), removed: new Set() };
  for (const [id, mine] of changes.set) {
    const theirs = ref.get(id);
    if (!theirs) {
      const device: Rec = { ...mine };
      for (const f of MONEY_DEVICE_FIELDS) delete device[f];
      out.set.set(id, device);
      continue;
    }
    const next: Rec = { ...theirs };
    for (const f of REP_SENT_FIELDS) {
      if (mine[f] === undefined || mine[f] === "") delete next[f];
      else next[f] = mine[f];
    }
    if (!same(next, theirs)) out.set.set(id, next);
  }
  return out;
}

/** His devices with his own customer's name on each (from his phone's customers). */
export function withRepClientNames(accounts: unknown, clients: unknown): Rec[] {
  const byId = asMap(clients);
  return asList(accounts).map((a) => {
    const client = typeof a.clientId === "string" ? byId[a.clientId] : undefined;
    const name = isRec(client) && typeof client.name === "string" ? client.name.trim() : "";
    const out: Rec = { ...a };
    if (name) out.repClientName = name;
    else delete out.repClientName;
    return out;
  });
}

// ---- operator side: the rep's slice ----

/** Only what belongs to the rep: his devices (without the operator's customer on them) and the
 * operator's shared settings (rates, templates, business name, the rep himself). No customers (see
 * CUSTOMER_STORES) and no operations or debts (see COPY_STORES). */
export function repStoreSlice(stores: StoreValues, repId: string): StoreValues {
  const accounts = asList(stores[ACCOUNTS_KEY])
    .filter((a) => a.representativeId === repId && !a.deletedAt && !a.archivedAt)
    .map((a) => {
      const device: Rec = { ...a };
      for (const f of LOCAL_FIELDS) delete device[f];
      return device;
    }) as unknown as StarlinkAccountSummary[];
  const reps = asMap(stores[REPS_KEY]);
  // 🚨 only the alerts of HIS devices (never another device's), read-only on his phone
  const alerts = asMap(stores[DEVICE_ALERTS_STORE_KEY]);
  const myAlerts = Object.fromEntries(accounts.filter((a) => asList(alerts[a.id]).length > 0).map((a) => [a.id, alerts[a.id]]));
  return {
    [DEVICE_ALERTS_STORE_KEY]: myAlerts,
    [ACCOUNTS_KEY]: accounts,
    [CURRENCIES_KEY]: stores[CURRENCIES_KEY] ?? {},
    [TEMPLATES_KEY]: stores[TEMPLATES_KEY] ?? null,
    [PROFILE_KEY]: stores[PROFILE_KEY] ?? null,
    [REPS_KEY]: reps[repId] ? { [repId]: reps[repId] } : {},
  };
}

export interface PastLedger {
  ledger: Record<string, Rec[]>;
  names: Record<string, string>;
}

/** A short fingerprint of a record (or "removed") - an operator's decision on a rep's change holds
 * only for that exact version (lib/repChanges.ts). */
export function recordHash(record: unknown): string {
  if (record === undefined) return "removed";
  const text = JSON.stringify(record);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${(h >>> 0).toString(36)}.${text.length}`;
}

// ---- record-level compare / rebase ----

/** Fields the device's own Starlink sync writes - never a "change" the rep made: the newest read
 * (by lastSuccessfulScanAt) wins on a rebase instead. */
const SYNC_FIELDS = [
  "accountNumber", "balanceDue", "currency", "dataUsageGb", "dishAlerts", "dishStatus", "dotTrace", "isRestricted",
  "lastSuccessfulScanAt", "lastUpdated", "limitedAccess", "movingRestricted", "noSubscription", "oceanMode",
  "pendingCancellationDate", "pendingStandbyDate", "planName", "priorityDataExhausted", "rechargeDate", "serialNumber", "serviceCountry",
  "serviceStatus", "starlinkAccountEmail", "starlinkAccountHolderName", "starlinkId", "subscriptionId", "subscriptions",
  "wifiStatus", "alertReason", "renewalDayMismatch", "travelRegistrationRequired", "travelRegistrationDue", "outsideHome", "travelRegistrationVerifiedAt", "travelRegistrationVerifiedDue",
];

/** A device as the rep himself edits it (the sync's, this phone's own and the money fields left out). */
export function deviceIdentity(record: Rec): Rec {
  const copy = withoutSync(record);
  for (const f of MONEY_DEVICE_FIELDS) delete copy[f];
  return copy;
}

/** 🔁 One version of a rep's device for ✅ / ❌ - the same on both phones, unchanged by its Starlink syncs (his Nov 2 2026
 * report: rejected devices kept coming back after every sync on the rep's phone). */
export function repDeviceVersion(record: Rec): string {
  return recordHash(deviceIdentity(record));
}

function withoutSync(record: Rec): Rec {
  const copy: Rec = { ...record };
  for (const f of SYNC_FIELDS) delete copy[f];
  for (const f of LOCAL_FIELDS) delete copy[f];
  return copy;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** "path" -> record, so two versions of a store can be compared record by record. */
export function flatten(value: unknown, shape: Shape): Map<string, Rec> {
  const out = new Map<string, Rec>();
  if (shape === "list") {
    for (const r of asList(value)) out.set(String(r.id), r);
  } else if (shape === "map") {
    for (const [k, r] of Object.entries(asMap(value))) {
      if (isRec(r)) out.set(k, r);
    }
  } else if (shape === "groups") {
    for (const [group, list] of Object.entries(asMap(value))) {
      for (const r of asList(list)) out.set(`${group}/${String(r.id)}`, r);
    }
  }
  return out;
}

function unflatten(records: Map<string, Rec>, shape: Shape, keepGroups: string[] = []): unknown {
  if (shape === "list") return Array.from(records.values());
  if (shape === "map") return Object.fromEntries(records);
  const groups: Record<string, Rec[]> = Object.fromEntries(keepGroups.map((g) => [g, []]));
  for (const [path, r] of records) {
    const group = path.slice(0, path.lastIndexOf("/"));
    (groups[group] ??= []).push(r);
  }
  return groups;
}

export interface StoreChanges {
  /** path -> the rep's version (added or edited). */
  set: Map<string, Rec>;
  /** paths the rep deleted. */
  removed: Set<string>;
}

/** What the rep changed in one store since `base`. Device sync fields are not changes. */
export function diffStore(current: unknown, base: unknown, shape: Shape, ignoreSync = false): StoreChanges {
  const now = flatten(current, shape);
  const before = flatten(base, shape);
  const changes: StoreChanges = { set: new Map(), removed: new Set() };
  const strip = (r: Rec) => (ignoreSync ? withoutSync(r) : r);
  for (const [path, r] of now) {
    const old = before.get(path);
    if (!old || !same(strip(old), strip(r))) changes.set.set(path, r);
  }
  for (const path of before.keys()) if (!now.has(path)) changes.removed.add(path);
  return changes;
}

/**
 * A device both sides changed since the last copy, merged field by field: the operator's news
 * (renewal date, name, plan…) is taken, and every field the rep changed stays his until the
 * operator approves or rejects it (his Oct 2026 choice «عنده تبقى ولا تُمسح»). His customer on the
 * device is his phone's alone (LOCAL_FIELDS, keepLocalFields). Starlink-read fields are left to
 * keepFreshestReads.
 */
export function mergeDevice(mine: Rec, before: Rec, theirs: Rec): Rec {
  const merged: Rec = { ...theirs };
  for (const k of new Set([...Object.keys(mine), ...Object.keys(before)])) {
    if (SYNC_FIELDS.includes(k) || LOCAL_FIELDS.includes(k) || same(mine[k], before[k])) continue;
    if (k in mine) merged[k] = mine[k];
    else delete merged[k];
  }
  return merged;
}

/** The rep's own customer on each device stays exactly as on his phone; a device new from the copy
 * has none. */
function keepLocalFields(merged: unknown, current: unknown): unknown {
  const mine = flatten(current, "list");
  return asList(merged).map((r) => {
    const local = mine.get(String(r.id));
    const out: Rec = { ...r };
    for (const f of LOCAL_FIELDS) {
      if (local && local[f] !== undefined) out[f] = local[f];
      else delete out[f];
    }
    return out;
  });
}

/** The rep's changes re-applied on top of a newer base. For devices, the freshest Starlink read
 * (sync fields) is kept, whichever side it came from. */
export function rebaseStore(changes: StoreChanges, nextBase: unknown, shape: Shape, ignoreSync = false): unknown {
  const records = flatten(nextBase, shape);
  for (const path of changes.removed) records.delete(path);
  for (const [path, mine] of changes.set) {
    const theirs = records.get(path);
    if (ignoreSync && theirs && String(theirs.lastSuccessfulScanAt ?? "") > String(mine.lastSuccessfulScanAt ?? "")) {
      const merged: Rec = { ...mine };
      for (const f of SYNC_FIELDS) {
        if (f in theirs) merged[f] = theirs[f];
        else delete merged[f];
      }
      records.set(path, merged);
    } else {
      records.set(path, mine);
    }
  }
  const groups = shape === "groups" ? Object.keys(asMap(nextBase)) : [];
  return unflatten(records, shape, groups);
}

/** A device this phone read from Starlink more recently than the copy keeps its own read. */
function keepFreshestReads(merged: unknown, current: unknown): unknown {
  const mine = flatten(current, "list");
  return asList(merged).map((r) => {
    const local = mine.get(String(r.id));
    if (!local || String(local.lastSuccessfulScanAt ?? "") <= String(r.lastSuccessfulScanAt ?? "")) return r;
    const fresh: Rec = { ...r };
    for (const f of SYNC_FIELDS) {
      if (f in local) fresh[f] = local[f];
      else delete fresh[f];
    }
    return fresh;
  });
}

/** Every store after a new copy: the operator's newer data with the rep's pending changes kept. */
export function rebaseWorkspace(
  current: StoreValues,
  oldBase: StoreValues | null,
  nextBase: StoreValues,
  /** store|path -> the version the operator rejected: dropped here unless changed again since. */
  rejected: Record<string, string> = {},
  /** The rep edited his own business profile (name, numbers, payment methods): it stays. */
  keepOwnProfile = false,
  /** 🚫 Fields of the operator's devices his phone never keeps a version of its own of (the second version of the link: «بيانات الجهاز
   * يعدّلها المسؤول فقط» - an edit left on his phone would show two phones two names for one device). */
  ownerFields: readonly string[] = [],
): StoreValues {
  const result: StoreValues = {};
  for (const { key, shape } of REP_STORES) {
    // 💼 Only what a copy carries (COPY_STORES); an older operator app may still send operations.
    if (!(key in nextBase) || !COPY_STORES.has(key)) continue;
    if (key === PROFILE_KEY && keepOwnProfile && current[PROFILE_KEY] != null) {
      result[key] = current[PROFILE_KEY];
      continue;
    }
    if (CUSTOMER_STORES.has(key)) continue;
    if (shape === "value" || !oldBase) {
      result[key] = key === ACCOUNTS_KEY ? keepLocalFields(nextBase[key], current[key]) : nextBase[key];
      // 🔗 The first list over the link: what this rep's phone had recorded before it came is his own, and goes to the operator (the samples a
      // new app shows are nobody's). A copy file replaces them, as it always did.
      if (key === ACCOUNTS_KEY && ownerFields.length > 0) {
        const given = new Set(asList(result[key]).map((a) => a.id));
        const his = asList(current[key]).filter((a) => !given.has(a.id) && !a.deletedAt && !String(a.id).startsWith("demo-"));
        if (his.length > 0) result[key] = [...asList(result[key]), ...his];
      }
      continue;
    }
    const ignoreSync = key === ACCOUNTS_KEY;
    const changes = diffStore(current[key], oldBase[key], shape, ignoreSync);
    // A record the operator now has differently from the old copy was taken in by him (or changed
    // after): his version wins and it's no longer pending - e.g. a payment he recorded from the
    // rep's «تسجيلاتي» (with heldByRepId added).
    const theirsBefore = flatten(oldBase[key], shape);
    const theirsNow = flatten(nextBase[key], shape);
    const strip = (r: Rec | undefined) => (r && ignoreSync ? withoutSync(r) : r);
    for (const path of [...changes.set.keys()]) {
      const now = theirsNow.get(path);
      const before = theirsBefore.get(path);
      if (!now || same(strip(now), strip(before))) continue;
      // A device both sides changed: merged field by field, the rep's customer link kept.
      if (key === ACCOUNTS_KEY && before) {
        const merged = mergeDevice(changes.set.get(path)!, before, now);
        if (same(strip(merged), strip(now))) changes.set.delete(path);
        else changes.set.set(path, merged);
      } else {
        changes.set.delete(path);
      }
    }
    // A payment of his own customer the operator approved lives in his book now (same id).
    if (key === LEDGER_KEY) {
      const booked = new Set(asList(nextBase[REP_BOOK_KEY]).map((e) => String(e.id)));
      for (const path of [...changes.set.keys()]) if (booked.has(path.slice(path.lastIndexOf("/") + 1))) changes.set.delete(path);
    }
    // ❌ What the operator rejected leaves the rep's phone (the exact version he sent).
    for (const [path, mine] of [...changes.set]) {
      const r = rejected[`${key}|${path}`];
      if (r && (r === recordHash(mine) || (key === ACCOUNTS_KEY && r === repDeviceVersion(mine)))) changes.set.delete(path);
    }
    for (const path of [...changes.removed]) if (rejected[`${key}|${path}`] === "removed") changes.removed.delete(path);
    if (key === ACCOUNTS_KEY) {
      // A device the operator took away (moved to another rep) leaves - even if the rep edited it;
      // a device the rep created himself stays.
      const keep = flatten(nextBase[key], shape);
      const before = flatten(oldBase[key], shape);
      for (const path of [...changes.set.keys()]) if (!keep.has(path) && before.has(path)) changes.set.delete(path);
      // 🚫 He can't delete the operator's devices: a removed or trashed one comes back.
      for (const path of [...changes.removed]) if (keep.has(path)) changes.removed.delete(path);
      for (const [path, mine] of [...changes.set]) {
        const theirs = keep.get(path);
        if (theirs && mine.deletedAt && !theirs.deletedAt) {
          const { deletedAt: _gone, ...rest } = mine;
          changes.set.set(path, rest);
        }
      }
      if (ownerFields.length > 0) {
        for (const [path, mine] of [...changes.set]) {
          const theirs = keep.get(path);
          if (!theirs) continue;
          const next: Rec = { ...mine };
          for (const f of ownerFields) {
            if (f in theirs) next[f] = theirs[f];
            else delete next[f];
          }
          changes.set.set(path, next);
        }
      }
    }
    result[key] = rebaseStore(changes, nextBase[key], shape, ignoreSync);
    if (key === ACCOUNTS_KEY) result[key] = keepLocalFields(keepFreshestReads(result[key], current[key]), current[key]);
  }
  return result;
}

/** ⏳ What the rep recorded that the operator hasn't confirmed yet. */
export interface RepPending {
  /** Devices added/edited by the rep, or with an operation he recorded. */
  accountIds: Set<string>;
  clientIds: Set<string>;
  /** Ledger entries he added/edited (accountId/entryId). */
  entryPaths: Set<string>;
  count: number;
}

export function repPending(current: StoreValues, base: StoreValues | null): RepPending {
  const pending: RepPending = { accountIds: new Set(), clientIds: new Set(), entryPaths: new Set(), count: 0 };
  if (!base) return pending;
  // 💼 Only what he sends is waiting (a new device, a name, his customer's name): his operations and
  // his customers' debts are his own, never sent, never pending (COPY_STORES, limitDeviceChanges).
  const accounts = limitDeviceChanges(diffStore(withRepClientNames(current[ACCOUNTS_KEY], current[CLIENTS_KEY]), base[ACCOUNTS_KEY], "list", true), base[ACCOUNTS_KEY]);
  for (const id of accounts.set.keys()) pending.accountIds.add(id);
  pending.count = accounts.set.size;
  return pending;
}

// ---- the rep's phone: localStorage ----

/** The last copy as it arrived - internal, never backed up (not a `starnet_` key). */
export const REP_BASE_KEY = "starnet.repBase";
const BASE_KEY = REP_BASE_KEY;

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

export function readStores(): StoreValues {
  const values: StoreValues = {};
  for (const { key } of REP_STORES) {
    const v = readJson(key);
    if (v !== undefined) values[key] = v;
  }
  return values;
}

export function loadRepBase(): StoreValues | null {
  const base = readJson(BASE_KEY);
  return isRec(base) ? base : null;
}

/** True once a copy with stores has been applied: the full app runs on the rep's data. */
export function hasRepWorkspace(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(BASE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Applies a new copy's stores, keeping the rep's pending changes. False when storage is full. */
export function applyRepWorkspace(nextBase: StoreValues, rejected: Record<string, string> = {}, ownerFields: readonly string[] = []): boolean {
  const merged = rebaseWorkspace(readStores(), loadRepBase(), nextBase, rejected, hasOwnRepProfile(), ownerFields);
  try {
    for (const [key, value] of Object.entries(merged)) {
      if (value === null || value === undefined) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, JSON.stringify(value));
    }
    window.localStorage.setItem(BASE_KEY, JSON.stringify(nextBase));
    return true;
  } catch {
    return false;
  }
}

const OWN_PROFILE_KEY = "starnet.repOwnProfile";

/** The rep saved his own «بيانات النشاط»: a new copy from the operator no longer replaces it. */
export function hasOwnRepProfile(): boolean {
  try {
    return window.localStorage.getItem(OWN_PROFILE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setOwnRepProfile(own: boolean): void {
  try {
    if (own) window.localStorage.setItem(OWN_PROFILE_KEY, "1");
    else window.localStorage.removeItem(OWN_PROFILE_KEY);
  } catch {
    // storage unavailable - the operator's profile simply applies
  }
}

/** Leaving rep mode clears the workspace (the operator's data must not stay on the phone). */
export function clearRepWorkspace(): void {
  try {
    for (const { key } of REP_STORES) window.localStorage.removeItem(key);
    window.localStorage.removeItem(BASE_KEY);
    window.localStorage.removeItem(OWN_PROFILE_KEY);
  } catch {
    // nothing stored
  }
}

export function currentRepPending(): RepPending {
  return repPending(readStores(), loadRepBase());
}

/** 📊 «تقاريري»: his share's operations on devices no longer his (null when none). */
export function loadPastLedger(): PastLedger | null {
  const value = readJson(PAST_LEDGER_KEY);
  return isRec(value) && isRec(value.ledger) && isRec(value.names) ? (value as unknown as PastLedger) : null;
}

/**
 * ☁️ A change that arrived from the operator over the live link (lib/liveSync.ts) is his already:
 * written into the phone's stores AND into the base copy, so it never shows as one of the rep's
 * own pending «تسجيلاتي» items. `update` gets and returns { [CLIENTS_KEY], [ACCOUNTS_KEY] }.
 */
export function applyOperatorLiveChange(update: (stores: StoreValues) => StoreValues): boolean {
  const keys = [CLIENTS_KEY, ACCOUNTS_KEY];
  const pick = (from: StoreValues | null): StoreValues => Object.fromEntries(keys.map((k) => [k, from?.[k]]));
  try {
    const current = update(pick(readStores()));
    for (const k of keys) if (current[k] !== undefined) window.localStorage.setItem(k, JSON.stringify(current[k]));
    const base = loadRepBase();
    if (base) {
      const nextBase = { ...base, ...update(pick(base)) };
      window.localStorage.setItem(BASE_KEY, JSON.stringify(nextBase));
    }
    return true;
  } catch {
    return false;
  }
}
