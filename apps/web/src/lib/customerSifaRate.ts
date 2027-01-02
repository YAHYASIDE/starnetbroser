/**
 * 💱 «سعر سيفا للزبائن» (his Dec 18 2026 decision, references/business.md): the سيفا ↔ أوقية rate used when
 * recording a customer's operation - «1,000 سيفا = X أوقية». It is its OWN number:
 *  - he changes it any time, right in the operation form; it is never pinned (no 📌, no code);
 *  - «✓ حفظ» there saves THIS rate only - never the «💱 العملات» rate, nor anything outside customers
 *    (reps, الكاش, Starlink, reports);
 *  - every operation locks the rate it was recorded with (`sifaMruPer1000`), so changing it later never
 *    changes the past.
 * Stored under `starnet_customer_sifa_rate_v1` (business data - backed up).
 */

import { isUsableSifaRate } from "./sifaMru";

const KEY = "starnet_customer_sifa_rate_v1";

export interface CustomerSifaRate {
  /** أوقية per 1,000 سيفا. */
  mruPer1000: number;
  updatedAt: string;
}

export function loadCustomerSifaRate(): CustomerSifaRate | undefined {
  try {
    if (typeof window === "undefined") return undefined;
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<CustomerSifaRate>;
    return isUsableSifaRate(parsed?.mruPer1000) ? { mruPer1000: parsed.mruPer1000, updatedAt: String(parsed.updatedAt ?? "") } : undefined;
  } catch {
    return undefined;
  }
}

/** Saves the customers' rate only. Returns false for an unusable number (nothing written). */
export function saveCustomerSifaRate(mruPer1000: number, now: Date = new Date()): boolean {
  if (!isUsableSifaRate(mruPer1000)) return false;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ mruPer1000, updatedAt: now.toISOString() } satisfies CustomerSifaRate));
    return true;
  } catch {
    return false;
  }
}

/** What a form opens with: the customers' own rate, else (first time only) today's registry rate - copied, never linked. */
export function customerSifaRateForForm(registryMruPer1000?: number): number | undefined {
  return loadCustomerSifaRate()?.mruPer1000 ?? (isUsableSifaRate(registryMruPer1000) ? registryMruPer1000 : undefined);
}
