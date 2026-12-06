/**
 * 🗑️ Removing a D without profit (his Dec 6 2026 ask): the operator removes a device's open D (what Starlink is owed for a
 * shipment) and the sale stays, but it earns nothing - neither for him nor for the representative. The removal is NOT applied
 * at once: it waits as a request above the rep's profit, where he accepts it, rejects it, or edits its day and note first.
 * Only «قبول» changes the ledger (the cost recorded as settled at 0, `starlinkCost.dropped`; computeShipmentProfit = 0).
 * Pure functions here (tested); the storage is the key `starnet_d_removals_v1` (business data, backed up).
 */

import type { LedgerByAccount, LedgerEntry } from "./ledgerStore";

export const D_REMOVALS_KEY = "starnet_d_removals_v1";

export type DRemovalStatus = "pending" | "accepted" | "rejected";

export interface DRemoval {
  id: string;
  accountId: string;
  entryId: string;
  /** The rep of the device, when it has one - his profit card shows the request. */
  repId?: string;
  status: DRemovalStatus;
  requestedAt: string;
  /** The day the D is removed (his «تعديل» may change it before he accepts). */
  date: string;
  note?: string;
  decidedAt?: string;
}

/** Only a shipment whose D is still open can lose it: not settled, not already removed or waived. */
export function canRemoveD(entry: LedgerEntry): boolean {
  const cost = entry.starlinkCost;
  return entry.kind === "debit" && cost?.status === "pending" && !cost.waived && !cost.dropped;
}

/** A new request for an open D; an open request for the same D is not doubled. */
export function requestRemoval(list: DRemoval[], entry: LedgerEntry, accountId: string, repId: string | undefined, date: string, note: string | undefined, now: Date = new Date()): { list: DRemoval[]; removal?: DRemoval } {
  if (!canRemoveD(entry)) return { list };
  if (list.some((r) => r.entryId === entry.id && r.status === "pending")) return { list };
  const removal: DRemoval = {
    id: `drm-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    accountId,
    entryId: entry.id,
    ...(repId ? { repId } : {}),
    status: "pending",
    requestedAt: now.toISOString(),
    date,
    ...(note?.trim() ? { note: note.trim().slice(0, 200) } : {}),
  };
  return { list: [removal, ...list], removal };
}

/** The requests still waiting for him (of one rep, or of every device when no rep is given). */
export function pendingRemovals(list: DRemoval[], repId?: string): DRemoval[] {
  return list.filter((r) => r.status === "pending" && (repId === undefined || r.repId === repId));
}

/** «تعديل»: the day and the note of a waiting request. */
export function editRemoval(list: DRemoval[], id: string, patch: { date?: string; note?: string }): DRemoval[] {
  return list.map((r) => {
    if (r.id !== id || r.status !== "pending") return r;
    const note = patch.note === undefined ? r.note : patch.note.trim().slice(0, 200) || undefined;
    return { ...r, ...(patch.date ? { date: patch.date } : {}), note };
  });
}

/** «رفض»: nothing changes on the ledger; the D stays as it was. */
export function rejectRemoval(list: DRemoval[], id: string, now: Date = new Date()): DRemoval[] {
  return list.map((r) => (r.id === id && r.status === "pending" ? { ...r, status: "rejected", decidedAt: now.toISOString() } : r));
}

/** The entry after the D is removed: the cost is settled at 0 on that day, so nothing is owed to Starlink. */
export function droppedEntry(entry: LedgerEntry, date: string, now: Date = new Date()): LedgerEntry {
  const cost = entry.starlinkCost!;
  return {
    ...entry,
    starlinkCost: {
      ...cost,
      status: "settled",
      currencyCode: "USD",
      amount: 0,
      rate: undefined,
      paidAt: date,
      paidVia: undefined,
      settledAt: now.toISOString(),
      dropped: { at: date },
    },
  };
}

/**
 * «قبول»: applies the request to the ledger. Returns the new ledger and the request decided: a D that is no longer open
 * (paid meanwhile) makes the request «rejected» by itself, so it never waits forever.
 */
export function acceptRemoval(store: LedgerByAccount, removal: DRemoval, list: DRemoval[], now: Date = new Date()): { store: LedgerByAccount; list: DRemoval[]; applied: boolean } {
  const entries = store[removal.accountId] ?? [];
  const entry = entries.find((e) => e.id === removal.entryId);
  if (!entry || !canRemoveD(entry)) {
    return { store, list: list.map((r) => (r.id === removal.id ? { ...r, status: "rejected", decidedAt: now.toISOString() } : r)), applied: false };
  }
  const next = { ...store, [removal.accountId]: entries.map((e) => (e.id === entry.id ? droppedEntry(e, removal.date, now) : e)) };
  return { store: next, list: list.map((r) => (r.id === removal.id ? { ...r, status: "accepted", decidedAt: now.toISOString() } : r)), applied: true };
}

export function loadDRemovals(): DRemoval[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(D_REMOVALS_KEY) ?? "[]");
    return Array.isArray(v) ? (v as DRemoval[]) : [];
  } catch {
    return [];
  }
}

export function saveDRemovals(list: DRemoval[]): void {
  try {
    window.localStorage.setItem(D_REMOVALS_KEY, JSON.stringify(list.slice(0, 2000)));
  } catch {
    // storage full - the banner says so
  }
}
