/**
 * 🔎 «تفاصيل العملية» - the read-only facts of one device operation, in one place (his Dec 7 2026 ask:
 * «كل التفاصيل واضحة وقترح»). It only reads a LedgerEntry and says what it is worth in USD, what Starlink
 * cost, whether the profit is known, and what he may want to do next. It never writes anything. Pure.
 */

import { computeExpectedShipmentProfit, computeShipmentProfit, starlinkCostUsd } from "./accountingStore";
import { isLegacyShipmentEntry, type LedgerEntry } from "./ledgerStore";

export type StarlinkState = "paid" | "unpaid" | "waived" | "dropped" | "unknown";

export interface StarlinkFacts {
  state: StarlinkState;
  /** Starlink's cost as recorded, in its own currency. */
  amount?: number;
  currency?: string;
  /** The same cost in USD, when its locked rate allows it. */
  usd?: number;
  /** yyyy-mm-dd, only once paid. */
  paidAt?: string;
}

export type OperationFacts =
  | {
      kind: "shipment";
      /** The sale as the customer owes it, in its own currency. */
      amount: number;
      currency: string;
      /** The sale in USD at its locked rate; undefined when no rate was locked. */
      usd?: number;
      starlink: StarlinkFacts;
      /** Known only once Starlink's cost is settled (or waived/dropped). */
      profitUsd?: number;
      /** Until then: the profit if Starlink's cost is what it is now. */
      expectedProfitUsd?: number;
      suggestions: string[];
    }
  | {
      kind: "payment";
      amount: number;
      currency: string;
      /** The payment in USD at its locked rate; undefined for a non-USD payment with no rate. */
      usd?: number;
      suggestions: string[];
    };

/** The operation's facts, or undefined when the entry is not a device operation at all. */
export function operationFacts(entry: LedgerEntry): OperationFacts {
  if (entry.kind === "credit") {
    const usd = entry.currency === "USD" ? entry.amount : entry.paymentRate?.usdValue;
    const suggestions: string[] = [];
    if (usd === undefined) suggestions.push("هذا التسديد بعملة غير الدولار بلا سعر محفوظ، فلا يدخل في المجموع بالدولار.");
    return { kind: "payment", amount: entry.amount, currency: entry.currency, ...(usd !== undefined ? { usd } : {}), suggestions };
  }

  const saleUsd = entry.currency === "USD" ? entry.amount : entry.saleRate?.usdValue;
  const cost = entry.starlinkCost;
  const suggestions: string[] = [];
  let starlink: StarlinkFacts;

  if (isLegacyShipmentEntry(entry) || !cost) {
    starlink = { state: "unknown" };
    suggestions.push("عملية قديمة بلا تكلفة Starlink مسجلة، فلا يُحسب ربحها.");
  } else {
    const usd = starlinkCostUsd(entry);
    const base = {
      ...(cost.amount !== undefined ? { amount: cost.amount } : {}),
      ...(cost.currencyCode !== undefined ? { currency: cost.currencyCode } : {}),
      ...(usd !== undefined ? { usd } : {}),
    };
    if (cost.waived) {
      starlink = { ...base, state: "waived" };
      suggestions.push("الجهاز احترق: الـD معفاة والبيع كله ربح.");
    } else if (cost.dropped) {
      starlink = { ...base, state: "dropped" };
      suggestions.push("حُذف الـD بلا ربح: الربح صفر لك وللمندوب.");
    } else if (cost.status === "settled") {
      starlink = { ...base, state: "paid", ...(cost.paidAt ? { paidAt: cost.paidAt } : {}) };
    } else {
      starlink = { ...base, state: "unpaid" };
      suggestions.push("Starlink لم يُسدَّد بعد: الربح متوقع فقط. سدّده من «تسديد D لستارلينك» ليصبح الربح محسوبا.");
    }
  }

  if (saleUsd === undefined && entry.currency !== "USD") {
    suggestions.push("لا يوجد سعر محفوظ للبيع بالدولار، فلا يُحسب الربح بالدولار.");
  }

  const actual = computeShipmentProfit(entry);
  if (actual.status === "computed" && actual.profitUsd !== undefined) {
    return { kind: "shipment", amount: entry.amount, currency: entry.currency, ...(saleUsd !== undefined ? { usd: saleUsd } : {}), starlink, profitUsd: actual.profitUsd, suggestions };
  }
  const expected = computeExpectedShipmentProfit(entry);
  return {
    kind: "shipment",
    amount: entry.amount,
    currency: entry.currency,
    ...(saleUsd !== undefined ? { usd: saleUsd } : {}),
    starlink,
    ...(expected.status === "expected" && expected.profitUsd !== undefined ? { expectedProfitUsd: expected.profitUsd } : {}),
    suggestions,
  };
}
