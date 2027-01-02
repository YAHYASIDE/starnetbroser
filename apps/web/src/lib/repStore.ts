/**
 * Sales representatives (مندوبو مبيعات - عمولة): each one earns a commission percentage on every
 * sale invoice attributed to them (see invoiceStore.ts's Invoice.representativeId), and may also
 * be the one who physically collects cash from the customer and hands it to the operator later -
 * so besides the registry itself, this module tracks two independent running balances per rep:
 * cash they're currently holding (collected but not yet handed over) and commission the operator
 * still owes them (accrued but not yet paid out). Both are settled via RepSettlement records,
 * exactly like ledgerStore.ts's own debit/credit entries settle a device's balance - never by
 * mutating a running total directly, so every settlement stays a reviewable, deletable record.
 */

import { carryBase, rememberBase, writeMerged } from "./storeMerge";
import { stampList, type Authored } from "./authorMark";
import { currentAuthor } from "./authorName";
import { Invoice, invoiceRepCommission, repCollected } from "./invoiceStore";
import type { RepGoodsRow } from "./repGoods";
import { deletedDay, noteDeletions, settlementDeletions, type DeletedOp } from "./deletedOps";
import { LedgerByAccount, LedgerCurrency, LedgerEntry } from "./ledgerStore";
import { computeExpectedShipmentProfit, computeShipmentProfit, shipmentProfitDate, shipmentProfitMoment, ShipmentProfit } from "./accountingStore";
import { repCostFactor, repCostUsd, repPriceOf, repProfitUsd, type RepRatePlan } from "./repRates";
import { shipmentTax } from "./repPrice";
import { burnedHisProfitUsd, rulesApply } from "./repShareRules";

export interface Representative {
  id: string;
  name: string;
  phone?: string;
  /** Percentage of each sale invoice's total (e.g. 5 for 5%) - the current/default rate offered
   * to new invoices; an already-created invoice keeps its own locked snapshot (see
   * Invoice.representativeCommissionPercent) so changing this later never rewrites past
   * commission. */
  commissionPercent: number;
  /** When true the rep also carries their percent of a device shipment's LOSS (a negative share
   * that reduces what we owe them). Off by default: the operator carries every loss alone. Locked
   * onto each shipment at creation (LedgerEntry.representativeSharesLosses), like the percent. */
  sharesLosses?: boolean;
  /** His color: every card of his devices is lightly tinted with it (REP_COLORS). */
  color?: string;
  /** "تصفير الحساب" - a fresh start: only records after this point count toward his balances and
   * statement; older ones stay untouched, shown in the archive (see repAccount.ts). */
  resetFrom?: RepResetPoint;
  /** 🗄 His earlier resets, oldest first (lib/repResets.ts): each one closes a saved version of his
   * account; «↩️» goes back to the one before the current reset, never further. */
  resetHistory?: RepResetPoint[];
  /** 🔒 «زبائنه عنده فقط» (his Oct 2026 choice, lib/repSeparation.ts): this rep's customers are hidden
   * from every operator screen - his devices show under his name, the operator records only on
   * him. Hidden, never deleted; turning it off brings everything back. */
  customersHidden?: boolean;
  /** 👥 «زبائنه يبقون عندي» (his Oct 27 2026 choice): the customers of his devices stay the operator's -
   * never moved to him by themselves - so the renewals on them are the customer's debt (the rep keeps his
   * percent of the profit). Off = his devices' customers become his, the debt his (repClients.ts). */
  customersStay?: boolean;
  /** 📄 «كشف بعد كل عملية» (his Oct 29 2026 choice, per rep): every new operation on what he owes sends him his
   * statement with the last 10 operations as a PDF in the reps bot (RepAutoStatementRunner). */
  autoStatement?: boolean;
  /** ISO time «📄 كشف بعد كل عملية» was turned on - every operation recorded from then on is sent (Oct 30 2026: an
   * operation right after turning it on was taken as «already there» and never sent). */
  autoStatementSince?: string;
  /** 💱 «عملته»: the currency we deal with him in (lib/partyCurrency.ts). Absent = automatic, from
   * most of his devices' operations. */
  defaultCurrency?: LedgerCurrency;
  /** 🛂 «نسبة التوثيق»: his percent of each travel-registration price (his Oct 2026 choice - its own
   * percent, not the renewal one). Locked onto each price when saved (lib/travelBook.ts). */
  travelPercent?: number;
  /** 💱 «سعر المندوب» (lib/repRates.ts): his own dollar rate in أوقية / سيفا from a day on - locked
   * onto his shipments; his profit counts Starlink's cost at it. */
  usdRates?: RepRatePlan;
  /** 🔑 «صلاحياته» (lib/repPermissions.ts): the features his phone opens, chosen before each copy.
   * Absent = what every rep had before (the base list). */
  permissions?: string[];
  createdAt: string;
  updatedAt: string;
}

/** Records dated after `date`, or on `date` and created after `at` ("" = the whole day counts). */
export interface RepResetPoint {
  date: string;
  at: string;
}

/** representativeId -> Representative. */
export type RepresentativeStore = Record<string, Representative>;

const REPS_KEY = "starnet_representatives_v1";

export function loadRepresentativeStore(): RepresentativeStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(REPS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return parsed as RepresentativeStore;
  } catch {
    return {};
  }
}

export function saveRepresentativeStore(store: RepresentativeStore): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(REPS_KEY, JSON.stringify(keepPermissions(store, loadRepresentativeStore())));
}

/** 🔑 A screen holding an older copy of the reps never drops the permissions chosen meanwhile
 * (RepPermissionsSheet saves them on its own) - a list, once set, is only ever replaced by another. */
export function keepPermissions(next: RepresentativeStore, saved: RepresentativeStore): RepresentativeStore {
  let out = next;
  for (const [id, rep] of Object.entries(next)) {
    const kept = saved[id]?.permissions;
    if (rep.permissions === undefined && kept) out = { ...out, [id]: { ...rep, permissions: kept } };
  }
  return out;
}

// ---- Pure logic below - independent of localStorage, so this is what is actually unit-tested. ----

export function getRepresentative(store: RepresentativeStore, id: string | undefined): Representative | undefined {
  if (!id) return undefined;
  return store[id];
}

/** Every representative, sorted by name (Arabic-aware) for a stable, predictable picker list. */
export function listRepresentatives(store: RepresentativeStore): Representative[] {
  return Object.values(store).sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

export interface CreateRepresentativeInput {
  name: string;
  phone?: string;
  commissionPercent: number;
  sharesLosses?: boolean;
  color?: string;
  /** Left out = keep his current one; `undefined` given = back to automatic. */
  defaultCurrency?: LedgerCurrency;
}

/** The colors a rep can be given (light tints on his devices' cards). */
export const REP_COLORS = ["#1668e3", "#0e9f6e", "#e0294a", "#ea6a0c", "#7c3aed", "#0891b2", "#db2777", "#b7791f"];

/** A color from REP_COLORS (or any "#rrggbb"), else undefined. */
export function normalizeRepColor(color: string | undefined): string | undefined {
  const value = color?.trim().toLowerCase();
  return value && /^#[0-9a-f]{6}$/.test(value) ? value : undefined;
}

export function createRepresentative(
  store: RepresentativeStore,
  input: CreateRepresentativeInput,
): { store: RepresentativeStore; representative: Representative } {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `rep-${Date.now()}-${Math.random()}`;
  const now = new Date().toISOString();
  const representative: Representative = {
    id,
    name: input.name.trim(),
    phone: input.phone?.trim() || undefined,
    commissionPercent: Math.max(0, input.commissionPercent),
    sharesLosses: input.sharesLosses || undefined,
    color: normalizeRepColor(input.color),
    defaultCurrency: input.defaultCurrency,
    createdAt: now,
    updatedAt: now,
  };
  return { store: { ...store, [id]: representative }, representative };
}

export function updateRepresentative(
  store: RepresentativeStore,
  id: string,
  patch: CreateRepresentativeInput,
): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  const updated: Representative = {
    ...existing,
    name: patch.name.trim(),
    phone: patch.phone?.trim() || undefined,
    commissionPercent: Math.max(0, patch.commissionPercent),
    sharesLosses: patch.sharesLosses || undefined,
    color: normalizeRepColor(patch.color),
    defaultCurrency: "defaultCurrency" in patch ? patch.defaultCurrency : existing.defaultCurrency,
    updatedAt: new Date().toISOString(),
  };
  return { ...store, [id]: updated };
}

/** 🔑 Saves the features he chose for this rep (lib/repPermissions.ts). */
export function setRepPermissions(store: RepresentativeStore, id: string, permissions: string[]): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  return { ...store, [id]: { ...existing, permissions: [...permissions].sort(), updatedAt: new Date().toISOString() } };
}

/** 🛂 Sets (or clears, with undefined) a rep's travel-registration percent. */
export function setRepTravelPercent(store: RepresentativeStore, id: string, percent: number | undefined): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  const { travelPercent: _was, ...rest } = existing;
  const valid = percent !== undefined && Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : undefined;
  return { ...store, [id]: { ...rest, ...(valid !== undefined ? { travelPercent: valid } : {}), updatedAt: new Date().toISOString() } };
}

/** Turns «🔒 زبائنه عنده فقط» on or off for one rep. */
export function setRepCustomersHidden(store: RepresentativeStore, id: string, hidden: boolean): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  const { customersHidden: _was, ...rest } = existing;
  return { ...store, [id]: { ...rest, ...(hidden ? { customersHidden: true } : {}), updatedAt: new Date().toISOString() } };
}

/** Turns «👥 زبائنه يبقون عندي» on or off for one rep - on also shows his customers again (they are the
 * operator's, nothing to hide). */
export function setRepCustomersStay(store: RepresentativeStore, id: string, stay: boolean): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  const { customersStay: _was, customersHidden: hidden, ...rest } = existing;
  return {
    ...store,
    [id]: { ...rest, ...(stay ? { customersStay: true } : hidden ? { customersHidden: true } : {}), updatedAt: new Date().toISOString() },
  };
}

/** Turns «📄 كشف بعد كل عملية» on or off for one rep. */
export function setRepAutoStatement(store: RepresentativeStore, id: string, on: boolean): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  const { autoStatement: _was, autoStatementSince: _since, ...rest } = existing;
  const now = new Date().toISOString();
  return { ...store, [id]: { ...rest, ...(on ? { autoStatement: true, autoStatementSince: now } : {}), updatedAt: now } };
}

/** 💱 Sets (or, with null, removes) his own rates. The shipments are stamped separately
 * (repRates.stampRepRates). */
export function setRepRates(store: RepresentativeStore, id: string, plan: RepRatePlan | null): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  const { usdRates: _was, ...rest } = existing;
  return { ...store, [id]: { ...rest, ...(plan ? { usdRates: plan } : {}), updatedAt: new Date().toISOString() } };
}

export function setRepresentativeReset(
  store: RepresentativeStore,
  id: string,
  resetFrom: RepResetPoint | undefined,
): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  return { ...store, [id]: { ...existing, resetFrom, updatedAt: new Date().toISOString() } };
}

/** 🗄 Sets his current reset and his saved earlier ones together (lib/repResets.ts). */
export function setRepresentativeResets(
  store: RepresentativeStore,
  id: string,
  resets: Pick<Representative, "resetFrom" | "resetHistory">,
): RepresentativeStore {
  const existing = store[id];
  if (!existing) return store;
  const { resetFrom: _f, resetHistory: _h, ...rest } = existing;
  return {
    ...store,
    [id]: { ...rest, ...(resets.resetFrom ? { resetFrom: resets.resetFrom } : {}), ...(resets.resetHistory?.length ? { resetHistory: resets.resetHistory } : {}), updatedAt: new Date().toISOString() },
  };
}

export function deleteRepresentative(store: RepresentativeStore, id: string): RepresentativeStore {
  const next = { ...store };
  delete next[id];
  return next;
}

/** "cashHandover"/"commissionPayout" settle the two invoice-derived balances below.
 * "manualCredit"/"manualDebit" are free-standing adjustments with no invoice behind them at all
 * (a bonus, an advance/سلفة, a correction) - "credit" adds to what the operator owes the rep,
 * "debit" adds to what the rep owes the operator, exactly like the other two settlement kinds'
 * own direction. */
/** «profitTransfer» (his Oct 12 2026 ask, lib/repWallets.ts): his profit leaves «ربحه» - into his
 * account in that currency (`toDebt`: it lowers what he owes / is kept for him) or written off
 * («تصفير الربح» without moving money). No money moves in «حسابي» either way. */
/** «profitCredit» (his Oct 12 2026 report «حساب الربح لا يمكن تصفيره»): له in «ربحه» - added to his profit,
 * no money moves (the way to bring a profit that went below 0 back to 0). */
export type RepSettlementKind = "cashHandover" | "commissionPayout" | "manualCredit" | "manualDebit" | "profitTransfer" | "profitCredit";

export interface RepSettlement extends Authored {
  id: string;
  representativeId: string;
  kind: RepSettlementKind;
  amount: number;
  currencyCode: string;
  date: string;
  note?: string;
  /** Exchange rates (units per 1 USD) locked when it was recorded - used only to show it in
   * another currency (repAccount.ts's converter), never to change its own amount. */
  rates?: Record<string, number>;
  /** The bank / wallet of «حسابي» (moneyAccounts.ts) the money went through - set when it was
   * recorded from a bank notification; that account's balance moves with it. */
  accountId?: string;
  /** profitTransfer only: true = put into his account in `currencyCode`; absent = written off. */
  toDebt?: boolean;
  /** 🤲 The rest of a sum he handed over (see LedgerEntry.handoverId). */
  handoverId?: string;
  /** 💱 «سعر البديل» (his Oct 22 2026 ask): this money went into his account of another currency -
   * `toAmount toCurrency` at «1,000 سيفا = rate أوقية» (locked; see repSwap.ts). */
  swap?: { toAmount: number; toCurrency: string; rate: number; toLedgerName?: string };
  /** 🔒 The money-bot message it came from (RepRequest.botId) - one bot message is recorded once. */
  botId?: string;
  /** 📉 His share of a business loss / expense (businessExpenses.ts) - removed with it. */
  expenseId?: string;
  /** 🏬 It belongs to his account in the store, not to that of his devices (repStoreAccount.ts). */
  store?: boolean;
  /** manualDebit only: what he borrowed left الكاش (written from «كلاص» / the icons) - its الكاش entry goes with it. */
  fromCash?: boolean;
  /** 🧾 The bank receipt it was recorded from (lib/receiptMoney.ts). */
  receiptRef?: string;
  createdAt: string;
}

export type RepSettlementList = RepSettlement[];

const SETTLEMENTS_KEY = "starnet_rep_settlements_v1";

export function loadRepSettlements(): RepSettlementList {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SETTLEMENTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? rememberBase(parsed as RepSettlementList, raw) : [];
  } catch {
    return [];
  }
}

export function saveRepSettlements(settlements: RepSettlementList): void {
  if (typeof window === "undefined") return;
  // 🛡️ never writes over rep operations that arrived after this copy was loaded (storeMerge.ts)
  const { stored, before } = writeMerged(SETTLEMENTS_KEY, settlements, (merged, prev) => stampList(prev, merged, currentAuthor(), { money: true }));
  // 🗑️ a deleted rep operation stays in his statement (lib/deletedOps.ts)
  noteDeletions(settlementDeletions(before, stored, new Date().toISOString()));
}

export interface RecordRepSettlementInput {
  representativeId: string;
  kind: RepSettlementKind;
  amount: number;
  currencyCode: string;
  date: string;
  note?: string;
  rates?: Record<string, number>;
  /** The bank / wallet of «حسابي» the money went through (that account's balance moves with it). */
  accountId?: string;
  /** profitTransfer only (see RepSettlement.toDebt). */
  toDebt?: boolean;
  handoverId?: string;
  swap?: RepSettlement["swap"];
  botId?: string;
  /** 🏬 His account in the store (see RepSettlement.store). On an edit: absent = as it was. */
  store?: boolean;
  fromCash?: boolean;
  receiptRef?: string;
  /** The operation's own id: handed over again it finds itself. */
  id?: string;
}

export type RecordRepSettlementResult =
  | { ok: true; settlements: RepSettlementList; settlement: RepSettlement }
  | { ok: false; message: string };

export function recordRepSettlement(
  settlements: RepSettlementList,
  input: RecordRepSettlementInput,
): RecordRepSettlementResult {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, message: "المبلغ يجب أن يكون أكبر من صفر" };
  }
  const settlement: RepSettlement = {
    id: input.id ?? (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `rep-settle-${Date.now()}-${Math.random()}`),
    representativeId: input.representativeId,
    kind: input.kind,
    amount: input.amount,
    currencyCode: input.currencyCode,
    date: input.date,
    note: input.note?.trim() || undefined,
    rates: input.rates,
    ...(input.accountId ? { accountId: input.accountId } : {}),
    ...(input.kind === "profitTransfer" && input.toDebt ? { toDebt: true } : {}),
    ...(input.handoverId ? { handoverId: input.handoverId } : {}),
    ...(input.swap ? { swap: input.swap } : {}),
    ...(input.botId ? { botId: input.botId } : {}),
    ...(input.store ? { store: true } : {}),
    ...(input.kind === "manualDebit" && input.fromCash ? { fromCash: true } : {}),
    ...(input.receiptRef ? { receiptRef: input.receiptRef } : {}),
    createdAt: new Date().toISOString(),
  };
  return { ok: true, settlements: [...settlements, settlement], settlement };
}

export type UpdateRepSettlementInput = Omit<RecordRepSettlementInput, "representativeId">;

/** Edits a settlement in place (same id/creation time, same validation) - the caller re-posts its
 * linked cash entry. */
export function updateRepSettlement(
  settlements: RepSettlementList,
  id: string,
  input: UpdateRepSettlementInput,
): RecordRepSettlementResult {
  const existing = settlements.find((s) => s.id === id);
  if (!existing) return { ok: false, message: "العملية غير موجودة" };
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, message: "المبلغ يجب أن يكون أكبر من صفر" };
  }
  const settlement: RepSettlement = {
    ...existing,
    kind: input.kind,
    amount: input.amount,
    currencyCode: input.currencyCode,
    date: input.date,
    note: input.note?.trim() || undefined,
    // Rates stay locked from creation; only a newly needed currency's rate is added.
    rates: input.rates || existing.rates ? { ...input.rates, ...existing.rates } : undefined,
    ...(input.store !== undefined ? { store: input.store || undefined } : {}),
    // the store's form says where the money is; the others never touched it
    ...(input.store !== undefined && "accountId" in input ? { accountId: input.accountId } : {}),
  };
  return { ok: true, settlements: settlements.map((s) => (s.id === id ? settlement : s)), settlement };
}

export function deleteRepSettlement(settlements: RepSettlementList, id: string): RepSettlementList {
  return carryBase(settlements, settlements.filter((s) => s.id !== id));
}

/** The records deleted together with `id`: a 💱 «سعر البديل» payment (repSwap.ts) is one record
 * in three (the money and its «حُوّلت» out/into) - deleting any of them deletes all three. */
export function linkedSettlementIds(settlements: RepSettlementList, id: string): string[] {
  const handoverId = settlements.find((s) => s.id === id)?.handoverId;
  if (!handoverId) return [id];
  const group = settlements.filter((s) => s.handoverId === handoverId);
  return group.some((s) => s.swap) ? group.map((s) => s.id) : [id];
}

/** Cash the representative has personally collected from customers on sale invoices attributed to
 * them (their own paidAmount at the moment of sale), minus whatever they've already handed over
 * (a "cashHandover" settlement) - per currency, never mixed. A positive figure is money still in
 * the rep's pocket, owed back to the operator. */
export function computeRepCashHeldByCurrency(
  representativeId: string,
  invoices: Invoice[],
  settlements: RepSettlementList,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const inv of invoices) {
    if (inv.representativeId !== representativeId) continue;
    const held = repCollected(inv);
    if (held === 0) continue;
    result[inv.currencyCode] = (result[inv.currencyCode] ?? 0) + held;
  }
  for (const s of settlements) {
    if (s.representativeId !== representativeId || s.kind !== "cashHandover") continue;
    result[s.currencyCode] = (result[s.currencyCode] ?? 0) - s.amount;
  }
  return result;
}

/** Commission accrued on every sale invoice attributed to this representative (using each
 * invoice's own LOCKED commissionPercent snapshot, never the representative's current rate),
 * minus whatever's already been paid out (a "commissionPayout" settlement) - per currency, never
 * mixed. A positive figure is what the operator still owes the representative. */
export function computeRepCommissionOwedByCurrency(
  representativeId: string,
  invoices: Invoice[],
  settlements: RepSettlementList,
  deviceCommissions: RepDeviceCommissionRow[] = [],
): Record<string, number> {
  const result: Record<string, number> = {};
  addDeviceShares(result, deviceCommissions);
  for (const inv of invoices) {
    if (inv.representativeId !== representativeId) continue;
    const commission = invoiceRepCommission(inv);
    if (commission === undefined || Math.abs(commission) < 0.000001) continue;
    result[inv.currencyCode] = (result[inv.currencyCode] ?? 0) + commission;
  }
  for (const s of settlements) {
    if (s.representativeId !== representativeId) continue;
    if (s.kind === "commissionPayout" || s.kind === "profitTransfer") result[s.currencyCode] = (result[s.currencyCode] ?? 0) - s.amount;
    else if (s.kind === "profitCredit") result[s.currencyCode] = (result[s.currencyCode] ?? 0) + s.amount;
  }
  return result;
}

/** Free-standing manual adjustments only (see RepSettlementKind) - never touches the two
 * invoice-derived balances above. Per currency, positive = the operator still owes the rep this
 * extra amount (a bonus), negative = the rep still owes the operator (an unpaid advance/سلفة). */
export function computeRepManualBalanceByCurrency(
  representativeId: string,
  settlements: RepSettlementList,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const s of settlements) {
    if (s.representativeId !== representativeId) continue;
    if (s.kind === "manualCredit") result[s.currencyCode] = (result[s.currencyCode] ?? 0) + s.amount;
    else if (s.kind === "manualDebit") result[s.currencyCode] = (result[s.currencyCode] ?? 0) - s.amount;
    // His profit put into his account counts there like an amount added for him.
    else if (s.kind === "profitTransfer" && s.toDebt) result[s.currencyCode] = (result[s.currencyCode] ?? 0) + s.amount;
  }
  return result;
}

/** Total commission ever accrued for this rep, per currency - deliberately gross (never nets out
 * a "commissionPayout" settlement), for a "ملخص ربحه" summary distinct from what's CURRENTLY
 * owed (computeRepCommissionOwedByCurrency). */
export function computeRepCommissionEarnedByCurrency(
  representativeId: string,
  invoices: Invoice[],
  deviceCommissions: RepDeviceCommissionRow[] = [],
): Record<string, number> {
  const result: Record<string, number> = {};
  addDeviceShares(result, deviceCommissions);
  for (const inv of invoices) {
    if (inv.representativeId !== representativeId) continue;
    const commission = invoiceRepCommission(inv);
    if (commission === undefined || Math.abs(commission) < 0.000001) continue;
    result[inv.currencyCode] = (result[inv.currencyCode] ?? 0) + commission;
  }
  return result;
}

/** How many devices/accounts currently point at this representative (via account.representativeId)
 * - mirrors clientStore.ts's countLinkedAccounts exactly, same reasoning (used only to warn/inform,
 * never to infer a link). */
export function countLinkedAccounts(accounts: { representativeId?: string }[], representativeId: string): number {
  return accounts.filter((account) => account.representativeId === representativeId).length;
}

/** When a client owns exactly one DISTINCT representative across all their linked devices (see
 * account.representativeId), returns that representativeId - used only to seed a new sale
 * invoice's own representative picker with a sensible, changeable default (InvoiceSection.tsx),
 * never written automatically to any record. A client with no linked devices, no device carrying a
 * representative, or devices split across more than one representative resolves to undefined so
 * nothing is guessed. */
export function repFromClientDevice(
  accounts: { clientId?: string; representativeId?: string }[],
  clientId: string | undefined,
): string | undefined {
  if (!clientId) return undefined;
  const repIds = new Set(
    accounts
      .filter((account) => account.clientId === clientId && account.representativeId)
      .map((account) => account.representativeId as string),
  );
  return repIds.size === 1 ? [...repIds][0] : undefined;
}

export interface RepInvoiceCommissionRow {
  invoice: Invoice;
  commissionAmount: number;
}

/** "ربحه من كل جهاز" - every sale invoice attributed to this rep with its own commission amount,
 * newest first, so the operator can see exactly which device/sale earned him how much (the UI
 * resolves each invoice's own item names from storeStore.ts - this module never depends on it). */
export function listRepInvoiceCommissions(representativeId: string, invoices: Invoice[]): RepInvoiceCommissionRow[] {
  return invoices
    .filter(
      (inv) =>
        inv.representativeId === representativeId &&
        invoiceRepCommission(inv) !== undefined,
    )
    .map((inv) => ({ invoice: inv, commissionAmount: invoiceRepCommission(inv)! }))
    .sort((a, b) => (a.invoice.date < b.invoice.date ? 1 : a.invoice.date > b.invoice.date ? -1 : 0));
}

// ---- Device profit share (a representative linked to Starlink devices, see
// StarlinkAccountSummary.representativeId and LedgerEntry.representativeId) ----

export interface RepDeviceCommissionRow {
  accountId: string;
  entry: LedgerEntry;
  profit: ShipmentProfit;
  /** The entry's own locked percent - never the representative's current rate. */
  percent: number;
  /** Only set once the shipment's profit is computable (Starlink cost settled). A loss earns the
   * rep nothing (0) - the operator carries it - unless the shipment was locked with
   * representativeSharesLosses, in which case the rep's share is their percent of the loss
   * (negative). */
  repShareUsd?: number;
  ourShareUsd?: number;
  /** Only while the shipment is still D: the rep's share of its EXPECTED profit (see
   * accountingStore.ts's computeExpectedShipmentProfit) - shown, never counted as owed. */
  expectedRepShareUsd?: number;
  /** 🧾 «الضريبة» of this shipment (lib/repPrice.ts): OURS alone, inside `ourShareUsd` - OPERATOR SIDE ONLY, never in anything the rep gets. */
  taxUsd?: number;
  /** The same while the D is still unpaid (expected, not confirmed). */
  expectedTaxUsd?: number;
}

/** The rep's share of a still-D shipment's expected profit, same percent/loss rules. */
function expectedDeviceShare(entry: LedgerEntry, percent: number, sharesLosses = false): number | undefined {
  const expected = computeExpectedShipmentProfit(entry);
  if (expected.status !== "expected" || expected.profitUsd === undefined) return undefined;
  // 💱 his profit counts the cost at his own rate (repRates.ts)
  const his = repProfitUsd(entry, expected.profitUsd);
  return his > 0 || sharesLosses ? (his * percent) / 100 : 0;
}

/** His share of a settled shipment: his percent of HIS profit (cost at his rate, repRates.ts); ours is
 * the real profit minus his share. */
function deviceShare(profit: ShipmentProfit, percent: number, sharesLosses = false, entry?: LedgerEntry): { repShareUsd?: number; ourShareUsd?: number } {
  if (profit.status !== "computed" || profit.profitUsd === undefined) return {};
  let his = entry ? repProfitUsd(entry, profit.profitUsd) : profit.profitUsd;
  // 🔥 his Dec 14 2026 rule 1: a device whose D was dropped pays him percent × (sale − the ORIGINAL cost) - never the whole sale
  const burned = entry && rulesApply(entry) && profit.saleValueUsd !== undefined ? burnedHisProfitUsd(entry, profit.saleValueUsd) : undefined;
  if (burned !== undefined) his = burned;
  const repShareUsd = his > 0 || sharesLosses ? (his * percent) / 100 : 0;
  return { repShareUsd, ourShareUsd: profit.profitUsd - repShareUsd };
}

/** The shipment's profit as HE sees it (cost at his rate) - for his statement. */
function repProfitView(entry: LedgerEntry, profit: ShipmentProfit): ShipmentProfit {
  if (profit.status !== "computed" || profit.profitUsd === undefined || profit.starlinkCostUsd === undefined || (repCostFactor(entry) === 1 && repPriceOf(entry) === undefined)) return profit;
  return { ...profit, starlinkCostUsd: repCostUsd(entry, profit.starlinkCostUsd), profitUsd: repProfitUsd(entry, profit.profitUsd), profitMru: undefined };
}

function taxFields(entry: LedgerEntry): { taxUsd?: number; expectedTaxUsd?: number } {
  const tax = shipmentTax(entry);
  if (tax.status === "confirmed") return { taxUsd: tax.usd };
  if (tax.status === "pending") return { expectedTaxUsd: tax.usd };
  return {};
}

/** Every shipment (debit entry) on any device that was linked to this representative when it was
 * recorded, with the rep's locked share of its profit - newest first. */
export function listRepDeviceCommissions(representativeId: string, ledgerStore: LedgerByAccount): RepDeviceCommissionRow[] {
  const rows: RepDeviceCommissionRow[] = [];
  for (const [accountId, entries] of Object.entries(ledgerStore)) {
    for (const entry of entries) {
      if (entry.kind !== "debit" || entry.representativeId !== representativeId) continue;
      if (entry.representativeCommissionPercent === undefined) continue;
      const profit = computeShipmentProfit(entry);
      const percent = entry.representativeCommissionPercent;
      rows.push({
        accountId,
        entry,
        profit: repProfitView(entry, profit),
        percent,
        ...deviceShare(profit, percent, entry.representativeSharesLosses, entry),
        expectedRepShareUsd: expectedDeviceShare(entry, percent, entry.representativeSharesLosses),
        ...taxFields(entry),
      });
    }
  }
  return rows.sort((a, b) =>
    a.entry.date !== b.entry.date ? (a.entry.date < b.entry.date ? 1 : -1) : a.entry.createdAt < b.entry.createdAt ? 1 : -1,
  );
}

/** Device profit shares are always in USD (profit itself is computed in USD). A shared loss is a
 * negative share and reduces the figure. */
function addDeviceShares(result: Record<string, number>, rows: RepDeviceCommissionRow[]) {
  for (const row of rows) {
    if (row.repShareUsd === undefined || row.repShareUsd === 0) continue;
    result.USD = (result.USD ?? 0) + row.repShareUsd;
  }
}

export interface RepDeviceTotals {
  /** Profit across every computed shipment on the rep's devices. */
  profitUsd: number;
  repShareUsd: number;
  ourShareUsd: number;
  /** Shipments still waiting for Starlink's cost ("D") - no share yet. */
  pendingCount: number;
  /** The rep's expected share across those D shipments (informational, not owed yet). */
  expectedRepShareUsd: number;
  /** 🧾 The confirmed tax inside `ourShareUsd` (operator side only). */
  taxUsd: number;
}

export function totalRepDeviceCommissions(rows: RepDeviceCommissionRow[]): RepDeviceTotals {
  const totals: RepDeviceTotals = { profitUsd: 0, repShareUsd: 0, ourShareUsd: 0, pendingCount: 0, expectedRepShareUsd: 0, taxUsd: 0 };
  for (const row of rows) {
    if (row.repShareUsd === undefined || row.ourShareUsd === undefined) {
      if (row.profit.status === "pending") totals.pendingCount += 1;
      totals.expectedRepShareUsd += row.expectedRepShareUsd ?? 0;
      continue;
    }
    totals.profitUsd += row.profit.profitUsd ?? 0;
    totals.repShareUsd += row.repShareUsd;
    totals.ourShareUsd += row.ourShareUsd;
    totals.taxUsd += row.taxUsd ?? 0;
  }
  return totals;
}

/** Sum of every representative's share across the given ledger entries (e.g. one report period),
 * for the reports page's "حصة المندوبين" - entries without a rep snapshot contribute nothing. */
/** One settled shipment's rep share, USD (its own locked percent and loss rule), or undefined when
 * it has no rep or its profit isn't computed yet. */
export function shipmentRepShareUsd(entry: LedgerEntry): number | undefined {
  if (entry.kind !== "debit" || !entry.representativeId || entry.representativeCommissionPercent === undefined) return undefined;
  return deviceShare(computeShipmentProfit(entry), entry.representativeCommissionPercent, entry.representativeSharesLosses, entry).repShareUsd;
}

export function computeRepSharesUsd(entries: LedgerEntry[]): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.kind !== "debit" || !entry.representativeId || entry.representativeCommissionPercent === undefined) continue;
    const share = deviceShare(
      computeShipmentProfit(entry),
      entry.representativeCommissionPercent,
      entry.representativeSharesLosses,
      entry,
    ).repShareUsd;
    if (share) total += share;
  }
  return total;
}

/** 📡 One operation on his customers' devices that is his debt to us (repClients.ts repOperations):
 * a renewal (+, he owes us more) or a payment / handover (−). */
export interface RepCustomerOp {
  entryId: string;
  accountId: string;
  date: string;
  at: string;
  amount: number;
  currency: string;
  /** He handed it to us himself, rather than his customer paying us directly. */
  byRep: boolean;
  note?: string;
  handoverId?: string;
}

export type RepStatementRow =
  | { type: "device"; id: string; date: string; createdAt: string; row: RepDeviceCommissionRow }
  | { type: "customer"; id: string; date: string; createdAt: string; op: RepCustomerOp }
  | { type: "invoice"; id: string; date: string; createdAt: string; row: RepInvoiceCommissionRow }
  | { type: "settlement"; id: string; date: string; createdAt: string; settlement: RepSettlement }
  /** 🏬 Goods that entered / left his warehouse (lib/repGoods.ts) - on the operator's screens only. */
  | RepGoodsRow
  /** 🗑️ An operation of his deleted at that moment (lib/deletedOps.ts) - shown in its account, never counted. */
  | { type: "deleted"; id: string; date: string; createdAt: string; deleted: DeletedOp; account: "debt" | "profit"; amount: number; currency: string };

export type RepDeletedRow = Extract<RepStatementRow, { type: "deleted" }>;

const PROFIT_KINDS: ReadonlySet<string> = new Set(["commissionPayout", "profitTransfer", "profitCredit"]);

/** 🗑️ His deleted operations as statement rows: his settlements, his devices' shipments (his share → «ربحه») and
 * the operations on his customers' devices (`customerAccounts` → «ما عليه»). After his reset only (`resetAt`). */
export function repDeletedRows(repId: string, deleted: DeletedOp[], customerAccounts: ReadonlySet<string>, resetAt?: string): RepDeletedRow[] {
  const rows: RepDeletedRow[] = [];
  for (const d of deleted) {
    if (resetAt && d.at <= resetAt) continue;
    let account: "debt" | "profit";
    if (d.store === "settlement") {
      if (d.record.representativeId !== repId) continue;
      account = PROFIT_KINDS.has(d.record.kind) ? "profit" : "debt";
    } else if (d.store === "ledger") {
      if (d.record.kind === "debit" && d.record.representativeId === repId) account = "profit";
      else if (customerAccounts.has(d.accountId)) account = "debt";
      else continue;
    } else continue;
    const amount = d.record.amount;
    const currency = d.store === "ledger" ? d.record.currency : d.record.currencyCode;
    rows.push({ type: "deleted", id: d.id, date: deletedDay(d), createdAt: d.at, deleted: d, account, amount, currency });
  }
  return rows;
}

export interface RepStatementDay {
  date: string;
  rows: RepStatementRow[];
  /** Device profit shares settled on this day, in USD. */
  deviceProfitUsd: number;
  repShareUsd: number;
  ourShareUsd: number;
}

/** كشف حساب المندوب اليومي: every device shipment on his devices, every store invoice commission,
 * every settlement and (his Oct 2026 choice «عمليات أجهزته داخل الكشف») every operation on his
 * customers' devices that is his debt to us, grouped by day (newest day first, newest row first within a day) with
 * that day's own device-profit split. */
export function buildRepDailyStatement(
  representativeId: string,
  deviceCommissions: RepDeviceCommissionRow[],
  invoices: Invoice[],
  settlements: RepSettlementList,
  customerOps: RepCustomerOp[] = [],
  deleted: RepDeletedRow[] = [],
  goods: RepGoodsRow[] = [],
): RepStatementDay[] {
  const rows: RepStatementRow[] = [
    ...deleted,
    ...goods,
    ...customerOps.map((op) => ({ type: "customer" as const, id: op.entryId, date: op.date, createdAt: op.at, op })),
    // A shipment's share lands on the day Starlink was paid (its profit became real), not the
    // day it was sold; a still-D shipment sits on its own date as "expected".
    ...deviceCommissions.map((row) => ({
      type: "device" as const,
      id: row.entry.id,
      date: shipmentProfitDate(row.entry),
      // 🕒 when the share became real (Starlink paid), not when the shipment was recorded - a renewal recorded
      // days ago and paid today belongs in «ربحه · آخر 24 ساعة» (his Nov 10 2026 report: 0 lines, profit moved)
      createdAt: shipmentProfitMoment(row.entry).createdAt,
      row,
    })),
    ...listRepInvoiceCommissions(representativeId, invoices).map((row) => ({
      type: "invoice" as const,
      id: row.invoice.id,
      date: row.invoice.date,
      createdAt: row.invoice.createdAt,
      row,
    })),
    ...settlements
      .filter((s) => s.representativeId === representativeId)
      .map((settlement) => ({
        type: "settlement" as const,
        id: settlement.id,
        date: settlement.date,
        createdAt: settlement.createdAt,
        settlement,
      })),
  ];
  const byDate = new Map<string, RepStatementDay>();
  for (const row of rows) {
    const day = byDate.get(row.date) ?? { date: row.date, rows: [], deviceProfitUsd: 0, repShareUsd: 0, ourShareUsd: 0 };
    day.rows.push(row);
    if (row.type === "device" && row.row.repShareUsd !== undefined && row.row.ourShareUsd !== undefined) {
      day.deviceProfitUsd += row.row.profit.profitUsd ?? 0;
      day.repShareUsd += row.row.repShareUsd;
      day.ourShareUsd += row.row.ourShareUsd;
    }
    byDate.set(row.date, day);
  }
  const days = Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  for (const day of days) day.rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  return days;
}

/** Every rep's share of the EXPECTED profit of still-D shipments among `entries` (reports). */
export function computeExpectedRepSharesUsd(entries: LedgerEntry[]): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.kind !== "debit" || !entry.representativeId || entry.representativeCommissionPercent === undefined) continue;
    total += expectedDeviceShare(entry, entry.representativeCommissionPercent, entry.representativeSharesLosses) ?? 0;
  }
  return total;
}

/** Same as computeRepSharesUsd / computeExpectedRepSharesUsd, but in MRU: each confirmed share at
 * its shipment's locked MRU rate (a shipment without one is left out), expected shares at today's rate. */
export function computeRepSharesMru(entries: LedgerEntry[], currentMruRate: number): { confirmed: number; expected: number } {
  let confirmed = 0;
  let expected = 0;
  for (const entry of entries) {
    if (entry.kind !== "debit" || !entry.representativeId || entry.representativeCommissionPercent === undefined) continue;
    const share = deviceShare(computeShipmentProfit(entry), entry.representativeCommissionPercent, entry.representativeSharesLosses, entry).repShareUsd;
    // A settled share counts in MRU only at its shipment's locked rate (never today's).
    const lockedMru = entry.profitCurrencyRates?.MRU;
    if (share && lockedMru !== undefined) confirmed += share * lockedMru;
    expected += (expectedDeviceShare(entry, entry.representativeCommissionPercent, entry.representativeSharesLosses) ?? 0) * currentMruRate;
  }
  return { confirmed, expected };
}
