/**
 * What STAR NET owes Starlink ("المتسلَّف عليه") and the "كاش" card it pays Starlink from.
 *
 * - Every renewal starts as D: Starlink's cost (in USD) is known but not yet paid - we are
 *   borrowing it. Those open D's, per device, are the debt list.
 * - Paying Starlink settles the D (paidAt = that day, the day its profit becomes real, profit
 *   rates locked then). A payment made from the card is marked paidVia "card".
 * - The card's balance (USD) is derived: every top-up (a record here, which also takes the money
 *   out of الكاش) minus every settled cost paid from it. Nothing is kept as a running counter.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import type { AccountFlow } from "./moneyAccounts";
import { computeExpectedShipmentProfit, starlinkCostUsd } from "./accountingStore";
import { CashEntryList, recordCashEntry, removeLinkedCashEntries } from "./cashStore";
import type { LedgerByAccount, LedgerEntry, StarlinkCost } from "./ledgerStore";
import { totalPreviousDebtUsd, type PreviousDebt } from "./previousDebt";

const EPSILON = 0.000001;

// ---- Open D's (what we owe Starlink) ----

export interface OpenShipmentDebt {
  accountId: string;
  entry: LedgerEntry;
  /** Starlink's cost still to pay, USD. */
  costUsd: number;
  /** Expected profit once paid, USD (undefined when the sale's USD value is unknown). */
  expectedProfitUsd?: number;
}

/** Every shipment still marked D with a real cost to pay - oldest first (pay those first). */
export function listOpenShipmentDebts(ledgerStore: LedgerByAccount): OpenShipmentDebt[] {
  const result: OpenShipmentDebt[] = [];
  for (const [accountId, entries] of Object.entries(ledgerStore)) {
    for (const entry of entries) {
      if (entry.kind !== "debit" || entry.starlinkCost?.status !== "pending") continue;
      const costUsd = starlinkCostUsd(entry);
      if (costUsd === undefined || costUsd <= EPSILON) continue;
      const expected = computeExpectedShipmentProfit(entry);
      result.push({ accountId, entry, costUsd, expectedProfitUsd: expected.status === "expected" ? expected.profitUsd : undefined });
    }
  }
  return result.sort((a, b) => (a.entry.date !== b.entry.date ? (a.entry.date < b.entry.date ? -1 : 1) : a.entry.createdAt < b.entry.createdAt ? -1 : 1));
}

export function totalOpenDebtUsd(debts: OpenShipmentDebt[]): number {
  return debts.reduce((sum, d) => sum + d.costUsd, 0);
}

// ---- Settling (paying Starlink) ----

export interface SettleOptions {
  /** yyyy-mm-dd - the payment day, which is also the day the profit lands. */
  date: string;
  /** Today's MRU/SIFA rates, locked onto the shipment's profit. */
  profitRates: { MRU?: number; SIFA?: number };
  fromCard: boolean;
  /** What really left the card for this one shipment (KAST's notice, or typed): the cost is
   * recorded at it. Only when paying a single D - ignored for several at once. */
  actual?: ActualPaid;
}

/** The real payment to Starlink: dollars that left the card and - for a cost in another currency
 * (ARS…) - its amount in that currency, which locks the real rate (amount ÷ dollars). */
export interface ActualPaid {
  usd: number;
  amount?: number;
}

/** The cost recorded at what was really paid: a USD cost takes the dollars; any other keeps (or
 * takes the typed) amount in its own currency and locks the rate it really cost. */
export function costAtActual(cost: StarlinkCost, actual: ActualPaid): { ok: true; cost: StarlinkCost } | { ok: false; message: string } {
  if (!Number.isFinite(actual.usd) || actual.usd <= 0) return { ok: false, message: "أدخل المبلغ المدفوع بالدولار" };
  const usd = Math.round(actual.usd * 100) / 100;
  if (cost.currencyCode === "USD") return { ok: true, cost: { ...cost, amount: usd } };
  const amount = actual.amount ?? cost.amount;
  if (amount === undefined || !Number.isFinite(amount) || amount <= 0) return { ok: false, message: `أدخل المبلغ بالـ ${cost.currencyCode}` };
  return { ok: true, cost: { ...cost, amount, rate: { rateFromUsd: Math.round((amount / usd) * 10000) / 10000, usdValue: usd } } };
}

/** Pays one D shipment: its recorded cost becomes settled on `date` (at `actual` when given). */
export function settleShipmentCost(entry: LedgerEntry, options: SettleOptions): LedgerEntry {
  if (entry.kind !== "debit" || entry.starlinkCost?.status !== "pending") return entry;
  const paid = options.actual ? costAtActual(entry.starlinkCost, options.actual) : null;
  return {
    ...entry,
    starlinkCost: {
      ...(paid?.ok ? paid.cost : entry.starlinkCost),
      status: "settled",
      paidAt: options.date,
      paidVia: options.fromCard ? "card" : undefined,
      settledAt: new Date().toISOString(),
    },
    profitCurrencyRates: options.profitRates,
  };
}

/** Pays several D shipments at once (the same day, the same way). */
export function settleShipments(
  ledgerStore: LedgerByAccount,
  items: { accountId: string; entryId: string }[],
  options: SettleOptions,
): LedgerByAccount {
  const next: LedgerByAccount = { ...ledgerStore };
  const each = items.length === 1 ? options : { ...options, actual: undefined };
  for (const { accountId, entryId } of items) {
    const entries = next[accountId];
    if (!entries) continue;
    next[accountId] = entries.map((e) => (e.id === entryId ? settleShipmentCost(e, each) : e));
  }
  return next;
}

// ---- Editing a past payment to Starlink ----

export interface SettlementEdit {
  /** yyyy-mm-dd - the new payment day (moves the profit with it). */
  date: string;
  fromCard: boolean;
  /** New paid amount in dollars - for a cost in another currency it re-locks the real rate. */
  amountUsd?: number;
  /** New amount in the cost's own currency (ARS…) - not for a USD cost. */
  amount?: number;
}

export type SettlementEditResult = { ok: true; entry: LedgerEntry } | { ok: false; message: string };

/** Changes a settled Starlink payment's day, source (card or not) and what was really paid (for a
 * cost in another currency: its amount and the dollars, locking the real rate). The profit rates
 * locked at settlement stay as they were. */
export function editSettlement(entry: LedgerEntry, edit: SettlementEdit): SettlementEditResult {
  const cost = entry.starlinkCost;
  if (entry.kind !== "debit" || cost?.status !== "settled") return { ok: false, message: "هذه العملية ليست تسديدًا لستارلينك" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(edit.date)) return { ok: false, message: "اختر تاريخ التسديد" };
  let paid: StarlinkCost = cost;
  if (edit.amountUsd !== undefined) {
    const result = costAtActual(cost, { usd: edit.amountUsd, amount: edit.amount });
    if (!result.ok) return result;
    paid = result.cost;
  }
  return {
    ok: true,
    entry: { ...entry, starlinkCost: { ...paid, paidAt: edit.date, paidVia: edit.fromCard ? "card" : undefined } },
  };
}

/** Undoes a payment made by mistake: the shipment goes back to an unpaid D (its profit leaves
 * the report until it's paid again). Not for a previous-debt payment - that one is deleted. */
export function unsettleShipmentCost(entry: LedgerEntry): LedgerEntry {
  const cost = entry.starlinkCost;
  if (entry.kind !== "debit" || cost?.status !== "settled" || cost.waived) return entry;
  const { paidAt: _paidAt, paidVia: _paidVia, settledAt: _settledAt, stillDueOk: _ok, ...rest } = cost;
  const { profitCurrencyRates: _rates, ...entryRest } = entry;
  return { ...entryRest, starlinkCost: { ...rest, status: "pending", unsettledAt: new Date().toISOString() } };
}

// ---- Devices Starlink suspended while we still owe their D ----

export interface SuspendedDebtDevice {
  account: StarlinkAccountSummary;
  debts: OpenShipmentDebt[];
  /** Earlier owners' unpaid debts on it (previousDebt.ts). */
  previousDebts: PreviousDebt[];
  /** Everything owed to Starlink on it, USD: its D's plus its previous debts. */
  costUsd: number;
}

/** Starlink stops a device a few days before month end when its bill isn't paid - with an open D
 * (or a previous owner's unpaid debt) on it, that's the signal to pay now. */
export function listSuspendedWithDebt(
  accounts: StarlinkAccountSummary[],
  debts: OpenShipmentDebt[],
  previousDebts: PreviousDebt[] = [],
): SuspendedDebtDevice[] {
  const result: SuspendedDebtDevice[] = [];
  for (const account of accounts) {
    if (account.serviceStatus !== "suspended" || account.archivedAt || account.deletedAt) continue;
    const own = debts.filter((d) => d.accountId === account.id);
    const previous = previousDebts.filter((d) => d.accountId === account.id);
    if (own.length === 0 && previous.length === 0) continue;
    result.push({ account, debts: own, previousDebts: previous, costUsd: totalOpenDebtUsd(own) + totalPreviousDebtUsd(previous) });
  }
  return result;
}

/** How much the card is short of paying every suspended device's D right now (0 when it covers
 * them all). Shown only with the suspension alert - the card only matters once a device stops. */
export function cardShortfallForSuspended(suspended: SuspendedDebtDevice[], cardBalanceUsd: number): number {
  const needed = suspended.reduce((sum, s) => sum + s.costUsd, 0);
  const shortfall = needed - Math.max(0, cardBalanceUsd);
  return shortfall > EPSILON ? shortfall : 0;
}

// ---- The "كاش" card ----

/** Where the counterpart money moved for a card movement: الكاش (default/legacy), a bank/wallet of
 * «حسابي» (its balance follows), a loss (money gone - recorded as a مصروف in the reports), or
 * "reset" - «🔄 البداية من جديد» bringing the card to 0 (a correction: no counterpart, not a مصروف,
 * removed together by its undo). */
export type CardMoveVia = "cash" | "account" | "loss" | "reset";

export interface CardTopUp {
  id: string;
  /** How much the card balance moves, USD (added for a top-up, taken off for a withdrawal). */
  amountUsd: number;
  /** The counterpart amount in its own currency: what left الكاش/the app for a top-up, what came
   * into الكاش/the app for a withdrawal. Unused (0) for a withdrawal to «خسارة». */
  paidAmount: number;
  paidCurrency: string;
  date: string;
  note?: string;
  createdAt: string;
  /** "out" = سحب رصيد (money leaves the card); undefined/"in" = شحن (legacy top-up). */
  direction?: "out";
  /** Where the counterpart moved. Undefined = "cash" (legacy top-ups all came from الكاش). */
  via?: CardMoveVia;
  /** The bank/wallet (moneyAccounts) when via === "account" - its balance follows the movement. */
  accountId?: string;
  /** ✏️ «صحّح الرصيد» (via "reset"): his own correction, deleted by itself - the undo of «البداية من جديد» leaves it. */
  fix?: true;
}

/** Signed card-balance delta of one movement: a top-up adds, a withdrawal subtracts. */
export function cardMoveDeltaUsd(t: CardTopUp): number {
  return t.direction === "out" ? -t.amountUsd : t.amountUsd;
}

export type CardTopUpList = CardTopUp[];

const TOPUPS_KEY = "starnet_card_topups_v1";

export function loadCardTopUps(): CardTopUpList {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TOPUPS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CardTopUpList) : [];
  } catch {
    return [];
  }
}

export function saveCardTopUps(list: CardTopUpList): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOPUPS_KEY, JSON.stringify(list));
}

export interface CardTopUpInput {
  amountUsd: number;
  paidAmount: number;
  paidCurrency: string;
  date: string;
  note?: string;
  /** "out" = سحب; omit for a top-up. */
  direction?: "out";
  via?: CardMoveVia;
  accountId?: string;
}

export type CardTopUpResult = { ok: true; list: CardTopUpList; topUp: CardTopUp } | { ok: false; message: string };

export function recordCardTopUp(list: CardTopUpList, input: CardTopUpInput): CardTopUpResult {
  const isWithdraw = input.direction === "out";
  const via: CardMoveVia = input.via ?? "cash";
  if (!Number.isFinite(input.amountUsd) || input.amountUsd <= 0) {
    return { ok: false, message: isWithdraw ? "أدخل المبلغ المسحوب بالدولار" : "أدخل مبلغ الشحن بالدولار" };
  }
  // A loss / a reset correction has no counterpart money; every other movement does (cash or an app).
  const needsCounterpart = via !== "loss" && via !== "reset";
  if (needsCounterpart && (!Number.isFinite(input.paidAmount) || input.paidAmount <= 0)) {
    return { ok: false, message: isWithdraw ? "أدخل المبلغ الذي دخل" : "أدخل المبلغ الذي خرج" };
  }
  if (via === "account" && !input.accountId) return { ok: false, message: "اختر التطبيق البنكي" };
  const topUp: CardTopUp = {
    id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `card-${Date.now()}-${Math.random()}`,
    amountUsd: input.amountUsd,
    paidAmount: needsCounterpart ? input.paidAmount : 0,
    paidCurrency: input.paidCurrency,
    date: input.date,
    note: input.note?.trim() || undefined,
    createdAt: new Date().toISOString(),
    ...(isWithdraw ? { direction: "out" as const } : {}),
    ...(via !== "cash" ? { via } : {}),
    ...(via === "account" && input.accountId ? { accountId: input.accountId } : {}),
  };
  return { ok: true, list: [...list, topUp], topUp };
}

export function deleteCardTopUp(list: CardTopUpList, id: string): CardTopUpList {
  return list.filter((t) => t.id !== id);
}

/** Replaces a past top-up's figures (same id, so its الكاش entry is re-posted to match). */
export function editCardTopUp(list: CardTopUpList, id: string, input: CardTopUpInput): CardTopUpResult {
  const existing = list.find((t) => t.id === id);
  if (!existing) return { ok: false, message: "عملية الشحن غير موجودة" };
  const checked = recordCardTopUp([], input);
  if (!checked.ok) return checked;
  const topUp: CardTopUp = { ...checked.topUp, id, createdAt: existing.createdAt };
  return { ok: true, list: list.map((t) => (t.id === id ? topUp : t)), topUp };
}

/** The الكاش entry of an edited top-up, rebuilt from its new figures. */
export function replaceCardTopUpCash(cash: CashEntryList, topUp: CardTopUp): CashEntryList {
  return postCardTopUpToCash(removeCardTopUpCash(cash, topUp.id), topUp);
}

/** The الكاش side of a card movement (linked, removed together with it) - only when it went through
 * الكاش: a top-up takes money OUT of الكاش, a withdrawal brings money IN. A movement through a bank
 * app or to «خسارة» touches no cash entry (the app's balance / the loss is handled elsewhere). */
export function postCardTopUpToCash(cash: CashEntryList, topUp: CardTopUp): CashEntryList {
  if ((topUp.via ?? "cash") !== "cash" || topUp.paidAmount <= 0) return cash;
  const isWithdraw = topUp.direction === "out";
  const label = isWithdraw ? `سحب من البطاقة ${topUp.amountUsd} $` : `شحن البطاقة ${topUp.amountUsd} $`;
  const posted = recordCashEntry(cash, {
    kind: isWithdraw ? "in" : "out",
    amount: topUp.paidAmount,
    currencyCode: topUp.paidCurrency,
    date: topUp.date,
    category: "بطاقة كاش",
    note: topUp.note ? `${label} - ${topUp.note}` : label,
    sourceId: topUp.id,
    sourceKind: "card-topup",
  });
  return posted.ok ? posted.entries : cash;
}

/** Account flows for card movements that went through a bank/wallet («حسابي»): a top-up takes money
 * OUT of the app (−), a withdrawal brings it IN (+). Fed into loadAccountFlows so the app's balance
 * follows (same role as partyFlows / devicePaymentFlows). */
export function cardMovementFlows(list: CardTopUpList): AccountFlow[] {
  const flows: AccountFlow[] = [];
  for (const t of list) {
    if (t.via !== "account" || !t.accountId || t.paidAmount <= 0) continue;
    flows.push({ accountId: t.accountId, currencyCode: t.paidCurrency, date: t.date, amount: t.direction === "out" ? t.paidAmount : -t.paidAmount });
  }
  return flows;
}

/** «🔄 البداية من جديد»: one correction that brings the card's balance to 0 on `date` (none when it
 * is already 0). Tagged via "reset" - not a مصروف, no cash/app movement. */
export function zeroCardBalance(list: CardTopUpList, balanceUsd: number, date: string): CardTopUpList {
  const amount = Math.round(Math.abs(balanceUsd) * 100) / 100;
  if (amount < 0.005) return list;
  const result = recordCardTopUp(list, {
    amountUsd: amount,
    paidAmount: 0,
    paidCurrency: "USD",
    date,
    note: "تصفير - البداية من جديد",
    ...(balanceUsd > 0 ? { direction: "out" as const } : {}),
    via: "reset",
  });
  return result.ok ? result.list : list;
}

export function undoCardReset(list: CardTopUpList): CardTopUpList {
  return list.filter((t) => t.via !== "reset" || t.fix);
}

export function hasCardReset(list: CardTopUpList): boolean {
  return list.some((t) => t.via === "reset" && !t.fix);
}

/** ✏️ «صحّح الرصيد» (his Dec 30 2026 card, at thousands below zero): one correction by the difference, so the card shows what
 * the KAST app shows. No cash, no account, not a مصروف. */
export function correctCardBalance(list: CardTopUpList, balanceUsd: number, actualUsd: number, date: string): { ok: true; list: CardTopUpList } | { ok: false; message: string } {
  if (!Number.isFinite(actualUsd) || actualUsd < 0) return { ok: false, message: "اكتب الرصيد كما يظهر في تطبيق KAST" };
  const diff = Math.round((actualUsd - balanceUsd) * 100) / 100;
  if (Math.abs(diff) < 0.005) return { ok: false, message: "الرصيد صحيح كما هو" };
  const result = recordCardTopUp(list, { amountUsd: Math.abs(diff), paidAmount: 0, paidCurrency: "USD", date, note: "تصحيح الرصيد", ...(diff < 0 ? { direction: "out" as const } : {}), via: "reset" });
  if (!result.ok) return result;
  return { ok: true, list: result.list.map((t) => (t.id === result.topUp.id ? { ...t, fix: true as const } : t)) };
}

export function removeCardTopUpCash(cash: CashEntryList, topUpId: string): CashEntryList {
  return removeLinkedCashEntries(cash, topUpId);
}

export interface CardPayment {
  accountId: string;
  entry: LedgerEntry;
  amountUsd: number;
  date: string;
}

/** Every Starlink cost paid from the card - derived from the settled shipments themselves. */
export function listCardPayments(ledgerStore: LedgerByAccount): CardPayment[] {
  const result: CardPayment[] = [];
  for (const [accountId, entries] of Object.entries(ledgerStore)) {
    for (const entry of entries) {
      const cost = entry.starlinkCost;
      if (entry.kind !== "debit" || cost?.status !== "settled" || cost.paidVia !== "card") continue;
      const usd = starlinkCostUsd(entry);
      if (usd === undefined) continue;
      result.push({ accountId, entry, amountUsd: usd, date: cost.paidAt ?? entry.date });
    }
  }
  return result;
}

/** The card's current balance from what's stored (top-ups) and the ledger (card payments). */
export function currentCardBalanceUsd(ledgerStore: LedgerByAccount): number {
  return buildCardStatement(loadCardTopUps(), listCardPayments(ledgerStore)).balanceUsd;
}

export type CardStatementRow =
  | { type: "topup"; id: string; date: string; createdAt: string; amountUsd: number; topUp: CardTopUp; balanceAfter: number }
  | { type: "payment"; id: string; date: string; createdAt: string; amountUsd: number; payment: CardPayment; balanceAfter: number };

/** The card's statement, newest first, with the balance after every movement. */
export function buildCardStatement(topUps: CardTopUpList, payments: CardPayment[]): { rows: CardStatementRow[]; balanceUsd: number } {
  const movements: Omit<CardStatementRow, "balanceAfter">[] = [
    ...topUps.map((t) => ({ type: "topup" as const, id: t.id, date: t.date, createdAt: t.createdAt, amountUsd: cardMoveDeltaUsd(t), topUp: t })),
    ...payments.map((p) => ({
      type: "payment" as const,
      id: p.entry.id,
      date: p.date,
      // When it was paid, not when the shipment was recorded - a payment and a top-up on the same
      // day must appear in the order they really happened.
      createdAt: p.entry.starlinkCost?.settledAt ?? p.entry.createdAt,
      amountUsd: -p.amountUsd,
      payment: p,
    })),
  ];
  movements.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  let balance = 0;
  const rows = movements.map((m) => {
    balance += m.amountUsd;
    return { ...m, balanceAfter: balance } as CardStatementRow;
  });
  return { rows: rows.reverse(), balanceUsd: balance };
}

/**
 * 🔍 The «الأجهزة المتسلَّف عليها» search: a D row matches when the query is in its device /
 * customer / rep / email (Arabic letters folded), or - when the query is a number - in its amount
 * ("83" finds 83.33 $; Arabic digits and «,» work too).
 */
export function debtMatchesQuery(query: string, texts: (string | undefined)[], amountUsd: number): boolean {
  const fold = (v: string) =>
    v
      .toLowerCase()
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[أإآ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/\s+/g, " ")
      .trim();
  const q = fold(query);
  if (!q) return true;
  if (texts.some((t) => t && fold(t).includes(q))) return true;
  const number = q.replace(/[,٫$\s]/g, (c) => (c === "٫" ? "." : ""));
  if (/^\d+(\.\d*)?$/.test(number)) {
    const shown = (Math.round(amountUsd * 100) / 100).toString();
    return shown.includes(number) || shown.startsWith(number);
  }
  return false;
}

// ---- 🧾 What a D is, shown when paying it (his Nov 1 2026 ask) ----

export interface DPayDetails {
  /** The D's own day (yyyy-mm-dd). */
  date: string;
  /** What the customer was charged, in its currency. */
  saleAmount: number;
  saleCurrency: string;
  /** The same in dollars (USD sale, or its locked sale rate) - undefined when unknown. */
  saleUsd?: number;
  /** Starlink's cost as recorded, in dollars, and in its own currency when not dollars. */
  costUsd: number;
  costForeign?: { amount: number; currency: string };
  /** What is really paid now (dollars) - the recorded cost unless typed otherwise. */
  paidUsd: number;
  /** The profit once paid at `paidUsd` (dollars) - undefined when the sale's dollars are unknown. */
  profitUsd?: number;
}

/** «🧾 تفاصيل D» for the pay sheet: date, the customer's price, Starlink's cost and the profit at what is really paid.
 * The profit follows the typed amount the same way the settle does (sale − what really left the card). Pure. */
export function dPayDetails(d: OpenShipmentDebt, paidUsd?: number): DPayDetails {
  const e = d.entry;
  const saleUsd = e.currency === "USD" ? e.amount : e.saleRate?.usdValue;
  const paid = paidUsd !== undefined && Number.isFinite(paidUsd) && paidUsd > 0 ? paidUsd : d.costUsd;
  const cost = e.starlinkCost;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const profitUsd = d.expectedProfitUsd !== undefined ? round2(d.expectedProfitUsd + d.costUsd - paid) : saleUsd !== undefined ? round2(saleUsd - paid) : undefined;
  return {
    date: e.date,
    saleAmount: e.amount,
    saleCurrency: e.currency,
    ...(saleUsd !== undefined ? { saleUsd: round2(saleUsd) } : {}),
    costUsd: round2(d.costUsd),
    ...(cost?.currencyCode && cost.currencyCode !== "USD" && cost.amount !== undefined ? { costForeign: { amount: cost.amount, currency: cost.currencyCode } } : {}),
    paidUsd: round2(paid),
    ...(profitUsd !== undefined ? { profitUsd } : {}),
  };
}
