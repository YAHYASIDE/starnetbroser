"use client";

/**
 * 📜 «ما فعله كلاص»: every action it did by itself, newest first, each with «↩️ تراجع» (his choice: it acts with no
 * confirmation, so each act must be easy to see and take back). Phone-only (`starnet.klasLog`). Undo removes exactly the
 * record it made (a payment with its allocations and its «الكاش» entry; an expense; a reminder).
 */

import { deleteCashEntry, loadCashEntries, removeLinkedCashEntries, saveCashEntries } from "./cashStore";
import { getAccountEntries, loadLedgerStore, removeEntry, saveLedgerStore, withAccountEntries } from "./ledgerStore";
import { loadAllocationStore, removeAllocationsForEntryFromStore, saveAllocationStore } from "./paymentAllocationStore";
import { deleteReminder, updateMyReminders } from "./myReminders";
import { carryBase } from "./storeMerge";

export const KLAS_LOG_KEY = "starnet.klasLog";
const MAX_LOG = 200;

export type KlasUndo =
  | { kind: "payment"; deviceId: string; entryId: string }
  | { kind: "cash"; entryId: string }
  | { kind: "reminder"; id: string };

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
  saveKlasLog([{ id, at: now.toISOString(), ...action }, ...loadKlasLog()]);
  return id;
}

/** «↩️ تراجع»: takes back exactly what that action recorded. */
export function undoKlasAction(id: string, now = new Date()): boolean {
  const list = loadKlasLog();
  const action = list.find((a) => a.id === id);
  if (!action?.undo || action.undoneAt) return false;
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
  } else {
    updateMyReminders((l) => deleteReminder(l, undo.id));
  }
  saveKlasLog(list.map((a) => (a.id === id ? { ...a, undoneAt: now.toISOString() } : a)));
  return true;
}
