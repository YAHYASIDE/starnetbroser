/**
 * 📤 «إرسال تسجيلاتي»: what the rep recorded on his phone since the operator's last copy (a new
 * device with its Starlink session, payments, shipments, customers, notes, promises…), sent to the
 * operator as one file encrypted with the rep's code. The operator's app applies it straight away
 * (the operator chose "يُثبَّت مباشرة") - but only inside the rep's own scope: his devices, their
 * operations and their customers. Nothing a rep sends can touch another rep's or the operator's
 * own records, and a rep never deletes a device or a customer from here.
 *
 * Pure helpers (tested) - the impure send / receive layers are repChangesSend.ts / repChangesApply.ts.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { decryptBackup, encryptBackup, type EncryptedBackup } from "./backupCrypto";
import type { Client } from "./clientStore";
import { sameDeviceAs } from "./duplicates";
import { isSignedInSession } from "./sessionTicket";
import { autoMoveClientToRep, currentRepOfClient } from "./repClients";
import {
  ACCOUNTS_KEY,
  ADJUSTMENTS_KEY,
  ALLOCATIONS_KEY,
  CLIENTS_KEY,
  CUSTOMER_STORES,
  diffStore,
  LEDGER_KEY,
  limitDeviceChanges,
  NOTES_KEY,
  PREVIOUS_DEBTS_KEY,
  PROMISES_KEY,
  rebaseStore,
  recordHash,
  repDeviceVersion,
  REP_BOOK_KEY,
  REP_STORES,
  type Shape,
  type StoreChanges,
  type StoreValues,
  withRepClientNames,
} from "./repWorkspace";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** One store's changes in a form that survives JSON. */
export interface StoreChangeSet {
  set: Record<string, Rec>;
  removed: string[];
}

/** storeKey -> its changes (only stores that changed). */
export type RepChangeSet = Record<string, StoreChangeSet>;

/** The business stores a rep may change: his devices only (his Oct 13 2026 rule «كل له عنده ديونه» -
 * operations, D, debts, currencies never travel; his customers neither: CUSTOMER_STORES). */
const CHANGE_STORES = REP_STORES.filter((s) => s.key === ACCOUNTS_KEY);

/** Only what a rep may send (repWorkspace.limitDeviceChanges): his new devices, and the name / his
 * customer's name on his other devices - compared with `reference` (the operator's stores, or his
 * last copy). Anything else in the file (an older rep app) is dropped; `dropped` counts it. */
export function limitRepChangeSet(changes: RepChangeSet, reference: StoreValues): { changes: RepChangeSet; dropped: number } {
  let dropped = 0;
  for (const [key, change] of Object.entries(changes)) {
    if (key === ACCOUNTS_KEY) dropped += change.removed.length;
    else dropped += Object.keys(change.set).length + change.removed.length;
  }
  const devices = changes[ACCOUNTS_KEY];
  if (!devices) return { changes: {}, dropped };
  const limited = limitDeviceChanges({ set: new Map(Object.entries(devices.set)), removed: new Set() }, reference[ACCOUNTS_KEY]);
  dropped += Object.keys(devices.set).length - limited.set.size;
  return { changes: limited.set.size ? { [ACCOUNTS_KEY]: { set: Object.fromEntries(limited.set), removed: [] } } : {}, dropped };
}

function shapeOf(key: string): Shape | undefined {
  return CHANGE_STORES.find((s) => s.key === key)?.shape;
}

const groupOf = (path: string) => path.slice(0, path.lastIndexOf("/"));

// ---- rep side ----

/** Everything the rep changed since `base` (his last copy). Device sync reads are not changes. */
export function buildRepChangeSet(current: StoreValues, base: StoreValues | null): RepChangeSet {
  const out: RepChangeSet = {};
  if (!base) return out;
  for (const { key, shape } of CHANGE_STORES) {
    const now = key === ACCOUNTS_KEY ? withRepClientNames(current[key], current[CLIENTS_KEY]) : current[key];
    const changes = diffStore(now, base[key], shape, key === ACCOUNTS_KEY);
    const limited = key === ACCOUNTS_KEY ? limitDeviceChanges(changes, base[key]) : changes;
    if (limited.set.size === 0 && limited.removed.size === 0) continue;
    out[key] = { set: Object.fromEntries(limited.set), removed: [...limited.removed] };
  }
  return out;
}

export function countRepChanges(changes: RepChangeSet): number {
  return Object.values(changes).reduce((sum, c) => sum + Object.keys(c.set).length + c.removed.length, 0);
}

/** Every device in his file - their Starlink sessions travel with it (his Nov 2 2026 report: a re-signed-in device of
 * his arrived signed out; only the ones he created used to carry one). */
export function sessionDeviceIds(changes: RepChangeSet): string[] {
  return Object.keys(changes[ACCOUNTS_KEY]?.set ?? {});
}

/** 🔑 Which of these devices carry a real Starlink sign-in (the ticket - not just the cookies any visit leaves: his Nov 15
 * 2026 report, a device opened signed out on the operator's phone kept the rep's real session from coming in). */
export function sessionsFor(ids: string[], sessions: Record<string, Record<string, string>>): { withSession: string[]; without: string[] } {
  const has = (id: string) => isSignedInSession(sessions[id]);
  return { withSession: ids.filter(has), without: ids.filter((id) => !has(id)) };
}

/** Devices the rep created himself (their Starlink sessions travel with the file). */
export function newDeviceIds(changes: RepChangeSet, base: StoreValues | null): string[] {
  const before = new Set((Array.isArray(base?.[ACCOUNTS_KEY]) ? (base![ACCOUNTS_KEY] as Rec[]) : []).map((a) => String(a.id)));
  return Object.keys(changes[ACCOUNTS_KEY]?.set ?? {}).filter((id) => !before.has(id));
}

// ---- operator side ----

export interface RepChangesSummary {
  newDevices: number;
  editedDevices: number;
  payments: number;
  shipments: number;
  editedEntries: number;
  removedEntries: number;
  newClients: number;
  editedClients: number;
  other: number;
  /** Records outside the rep's scope, left out. */
  refused: number;
}

export interface ApplyRepChangesResult {
  stores: StoreValues;
  summary: RepChangesSummary;
  /** New devices, for restoring their Starlink sessions. */
  newDeviceIds: string[];
}

function emptySummary(): RepChangesSummary {
  return { newDevices: 0, editedDevices: 0, payments: 0, shipments: 0, editedEntries: 0, removedEntries: 0, newClients: 0, editedClients: 0, other: 0, refused: 0 };
}

function records(value: unknown, shape: Shape): Map<string, Rec> {
  const out = new Map<string, Rec>();
  if (shape === "list" && Array.isArray(value)) {
    for (const r of value) if (isRec(r)) out.set(String(r.id), r);
  } else if (shape === "map" && isRec(value)) {
    for (const [k, r] of Object.entries(value)) if (isRec(r)) out.set(k, r);
  } else if (shape === "groups" && isRec(value)) {
    for (const [g, list] of Object.entries(value)) {
      if (Array.isArray(list)) for (const r of list) if (isRec(r)) out.set(`${g}/${String(r.id)}`, r);
    }
  }
  return out;
}

/**
 * The rep's changes applied on the operator's stores, inside his scope only:
 * - devices: new ones (always his), or edits of devices that are his on the operator's phone;
 *   the freshest Starlink read is kept. Removing a device is never accepted.
 * - operations (ledger, allocations, previous debts): of his devices only. A new payment is marked
 *   as held by the rep (the money is with him - nothing goes into الكاش).
 * - customers: new ones, or customers of his devices; notes / adjustments / promises of those.
 */
/** 👥 The reps store, for «زبائنه يبقون عندي». */
const REPS_STORE_KEY = "starnet_representatives_v1";

export function applyRepChangeSet(owner: StoreValues, sent: RepChangeSet, repId: string, now: Date = new Date()): ApplyRepChangesResult {
  const summary = emptySummary();
  const stores: StoreValues = {};
  // 💼 Only his new devices and the names on his devices are taken (limitRepChangeSet).
  const { changes, dropped } = limitRepChangeSet(sent, owner);
  summary.refused += dropped;

  // 1. Devices first - the scope of everything else.
  const ownerAccounts = records(owner[ACCOUNTS_KEY], "list");
  const accountChanges: StoreChanges = { set: new Map(), removed: new Set() };
  const created: string[] = [];
  for (const [id, mine] of Object.entries(changes[ACCOUNTS_KEY]?.set ?? {})) {
    const theirs = ownerAccounts.get(id);
    // 👥 His customer on the device is his phone's alone - never put on the operator's device.
    const { clientId: _client, ...device } = mine;
    if (!theirs) {
      // 📱 marked for good: «أضافه المندوب» on its card, and the home filter.
      accountChanges.set.set(id, { ...device, representativeId: repId, addedByRepId: repId, addedByRepAt: now.toISOString() });
      created.push(id);
      summary.newDevices++;
    } else if (theirs.representativeId === repId && !theirs.deletedAt) {
      // He can't move a device to someone else, nor delete / archive it from here.
      const { representativeId: _r, deletedAt: _d, archivedAt: _a, addedByRepId: _b, addedByRepAt: _c, ...rest } = device;
      accountChanges.set.set(id, {
        ...rest,
        representativeId: repId,
        ...(theirs.clientId ? { clientId: theirs.clientId } : {}),
        ...(theirs.archivedAt ? { archivedAt: theirs.archivedAt } : {}),
        ...(theirs.addedByRepId ? { addedByRepId: theirs.addedByRepId, addedByRepAt: theirs.addedByRepAt } : {}),
      });
      summary.editedDevices++;
    } else {
      summary.refused++;
    }
  }
  summary.refused += changes[ACCOUNTS_KEY]?.removed.length ?? 0;
  if (accountChanges.set.size > 0) stores[ACCOUNTS_KEY] = rebaseStore(accountChanges, owner[ACCOUNTS_KEY], "list", true);

  const accounts = records(stores[ACCOUNTS_KEY] ?? owner[ACCOUNTS_KEY], "list");
  const myAccounts = new Set([...accounts.values()].filter((a) => a.representativeId === repId && !a.deletedAt).map((a) => String(a.id)));
  const ownerClients = records(owner[CLIENTS_KEY], "map");
  const myClients = new Set([...accounts.values()].filter((a) => myAccounts.has(String(a.id)) && a.clientId).map((a) => String(a.clientId)));
  // A customer the rep created on this round is his too (his new device may point at it).
  for (const id of Object.keys(changes[CLIENTS_KEY]?.set ?? {})) if (!ownerClients.has(id)) myClients.add(id);

  const inScope: Record<string, (path: string, r: Rec | undefined) => boolean> = {
    [LEDGER_KEY]: (path) => myAccounts.has(groupOf(path)),
    [ALLOCATIONS_KEY]: (path) => myAccounts.has(groupOf(path)),
    [PREVIOUS_DEBTS_KEY]: (_p, r) => Boolean(r && myAccounts.has(String(r.accountId))),
    [CLIENTS_KEY]: (path) => myClients.has(path),
    [NOTES_KEY]: (path) => myClients.has(groupOf(path)),
    [ADJUSTMENTS_KEY]: (_p, r) => Boolean(r && r.partyKind === "client" && myClients.has(String(r.partyId))),
    [PROMISES_KEY]: (_p, r) => Boolean(r && ((r.clientId && myClients.has(String(r.clientId))) || r.repId === repId)),
  };

  // 🤝 His new devices: their customer becomes his once all the customer's devices are his - the
  // customer then owes us nothing, the rep owes us everything (repClients.ts).
  const at = now.toISOString();
  const changedClients = changes[CLIENTS_KEY]?.set ?? {};
  const clientRecord = (id: string) => (isRec(changedClients[id]) ? changedClients[id] : ownerClients.get(id));
  const liveAccounts = [...accounts.values()] as unknown as StarlinkAccountSummary[];
  const movedClients = new Map<string, Rec>();
  for (const id of created) {
    const clientId = accounts.get(id)?.clientId;
    if (typeof clientId !== "string" || movedClients.has(clientId)) continue;
    const moved = autoMoveClientToRep(clientRecord(clientId) as unknown as Client | undefined, liveAccounts, at, (id) => {
      const reps = owner[REPS_STORE_KEY];
      return isRec(reps) && isRec(reps[id]) && reps[id]!.customersStay === true;
    });
    if (moved) movedClients.set(clientId, moved as unknown as Rec);
  }
  /** The customer is the rep's own now: what he pays the rep goes into the rep's book. */
  const isRepsOwnClient = (clientId: unknown) => {
    if (typeof clientId !== "string") return false;
    const client = (movedClients.get(clientId) ?? clientRecord(clientId)) as unknown as Client | undefined;
    return currentRepOfClient(client) === repId;
  };
  const bookEntries: Rec[] = [];

  // 2. Everything else, one store at a time.
  for (const [key, change] of Object.entries(changes)) {
    if (key === ACCOUNTS_KEY) continue;
    const shape = shapeOf(key);
    // His customers never come in (an older rep app may still send them).
    const allowed = CUSTOMER_STORES.has(key) ? undefined : inScope[key];
    if (!shape || !allowed) {
      summary.refused += Object.keys(change.set).length + change.removed.length;
      continue;
    }
    const before = records(owner[key], shape);
    const accepted: StoreChanges = { set: new Map(), removed: new Set() };
    for (const [path, mine] of Object.entries(change.set)) {
      const theirs = before.get(path);
      if (!isRec(mine) || !allowed(path, mine) || (theirs && !allowed(path, theirs))) {
        summary.refused++;
        continue;
      }
      let record = mine;
      if (key === LEDGER_KEY && !theirs) {
        if (mine.kind === "credit" && isRepsOwnClient(accounts.get(groupOf(path))?.clientId)) {
          // His own customer paid HIM: his book (same id), never less on what he owes us.
          const clientId = String(accounts.get(groupOf(path))!.clientId);
          bookEntries.push({
            id: mine.id, repId, clientId, kind: "payment", amount: num(mine.amount), currency: str(mine.currency),
            ...(str(mine.note) ? { note: str(mine.note) } : {}), ...(str(mine.paymentMethod) ? { paymentMethod: str(mine.paymentMethod) } : {}),
            date: str(mine.date), createdAt: str(mine.createdAt) || at,
          });
          summary.payments++;
          continue;
        }
        if (mine.kind === "credit") {
          record = { ...mine, heldByRepId: mine.heldByRepId ?? repId };
          summary.payments++;
        } else {
          summary.shipments++;
        }
      } else if (key === LEDGER_KEY) {
        summary.editedEntries++;
      } else if (key === CLIENTS_KEY) {
        if (theirs) summary.editedClients++;
        else summary.newClients++;
      } else if (key === PROMISES_KEY && !theirs) {
        record = { ...mine, repId: mine.repId ?? repId };
        summary.other++;
      } else {
        summary.other++;
      }
      accepted.set.set(path, record);
    }
    for (const path of change.removed) {
      const theirs = before.get(path);
      // A customer is never deleted from here; anything else only inside his scope.
      if (!theirs) continue;
      if (key === CLIENTS_KEY || !allowed(path, theirs)) {
        summary.refused++;
        continue;
      }
      accepted.removed.add(path);
      if (key === LEDGER_KEY) summary.removedEntries++;
      else summary.other++;
    }
    if (accepted.set.size === 0 && accepted.removed.size === 0) continue;
    stores[key] = rebaseStore(accepted, owner[key], shape);
  }

  if (movedClients.size > 0) {
    const map = { ...((stores[CLIENTS_KEY] ?? owner[CLIENTS_KEY] ?? {}) as Record<string, unknown>) };
    for (const [id, client] of movedClients) map[id] = client;
    stores[CLIENTS_KEY] = map;
  }
  if (bookEntries.length > 0) {
    const book = Array.isArray(owner[REP_BOOK_KEY]) ? (owner[REP_BOOK_KEY] as Rec[]) : [];
    const ids = new Set(bookEntries.map((e) => e.id));
    stores[REP_BOOK_KEY] = [...book.filter((e) => !ids.has(e.id)), ...bookEntries];
  }

  return { stores, summary, newDeviceIds: created };
}

/** "جهازان جديدان · 3 دفعات · …" - for the bot replies. */
export function describeRepChanges(s: RepChangesSummary): string {
  const parts: string[] = [];
  if (s.newDevices) parts.push(`📡 ${s.newDevices} جهاز جديد`);
  if (s.editedDevices) parts.push(`✏️ ${s.editedDevices} تعديل جهاز`);
  if (s.payments) parts.push(`💵 ${s.payments} دفعة`);
  if (s.shipments) parts.push(`📦 ${s.shipments} شحنة`);
  if (s.editedEntries) parts.push(`✏️ ${s.editedEntries} تعديل عملية`);
  if (s.removedEntries) parts.push(`🗑️ ${s.removedEntries} عملية محذوفة`);
  if (s.newClients) parts.push(`👤 ${s.newClients} زبون جديد`);
  if (s.editedClients) parts.push(`✏️ ${s.editedClients} تعديل زبون`);
  if (s.other) parts.push(`📝 ${s.other} أخرى`);
  return parts.length ? parts.join(" · ") : "لا شيء جديد";
}

export function totalApplied(s: RepChangesSummary): number {
  return s.newDevices + s.editedDevices + s.payments + s.shipments + s.editedEntries + s.removedEntries + s.newClients + s.editedClients + s.other;
}

// ---- operator side: reviewing, one item at a time ----

export { recordHash };

export type RepItemKind = "newDevice" | "deviceEdit" | "payment" | "shipment" | "entryEdit" | "entryRemove" | "newClient" | "clientEdit" | "other";

export interface RepItemPart {
  store: string;
  path: string;
  /** recordHash of the rep's version ("removed" for a removal) - a device's without what its Starlink sync rewrites. */
  hash: string;
  /** The full record's hash, as decisions were kept before Nov 2 2026 - an old ✅ / ❌ still counts. */
  legacyHash?: string;
}

/** One thing the operator approves or rejects: a new device (with everything recorded on it), a
 * payment, a shipment, a customer… */
export interface RepChangeItem {
  key: string;
  kind: RepItemKind;
  title: string;
  detail?: string;
  amount?: { value: number; currency: string };
  /** The device it belongs to, when there is one. */
  accountId?: string;
  parts: RepItemPart[];
  /** A new device the operator already has (same email or KIT): never installed as a second one -
   * rejected, or that device linked to the rep instead. */
  duplicateOf?: { accountId: string; name: string; field: "email" | "kit" };
}

const OTHER_TITLES: Record<string, string> = {
  [NOTES_KEY]: "📝 ملاحظة",
  [PROMISES_KEY]: "🤝 وعد دفع",
  [ADJUSTMENTS_KEY]: "⚖️ تعديل رصيد",
  [PREVIOUS_DEBTS_KEY]: "📒 دين سابق",
  [ALLOCATIONS_KEY]: "🔗 توزيع دفعة",
};

const partKey = (store: string, path: string) => `${store}|${path}`;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Everything in a rep's file, as items to review. Removing a device or a customer is never
 * offered (never accepted anyway). */
export function listRepChangeItems(all: RepChangeSet, owner: StoreValues): RepChangeItem[] {
  // 💼 Only his new devices and the names on his devices are offered (his Oct 13 2026 rule) - an older
  // rep app's operations, debts and customers never are.
  const { changes } = limitRepChangeSet(all, owner);
  const items: RepChangeItem[] = [];
  const used = new Set<string>();
  const take = (store: string, path: string, record: Rec | undefined): RepItemPart => {
    used.add(partKey(store, path));
    // 🔁 a device's balance / status / last read change with every sync on his phone - not a new version of it (his
    // Nov 2 2026 report «دائمًا يتكرر الإرسال من المندوب»: rejected devices came back after each sync)
    if (store === ACCOUNTS_KEY && record) {
      const full = recordHash(record);
      const stable = repDeviceVersion(record);
      return { store, path, hash: stable, ...(full !== stable ? { legacyHash: full } : {}) };
    }
    return { store, path, hash: recordHash(record) };
  };
  const ownerAccounts = records(owner[ACCOUNTS_KEY], "list");
  const ownerClients = records(owner[CLIENTS_KEY], "map");
  const ownerLedger = records(owner[LEDGER_KEY], "groups");
  const newAccounts = changes[ACCOUNTS_KEY]?.set ?? {};
  const newClients = changes[CLIENTS_KEY]?.set ?? {};
  const deviceName = (id: string) => str(newAccounts[id]?.name) || str(ownerAccounts.get(id)?.name) || "جهاز";
  const clientName = (id: unknown) => (typeof id === "string" ? str(newClients[id]?.name) || str(ownerClients.get(id)?.name) : "");
  const ledgerSet = changes[LEDGER_KEY]?.set ?? {};
  const allocations = changes[ALLOCATIONS_KEY]?.set ?? {};
  /** Allocations recorded with an entry travel with it. */
  const allocationsOf = (accountId: string, entryId: string) =>
    Object.entries(allocations)
      .filter(([path, a]) => groupOf(path) === accountId && (a.paymentEntryId === entryId || a.shipmentEntryId === entryId))
      .map(([path, a]) => take(ALLOCATIONS_KEY, path, a));

  // 1. Devices: a new one carries its customer (when new too) and every operation on it.
  for (const [id, account] of Object.entries(newAccounts)) {
    const theirs = ownerAccounts.get(id);
    if (theirs) {
      const what = [
        str(account.name) !== str(theirs.name) ? `✏️ الاسم: ${str(theirs.name) || "-"} ← ${str(account.name) || "-"}` : "",
        str(account.repClientName) !== str(theirs.repClientName) ? `👤 زبونه: ${str(account.repClientName) || "بلا زبون"}` : "",
      ].filter(Boolean);
      items.push({ key: `edit:${id}`, kind: "deviceEdit", title: `✏️ تعديل الجهاز ${str(theirs.name) || "جهاز"}`, ...(what.length ? { detail: what.join(" · ") } : {}), accountId: id, parts: [take(ACCOUNTS_KEY, id, account)] });
      continue;
    }
    const parts = [take(ACCOUNTS_KEY, id, account)];
    const client = typeof account.clientId === "string" ? account.clientId : undefined;
    if (client && newClients[client] && !ownerClients.has(client)) parts.push(take(CLIENTS_KEY, client, newClients[client]));
    let ops = 0;
    for (const [path, entry] of Object.entries(ledgerSet)) {
      if (groupOf(path) !== id) continue;
      parts.push(take(LEDGER_KEY, path, entry), ...allocationsOf(id, String(entry.id)));
      ops++;
    }
    for (const [path, debt] of Object.entries(changes[PREVIOUS_DEBTS_KEY]?.set ?? {})) {
      if (String(debt.accountId) === id) parts.push(take(PREVIOUS_DEBTS_KEY, path, debt));
    }
    const name = str(account.repClientName) || clientName(account.clientId);
    const same = sameDeviceAs({ ...(account as unknown as StarlinkAccountSummary), id }, [...ownerAccounts.values()] as unknown as StarlinkAccountSummary[]);
    items.push({
      key: `dev:${id}`,
      kind: "newDevice",
      title: `📡 جهاز جديد: ${deviceName(id)}`,
      detail: [name ? `👤 ${name}` : "", str(account.expectedEmail), ops ? `${ops} عملية معه` : ""].filter(Boolean).join(" · "),
      accountId: id,
      parts,
      ...(same ? { duplicateOf: { accountId: same.account.id, name: same.account.name || "جهاز", field: same.field } } : {}),
    });
  }

  // 2. Operations on devices already in the operator's list.
  for (const [path, entry] of Object.entries(ledgerSet)) {
    if (used.has(partKey(LEDGER_KEY, path))) continue;
    const accountId = groupOf(path);
    const edit = ownerLedger.has(path);
    const credit = entry.kind === "credit";
    const kind: RepItemKind = edit ? "entryEdit" : credit ? "payment" : "shipment";
    const label = edit ? "✏️ تعديل عملية" : credit ? "💵 دفعة" : "📦 شحنة";
    items.push({
      key: `led:${path}`,
      kind,
      title: `${label} · ${deviceName(accountId)}`,
      detail: [str(entry.date), str(entry.note)].filter(Boolean).join(" · "),
      amount: { value: num(entry.amount), currency: str(entry.currency) },
      accountId,
      parts: [take(LEDGER_KEY, path, entry), ...allocationsOf(accountId, String(entry.id))],
    });
  }
  for (const path of changes[LEDGER_KEY]?.removed ?? []) {
    const accountId = groupOf(path);
    const before = ownerLedger.get(path);
    if (!before) continue;
    const entryId = path.slice(path.lastIndexOf("/") + 1);
    const allocParts = (changes[ALLOCATIONS_KEY]?.removed ?? [])
      .filter((p) => groupOf(p) === accountId)
      .filter((p) => {
        const a = records(owner[ALLOCATIONS_KEY], "groups").get(p);
        return a && (a.paymentEntryId === entryId || a.shipmentEntryId === entryId);
      })
      .map((p) => take(ALLOCATIONS_KEY, p, undefined));
    items.push({
      key: `del:${path}`,
      kind: "entryRemove",
      title: `🗑️ حذف ${before.kind === "credit" ? "دفعة" : "شحنة"} · ${deviceName(accountId)}`,
      detail: str(before.date),
      amount: { value: num(before.amount), currency: str(before.currency) },
      accountId,
      parts: [take(LEDGER_KEY, path, undefined), ...allocParts],
    });
  }

  // 3. Customers.
  for (const [id, client] of Object.entries(newClients)) {
    if (used.has(partKey(CLIENTS_KEY, id))) continue;
    const edit = ownerClients.has(id);
    items.push({
      key: `cli:${id}`,
      kind: edit ? "clientEdit" : "newClient",
      title: `${edit ? "✏️ تعديل الزبون" : "👤 زبون جديد"}: ${str(client.name) || "زبون"}`,
      detail: str(client.phone),
      parts: [take(CLIENTS_KEY, id, client)],
    });
  }

  // 4. Anything else (notes, promises, adjustments, previous debts, lone allocations).
  for (const [store, change] of Object.entries(changes)) {
    if (store === ACCOUNTS_KEY || store === LEDGER_KEY || store === CLIENTS_KEY) continue;
    const title = OTHER_TITLES[store] ?? "📝 تسجيل";
    for (const [path, record] of Object.entries(change.set)) {
      if (used.has(partKey(store, path))) continue;
      items.push({
        key: `oth:${store}:${path}`,
        kind: "other",
        title,
        detail: [clientName(record.clientId ?? record.partyId), str(record.text ?? record.note), str(record.dueDate ?? record.date)].filter(Boolean).join(" · "),
        ...(record.amount !== undefined ? { amount: { value: num(record.amount), currency: str(record.currency ?? record.currencyCode) } } : {}),
        parts: [take(store, path, record)],
      });
    }
    for (const path of change.removed) {
      if (used.has(partKey(store, path))) continue;
      items.push({ key: `oth-del:${store}:${path}`, kind: "other", title: `🗑️ حذف ${title}`, parts: [take(store, path, undefined)] });
    }
  }
  return items;
}

/** store|path -> the operator's decision on that exact version. */
/**
 * 🤖 What a rep's file installs by itself (his Nov 7 2026 ask «الأجهزة التي يرسلها المندوبون تثبت تلقائيًا»; his choices
 * «الأجهزة تلقائيًا والمال ينتظر» and «يأخذ جلسته فقط»): his new devices and the names on his devices go in at once; a
 * new device the operator already has (same email or KIT) is never installed again - the operator's device stays as
 * it is and only takes the rep's Starlink session when its own is signed out (`absorb`); anything else (money…)
 * waits for approval as before.
 */
export function autoInstallPlan(items: RepChangeItem[]): { approve: string[]; absorb: string[]; wait: RepChangeItem[] } {
  const approve: string[] = [];
  const absorb: string[] = [];
  const wait: RepChangeItem[] = [];
  for (const item of items) {
    if (item.duplicateOf && item.accountId) absorb.push(item.key);
    else if (!item.duplicateOf && (item.kind === "newDevice" || item.kind === "deviceEdit")) approve.push(item.key);
    else wait.push(item);
  }
  return { approve, absorb, wait };
}

export type RepDecisions = Record<string, { hash: string; decision: "approved" | "rejected"; at: string }>;

export function isItemDecided(item: RepChangeItem, decisions: RepDecisions): boolean {
  return item.parts.every((p) => {
    const d = decisions[partKey(p.store, p.path)]?.hash;
    return d === p.hash || (p.legacyHash !== undefined && d === p.legacyHash);
  });
}

export function withDecision(decisions: RepDecisions, items: RepChangeItem[], decision: "approved" | "rejected", now: Date = new Date()): RepDecisions {
  const next = { ...decisions };
  for (const item of items) for (const p of item.parts) next[partKey(p.store, p.path)] = { hash: p.hash, decision, at: now.toISOString() };
  return next;
}

/** Only the chosen items' records, as a change set to apply. */
export function changeSetOf(changes: RepChangeSet, items: RepChangeItem[]): RepChangeSet {
  const out: RepChangeSet = {};
  for (const item of items) {
    for (const p of item.parts) {
      const target = (out[p.store] ??= { set: {}, removed: [] });
      const record = changes[p.store]?.set[p.path];
      if (p.hash === "removed") target.removed.push(p.path);
      else if (record) target.set[p.path] = record;
    }
  }
  return out;
}

/** What the rep is told: "📡 1 جهاز جديد · 💵 2 دفعة". */
export function describeItems(items: RepChangeItem[]): string {
  const labels: Record<RepItemKind, string> = {
    newDevice: "📡 جهاز جديد", deviceEdit: "✏️ تعديل جهاز", payment: "💵 دفعة", shipment: "📦 شحنة", entryEdit: "✏️ تعديل عملية",
    entryRemove: "🗑️ حذف عملية", newClient: "👤 زبون جديد", clientEdit: "✏️ تعديل زبون", other: "📝 أخرى",
  };
  const counts = new Map<RepItemKind, number>();
  for (const item of items) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${labels[kind]} ${n}`).join(" · ") || "لا شيء";
}

/** The rejected versions, for the rep's next copy: his phone then drops them (rep side, see
 * repWorkspace.rebaseWorkspace) - unless he changed them again since. */
export function rejectedVersions(decisions: RepDecisions): Record<string, string> {
  return Object.fromEntries(Object.entries(decisions).filter(([, d]) => d.decision === "rejected").map(([k, d]) => [k, d.hash]));
}

// ---- the file ----

/** «🔗 ربط هاتفي» before his first copy: the rep doesn't know his own id yet - the operator
 * takes it from the bot chat the file came from. */
export const PAIRING_REP = "pairing";

export interface RepChangesPayload {
  /** Unique per send - the operator's app applies each file once. */
  id: string;
  repId: string;
  sentAt: string;
  /** The copy the changes were made on. */
  baseSentAt?: string;
  changes: RepChangeSet;
  /** accountId (or "mail:<accountId>") -> its session, for the devices he created. */
  sessions: Record<string, Record<string, string>>;
  /** 🔗 His phone's own key: the operator binds his copies to it (repDeviceTransfer.ts). */
  phoneKey?: string;
  /** 📱 Every device still on his phone (ids) - the operator's app names those it has in the trash. */
  deviceIds?: string[];
  /** 🔑 «الأجهزة والجلسات فقط» (lib/repDevices.ts): all his live devices without their customers; `changes` is empty then.
   * `sessions` carries every one's Starlink (and mailbox) session. */
  devices?: Record<string, Record<string, unknown>>;
  /** 🔄 The reps' Cloudflare sync (lib/repSync.ts): the customer of a device - name + phone ONLY - and which device it belongs to. */
  syncClients?: Record<string, { id: string; name: string; phone?: string }>;
  syncDeviceClients?: Record<string, string>;
}

/**
 * 🗑️ A rep's devices the operator has in the trash that the rep still has (his Nov 14 2026 report: «حذفتها، فأرسلها من
 * جديد ولكن لا تظهر أبدًا» - an installed device is part of the rep's copy, so «إرسال تسجيلاتي» never sends it again; it
 * comes back only by «↩️ استرجاع» in the trash). Without `stillWithRep` (an older rep app): his devices trashed in the
 * last `days` days.
 */
export function trashedDevicesOfRep(
  accounts: Pick<StarlinkAccountSummary, "id" | "name" | "representativeId" | "deletedAt">[],
  repId: string,
  stillWithRep?: string[],
  now: Date = new Date(),
  days = 30,
): { id: string; name: string }[] {
  const his = stillWithRep ? new Set(stillWithRep) : null;
  const since = now.getTime() - days * 86_400_000;
  return accounts
    .filter((a) => a.representativeId === repId && a.deletedAt)
    .filter((a) => (his ? his.has(a.id) : new Date(a.deletedAt!).getTime() >= since))
    .map((a) => ({ id: a.id, name: a.name || "جهاز" }));
}

interface RepChangesFile {
  kind: "starnet-rep-changes";
  v: 1;
  /** In clear so the operator's app knows whose code opens it (not a secret). */
  repId: string;
  enc: EncryptedBackup;
}

/** "starnet-changes-…" - the bot service recognises the prefix. */
export function repChangesFileName(repId: string, at: Date = new Date()): string {
  const slug = repId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "x";
  return `starnet-changes-${slug}-${at.getTime()}.json`;
}

export function isRepChangesFileName(fileName: string | undefined): boolean {
  return Boolean(fileName && fileName.toLowerCase().startsWith("starnet-changes-"));
}

export async function buildRepChangesFile(payload: RepChangesPayload, code: string): Promise<string> {
  const file: RepChangesFile = { kind: "starnet-rep-changes", v: 1, repId: payload.repId, enc: await encryptBackup(payload, code) };
  return JSON.stringify(file);
}

/** The rep the file says it's from, or null when it isn't a changes file. */
export function repChangesFileRep(text: string): string | null {
  try {
    const file = JSON.parse(text) as Partial<RepChangesFile>;
    return file?.kind === "starnet-rep-changes" && file.enc?.ciphertext && typeof file.repId === "string" ? file.repId : null;
  } catch {
    return null;
  }
}

export class NotAChangesFileError extends Error {
  constructor() {
    super("هذا ليس ملف تسجيلات من تطبيق المندوب");
    this.name = "NotAChangesFileError";
  }
}

/** Throws NotAChangesFileError for anything else, WrongPasswordError for another rep's code. */
export async function readRepChangesFile(text: string, code: string): Promise<RepChangesPayload> {
  const repId = repChangesFileRep(text);
  if (!repId) throw new NotAChangesFileError();
  const file = JSON.parse(text) as RepChangesFile;
  const payload = (await decryptBackup(file.enc, code)) as Partial<RepChangesPayload>;
  if (!payload?.id || payload.repId !== repId || !isRec(payload.changes)) throw new NotAChangesFileError();
  return { ...payload, sessions: payload.sessions ?? {} } as RepChangesPayload;
}

/**
 * 🗑 His own devices view for reviewing a rep's file: a device he deleted (in the trash) counts as not there - so the
 * rep's new device can be offered again (his Nov 2 2026 report: «حذفتها عندي، وعندما يرسلها مرة أخرى لا تنزل أبدًا»).
 */
export function ownerReviewView(stores: StoreValues, onlyIds?: Set<string>): StoreValues {
  const list = stores[ACCOUNTS_KEY];
  if (!Array.isArray(list)) return stores;
  // `onlyIds` when applying: only the devices being installed again leave - the rest of his trash stays as it is
  const gone = (a: unknown) => Boolean(a && typeof a === "object" && (a as Rec).deletedAt && (!onlyIds || onlyIds.has(String((a as Rec).id))));
  return { ...stores, [ACCOUNTS_KEY]: list.filter((a) => !gone(a)) };
}

/** Still to decide: never decided, or a new device he approved and has since deleted (not on his phone any more). */
export function isItemWaiting(item: RepChangeItem, decisions: RepDecisions, liveAccountIds: Set<string>): boolean {
  if (!isItemDecided(item, decisions)) return true;
  if (item.kind !== "newDevice" || !item.accountId || liveAccountIds.has(item.accountId)) return false;
  return decisions[partKey(ACCOUNTS_KEY, item.accountId)]?.decision === "approved";
}
