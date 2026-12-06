/**
 * 🔁 «لا تضيف العملية المكررة» (his Dec 6 2026 ask): a shipment or a payment that the rep's phone sends and that the operator
 * already has on the same device - same kind, amount, currency and day - is not added a second time. It is turned down by
 * itself, the operator is told which one, and the rep is told too; nothing is deleted. A genuine second operation of the same
 * kind and day stays his to record by hand (the notice says so).
 * Pure: the impure receive path (repChangesApply.ts) feeds it the items, the rep's ledger records and the operator's entries.
 */

import type { LedgerEntry } from "./ledgerStore";

/** The fields that make two operations the same one. */
type Operation = Pick<LedgerEntry, "id" | "kind" | "amount" | "currency" | "date">;

/** Same kind, amount, currency and day - and not the very same record (an edit of an operation is not a repeat). */
export function sameOperation(a: Operation, b: Operation): boolean {
  return a.id !== b.id && a.kind === b.kind && Math.abs(Number(a.amount) - Number(b.amount)) < 0.0001 && a.currency === b.currency && a.date === b.date;
}

export interface RepeatItem {
  key: string;
  kind: string;
  accountId?: string;
}

export interface RepeatHit {
  key: string;
  accountId: string;
  entry: LedgerEntry;
  /** The operation already there (or earlier in the same file). */
  of: LedgerEntry;
}

/**
 * The incoming shipments and payments that repeat an operation: one already on the device, or one earlier in the same file
 * (a double tap on his phone). `ledgerSet` is the rep's ledger records by path (`led:<path>` is the item's key), `entriesOf`
 * the operator's entries of a device.
 */
export function findRepeatedItems(items: RepeatItem[], ledgerSet: Record<string, unknown>, entriesOf: (accountId: string) => LedgerEntry[]): RepeatHit[] {
  const accepted = new Map<string, LedgerEntry[]>();
  const hits: RepeatHit[] = [];
  for (const item of items) {
    if (!item.key.startsWith("led:") || !item.accountId) continue;
    if (item.kind !== "shipment" && item.kind !== "payment") continue;
    const entry = ledgerSet[item.key.slice(4)] as LedgerEntry | undefined;
    if (!entry || !entry.kind || !entry.currency || !entry.date) continue;
    if (!accepted.has(item.accountId)) accepted.set(item.accountId, entriesOf(item.accountId));
    const list = accepted.get(item.accountId)!;
    const of = list.find((e) => sameOperation(e, entry));
    if (of) hits.push({ key: item.key, accountId: item.accountId, entry, of });
    else list.push(entry);
  }
  return hits;
}

/** The notice to the operator: which device, what, and that it was not added. */
export function repeatNoticeText(repName: string, hits: { accountName: string; entry: LedgerEntry }[]): string {
  const lines = hits.map((h) => `• ${h.accountName} · ${h.entry.kind === "credit" ? "دفعة" : "شحنة"} · ${h.entry.amount} ${h.entry.currency} · ${h.entry.date}`);
  return `🔁 ${repName} أرسل عمليات مكررة لم تُضَف مرة ثانية:\n${lines.join("\n")}\nإن كانت عمليتين حقيقيتين فأضفها يدويًا من الجهاز.`;
}
