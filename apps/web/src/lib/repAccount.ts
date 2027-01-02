/**
 * A representative's account as one running balance (per currency, never mixed): the reset
 * ("تصفير الحساب") cut-off, the professional period statement (today / a month / any range) with
 * opening and closing balances, per-shipment share edits, and deleting a representative. Pure
 * functions only - the page wires them to storage.
 *
 * Balance convention: positive = we owe the representative, negative = he owes us.
 *   device shipment  + his confirmed share (USD; a shared loss is negative)
 *   store invoice    + his commission, − the cash he collected on it
 *   commissionPayout − (we paid him)          cashHandover + (he handed us the cash)
 *   manualCredit     + (bonus)                manualDebit  − (advance/سلفة)
 *   goods            − what enters his warehouse, + what leaves it (repGoods.ts; the operator's screens only)
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { repCollected, type Invoice } from "./invoiceStore";
import type { LedgerByAccount } from "./ledgerStore";
import { computeExpectedShipmentProfit, shipmentProfitMoment } from "./accountingStore";
import { repShareRates } from "./repShareRules";
import { repPriceOf, repProfitUsd } from "./repRates";
import type { WarehouseBook } from "./warehouseStore";
import type {
  RepDeviceCommissionRow,
  Representative,
  RepResetPoint,
  RepSettlementKind,
  RepSettlementList,
  RepStatementDay,
  RepStatementRow,
} from "./repStore";

const EPSILON = 0.000001;

// ---- Reset (بداية جديدة من تاريخ) ----

/** A reset on today's date starts from this very moment (today's earlier records go to the
 * archive); a reset on an earlier date keeps that whole day. */
export function makeRepResetPoint(date: string, now: Date = new Date()): RepResetPoint {
  const today = localDate(now);
  return { date, at: date === today ? now.toISOString() : "" };
}

export function isAfterRepReset(reset: RepResetPoint | undefined, record: { date: string; createdAt: string }): boolean {
  if (!reset) return true;
  if (record.date !== reset.date) return record.date > reset.date;
  return record.createdAt > reset.at;
}

export interface RepRecords {
  deviceRows: RepDeviceCommissionRow[];
  invoices: Invoice[];
  settlements: RepSettlementList;
}

/** Keeps only this rep's records on one side of his reset point - "active" (after it, what the
 * balances and statement use) or "archive" (before it). Other reps' invoices/settlements pass
 * through untouched, so the result can be fed straight into repStore's balance functions. */
export function splitRepRecords(rep: Representative, records: RepRecords, side: "active" | "archive"): RepRecords {
  const keep = (r: { date: string; createdAt: string }) => isAfterRepReset(rep.resetFrom, r) === (side === "active");
  return {
    deviceRows: records.deviceRows.filter((row) => keep(shipmentProfitMoment(row.entry))),
    invoices: records.invoices.filter((inv) => inv.representativeId !== rep.id || keep(inv)),
    settlements: records.settlements.filter((s) => s.representativeId !== rep.id || keep(s)),
  };
}

/**
 * 🔄 «من 0 إلى 0» (his Oct 2026 ask: «اريد تصفير حساب المندوب حتي لا تظهر له اي عملية سابقة»): the
 * rep card's customer lines (what he owes us for his customers, his devices' debts, the operations
 * list, the net) read only the device operations recorded after his reset, like his share does.
 * Nothing is deleted - the customers' own statements still hold every operation. No reset: the
 * same objects come back.
 */
export function ledgerAfterRepReset(reset: RepResetPoint | undefined, ledgerStore: LedgerByAccount): LedgerByAccount {
  if (!reset) return ledgerStore;
  const result: LedgerByAccount = {};
  for (const [accountId, entries] of Object.entries(ledgerStore)) result[accountId] = entries.filter((e) => isAfterRepReset(reset, e));
  return result;
}

/** His book with his customers (repClients.ts) after the reset - the same cut. */
export function bookAfterRepReset<T extends { date: string; createdAt: string }>(reset: RepResetPoint | undefined, book: T[]): T[] {
  return reset ? book.filter((e) => isAfterRepReset(reset, e)) : book;
}

// ---- Display currency ----

/** Turns an amount in `fromCode` into the currencies the operator chose to see (أوقية, سيفا or
 * both), per currency code. `locked` = rates locked on the record itself (a shipment's profit
 * rates, a settlement's rates), preferred over today's. */
export type RepConvert = (amount: number, fromCode: string, locked?: Record<string, number>) => Record<string, number>;

/** No conversion: every amount stays in its own currency. */
export const keepCurrency: RepConvert = (amount, fromCode) => ({ [fromCode]: amount });

/** Rates are "units per 1 USD" (currencyStore.ts). A currency without any known rate is left in
 * its own currency rather than guessed. */
export function makeRepConverter(codes: string[], currentRates: Record<string, number | undefined>): RepConvert {
  const rateOf = (code: string, locked?: Record<string, number>) =>
    code === "USD" ? 1 : (locked?.[code] ?? currentRates[code]);
  return (amount, fromCode, locked) => {
    const result: Record<string, number> = {};
    for (const code of codes) {
      if (code === fromCode) {
        result[code] = amount;
        continue;
      }
      const from = rateOf(fromCode, locked);
      const to = rateOf(code, locked);
      if (!from || !to) return { [fromCode]: amount };
      result[code] = (amount / from) * to;
    }
    return result;
  };
}

// ---- Running balance and period statement ----

const SETTLEMENT_SIGN: Record<RepSettlementKind, 1 | -1> = {
  commissionPayout: -1,
  cashHandover: 1,
  manualCredit: 1,
  manualDebit: -1,
  profitTransfer: -1,
  profitCredit: 1,
};

/** What one statement row does to his balance, per currency (positive = we owe him more) - in
 * each record's own currency, or in the chosen display currencies through `convert`. */
export function repRowDelta(row: RepStatementRow, convert: RepConvert = keepCurrency): Record<string, number> {
  if (row.type === "deleted") return {}; // 🗑️ shown, never counted
  if (row.type === "device") {
    const share = row.row.repShareUsd;
    return share !== undefined && Math.abs(share) > EPSILON ? convert(share, "USD", repShareRates(row.row.entry)) : {};
  }
  if (row.type === "customer") {
    // A renewal on his customer's device is his debt (−); a payment brings it back (+).
    return Math.abs(row.op.amount) > EPSILON ? convert(-row.op.amount, row.op.currency) : {};
  }
  if (row.type === "goods") {
    const out: Record<string, number> = {};
    for (const [code, v] of Object.entries(row.amounts)) add(out, convert(v, code));
    return out;
  }
  if (row.type === "invoice") {
    const net = row.row.commissionAmount - repCollected(row.row.invoice);
    return Math.abs(net) > EPSILON ? convert(net, row.row.invoice.currencyCode) : {};
  }
  const s = row.settlement;
  // His profit moved into his own account changes nothing overall (only a write-off lowers it).
  if (s.kind === "profitTransfer" && s.toDebt) return {};
  return convert(SETTLEMENT_SIGN[s.kind] * s.amount, s.currencyCode, s.rates);
}

/** 📒 His two accounts, kept apart (his Oct 11 2026 rule: «ربحه وحده لا يُخصم مما عليه»):
 * - debt «ما عليه»: renewals on his devices (−), what was paid on them / he handed over (+), the
 *   له / عليه amounts you add by hand, the cash he collected on store sales, and the goods in his warehouse;
 * - profit «ربحه»: his share of each shipment, his store commissions, minus what you paid him in cash.
 * debt + profit = the old single balance (`repRowDelta`), shown only as «الصافي». Positive = له. */
export function repRowSplit(row: RepStatementRow, convert: RepConvert = keepCurrency): { debt: Record<string, number>; profit: Record<string, number> } {
  if (row.type === "deleted") return { debt: {}, profit: {} };
  if (row.type === "device") return { debt: {}, profit: repRowDelta(row, convert) };
  if (row.type === "customer" || row.type === "goods") return { debt: repRowDelta(row, convert), profit: {} };
  if (row.type === "invoice") {
    const code = row.row.invoice.currencyCode;
    const commission = row.row.commissionAmount;
    const paid = repCollected(row.row.invoice);
    return {
      debt: Math.abs(paid) > EPSILON ? convert(-paid, code) : {},
      profit: Math.abs(commission) > EPSILON ? convert(commission, code) : {},
    };
  }
  const s = row.settlement;
  // 💰 out of «ربحه» - into his account in that currency, or written off.
  if (s.kind === "profitTransfer") return { profit: convert(-s.amount, s.currencyCode, s.rates), debt: s.toDebt ? convert(s.amount, s.currencyCode, s.rates) : {} };
  const delta = repRowDelta(row, convert);
  return s.kind === "commissionPayout" || s.kind === "profitCredit" ? { debt: {}, profit: delta } : { debt: delta, profit: {} };
}

/** Which of his two accounts a row moves (an invoice moves both - shown under «ما عليه»). */
export function repRowAccount(row: RepStatementRow): "debt" | "profit" {
  if (row.type === "deleted") return row.account;
  if (row.type === "device") return "profit";
  if (row.type === "settlement" && (row.settlement.kind === "commissionPayout" || row.settlement.kind === "profitTransfer" || row.settlement.kind === "profitCredit")) return "profit";
  return "debt";
}

export type RepPeriodKind = "all" | "day" | "yesterday" | "month" | "custom";

export interface RepPeriod {
  /** yyyy-mm-dd, inclusive; unset = from the beginning. */
  from?: string;
  /** yyyy-mm-dd, inclusive; unset = up to now. */
  to?: string;
}

/** The day before a yyyy-mm-dd day (calendar arithmetic in UTC, so no time zone shifts it). */
export function previousDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! - 1)).toISOString().slice(0, 10);
}

export function repPeriod(kind: RepPeriodKind, today: string, custom: RepPeriod = {}): RepPeriod {
  if (kind === "day") return { from: today, to: today };
  if (kind === "yesterday") {
    const yesterday = previousDay(today);
    return { from: yesterday, to: yesterday };
  }
  if (kind === "month") return { from: `${today.slice(0, 7)}-01`, to: `${today.slice(0, 7)}-31` };
  if (kind === "custom") return { from: custom.from || undefined, to: custom.to || undefined };
  return {};
}

export interface RepPeriodTotals {
  /** Device profit and its split, USD, confirmed shipments only. */
  deviceProfitUsd: number;
  repShareUsd: number;
  ourShareUsd: number;
  /** The same three, in the display currencies (each shipment at its own locked rates). */
  deviceProfit: Record<string, number>;
  repShare: Record<string, number>;
  ourShare: Record<string, number>;
  deviceCount: number;
  pendingCount: number;
  /** Store commissions and the cash he collected on those sales. */
  commissions: Record<string, number>;
  cashCollected: Record<string, number>;
  /** Settlements by kind, per currency. */
  settled: Record<RepSettlementKind, Record<string, number>>;
  /** 📡 His customers' devices: renewals (his debt to us) and what was paid against them. */
  customerCharges: Record<string, number>;
  customerPaid: Record<string, number>;
}

export interface RepPeriodStatement {
  days: RepStatementDay[];
  /** Balance before the period's first day (zero with no `from`). */
  opening: Record<string, number>;
  /** Balance at the end of the period. */
  closing: Record<string, number>;
  totals: RepPeriodTotals;
  /** Balance right after each row (newest-first lists read it top-down), keyed by row type+id. */
  balanceAfter: Record<string, Record<string, number>>;
  /** 📒 The same, his two accounts apart (repRowSplit): «ما عليه» and «ربحه». */
  debt: { opening: Record<string, number>; closing: Record<string, number>; after: Record<string, Record<string, number>> };
  profit: { opening: Record<string, number>; closing: Record<string, number>; after: Record<string, Record<string, number>> };
}

function add(target: Record<string, number>, delta: Record<string, number>) {
  for (const [code, value] of Object.entries(delta)) target[code] = (target[code] ?? 0) + value;
}

export function repRowKey(row: RepStatementRow): string {
  return `${row.type}-${row.id}`;
}

/** Cuts the daily statement (repStore.ts's buildRepDailyStatement, newest first) to one period,
 * with the balance carried in from before it, the balance at its end, the balance after every
 * row, and the period's totals. */
export function buildRepPeriodStatement(
  allDays: RepStatementDay[],
  period: RepPeriod,
  convert: RepConvert = keepCurrency,
): RepPeriodStatement {
  const opening: Record<string, number> = {};
  const running: Record<string, number> = {};
  const balanceAfter: Record<string, Record<string, number>> = {};
  const debtOpening: Record<string, number> = {};
  const debtRunning: Record<string, number> = {};
  const debtAfter: Record<string, Record<string, number>> = {};
  const profitOpening: Record<string, number> = {};
  const profitRunning: Record<string, number> = {};
  const profitAfter: Record<string, Record<string, number>> = {};
  const totals: RepPeriodTotals = {
    deviceProfitUsd: 0,
    repShareUsd: 0,
    ourShareUsd: 0,
    deviceProfit: {},
    repShare: {},
    ourShare: {},
    deviceCount: 0,
    pendingCount: 0,
    commissions: {},
    cashCollected: {},
    settled: { commissionPayout: {}, cashHandover: {}, manualCredit: {}, manualDebit: {}, profitTransfer: {}, profitCredit: {} },
    customerCharges: {},
    customerPaid: {},
  };
  const days: RepStatementDay[] = [];

  // Oldest first to carry the balance forward; rows within a day oldest first too.
  for (const day of [...allDays].reverse()) {
    if (period.to && day.date > period.to) continue;
    const rows = [...day.rows].reverse();
    if (period.from && day.date < period.from) {
      for (const row of rows) {
        add(opening, repRowDelta(row, convert));
        const split = repRowSplit(row, convert);
        add(debtOpening, split.debt);
        add(profitOpening, split.profit);
      }
      continue;
    }
    if (days.length === 0) {
      Object.assign(running, opening);
      Object.assign(debtRunning, debtOpening);
      Object.assign(profitRunning, profitOpening);
    }
    for (const row of rows) {
      add(running, repRowDelta(row, convert));
      balanceAfter[repRowKey(row)] = { ...running };
      const split = repRowSplit(row, convert);
      add(debtRunning, split.debt);
      add(profitRunning, split.profit);
      debtAfter[repRowKey(row)] = clean(debtRunning);
      profitAfter[repRowKey(row)] = clean(profitRunning);
      if (row.type === "device") {
        totals.deviceCount += 1;
        if (row.row.repShareUsd !== undefined && row.row.ourShareUsd !== undefined) {
          const locked = row.row.entry.profitCurrencyRates;
          totals.deviceProfitUsd += row.row.profit.profitUsd ?? 0;
          totals.repShareUsd += row.row.repShareUsd;
          totals.ourShareUsd += row.row.ourShareUsd;
          add(totals.deviceProfit, convert(row.row.profit.profitUsd ?? 0, "USD", locked));
          add(totals.repShare, convert(row.row.repShareUsd, "USD", repShareRates(row.row.entry)));
          add(totals.ourShare, convert(row.row.ourShareUsd, "USD", locked));
        } else if (row.row.profit.status === "pending") {
          totals.pendingCount += 1;
        }
      } else if (row.type === "customer") {
        if (row.op.amount > 0) add(totals.customerCharges, convert(row.op.amount, row.op.currency));
        else add(totals.customerPaid, convert(-row.op.amount, row.op.currency));
      } else if (row.type === "invoice") {
        const code = row.row.invoice.currencyCode;
        add(totals.commissions, convert(row.row.commissionAmount, code));
        const held = repCollected(row.row.invoice);
        if (Math.abs(held) > EPSILON) add(totals.cashCollected, convert(held, code));
      } else if (row.type === "settlement") {
        const st = row.settlement;
        add(totals.settled[st.kind], convert(st.amount, st.currencyCode, st.rates));
      }
    }
    days.push(day);
  }
  if (days.length === 0) {
    Object.assign(running, opening);
    Object.assign(debtRunning, debtOpening);
    Object.assign(profitRunning, profitOpening);
  }
  return {
    days: days.reverse(),
    opening: clean(opening),
    closing: clean(running),
    totals,
    balanceAfter,
    debt: { opening: clean(debtOpening), closing: clean(debtRunning), after: debtAfter },
    profit: { opening: clean(profitOpening), closing: clean(profitRunning), after: profitAfter },
  };
}

function clean(values: Record<string, number>): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [code, value] of Object.entries(values)) if (Math.abs(value) > EPSILON) result[code] = value;
  return result;
}

// ---- 📈 His devices' profit, one line per shipment ----

export interface RepProfitItem {
  accountId: string;
  entryId: string;
  /** The day the profit counts on (Starlink paid), or the sale day while still D. */
  date: string;
  /** What the customer was charged, in its own currency. */
  saleAmount: number;
  saleCurrency: string;
  /** USD; confirmed shipments only. */
  saleUsd?: number;
  costUsd?: number;
  profitUsd: number;
  shareUsd: number;
  percent: number;
  /** The shipment's locked rates (for showing USD in أوقية / سيفا). */
  rates?: Record<string, number>;
}

export interface RepProfitBreakdown {
  /** Starlink paid: real profit and his real share - newest first. */
  confirmed: RepProfitItem[];
  /** Still D: expected profit and his expected share (not owed yet) - newest first. */
  expected: RepProfitItem[];
  /** D shipments whose expected profit can't be known yet (no cost or rate). */
  unknownCount: number;
  /** Totals in the display currencies (each shipment at its own locked rates). */
  confirmedProfit: Record<string, number>;
  confirmedShare: Record<string, number>;
  expectedProfit: Record<string, number>;
  expectedShare: Record<string, number>;
}

/** His wish (Oct 2026): «تظهر ربحه والمتوقع ومن أي جهاز بتفاصيل ليست مختلطة» - each shipment on
 * his devices on its own line, confirmed and expected (D) apart, each with its totals. */
export function repProfitBreakdown(rows: RepDeviceCommissionRow[], convert: RepConvert = keepCurrency): RepProfitBreakdown {
  const result: RepProfitBreakdown = {
    confirmed: [],
    expected: [],
    unknownCount: 0,
    confirmedProfit: {},
    confirmedShare: {},
    expectedProfit: {},
    expectedShare: {},
  };
  for (const row of rows) {
    const { entry, profit, percent } = row;
    const rates = entry.profitCurrencyRates;
    const base = { accountId: row.accountId, entryId: entry.id, date: shipmentProfitMoment(entry).date, saleAmount: entry.amount, saleCurrency: entry.currency, percent, ...(rates ? { rates } : {}) };
    if (profit.status === "computed" && row.repShareUsd !== undefined) {
      const item: RepProfitItem = { ...base, saleUsd: profit.saleValueUsd, costUsd: profit.starlinkCostUsd, profitUsd: profit.profitUsd ?? 0, shareUsd: row.repShareUsd };
      result.confirmed.push(item);
      add(result.confirmedProfit, convert(item.profitUsd, "USD", rates));
      add(result.confirmedShare, convert(item.shareUsd, "USD", repShareRates(entry)));
      continue;
    }
    if (profit.status !== "pending") continue;
    const expected = computeExpectedShipmentProfit(entry);
    if (expected.status !== "expected" || expected.profitUsd === undefined || row.expectedRepShareUsd === undefined) {
      result.unknownCount += 1;
      continue;
    }
    // 💼 with «السعر للمندوب» the expected profit is HIS (sale − that price), never the real one
    const hisExpected = repPriceOf(entry) !== undefined ? repProfitUsd(entry, expected.profitUsd) : expected.profitUsd;
    const item: RepProfitItem = { ...base, profitUsd: hisExpected, shareUsd: row.expectedRepShareUsd };
    result.expected.push(item);
    add(result.expectedProfit, convert(item.profitUsd, "USD"));
    add(result.expectedShare, convert(item.shareUsd, "USD"));
  }
  const newestFirst = (a: RepProfitItem, b: RepProfitItem) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  result.confirmed.sort(newestFirst);
  result.expected.sort(newestFirst);
  return result;
}

// ---- Editing a past shipment's share ----

export interface ShipmentRepPatch {
  /** Another representative, or null to take the shipment off any representative. */
  representativeId: string | null;
  percent: number;
  sharesLosses: boolean;
}

/** Re-attributes one shipment: its percent / loss-sharing, or another representative (or none).
 * Only that one entry changes - every other shipment keeps its own locked snapshot. */
export function setShipmentRepShare(
  ledgerStore: LedgerByAccount,
  accountId: string,
  entryId: string,
  patch: ShipmentRepPatch,
): { ok: true; ledgerStore: LedgerByAccount } | { ok: false; message: string } {
  const entries = ledgerStore[accountId];
  const entry = entries?.find((e) => e.id === entryId);
  if (!entries || !entry || entry.kind !== "debit") return { ok: false, message: "الشحنة غير موجودة" };
  if (patch.representativeId && (!Number.isFinite(patch.percent) || patch.percent < 0 || patch.percent > 100)) {
    return { ok: false, message: "النسبة يجب أن تكون بين 0 و 100" };
  }
  // 💱 his own rates (repRates.ts) stay only while the shipment stays his
  // 💼 «السعر للمندوب» is the same: it belongs to that rep alone
  const { representativeRates: rates, representativePriceUsd: price, ...base } = entry;
  const sameRep = patch.representativeId === entry.representativeId;
  const keepRates = rates && sameRep ? { representativeRates: rates } : {};
  const keepPrice = price !== undefined && sameRep ? { representativePriceUsd: price } : {};
  const updated = patch.representativeId
    ? {
        ...base,
        ...keepRates,
        ...keepPrice,
        representativeId: patch.representativeId,
        representativeCommissionPercent: patch.percent,
        representativeSharesLosses: patch.sharesLosses || undefined,
      }
    : { ...base, representativeId: undefined, representativeCommissionPercent: undefined, representativeSharesLosses: undefined };
  return { ok: true, ledgerStore: { ...ledgerStore, [accountId]: entries.map((e) => (e.id === entryId ? updated : e)) } };
}

// ---- Deleting a representative ----

export interface RepDeletionPlan {
  settlements: RepSettlementList;
  /** Their linked cash entries (cashStore sourceId) go with them. */
  removedSettlementIds: string[];
  ledgerStore: LedgerByAccount;
  invoices: Invoice[];
  accounts: StarlinkAccountSummary[];
  /** 🛒 Store sales whose money was with the rep: it becomes the invoice's own cash (syncInvoiceCash). */
  cashInvoiceIds: string[];
  /** 🏬 His warehouses, now ours. */
  warehouses: WarehouseBook;
  counts: { settlements: number; shipments: number; invoices: number; devices: number };
  /** 💵 That store money, by currency. */
  storeCash: Record<string, number>;
}

/** Everything deleting a representative removes: his settlements, his share of every shipment
 * and store sale (their whole profit becomes ours), and his link on devices - the devices
 * themselves stay, just without a representative. */
export function planRepDeletion(
  repId: string,
  data: { settlements: RepSettlementList; ledgerStore: LedgerByAccount; invoices: Invoice[]; accounts: StarlinkAccountSummary[]; warehouses?: WarehouseBook },
): RepDeletionPlan {
  const removedSettlementIds = data.settlements.filter((s) => s.representativeId === repId).map((s) => s.id);
  let shipments = 0;
  const ledgerStore: LedgerByAccount = {};
  for (const [accountId, entries] of Object.entries(data.ledgerStore)) {
    ledgerStore[accountId] = entries.map((entry) => {
      if (entry.representativeId !== repId) return entry;
      shipments += 1;
      const { representativeRates: _rates, representativePriceUsd: _price, ...rest } = entry;
      return { ...rest, representativeId: undefined, representativeCommissionPercent: undefined, representativeSharesLosses: undefined };
    });
  }
  // 💵 The money of a sale from his warehouse entered الكاش through his settlements («استلمت منه»), which go with him.
  // It must not vanish: from here it is the invoice's own cash, as for every sale without a rep.
  const cashInvoiceIds: string[] = [];
  const storeCash: Record<string, number> = {};
  let invoiceCount = 0;
  const invoices = data.invoices.map((inv) => {
    if (inv.representativeId !== repId) return inv;
    invoiceCount += 1;
    const held = inv.paidTo === "rep" ? inv.paidAmount : inv.refundFrom === "rep" ? -(inv.refund ?? 0) : 0;
    if (held !== 0) {
      cashInvoiceIds.push(inv.id);
      storeCash[inv.currencyCode] = (storeCash[inv.currencyCode] ?? 0) + held;
    }
    const { repShare: _share, paidTo: _paidTo, refundFrom: _from, ...rest } = inv;
    return { ...rest, representativeId: undefined, representativeCommissionPercent: undefined };
  });
  let devices = 0;
  const accounts = data.accounts.map((account) => {
    if (account.representativeId !== repId) return account;
    devices += 1;
    return { ...account, representativeId: undefined };
  });
  return {
    settlements: data.settlements.filter((s) => s.representativeId !== repId),
    removedSettlementIds,
    ledgerStore,
    invoices,
    accounts,
    cashInvoiceIds,
    storeCash,
    warehouses: Object.fromEntries(
      Object.entries(data.warehouses ?? {}).map(([id, w]) => {
        if (w.repId !== repId) return [id, w];
        const { repId: _rep, commissionMode: _mode, commissionValue: _value, commissionCurrency: _currency, repSince: _since, ...rest } = w;
        return [id, { ...rest, updatedAt: new Date().toISOString() }];
      }),
    ),
    counts: { settlements: removedSettlementIds.length, shipments, invoices: invoiceCount, devices },
  };
}

function localDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * ⚖️ «الصافي»: what the rep owes us for his customers (per currency, converted at today's rate into
 * the page's display currency) minus what we owe him (his share balance, already in it). + = he
 * owes us, − = we owe him. Shown beside the two figures, never stored.
 */
export function repNetPosition(owedForClients: Record<string, number>, shareBalance: Record<string, number>, convert: RepConvert): Record<string, number> {
  const net: Record<string, number> = {};
  for (const [code, amount] of Object.entries(owedForClients)) {
    for (const [to, value] of Object.entries(convert(amount, code))) net[to] = (net[to] ?? 0) + value;
  }
  for (const [code, amount] of Object.entries(shareBalance)) net[code] = (net[code] ?? 0) - amount;
  return Object.fromEntries(Object.entries(net).filter(([, v]) => Math.abs(v) > 0.005));
}
