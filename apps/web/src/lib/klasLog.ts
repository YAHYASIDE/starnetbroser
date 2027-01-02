"use client";

/**
 * 📜 «ما فعله كلاص»: every action it did by itself, newest first, each with «↩️ تراجع» (his choice: it acts with no
 * confirmation, so each act must be easy to see and take back). Phone-only (`starnet.klasLog`). Undo removes exactly the
 * record it made (a payment with its allocations and its «الكاش» entry; an expense; a reminder).
 */

import { deleteCashEntry, loadCashEntries, removeLinkedCashEntries, saveCashEntries } from "./cashStore";
import { getAccountEntries, loadLedgerStore, removeEntry, saveLedgerStore, withAccountEntries } from "./ledgerStore";
import { loadAllocationStore, removeAllocationsForEntryFromStore, saveAllocationStore } from "./paymentAllocationStore";
import { deleteFollowUp, updateFollowUps, type FollowUp } from "./followUps";
import { deleteReminder, remindFollowUp, updateMyReminders } from "./myReminders";
import { deletePersonalExpense, loadPersonalExpenses, savePersonalExpenses } from "./personalExpenses";
import { carryBase } from "./storeMerge";
import { commitClientStore, deleteClient, loadClientStore, updateClient } from "./clientStore";
import { commitDemoAccounts, loadDemoAccounts } from "./demoAccountStore";
import { loadInvoices } from "./invoiceStore";
import { unnoteClient, unnoteDevice } from "./klasNotes";
import type { DeviceNote } from "./deviceNotes";
import { withoutSeen } from "./klasSeen";
import type { StarlinkAccountSummary } from "@starnet/shared";

export const KLAS_LOG_KEY = "starnet.klasLog";
const MAX_LOG = 200;

export type KlasUndo =
  | { kind: "payment"; deviceId: string; entryId: string }
  | { kind: "cash"; entryId: string }
  | { kind: "expense"; id: string }
  | { kind: "reminder"; id: string }
  /** `before` absent = it was new. */
  | { kind: "follow"; id: string; before?: FollowUp }
  | { kind: "client-note"; clientId: string; noteId: string }
  | { kind: "device-note"; deviceId: string; before?: DeviceNote }
  | { kind: "client-new"; id: string }
  | { kind: "client"; id: string; before: { name?: string; phone?: string } }
  /** `secret`: passwords changed too - what they were stays in this page's memory only, so that undo works until the app is closed. */
  | { kind: "device"; id: string; before: Partial<StarlinkAccountSummary>; secret?: boolean };

const secretsBefore = new Map<string, Partial<StarlinkAccountSummary>>();
export const keepSecretBefore = (actionId: string, before: Partial<StarlinkAccountSummary>): void => void secretsBefore.set(actionId, before);
/** «↩️ تراجع» can still take this back whole. */
export const canUndoKlas = (a: KlasAction): boolean => Boolean(a.undo && !a.undoneAt && !(a.undo.kind === "device" && a.undo.secret && !secretsBefore.has(a.id)));

export interface KlasAction {
  id: string;
  at: string;
  text: string;
  undo?: KlasUndo;
  undoneAt?: string;
}

export function loadKlasLog(): KlasAction[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KLAS_LOG_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as KlasAction[]).filter((a) => a && typeof a.id === "string") : [];
  } catch {
    return [];
  }
}

function saveKlasLog(list: KlasAction[]): void {
  try {
    window.localStorage.setItem(KLAS_LOG_KEY, JSON.stringify(list.slice(0, MAX_LOG)));
  } catch {
    // full storage
  }
}

export function logKlasAction(action: { text: string; undo?: KlasUndo }, now = new Date()): string {
  const id = `k${now.getTime()}${Math.floor(Math.random() * 1000)}`;
  saveKlasLog([{ id, at: now.toISOString(), ...action, text: withoutSeen(action.text) }, ...loadKlasLog()]);
  return id;
}

/** «↩️ تراجع»: takes back exactly what that action recorded. */
export function undoKlasAction(id: string, now = new Date()): boolean {
  const list = loadKlasLog();
  const action = list.find((a) => a.id === id);
  if (!action?.undo || !canUndoKlas(action)) return false;
  const undo = action.undo;
  if (undo.kind === "payment") {
    const ledger = loadLedgerStore();
    const list = getAccountEntries(ledger, undo.deviceId);
    // carryBase: removing a device's only operation must still read as a removal, not an unknown list (lib/storeMerge.ts)
    saveLedgerStore(carryBase(ledger, withAccountEntries(ledger, undo.deviceId, carryBase(list, removeEntry(list, undo.entryId)))));
    saveAllocationStore(removeAllocationsForEntryFromStore(loadAllocationStore(), undo.entryId));
    saveCashEntries(removeLinkedCashEntries(loadCashEntries(), undo.entryId));
  } else if (undo.kind === "cash") {
    saveCashEntries(deleteCashEntry(loadCashEntries(), undo.entryId));
  } else if (undo.kind === "expense") {
    savePersonalExpenses(deletePersonalExpense(loadPersonalExpenses(), undo.id));
    saveCashEntries(removeLinkedCashEntries(loadCashEntries(), undo.id));
  } else if (undo.kind === "follow") {
    const { id: followId, before } = undo;
    updateFollowUps((l) => (before ? l.map((f) => (f.id === followId ? before : f)) : deleteFollowUp(l, followId)));
    if (!before) updateMyReminders((l) => remindFollowUp(l, { kind: "device", targetId: "", name: "", at: null, note: "", followId }));
  } else if (undo.kind === "client-note") {
    unnoteClient(undo.clientId, undo.noteId);
  } else if (undo.kind === "device-note") {
    unnoteDevice(undo.deviceId, undo.before);
  } else if (undo.kind === "client-new") {
    // he is in use already: taking him away would leave a device or an invoice with no one
    if (loadDemoAccounts([]).some((a) => a.clientId === undo.id) || loadInvoices().some((i) => i.clientId === undo.id)) return false;
    const base = loadClientStore();
    commitClientStore(base, deleteClient(base, undo.id));
  } else if (undo.kind === "client") {
    const base = loadClientStore();
    const now = base[undo.id];
    if (!now) return false;
    commitClientStore(base, updateClient(base, undo.id, { name: undo.before.name ?? now.name, phone: undo.before.phone, creditLimit: now.creditLimit }));
  } else if (undo.kind === "device") {
    const base = loadDemoAccounts([]);
    if (!base.some((a) => a.id === undo.id)) return false;
    commitDemoAccounts(base, base.map((a) => (a.id === undo.id ? { ...a, ...undo.before, ...secretsBefore.get(id) } : a)), "klas");
    secretsBefore.delete(id);
  } else {
    updateMyReminders((l) => deleteReminder(l, undo.id));
  }
  saveKlasLog(list.map((a) => (a.id === id ? { ...a, undoneAt: now.toISOString() } : a)));
  return true;
}
