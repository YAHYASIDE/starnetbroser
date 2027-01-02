/**
 * 🔎 «فحص أرباح المندوبين» and the two rules behind it (his Dec 14 2026 decisions after the amar746815 case - a burned
 * device whose dropped D made the whole sale «profit» and whose share was converted at the payment day's rate):
 *  1. 🔥 a device whose D was dropped (`starlinkCost.waived`, «لن أدفع D») pays the rep percent × (sale − the ORIGINAL
 *     cost that was dropped) - he never earns from an invoice that is not paid.
 *  2. The rep's profit in the sale's currency uses the rate LOCKED ON THE SALE (`saleRate`), never the rate of the day
 *     the D was paid: profit in سيفا = sale in سيفا − the cost at the operation's own rate.
 * The rules count for operations whose profit day is `RULES_FROM` or later (his «طبّقها من الآن»: the past is never
 * rewritten by itself - he reads the report, then corrects). `repShareRates` / `ruleShare` are what the statement uses;
 * `buildRepEarningsAudit` is the read-only report (nothing here changes a record). Pure.
 */

import { shipmentProfitDate } from "./accountingStore";
import type { LedgerEntry } from "./ledgerStore";
import { repCostFactor, repPriceOf } from "./repRates";
import type { RepDeviceCommissionRow } from "./repStore";

/** The first profit day the rules count on (the past stays as it was until he corrects it). */
export const RULES_FROM = "2026-12-15";

/** Two records with everything equal and created within this many ms are the same operation entered twice. */
export const DUPLICATE_WITHIN_MS = 60_000;

const EPS = 0.000001;

export function rulesApply(entry: LedgerEntry): boolean {
  return shipmentProfitDate(entry) >= RULES_FROM;
}

function saleRateOf(entry: LedgerEntry): number | undefined {
  const r = entry.saleRate?.rateFromUsd;
  return r !== undefined && r > 0 ? r : undefined;
}

/** The rates a rep's share is shown with: the sale's own locked rate for its currency (rule 2) - else the payment day's. */
export function repShareRates(entry: LedgerEntry): LedgerEntry["profitCurrencyRates"] {
  const day = entry.profitCurrencyRates;
  const cur = entry.currency;
  const sale = saleRateOf(entry);
  if (!rulesApply(entry) || (cur !== "MRU" && cur !== "SIFA") || sale === undefined) return day;
  return { ...day, [cur]: sale };
}

/** The ORIGINAL cost of a dropped D («محروق»), in USD, or undefined when it is not recorded. */
export function waivedCostUsd(entry: LedgerEntry): number | undefined {
  const w = entry.starlinkCost?.waived;
  if (!w || w.amount === undefined) return undefined;
  if (w.currencyCode === "USD" || w.currencyCode === undefined) return w.amount;
  return w.rate?.usdValue;
}

/** A cost, in the sale's currency: its own amount when it is in that currency, else the USD value at the sale's locked rate. */
function costInSale(entry: LedgerEntry, cost: { currencyCode?: string; amount?: number }, costUsd: number | undefined): number | undefined {
  if (entry.currency === "USD") return costUsd;
  if (cost.currencyCode === entry.currency && cost.amount !== undefined) return cost.amount;
  const sale = saleRateOf(entry);
  return costUsd !== undefined && sale !== undefined ? costUsd * sale : undefined;
}

/** Rule 1 for the statement: the rep's profit (USD) on a burned device = sale − the ORIGINAL cost, both in the sale's
 * currency, over the sale's locked rate - so « × the sale's rate » gives exactly percent × (13,500 − 9,613). */
export function burnedHisProfitUsd(entry: LedgerEntry, saleValueUsd: number): number | undefined {
  const cost = entry.starlinkCost;
  if (!cost?.waived || cost.dropped) return undefined;
  // 💼 his Dec 17 2026 answer: a burned device with «السعر للمندوب» → his share is percent × (sale − that price), and no tax
  const price = repPriceOf(entry);
  if (price !== undefined) return saleValueUsd - price;
  const inSale = costInSale(entry, cost.waived, waivedCostUsd(entry));
  if (inSale === undefined) return undefined;
  const factor = repCostFactor(entry);
  if (entry.currency === "USD") return saleValueUsd - inSale * factor;
  const rate = saleRateOf(entry);
  return rate === undefined ? undefined : (entry.amount - inSale * factor) / rate;
}

export type EarningsReason = "burned" | "fx" | "duplicate" | "percent";

export interface EarningsBase {
  /** The sale and the cost in the sale's currency (the cost: the dropped original for a burned device). */
  sale: number;
  cost: number;
  profit: number;
  currency: string;
  costCurrency?: string;
  costAmount?: number;
  /** The locked rate of the sale / of the cost (units per 1 USD). */
  saleRate?: number;
  costRate?: number;
  /** The day rate the shown share used. */
  dayRate?: number;
  percent: number;
  /** The rep's own rate factor on the cost (1 = none). */
  factor: number;
  burned: boolean;
  /** 💼 The cost shown is «السعر للمندوب», not the real one. */
  priced?: boolean;
}

/** The correct share by the two rules, in the sale's currency (undefined = cannot be computed). */
export function ruleShare(row: RepDeviceCommissionRow): { share: number; base: EarningsBase } | undefined {
  const entry = row.entry;
  const cost = entry.starlinkCost;
  if (!cost || entry.kind !== "debit") return undefined;
  const burned = Boolean(cost.waived);
  const saleUsd = row.profit.saleValueUsd;
  if (saleUsd === undefined) return undefined;
  const original = burned ? cost.waived! : cost;
  const costUsd = burned ? waivedCostUsd(entry) : row.profit.starlinkCostUsd;
  const inSale = costInSale(entry, original, costUsd ?? (burned ? undefined : 0));
  if (inSale === undefined) return undefined;
  const factor = repCostFactor(entry);
  const currency = entry.currency;
  const sale = currency === "USD" ? saleUsd : entry.amount;
  const dropped = Boolean(cost.dropped);
  // 💼 «السعر للمندوب» replaces the cost for him whole (in the sale's currency at the sale's locked rate) - not «تكلفة أقل من المعتاد»
  const price = repPriceOf(entry);
  const priceInSale = price === undefined ? undefined : currency === "USD" ? price : saleRateOf(entry) !== undefined ? price * saleRateOf(entry)! : undefined;
  if (price !== undefined && priceInSale === undefined) return undefined;
  const profit = dropped ? 0 : sale - (priceInSale ?? inSale * factor);
  const share = profit > 0 || entry.representativeSharesLosses ? (profit * row.percent) / 100 : 0;
  return {
    share,
    base: {
      sale,
      cost: priceInSale ?? inSale,
      profit,
      currency,
      // 💼 with a price for him the real cost's currency / amount / rate are NOT part of what the line shows
      costCurrency: price !== undefined ? undefined : original.currencyCode,
      costAmount: price !== undefined ? undefined : original.amount,
      saleRate: saleRateOf(entry),
      costRate: price !== undefined ? undefined : original.rate?.rateFromUsd,
      dayRate: currency === "USD" ? undefined : entry.profitCurrencyRates?.[currency as "MRU" | "SIFA"],
      percent: row.percent,
      factor: price !== undefined ? 1 : factor,
      burned: price !== undefined ? false : burned,
      priced: price !== undefined ? true : undefined,
    },
  };
}

/** What the statement shows for this share, in the sale's currency (the stored way: USD share × the day's rate). */
export function shownShare(row: RepDeviceCommissionRow): number | undefined {
  if (row.repShareUsd === undefined) return undefined;
  const cur = row.entry.currency;
  if (cur === "USD") return row.repShareUsd;
  const rate = repShareRates(row.entry)?.[cur as "MRU" | "SIFA"] ?? saleRateOf(row.entry);
  return rate === undefined ? undefined : row.repShareUsd * rate;
}

export interface EarningsLine {
  row: RepDeviceCommissionRow;
  accountId: string;
  /** The operation's own day, and the day its share showed. */
  date: string;
  shareDate: string;
  currency: string;
  shown: number;
  correct: number;
  diff: number;
  reasons: EarningsReason[];
  base: EarningsBase;
  /** For a duplicate: the recording it repeats (the first one) and the gap between the two, seconds. */
  twin?: { id: string; createdAt: string; gapSeconds: number };
  /** The correct share at his percent NOW, when the locked percent is not it (for comparison only). */
  correctAtCurrent?: number;
}

export interface RepEarningsAudit {
  /** Lines that differ, per rep, newest share day first. */
  lines: EarningsLine[];
  /** The sum of the differences per currency. */
  totals: Record<string, number>;
}

const dupKey = (r: RepDeviceCommissionRow): string => {
  const e = r.entry;
  return [r.accountId, e.kind, e.amount, e.currency, e.date, r.percent, e.starlinkCost?.status, e.starlinkCost?.amount, e.starlinkCost?.currencyCode, e.starlinkCost?.waived?.amount, e.representativeId, e.note ?? ""].join("|");
};

/** Operations that are identical in everything, with the recording times of each (oldest first). */
export interface TwinGroup {
  accountId: string;
  rows: RepDeviceCommissionRow[];
  /** The gap between the first two recordings, ms - under DUPLICATE_WITHIN_MS = a real duplicate. */
  gapMs: number;
}

export function twinGroups(rows: RepDeviceCommissionRow[]): TwinGroup[] {
  const groups = new Map<string, RepDeviceCommissionRow[]>();
  for (const r of rows) {
    const list = groups.get(dupKey(r)) ?? [];
    list.push(r);
    groups.set(dupKey(r), list);
  }
  const out: TwinGroup[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => (a.entry.createdAt < b.entry.createdAt ? -1 : a.entry.createdAt > b.entry.createdAt ? 1 : 0));
    out.push({ accountId: list[0]!.accountId, rows: list, gapMs: Date.parse(list[1]!.entry.createdAt) - Date.parse(list[0]!.entry.createdAt) });
  }
  return out.sort((a, b) => (a.rows[0]!.entry.date < b.rows[0]!.entry.date ? 1 : -1));
}

/** Real duplicates: everything equal and recorded less than a minute apart - the later ones. */
export function duplicateIds(rows: RepDeviceCommissionRow[]): Set<string> {
  const out = new Set<string>();
  for (const g of twinGroups(rows)) {
    let keep = g.rows[0]!;
    for (const r of g.rows.slice(1)) {
      if (Date.parse(r.entry.createdAt) - Date.parse(keep.entry.createdAt) < DUPLICATE_WITHIN_MS) out.add(r.entry.id);
      else keep = r;
    }
  }
  return out;
}

/** Shares whose LOCKED percent is not the rep's percent now (a rep's percent is copied onto each operation when it is
 * recorded - or set by hand on one shipment - so an older operation keeps what it had). */
export function percentMismatches(rows: RepDeviceCommissionRow[], currentPercent: number): { row: RepDeviceCommissionRow; atCurrent?: number }[] {
  const out: { row: RepDeviceCommissionRow; atCurrent?: number }[] = [];
  for (const row of rows) {
    if (row.repShareUsd === undefined || Math.abs(row.repShareUsd) < EPS || row.percent === currentPercent) continue;
    const shown = shownShare(row);
    out.push({ row, atCurrent: shown !== undefined && row.percent > 0 ? (shown * currentPercent) / row.percent : undefined });
  }
  return out.sort((a, b) => (shipmentProfitDate(a.row.entry) < shipmentProfitDate(b.row.entry) ? 1 : -1));
}

/** The report for ONE rep's share rows: every landed share whose shown figure differs from the rules' (a difference
 * below `tolerance` in the sale's currency is rounding). */
export function buildRepEarningsAudit(rows: RepDeviceCommissionRow[], tolerance = 1, currentPercent?: number): RepEarningsAudit {
  const dups = duplicateIds(rows);
  const firstOf = new Map<string, RepDeviceCommissionRow>();
  for (const g of twinGroups(rows)) for (const r of g.rows) firstOf.set(r.entry.id, g.rows[0]!);
  const lines: EarningsLine[] = [];
  const totals: Record<string, number> = {};
  for (const row of rows) {
    if (row.repShareUsd === undefined || Math.abs(row.repShareUsd) < EPS) continue;
    const isDup = dups.has(row.entry.id);
    const rule = ruleShare(row);
    const shown = shownShare(row);
    if (!rule || shown === undefined) continue;
    const correct = isDup ? 0 : rule.share;
    const diff = shown - correct;
    if (Math.abs(diff) <= tolerance) continue;
    const reasons: EarningsReason[] = [];
    if (isDup) reasons.push("duplicate");
    if (rule.base.burned) reasons.push("burned");
    const rateDiffers = rule.base.dayRate !== undefined && rule.base.saleRate !== undefined && Math.abs(rule.base.dayRate - rule.base.saleRate) > EPS;
    if (!isDup && (!rule.base.burned || rateDiffers)) reasons.push("fx");
    if (currentPercent !== undefined && row.percent !== currentPercent) reasons.push("percent");
    const first = isDup ? firstOf.get(row.entry.id) : undefined;
    const twin = first ? { id: first.entry.id, createdAt: first.entry.createdAt, gapSeconds: Math.round((Date.parse(row.entry.createdAt) - Date.parse(first.entry.createdAt)) / 1000) } : undefined;
    lines.push({ row, accountId: row.accountId, date: row.entry.date, shareDate: shipmentProfitDate(row.entry), currency: rule.base.currency, shown, correct, diff, reasons, base: rule.base, twin, correctAtCurrent: reasons.includes("percent") && currentPercent !== undefined && row.percent > 0 ? (correct * currentPercent) / row.percent : undefined });
    totals[rule.base.currency] = (totals[rule.base.currency] ?? 0) + diff;
  }
  lines.sort((a, b) => (a.shareDate < b.shareDate ? 1 : a.shareDate > b.shareDate ? -1 : a.row.entry.createdAt < b.row.entry.createdAt ? 1 : -1));
  return { lines, totals };
}

export const REASON_LABEL: Record<EarningsReason, string> = { burned: "🔥 محروق", fx: "💱 سعر صرف", duplicate: "♊ مكرر", percent: "⚠️ نسبة مقفولة تختلف عن نسبته الآن" };

const num = (n: number): string => (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
const label = (c: string): string => (c === "SIFA" ? "سيفا" : c === "MRU" ? "أوقية" : c === "USD" ? "$" : c);

/** The base under a line: sale, cost with its currency and rate, the locked percent. */
export function baseText(b: EarningsBase): string {
  const parts = [`البيع ${num(b.sale)} ${label(b.currency)}${b.saleRate ? ` (سعر البيع 1$ = ${num(b.saleRate)})` : ""}`];
  const costRate = b.costRate ? ` بسعر 1$ = ${num(b.costRate)}` : "";
  parts.push(`${b.burned ? "الفاتورة التي أُسقطت" : b.priced ? "السعر للمندوب" : "التكلفة"} ${num(b.cost)} ${label(b.currency)}${b.costCurrency && b.costCurrency !== b.currency && b.costAmount !== undefined ? ` (${num(b.costAmount)} ${label(b.costCurrency)}${costRate})` : ""}`);
  parts.push(`الربح ${num(b.profit)}`);
  if (b.factor !== 1) parts.push(`سعره الخاص ×${num(b.factor)}`);
  parts.push(`النسبة المقفولة ${num(b.percent)}%`);
  if (b.dayRate) parts.push(`سعر يوم التسديد 1$ = ${num(b.dayRate)}`);
  return parts.join(" · ");
}

/** «📋 نسخ التقرير». */
export function earningsReportText(repName: string, audit: RepEarningsAudit, deviceName: (accountId: string) => string, header: string[] = []): string {
  const out = [`🔎 فحص أرباح ${repName} - ${audit.lines.length} سطر`, ...header];
  for (const l of audit.lines) {
    out.push(
      "",
      `• ${deviceName(l.accountId)} | عملية ${l.date} | ظهر ${l.shareDate} | ${l.reasons.map((r) => REASON_LABEL[r]).join(" + ")}`,
      `  المعروض ${num(l.shown)} · الصحيح ${num(l.correct)} · الفرق ${num(l.diff)} ${label(l.currency)}`,
      `  ${baseText(l.base)}`,
      ...(l.reasons.includes("percent") ? [`  ⚠️ النسبة المقفولة ${num(l.base.percent)}%${l.correctAtCurrent !== undefined ? ` - الصحيح بنسبته الآن ${num(l.correctAtCurrent)} ${label(l.currency)}` : ""}`] : []),
      ...(l.twin ? [`  ♊ سُجّلت ${l.row.entry.createdAt} وتكرّر الأصل ${l.twin.createdAt} (${l.twin.gapSeconds} ثانية)`] : []),
    );
  }
  out.push("", `المجموع: ${Object.entries(audit.totals).map(([c, v]) => `${num(v)} ${label(c)}`).join(" · ") || "0"}`);
  return out.join("\n");
}
