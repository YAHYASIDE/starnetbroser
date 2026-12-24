/**
 * 🗑️ Removing a D (his Dec 6 2026 rule): the removal happens at once - the D leaves the device's card - but each removal
 * waits for review above the rep's profit: «صحيح» keeps it, «رفض» brings the D back on the card (as it was), «تعديل» changes
 * the note or the day. Until it is confirmed the shipment earns nothing (`starlinkCost.dropped`: the sale stays).
 * Pure functions here (tested); the key `starnet_d_removals_v1` (business data, backed up).
 */

import type { LedgerByAccount, LedgerEntry, StarlinkCost } from "./ledgerStore";

export const D_REMOVALS_KEY = "starnet_d_removals_v1";

/** pending = waiting for his review · accepted = «صحيح» · rejected = «رفض» (the D is back on the card). */
export type DRemovalStatus = "pending" | "accepted" | "rejected";

export interface DRemoval {
  id: string;
  accountId: string;
  entryId: string;
  /** The rep of the device, when it has one - his profit card shows the review. */
  repId?: string;
  status: DRemovalStatus;
  requestedAt: string;
  /** The day the D was removed (his «تعديل» may change it). */
  date: string;
  note?: string;
  /** The D exactly as it was before the removal - «رفض» puts it back. */
  before: StarlinkCost;
  decidedAt?: string;
}

/** Only a shipment whose D is still open can lose it: not settled, not waived, not already removed. */
export function canRemoveD(entry: LedgerEntry): boolean {
  const cost = entry.starlinkCost;
  return entry.kind === "debit" && cost?.status === "pending" && !cost.waived && !cost.dropped;
}

/** The entry with its D removed: the cost is settled at 0 on that day, nothing is owed to Starlink, the sale stays. */
export function droppedEntry(entry: LedgerEntry, date: string, now: Date = new Date()): LedgerEntry {
  const cost = entry.starlinkCost!;
  return {
    ...entry,
    starlinkCost: { ...cost, status: "settled", currencyCode: "USD", amount: 0, rate: undefined, paidAt: date, paidVia: undefined, settledAt: now.toISOString(), dropped: { at: date } },
  };
}

/** Removes the D now and records the review. Returns the ledger, the list and the removal (undefined when nothing to remove). */
export function removeD(
  store: LedgerByAccount,
  list: DRemoval[],
  entry: LedgerEntry,
  accountId: string,
  repId: string | undefined,
  date: string,
  note: string | undefined,
  now: Date = new Date(),
): { store: LedgerByAccount; list: DRemoval[]; removal?: DRemoval } {
  if (!canRemoveD(entry)) return { store, list };
  const removal: DRemoval = {
    id: `drm-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    accountId,
    entryId: entry.id,
    ...(repId ? { repId } : {}),
    status: "pending",
    requestedAt: now.toISOString(),
    date,
    ...(note?.trim() ? { note: note.trim().slice(0, 200) } : {}),
    before: entry.starlinkCost!,
  };
  const entries = store[accountId] ?? [];
  const next = { ...store, [accountId]: entries.map((e) => (e.id === entry.id ? droppedEntry(e, date, now) : e)) };
  return { store: next, list: [removal, ...list], removal };
}

/** The reviews waiting for him (of one rep, or of every device when no rep is given). */
export function pendingRemovals(list: DRemoval[], repId?: string): DRemoval[] {
  return list.filter((r) => r.status === "pending" && (repId === undefined || r.repId === repId));
}

/** «تعديل»: the day and the note of a waiting review. */
export function editRemoval(list: DRemoval[], id: string, patch: { date?: string; note?: string }): DRemoval[] {
  return list.map((r) => {
    if (r.id !== id || r.status !== "pending") return r;
    const note = patch.note === undefined ? r.note : patch.note.trim().slice(0, 200) || undefined;
    return { ...r, ...(patch.date ? { date: patch.date } : {}), note };
  });
}

/** «صحيح»: the removal stands. */
export function confirmRemoval(list: DRemoval[], id: string, now: Date = new Date()): DRemoval[] {
  return list.map((r) => (r.id === id && r.status === "pending" ? { ...r, status: "accepted", decidedAt: now.toISOString() } : r));
}

/** «رفض»: the D comes back on the card as it was; the review closes. */
export function rejectRemoval(store: LedgerByAccount, list: DRemoval[], id: string, now: Date = new Date()): { store: LedgerByAccount; list: DRemoval[] } {
  const removal = list.find((r) => r.id === id && r.status === "pending");
  if (!removal) return { store, list };
  const entries = store[removal.accountId] ?? [];
  const restored = entries.map((e) => (e.id === removal.entryId && e.starlinkCost?.dropped ? { ...e, starlinkCost: removal.before, profitCurrencyRates: undefined } : e));
  return {
    store: { ...store, [removal.accountId]: restored },
    list: list.map((r) => (r.id === id ? { ...r, status: "rejected", decidedAt: now.toISOString() } : r)),
  };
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
