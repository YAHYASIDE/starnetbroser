/**
 * 💼 «السعر للمندوب» and 🧾 «الضريبة» (his Dec 17 2026 decision, references/business.md): on a shipment of a rep's device he can write
 * what that shipment costs the REP (e.g. 80 $) while its real Starlink cost is lower (e.g. 25 $):
 *  - the rep's share = his percent × (sale − the price for him); our share of the shared profit is what is left of it;
 *  - 🧾 «الضريبة» = the price for him − the real cost: ours alone (100%), outside the rep's share and outside loss-sharing;
 *  - the price is locked on the shipment (`LedgerEntry.representativePriceUsd`); the customer's debt and the sale never change;
 *  - the rep sees only the price, as his «التكلفة», everywhere. The real cost and the tax never leave the operator's phone.
 * A removed D (`dropped`) and a burned device (`waived`, «لن أدفع D») pay no tax: nothing real was paid to Starlink. Pure.
 */

import { computeExpectedShipmentProfit, computeShipmentProfit, shipmentProfitDate, starlinkCostUsd } from "./accountingStore";
import type { LedgerEntry, StarlinkCost } from "./ledgerStore";
import { repPriceOf } from "./repRates";

export { repPriceOf };

export interface ShipmentTax {
  /** "none": no price / no tax on it. "pending": the D is not settled yet - the tax is only EXPECTED. "confirmed": the D is settled. */
  status: "none" | "pending" | "confirmed";
  /** price − the real cost (negative = the price is under the cost: a gift to the rep). */
  usd?: number;
  /** The day it counts on (the D's payment day) - confirmed only. */
  date?: string;
}

const NONE: ShipmentTax = { status: "none" };

export function shipmentTax(entry: LedgerEntry): ShipmentTax {
  const price = repPriceOf(entry);
  if (entry.kind !== "debit" || !entry.representativeId || price === undefined) return NONE;
  const cost = entry.starlinkCost;
  if (!cost || cost.dropped || cost.waived) return NONE;
  const actual = computeShipmentProfit(entry);
  if (actual.status === "computed" && actual.starlinkCostUsd !== undefined) {
    return { status: "confirmed", usd: price - actual.starlinkCostUsd, date: shipmentProfitDate(entry) };
  }
  const expected = computeExpectedShipmentProfit(entry);
  const real = starlinkCostUsd(entry);
  if (expected.status === "expected" && real !== undefined) return { status: "pending", usd: price - real };
  return NONE;
}

/** Confirmed tax of `entries` whose profit day is in [from, to] (inclusive, yyyy-mm-dd) - the reports' «🧾 الضريبة». */
export function taxInRange(entries: LedgerEntry[], from: string, to: string): number {
  let total = 0;
  for (const entry of entries) {
    const t = shipmentTax(entry);
    if (t.status === "confirmed" && t.usd !== undefined && t.date! >= from && t.date! <= to) total += t.usd;
  }
  return total;
}

/** The warning before saving a price under the real cost (his point 7). `realCostUsd` undefined = not known yet, no warning. */
export function priceBelowCost(priceUsd: number | undefined, realCostUsd: number | undefined): boolean {
  return priceUsd !== undefined && realCostUsd !== undefined && priceUsd > 0 && priceUsd < realCostUsd - 0.005;
}

/**
 * 🔒 The shipment as the REP may hold it (his copy file): a priced shipment shows the price as its
 * Starlink cost, in USD, with nothing of the real cost - not the amount, the currency, the rate,
 * the burned/original cost, nor the note - and no price/rate field that could reveal the gap. The
 * real cost and the 🧾 tax never leave the operator's phone (his Dec 17 2026 rule).
 */
export function entryForRep<T extends LedgerEntry>(entry: T): T {
  const price = repPriceOf(entry);
  if (price === undefined || entry.kind !== "debit") return entry;
  const { representativePriceUsd: _price, representativeRates: _rates, ...rest } = entry;
  const cost = entry.starlinkCost;
  if (!cost) return rest as T;
  const { rate: _rate, note: _note, waived, paidVia: _via, ...costRest } = cost;
  const hisCost: StarlinkCost = {
    ...costRest,
    ...(cost.awaitingBill ? {} : { currencyCode: "USD", amount: price }),
    ...(waived ? { waived: { currencyCode: "USD", amount: price, at: waived.at } } : {}),
  };
  return { ...rest, starlinkCost: hisCost } as T;
}
