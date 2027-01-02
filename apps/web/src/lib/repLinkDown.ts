/**
 * 📥 What the operator gives a rep's phone over the reps' link, second version - in place of the bot's copy file. Records, each replaced
 * when it changes:
 *   `set:main`  his name, his percent, his permissions, the message templates, the business card, the call relay, what was refused;
 *   `set:rates` the currencies (the rates only - never who changed one);
 *   `set:known` fingerprints of the operator's other devices (his «add» form warns on a duplicate; an e-mail can't be read back from them);
 *   `dev:<id>`  one of HIS devices with its 🚨 alerts;
 *   `idx`       the list of his devices - what is not in it any more leaves his phone;
 *   `ses:<id>`  the Starlink sign-in of a device that is signed out on his phone;
 *   `inb`       his read-only accounts snapshot (repDownlink.ts).
 *
 * 🔒 NEVER in any of them: what a device really costs, a card's number, the store's invoice, the operator's customer, another rep's device,
 * who changed a rate. The tables below name EVERY field of a device, of the rep's own record and of a currency: a field added to the app
 * later does not compile until someone decides here whether a rep may have it.
 *
 * Both phones compute the same fingerprint for the same data, so any phone of the team can continue what another started.
 *
 * Pure (tested). The network part: repLinkTeam.ts (the operator) and repLinkPhone.ts (the rep).
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import type { Currency } from "./currencyStore";
import { canonical, recordInGroup, type Stamps } from "./deviceSync";
import { knownDevicesOf, sameDishAs, shortPrint, type KnownDevices } from "./duplicates";
import { mergeDevices } from "./deviceMerge";
import { leakProblems, type RepInbox } from "./repDownlink";
import { permissionsOf } from "./repPermissions";
import type { Representative } from "./repStore";
import { devName, idOf } from "./repLinkUp";
import { ACCOUNTS_KEY, ALLOCATIONS_KEY, CLIENTS_KEY, DEVICE_ALERTS_STORE_KEY, LEDGER_KEY, PREVIOUS_DEBTS_KEY, REP_BOOK_KEY, type StoreValues } from "./repWorkspace";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const asList = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
const asMap = (v: unknown): Rec => (isRec(v) ? v : {});

const CURRENCIES_KEY = "starnet_currencies_v1";
const TEMPLATES_KEY = "starnet_message_templates_v1";
const PROFILE_KEY = "starnet_business_profile_v1";
const REPS_KEY = "starnet_representatives_v1";

/** The stores a rep's records are made from: only a change in one of these can change a record (his snapshot apart). */
export const DOWN_SOURCES = [ACCOUNTS_KEY, DEVICE_ALERTS_STORE_KEY, CURRENCIES_KEY, TEMPLATES_KEY, PROFILE_KEY, REPS_KEY, "starnet_rep_inbox_v1"] as const;

export type DownKind = "idx" | "dev" | "ses" | "set" | "inb";

export const INDEX_NAME = "idx";
export const MAIN_NAME = "set:main";
export const RATES_NAME = "set:rates";
export const KNOWN_NAME = "set:known";
export const INBOX_NAME = "inb";

// ---------------------------------------------------------------- 🔒 what may leave, field by field

/** true = goes to the rep. Every field of a device is named. */
const DEVICE_FIELDS: Record<keyof StarlinkAccountSummary, boolean> = {
  id: true,
  customerId: true,
  name: true,
  deviceName: true,
  kitNumber: true,
  serialNumber: true,
  standbyDate: true,
  rechargeDate: true,
  balanceDue: true,
  currency: true,
  dishStatus: true,
  wifiStatus: true,
  alertReason: true,
  lastUpdated: true,
  lastSuccessfulScanAt: true,
  planName: true,
  accountNumber: true,
  starlinkId: true,
  serviceStatus: true,
  pendingCancellationDate: true,
  pendingStandbyDate: true,
  phone: true,
  starlinkAccountEmail: true,
  starlinkAccountHolderName: true,
  expectedEmail: true,
  expectedEmailPassword: true,
  extraEmails: true,
  wifiPassword: true,
  starlinkPassword: true,
  subscriptionId: true,
  subscriptions: true,
  dataUsageGb: true,
  isRestricted: true,
  travelRegistrationRequired: true,
  travelRegistrationDue: true,
  outsideHome: true,
  travelRegistrationDoneFor: true,
  travelRegistrationDoneAt: true,
  travelRegistrationVerifiedAt: true,
  travelRegistrationVerifiedDue: true,
  movingRestricted: true,
  serviceCountry: true,
  oceanMode: true,
  dishAlerts: true,
  priorityDataExhausted: true,
  noSubscription: true,
  limitedAccess: true,
  representativeId: true,
  addedByRepId: true,
  addedByRepAt: true,
  by: true,
  notDuplicateOf: true,
  repClientName: false, // the name of a rep's own customer: he has it on his phone - and a device moved to another rep would carry it there
  addedAt: true,
  deviceFault: true,
  faultDismissed: true,
  underRepair: true,
  lockedRenewalDay: true,
  renewalDayMismatch: true,
  renewalDayIgnored: true,
  creation: true,
  deviceModel: true,
  pendingActivation: true,
  activatedAt: true,
  fromWhatsApp: true,
  fromPortal: true,
  archivedAt: true,
  deletedAt: true,
  // 🔒 the operator's alone
  clientId: false, // his customer
  renewalPlan: false, // what the device costs him
  travelRegistrationPrice: false, // money
  paymentCardLast4: false, // his card
  storeInvoiceId: false, // his store
  storeSaleUnitId: false,
  storeReturnId: false,
  dotTrace: false, // a diagnostic of his phones
};

const REP_FIELDS: Record<keyof Representative, boolean> = {
  id: true,
  name: true,
  phone: true,
  commissionPercent: true,
  sharesLosses: true,
  color: true,
  resetFrom: true,
  resetHistory: true,
  defaultCurrency: true,
  travelPercent: true,
  permissions: true,
  createdAt: true,
  updatedAt: true,
  usdRates: true, // his own rate - without the operator's real one beside it (`base`, below)
  // 🔒 how the operator arranges things on his own side
  customersHidden: false,
  customersStay: false,
  autoStatement: false,
  autoStatementSince: false,
};

const CURRENCY_FIELDS: Record<keyof Currency, boolean> = {
  code: true,
  name: true,
  symbol: true,
  rateFromUsd: true,
  updatedAt: true,
  enabled: true,
  pinnedAt: true,
  unpinnedAt: true,
  changes: false, // 🔒 who changed the rate
};

function only(record: Rec, fields: Record<string, boolean>): Rec {
  const out: Rec = {};
  for (const [k, v] of Object.entries(record)) if (fields[k] === true && v !== undefined) out[k] = v;
  return out;
}

export function safeDevice(device: StarlinkAccountSummary | Rec): Rec {
  const out = only(device as Rec, DEVICE_FIELDS);
  // «أضافه …» only about himself: a device that came from another rep does not say so
  if (out.addedByRepId !== undefined && out.addedByRepId !== out.representativeId) for (const f of ["addedByRepId", "addedByRepAt", "by"]) delete out[f];
  return out;
}

export function safeRep(rep: Representative | Rec): Rec {
  const out = only(rep as Rec, REP_FIELDS);
  if (isRec(out.usdRates)) {
    const { base: _real, ...his } = out.usdRates;
    void _real;
    out.usdRates = his;
  }
  return out;
}

export const safeCurrencies = (store: unknown): Rec => Object.fromEntries(Object.entries(asMap(store)).filter(([, c]) => isRec(c)).map(([code, c]) => [code, only(c as Rec, CURRENCY_FIELDS)]));

/** The records' own check before anything is sealed: a forbidden field anywhere = the record does not go. Empty = clean. */
const FORBIDDEN_KEYS = [
  ...Object.entries(DEVICE_FIELDS).filter(([, ok]) => !ok).map(([k]) => k),
  "changes", "starlinkCost", "representativeRates", "representativePriceUsd", "saleRate", "paymentRate", "profit", "tax", "costAmount", "cardNumber", "cvv",
];
export function downLeaks(name: string, value: unknown): string[] {
  if (name === INBOX_NAME) return leakProblems(value as RepInbox);
  // his snapshot names his OWN customers by id; a device record never does
  const found: string[] = [];
  const walk = (v: unknown, depth: number): void => {
    if (depth > 12) return;
    if (Array.isArray(v)) for (const x of v) walk(x, depth + 1);
    else if (isRec(v))
      for (const [k, x] of Object.entries(v)) {
        if (FORBIDDEN_KEYS.includes(k)) found.push(k);
        walk(x, depth + 1);
      }
  };
  walk(value, 0);
  return found;
}

// ---------------------------------------------------------------- the operator's phone: what each rep should have

export interface DownDevice {
  a: Rec;
  /** His 🚨 alerts on it (read-only on his phone). */
  al?: Rec[];
}

export interface DownMain {
  repName: string;
  commissionPercent: number;
  rep: Rec;
  templates: unknown;
  profile: unknown;
  permissions: string[];
  callTurn?: string;
  /** His recordings the operator refused: `store|path` → version (his phone drops them). */
  rejected: Record<string, string>;
}

/** One record a rep should have: `text` = what its fingerprint is made of (the same text = nothing to send). */
export interface WantedDown {
  kind: DownKind;
  text: string;
  value: unknown;
}

/** The part of a device that makes a new version: the day of its last Starlink read (not the minute), and not the counters that move at
 * every read - or the whole list would be sent again after every sync. */
export function deviceText(device: Rec, alerts: Rec[]): string {
  const { lastUpdated: _u, dataUsageGb: _g, ...rest } = device;
  void _u;
  void _g;
  return canonical({ ...rest, lastSuccessfulScanAt: String(rest.lastSuccessfulScanAt ?? "").slice(0, 10), al: alerts });
}

export const devicesOfRep = (stores: StoreValues, repId: string): Rec[] => asList(stores[ACCOUNTS_KEY]).filter((a) => a.representativeId === repId && !a.deletedAt && !a.archivedAt && typeof a.id === "string" && a.id !== "");

/** His device records and the list of them. */
export function wantedDeviceRecords(stores: StoreValues, repId: string): Record<string, WantedDown> {
  const alerts = asMap(stores[DEVICE_ALERTS_STORE_KEY]);
  const out: Record<string, WantedDown> = {};
  const ids: string[] = [];
  for (const raw of devicesOfRep(stores, repId)) {
    const id = String(raw.id);
    const a = safeDevice(raw);
    const al = asList(alerts[id]);
    ids.push(id);
    out[devName(id)] = { kind: "dev", text: deviceText(a, al), value: { a, ...(al.length ? { al } : {}) } satisfies DownDevice };
  }
  ids.sort();
  out[INDEX_NAME] = { kind: "idx", text: ids.join("\n"), value: { ids } };
  return out;
}

export interface MainInput {
  rep: Representative;
  stores: StoreValues;
  callTurn?: string;
  rejected: Record<string, string>;
}

export function wantedSettings({ rep, stores, callTurn, rejected }: MainInput): Record<string, WantedDown> {
  const main: DownMain = {
    repName: rep.name,
    commissionPercent: rep.commissionPercent,
    rep: safeRep(rep),
    templates: stores[TEMPLATES_KEY] ?? null,
    profile: stores[PROFILE_KEY] ?? null,
    permissions: [...permissionsOf(rep)].sort(),
    ...(callTurn ? { callTurn } : {}),
    rejected: Object.fromEntries(Object.entries(rejected).filter(([k]) => k.startsWith(`${ACCOUNTS_KEY}|`))),
  };
  const rates = safeCurrencies(stores[CURRENCIES_KEY]);
  return { [MAIN_NAME]: { kind: "set", text: canonical(main), value: main }, [RATES_NAME]: { kind: "set", text: canonical(rates), value: rates } };
}

export function wantedKnown(stores: StoreValues, repId: string): WantedDown {
  const mine = new Set(devicesOfRep(stores, repId).map((a) => String(a.id)));
  const known = knownDevicesOf(asList(stores[ACCOUNTS_KEY]) as unknown as StarlinkAccountSummary[], mine);
  const sorted: KnownDevices = { emails: [...known.emails].sort(), kits: [...new Set(known.kits.map(shortPrint))].sort() };
  return { kind: "set", text: canonical(sorted), value: sorted };
}

/** The numbers to the fourth decimal: two phones add the same amounts in another order and differ far behind the comma - each would
 * write its own version over the other's for ever. */
function steady(v: unknown): unknown {
  if (typeof v === "number") return Number.isFinite(v) ? Number(v.toFixed(4)) + 0 : null;
  if (Array.isArray(v)) return v.map(steady);
  return isRec(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, steady(x)])) : v;
}

/** His snapshot, or null when it would leak something (it is then not sent at all - the same last check as before). */
export function wantedInbox(inbox: RepInbox): WantedDown | null {
  if (leakProblems(inbox).length > 0) return null;
  const { at: _at, ...rest } = inbox;
  void _at;
  return { kind: "inb", text: canonical(steady(rest)), value: inbox };
}

/** The order they are written in: the settings, his devices, then the list, then what goes away - a phone reading in between is never told
 * «this device left» before the list says so. */
const ORDER: Record<DownKind, number> = { set: 0, dev: 1, ses: 2, inb: 3, idx: 4 };
export const inOrder = <T extends { kind: DownKind }>(list: T[]): T[] => [...list].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);

/** What the server holds for one rep, by the record's key: its hash, whether it was taken away, its kind, when it was written (seconds). */
export type HeldDown = Record<string, [h: string, gone: 0 | 1, kind: DownKind, at?: number]>;

/** The stores his accounts snapshot is made from. */
const INBOX_SOURCES = [ACCOUNTS_KEY, CLIENTS_KEY, LEDGER_KEY, CURRENCIES_KEY, REP_BOOK_KEY, REPS_KEY, "starnet_store_invoices_v1", "starnet_rep_settlements_v1", "starnet_rep_renew_v1"];

/**
 * 🕒 When what a record is made from last changed on this phone - its own change, or another phone's it received (deviceSync.ts `Stamps`, in
 * seconds; 0 = not known). `whoWrites` asks it about a record whose old value came back.
 */
export function changedAt(name: string, stamps: Stamps, repId: string): number {
  const newest = (key: string, mine: (id: string) => boolean = () => true) => Object.entries(stamps[key] ?? {}).reduce((max, [id, t]) => (t > max && mine(id) ? t : max), 0);
  if (name.startsWith("dev:")) {
    const id = idOf(name);
    return Math.max(stamps[ACCOUNTS_KEY]?.[id] ?? 0, newest(DEVICE_ALERTS_STORE_KEY, (r) => r.startsWith(recordInGroup(id, ""))));
  }
  if (name === INDEX_NAME) return newest(ACCOUNTS_KEY);
  if (name === RATES_NAME) return newest(CURRENCIES_KEY);
  if (name === MAIN_NAME) return Math.max(stamps[REPS_KEY]?.[repId] ?? 0, ...[TEMPLATES_KEY, PROFILE_KEY, "starnet_rep_inbox_v1", "starnet.callTurn"].map((k) => newest(k)));
  if (name === INBOX_NAME) return Math.max(...INBOX_SOURCES.map((k) => newest(k)));
  return 0;
}

export interface DownDiff {
  put: { name: string; k: string; h: string; kind: DownKind }[];
  /** Keys of devices no longer his. */
  gone: string[];
}

/** What differs. Only the kinds named are judged (`whole` = the wanted list holds ALL the devices: another device record goes away). */
export function diffDown(wanted: { name: string; k: string; h: string; kind: DownKind }[], held: HeldDown, whole: boolean): DownDiff {
  const keys = new Set(wanted.map((w) => w.k));
  return {
    put: inOrder(wanted.filter((w) => !held[w.k] || held[w.k]![1] === 1 || held[w.k]![0] !== w.h)),
    gone: whole ? Object.entries(held).filter(([k, [, gone, kind]]) => kind === "dev" && gone === 0 && !keys.has(k)).map(([k]) => k) : [],
  };
}

/** The main phone writes its version again when another phone's stayed this long over it, though nothing changed on either. */
export const YIELD_MS = 10 * 60_000;

/**
 * ✍️ Two phones of the team can hold a different value for good (a currency pinned 📌 on one of them): each would write its own over the
 * other's for ever, and the rep would see his rate jump. So a phone writes a record only when ITS version changed since the last one it agreed
 * on with the server (`mine`), or the server has none. When it is the server's that changed - another phone wrote it - the main phone (`owner`)
 * writes its own again after ten quiet minutes, any other phone leaves it. `away`: since when it differs.
 *
 * But a value can also COME BACK: a device moved to another rep on one phone and back on another, a name changed and changed back - this phone
 * agreed on that very version once, and it is the newest again. So a record whose data changed here after the server's was written
 * (`changed`: the record's key → seconds) goes out too, once per change (`again`). And a device agreed to be gone is noted as gone, so its
 * return is a new version by itself, whatever the clocks say.
 *
 * Returns what to write, and the notes to keep. Pure.
 */
export function whoWrites(
  diff: DownDiff,
  wanted: { k: string; h: string }[],
  held: { k: HeldDown; mine: Record<string, string>; away: Record<string, number>; again?: Record<string, number> },
  owner: boolean,
  now: number,
  changed: (k: string) => number = () => 0,
): { diff: DownDiff; mine: Record<string, string>; away: Record<string, number> } {
  const differs = new Set([...diff.put.map((p) => p.k), ...diff.gone]);
  const wants = new Set(wanted.map((w) => w.k));
  const agreed: [string, string][] = wanted.filter((w) => !differs.has(w.k) && held.k[w.k]?.[0] === w.h && held.mine[w.k] !== w.h).map((w) => [w.k, w.h]);
  // «» = agreed that it is gone
  for (const [k, h] of Object.entries(held.mine)) if (h !== "" && held.k[k]?.[1] === 1 && held.k[k]![2] === "dev" && !wants.has(k)) agreed.push([k, ""]);
  // the same objects when nothing moved: the caller writes nothing then
  const mine = agreed.length ? { ...held.mine, ...Object.fromEntries(agreed) } : held.mine;
  const next: Record<string, number> = {};
  const writes = (k: string, h: string): boolean => {
    const there = held.k[k];
    if (!there || mine[k] !== h) return true;
    const at = changed(k);
    if (at > (there[3] ?? Infinity) && at > (held.again?.[k] ?? 0)) return true;
    const since = held.away[k] ?? now;
    next[k] = since;
    return owner && now - since >= YIELD_MS;
  };
  const out = { put: diff.put.filter((p) => writes(p.k, p.h)), gone: diff.gone.filter((k) => writes(k, "")) };
  // a device that comes or goes changes the list of his devices: the two are written together
  if (out.gone.length > 0 || out.put.some((p) => p.kind === "dev" && held.k[p.k]?.[1] !== 0)) for (const p of diff.put) if (p.kind === "idx" && !out.put.includes(p)) out.put.push(p);
  const same = Object.keys(next).length === Object.keys(held.away).length && Object.entries(next).every(([k, at]) => held.away[k] === at);
  return { diff: out, mine, away: same ? held.away : next };
}

/**
 * 🛑 Many devices leaving a rep at once is more often a mistake (an old backup restored, a rep chosen for a whole list) than a decision - and
 * on his phone they leave with their sign-ins. More than 5 and more than a fifth of his devices waits until the operator confirms it.
 */
export const tooManyLeave = (gone: number, had: number) => gone > Math.max(5, Math.floor(had / 5));

// ---------------------------------------------------------------- the rep's phone: what arrived

export interface DownRow {
  /** «dev:…», «idx», … - null for one taken away whose name this phone does not know. */
  name: string | null;
  kind: DownKind;
  seq: number;
  h: string;
  d: boolean;
  value: unknown;
}

export interface Folded {
  /** The next base (every store the operator gives), or null when nothing of it changed. */
  base: StoreValues | null;
  /** Devices that left. */
  removed: string[];
  /** … and the ones the operator took away by name: one he added himself is in no list the operator gave, and leaves by this alone. */
  taken: string[];
  /** Record name → the version now applied («» = gone). */
  applied: Record<string, string>;
  main?: DownMain;
  known?: KnownDevices;
  inbox?: RepInbox;
  /** The list of his devices arrived (from now on this phone uses the second version). */
  listed: boolean;
}

/**
 * Lays the rows, in the server's order, over what this phone last got: a device record replaces or removes a device; the list drops every
 * device that is not in it - a device written after the list stays (it is newer than the list).
 */
export function foldDown(rows: DownRow[], base: StoreValues | null, repId: string): Folded {
  const out: Folded = { base: null, removed: [], taken: [], applied: {}, listed: false };
  const devices = new Map(asList(base?.[ACCOUNTS_KEY]).map((a) => [String(a.id), a]));
  const alerts: Rec = { ...asMap(base?.[DEVICE_ALERTS_STORE_KEY]) };
  const had = new Set(devices.keys());
  const next: StoreValues = {
    [CURRENCIES_KEY]: {},
    [TEMPLATES_KEY]: null,
    [PROFILE_KEY]: null,
    [REPS_KEY]: {},
    ...Object.fromEntries([CURRENCIES_KEY, TEMPLATES_KEY, PROFILE_KEY, REPS_KEY].filter((k) => base && k in base).map((k) => [k, base![k]])),
  };
  let changed = false;
  const drop = (id: string) => {
    if (!devices.delete(id)) return;
    delete alerts[id];
    changed = true;
  };
  for (const r of [...rows].sort((a, b) => a.seq - b.seq)) {
    if (!r.name) continue;
    out.applied[r.name] = r.d ? "" : r.h;
    if (r.kind === "dev") {
      const id = idOf(r.name);
      if (r.d) {
        out.taken.push(id);
        drop(id);
      } else if (isRec(r.value) && isRec(r.value.a) && r.value.a.id === id && r.value.a.representativeId === repId) {
        devices.set(id, safeDevice(r.value.a));
        const al = asList(r.value.al);
        if (al.length) alerts[id] = al;
        else delete alerts[id];
        changed = true;
      }
    } else if (r.kind === "idx" && !r.d && isRec(r.value) && Array.isArray(r.value.ids)) {
      const keep = new Set((r.value.ids as unknown[]).map(String));
      for (const id of [...devices.keys()]) if (!keep.has(id)) drop(id);
      out.listed = true;
      changed = true;
    } else if (r.kind === "set" && !r.d) {
      if (r.name === MAIN_NAME && isRec(r.value)) {
        const main = r.value as unknown as DownMain;
        out.main = main;
        next[TEMPLATES_KEY] = main.templates ?? null;
        next[PROFILE_KEY] = main.profile ?? null;
        next[REPS_KEY] = isRec(main.rep) ? { [repId]: main.rep } : {};
        changed = true;
      } else if (r.name === RATES_NAME && isRec(r.value)) {
        next[CURRENCIES_KEY] = r.value;
        changed = true;
      } else if (r.name === KNOWN_NAME && isRec(r.value)) out.known = r.value as unknown as KnownDevices;
    } else if (r.kind === "inb" && !r.d && isRec(r.value) && r.value.v === 1 && r.value.repId === repId) out.inbox = r.value as unknown as RepInbox;
  }
  if (changed) {
    out.base = { ...next, [ACCOUNTS_KEY]: [...devices.values()], [DEVICE_ALERTS_STORE_KEY]: alerts };
    out.removed = [...had].filter((id) => !devices.has(id));
  }
  return out;
}

/** After the comparison with the server: the first number to read again from, when this phone lacks something it should have; null = whole.
 * `mine`: the versions applied here, by key. */
export function readAgainFrom(server: { k: string; kind: DownKind; h: string; d: boolean; seq: number }[], mine: Record<string, string>): number | null {
  const lacking = server.filter((r) => r.kind !== "ses" && !r.d && mine[r.k] !== r.h).map((r) => r.seq);
  return lacking.length ? Math.min(...lacking) - 1 : null;
}

/**
 * 👯 A device he added himself that is the SAME one (KIT or e-mail) as a device the operator now gives him - the operator had it already, or
 * linked it to him later: his phone showed it twice, and the two phones counted differently. The operator's stays; the customer he put on
 * his own, and whatever was written on it here, move onto it, and his own goes. Only a pair nobody marked «ليس مكرّرًا». Returns the stores
 * that changed, and which browser takes whose sign-in.
 */
export function absorbTwins(stores: StoreValues, given: ReadonlySet<string>): { stores: StoreValues; moved: { from: string; to: string; name: string }[] } {
  const live = asList(stores[ACCOUNTS_KEY]) as unknown as StarlinkAccountSummary[];
  const theirs = live.filter((a) => given.has(a.id) && !a.deletedAt);
  const moved: { from: string; to: string; name: string }[] = [];
  let accounts = live;
  let ledger = asMap(stores[LEDGER_KEY]) as Parameters<typeof mergeDevices>[0]["ledger"];
  let allocations = asMap(stores[ALLOCATIONS_KEY]) as Parameters<typeof mergeDevices>[0]["allocations"];
  let previousDebts = (Array.isArray(stores[PREVIOUS_DEBTS_KEY]) ? stores[PREVIOUS_DEBTS_KEY] : []) as Parameters<typeof mergeDevices>[0]["previousDebts"];
  for (const mine of live) {
    if (given.has(mine.id) || mine.deletedAt || mine.archivedAt) continue;
    const same = sameDishAs(mine, theirs);
    const keep = same ? accounts.find((a) => a.id === same.account.id) : undefined;
    if (!keep) continue;
    const merged = mergeDevices({ keep, drop: mine, ledger, allocations, previousDebts });
    ledger = merged.ledger;
    allocations = merged.allocations;
    previousDebts = merged.previousDebts;
    accounts = accounts.filter((a) => a.id !== mine.id).map((a) => (a.id === keep.id && !a.clientId && mine.clientId ? { ...a, clientId: mine.clientId } : a));
    moved.push({ from: mine.id, to: keep.id, name: keep.name || mine.name || "جهاز" });
  }
  if (moved.length === 0) return { stores: {}, moved };
  return {
    stores: {
      [ACCOUNTS_KEY]: accounts,
      ...(stores[LEDGER_KEY] !== undefined ? { [LEDGER_KEY]: ledger } : {}),
      ...(stores[ALLOCATIONS_KEY] !== undefined ? { [ALLOCATIONS_KEY]: allocations } : {}),
      ...(stores[PREVIOUS_DEBTS_KEY] !== undefined ? { [PREVIOUS_DEBTS_KEY]: previousDebts } : {}),
    },
    moved,
  };
}
