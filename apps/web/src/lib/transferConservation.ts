/**
 * ⚖️ حفظ المجموع (conservation check) before any transfer of an operation between customers (council, Dec 7 2026):
 * a transfer only MOVES a shipment. Per currency, what all customers owe us, and the total of sales, must be
 * exactly the same before and after; only the account it sits on changes. This module measures that and
 * reports every break. It changes nothing and is pure.
 */

import type { LedgerByAccount, LedgerEntry } from "./ledgerStore";

export interface CurrencyTotals {
  /** Everything customers owe us in this currency: debits minus payments. */
  owed: number;
  /** Every shipment (debit) amount in this currency. */
  sales: number;
  /** Number of entries in this currency. */
  count: number;
}

export type TotalsByCurrency = Record<string, CurrencyTotals>;

/** The money in one ledger store, per currency. Currencies are never mixed or converted. */
export function totalsByCurrency(store: LedgerByAccount): TotalsByCurrency {
  const result: TotalsByCurrency = {};
  for (const entries of Object.values(store)) {
    for (const entry of entries) {
      const t = (result[entry.currency] ??= { owed: 0, sales: 0, count: 0 });
      t.count += 1;
      if (entry.kind === "debit") {
        t.owed += entry.amount;
        t.sales += entry.amount;
      } else {
        t.owed -= entry.amount;
      }
    }
  }
  return result;
}

const EPSILON = 0.005;

/** Every entry id that appears more than once anywhere in the store. */
function duplicateIds(store: LedgerByAccount): string[] {
  const seen = new Map<string, number>();
  for (const entries of Object.values(store)) for (const e of entries) seen.set(e.id, (seen.get(e.id) ?? 0) + 1);
  return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
}

/**
 * Compares the store before and after a move. Returns every break (an empty list means the move conserved
 * the money). `expectedCount` is the number of entries that must remain (a move keeps it the same).
 */
export function conservationProblems(before: LedgerByAccount, after: LedgerByAccount): string[] {
  const problems: string[] = [];
  const b = totalsByCurrency(before);
  const a = totalsByCurrency(after);
  const currencies = new Set([...Object.keys(b), ...Object.keys(a)]);
  for (const cur of currencies) {
    const bt = b[cur] ?? { owed: 0, sales: 0, count: 0 };
    const at = a[cur] ?? { owed: 0, sales: 0, count: 0 };
    if (Math.abs(bt.owed - at.owed) > EPSILON) problems.push(`${cur}: المجموع المستحق تغيّر من ${bt.owed} إلى ${at.owed}`);
    if (Math.abs(bt.sales - at.sales) > EPSILON) problems.push(`${cur}: مجموع المبيعات تغيّر من ${bt.sales} إلى ${at.sales}`);
    if (bt.count !== at.count) problems.push(`${cur}: عدد الحركات تغيّر من ${bt.count} إلى ${at.count}`);
  }
  for (const id of duplicateIds(after)) problems.push(`الحركة ${id} موجودة أكثر من مرة`);
  return problems;
}

/** Per account, how much its own balance changed (signed, per currency). A pure move changes two accounts only. */
export function accountDeltas(before: LedgerByAccount, after: LedgerByAccount): Record<string, Record<string, number>> {
  const owedOf = (entries: LedgerEntry[] = []) => {
    const out: Record<string, number> = {};
    for (const e of entries) out[e.currency] = (out[e.currency] ?? 0) + (e.kind === "debit" ? e.amount : -e.amount);
    return out;
  };
  const result: Record<string, Record<string, number>> = {};
  for (const accountId of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const b = owedOf(before[accountId]);
    const a = owedOf(after[accountId]);
    const diff: Record<string, number> = {};
    for (const cur of new Set([...Object.keys(b), ...Object.keys(a)])) {
      const d = (a[cur] ?? 0) - (b[cur] ?? 0);
      if (Math.abs(d) > EPSILON) diff[cur] = d;
    }
    if (Object.keys(diff).length > 0) result[accountId] = diff;
  }
  return result;
}
