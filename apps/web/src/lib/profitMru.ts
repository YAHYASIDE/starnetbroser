/**
 * Profit is always SHOWN in أوقية (MRU), the business's own currency, even though it's computed
 * in USD underneath (Starlink costs come in several currencies). A settled shipment uses the MRU
 * rate locked at settlement, and only that: a rate change never moves a past profit (his Dec 2026
 * report: old prices moved each time he changed the rate). A settled shipment with no locked rate
 * is shown in USD and counted separately. An expected (D) profit is a projection and uses today's
 * registered MRU rate, marked approximate.
 */

import { computeExpectedShipmentProfit } from "./accountingStore";
import type { LedgerEntry } from "./ledgerStore";

export interface MruProfitTotals {
  /** Confirmed profit in MRU, at each shipment's own locked rate. Shipments with no locked rate are left out. */
  confirmedMru: number;
  /** True when every confirmed shipment had its own locked MRU rate. */
  confirmedExact: boolean;
  /** Confirmed shipments left out of confirmedMru because they have no locked MRU rate. */
  confirmedUnpriced: number;
  expectedMru: number;
  expectedCount: number;
  confirmedCount: number;
}

export function sumProfitMru(entries: LedgerEntry[], currentMruRate: number): MruProfitTotals {
  const totals: MruProfitTotals = { confirmedMru: 0, confirmedExact: true, confirmedUnpriced: 0, expectedMru: 0, expectedCount: 0, confirmedCount: 0 };
  for (const entry of entries) {
    if (entry.kind !== "debit") continue;
    const p = computeExpectedShipmentProfit(entry);
    if (p.status === "confirmed") {
      totals.confirmedCount += 1;
      if (p.profitMru !== undefined) totals.confirmedMru += p.profitMru;
      else {
        totals.confirmedExact = false;
        totals.confirmedUnpriced += 1;
      }
    } else if (p.status === "expected") {
      totals.expectedCount += 1;
      totals.expectedMru += (p.profitUsd ?? 0) * currentMruRate;
    }
  }
  return totals;
}

/** A USD amount tied to one shipment (e.g. a rep's share of it), in MRU at that shipment's locked
 * rate when it has one, else today's. */
export function entryUsdToMru(usd: number, entry: LedgerEntry, currentMruRate: number): number {
  return usd * (entry.profitCurrencyRates?.MRU ?? currentMruRate);
}

/** One profit figure for display: in أوقية when a rate is known (exact when `lockedMru` is given,
 * else approximate at today's rate), otherwise the original USD. Always the absolute value -
 * callers say "ربح"/"خسارة" themselves. */
export function formatProfitMru(usd: number, currentMruRate: number | undefined, lockedMru?: number): string {
  const fmt = (v: number) => Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (lockedMru !== undefined) return `${fmt(lockedMru)} أوقية`;
  if (currentMruRate !== undefined) return `≈ ${fmt(usd * currentMruRate)} أوقية`;
  return `${Math.abs(usd).toLocaleString("en-US", { maximumFractionDigits: 2 })} USD`;
}
