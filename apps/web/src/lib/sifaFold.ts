/**
 * 💱 «سيفا / فرنك داخل رصيد الأوقية» (his Dec 26 2026 decision, references/business.md): a customer whose account is in
 * أوقية who pays (or has a balance entry) in سيفا or فرنك WITH a rate locked on that operation («1,000 سيفا = X أوقية»)
 * has it taken off his أوقية balance at THAT rate - no separate سيفا balance is opened for him. The record itself stays
 * in سيفا with its locked rate (never converted or rewritten); only the balance and its display fold. An operation
 * without a locked rate stays in its own سيفا line (the app says «بلا سعر - أضف سعرًا»). A customer whose account is in
 * سيفا is unchanged. Pure, plus `clientFoldResolver` (reads the customers' currencies once).
 */

import { formatAmount } from "./formatAmount";
import { isUsableSifaRate, sifaToMru } from "./sifaMru";
import { opMoney } from "./opMoney";
import { partyCurrency, partyVotes } from "./partyCurrency";
import { loadPartyCurrencyContext } from "./partyCurrencyData";

/** What a folded operation was, kept on its statement row for the display («المخصوم 38,000 سيفا (190,000F)»). */
export interface FoldedFrom {
  currency: "SIFA";
  amount: number;
  rate: number;
  paymentMethod?: string;
}

/** The whole signed fold of one amount: null when it does not fold (not سيفا, or no usable locked rate). */
export function foldOne(currency: string, amount: number, rate: unknown): { amount: number; rate: number } | null {
  if (currency !== "SIFA" || !isUsableSifaRate(rate)) return null;
  return { amount: sifaToMru(amount, rate), rate };
}

/** «38,000 سيفا (190,000F)» - the original amount, in فرنك beside it when it was paid by أورانج / نيتا. */
export function foldedAmountText(from: FoldedFrom): string {
  const shown = opMoney({ currency: "SIFA", amount: from.amount, paymentMethod: from.paymentMethod });
  return shown.franc ? `${formatAmount(from.amount)} سيفا (${shown.text})` : shown.text;
}

/** «منه 38,000 سيفا خُصمت بسعر 3,599.94». */
export function foldedNote(sifa: number, rates: number[]): string {
  const unique = [...new Set(rates)];
  return `منه ${formatAmount(sifa)} سيفا خُصمت ${unique.length === 1 ? `بسعر ${formatAmount(unique[0]!)}` : "بسعر كل عملية"}`;
}

/** The customers whose account is in أوقية (his chosen currency, else the dominant one of his operations, else أوقية). */
export function clientFoldResolver(): (clientId: string) => boolean {
  if (typeof window === "undefined") return () => false;
  const ctx = loadPartyCurrencyContext();
  const votes = partyVotes(ctx);
  return (clientId) => (partyCurrency({ kind: "client", id: clientId, name: "" }, ctx, votes)?.currency ?? "MRU") === "MRU";
}

let cached: { at: number; resolve: (clientId: string) => boolean } | null = null;

/** Does this customer's account fold his rated سيفا into أوقية? A resolver cached for a second (a list asks per customer). */
export function clientFoldsSifa(clientId: string): boolean {
  const now = Date.now();
  if (!cached || now - cached.at > 1000) cached = { at: now, resolve: clientFoldResolver() };
  return cached.resolve(clientId);
}

/** «المخصوم 38,000 سيفا (190,000F) بسعر 3,599.94» - one folded row, as the line under it. */
export function foldedRowNote(from: FoldedFrom): string {
  return `المخصوم ${foldedAmountText(from)} بسعر ${formatAmount(from.rate)}`;
}
