/**
 * 💸 What was recorded with a bank receipt, whatever it became (his Dec 31 2026 «إضافة المبلغ بعد الفحص إلى بنكيلي أو لزبون أو إزالته عن زبون»): a
 * customer's payment, an income, a debt on a customer, an expense, a transfer, «شراء USDT» - or the bank's own notification, confirmed in «عمليات البنوك».
 * One receipt = one record; deleting that record frees its number. Pure.
 */

import { noticeDay, OLD_OUGUIYA_PER_MRU, type BankSuggestion } from "./bankNotices";
import type { Exchange } from "./exchanges";
import type { AccountTransfer } from "./moneyAccounts";
import type { IncomeRecord } from "./myMoney";
import type { LedgerByAccount } from "./ledgerStore";
import type { PartyAdjustment } from "./partyBalanceStore";
import { normalizeRef } from "./paymentRefs";
import type { PersonalExpense } from "./personalExpenses";
import { receiptDateLabel } from "./receiptCheck";
import type { RepSettlement } from "./repStore";
import { placeStatementRoute } from "./shortcuts";

export interface ReceiptBooks {
  ledger: LedgerByAccount;
  incomes: IncomeRecord[];
  expenses: PersonalExpense[];
  adjustments: PartyAdjustment[];
  transfers: AccountTransfer[];
  exchanges: Exchange[];
  settlements: RepSettlement[];
  /** Notifications he confirmed in «عمليات البنوك». */
  bank: BankSuggestion[];
}

export interface ReceiptUsed {
  /** The record's id (a notification's own id for `bank`). */
  id: string;
  text: string;
  /** The page where that record is changed or deleted. */
  route?: string;
}

export interface UsedNames {
  device: (accountId: string) => string;
  client: (clientId: string) => string;
  rep: (repId: string) => string;
}

/** Each receipt's number → what it was recorded as. */
export function moneyWithReceipts(x: ReceiptBooks, names: UsedNames): Map<string, ReceiptUsed> {
  const out = new Map<string, ReceiptUsed>();
  const add = (ref: string | undefined, id: string, text: string, route?: string) => {
    const key = ref ? normalizeRef(ref) : "";
    if (key.length >= 6 && !out.has(key)) out.set(key, { id, text, ...(route && route.length <= 200 ? { route } : {}) });
  };
  const on = (name: string) => (name ? ` على «${name}»` : "");
  for (const [accountId, entries] of Object.entries(x.ledger)) for (const e of entries) if (e.kind === "credit") add(e.receiptRef, e.id, `سُجّلت به دفعة${on(names.device(accountId))} يوم ${receiptDateLabel(e.date)}`, `/?pay=${encodeURIComponent(accountId)}`);
  for (const a of x.adjustments) add(a.receiptRef, a.id, `سُجّل به ${a.direction === "owesUs" ? "دين" : "رصيد"}${a.partyKind === "client" ? on(names.client(a.partyId)) : ""} يوم ${receiptDateLabel(a.date)}`, a.partyKind === "client" && names.client(a.partyId) ? `/clients?q=${encodeURIComponent(names.client(a.partyId))}` : undefined);
  for (const i of x.incomes) add(i.receiptRef, i.id, `سُجّل به دخل فقط يوم ${receiptDateLabel(i.date)}، ولم ينقص به دين زبون`, placeStatementRoute(i.accountId ?? "cash"));
  for (const e of x.expenses) add(e.receiptRef, e.id, `سُجّل به مصروف يوم ${receiptDateLabel(e.date)}`, placeStatementRoute(e.accountId ?? "cash"));
  for (const t of x.transfers) add(t.receiptRef, t.id, `سُجّل به نقل بين حساباتك يوم ${receiptDateLabel(t.date)}`, placeStatementRoute(t.toAccountId));
  for (const e of x.exchanges) add(e.receiptRef, e.id, `سُجّل به شراء ${e.toCurrency === "USD" ? "USDT" : "عملة"} يوم ${receiptDateLabel(e.date)}`, placeStatementRoute(e.fromAccountId));
  for (const s of x.settlements) add(s.receiptRef, s.id, `${s.kind === "cashHandover" ? "سُجّل به ما سلّمه المندوب" : "سُجّلت به دفعة للمندوب"}${names.rep(s.representativeId) ? ` «${names.rep(s.representativeId)}»` : ""} يوم ${receiptDateLabel(s.date)}`, "/representatives");
  for (const s of x.bank) if (s.status === "done") add(s.txId, s.id, `سُجّل من «عمليات البنوك» يوم ${receiptDateLabel(noticeDay(s.at))}${s.outcome ? `: ${s.outcome}` : ""}`);
  return out;
}

export interface ReceiptOp {
  ref: string;
  bank?: string;
  /** Printed on it: yyyy-mm-dd[Thh:mm[:ss]]. */
  on?: string;
  /** In the app's أوقية. */
  amount: number;
  out: boolean;
}

const NEAR_MS = 10 * 60_000;

/** The waiting notifications of this very receipt, so they are not asked about again: the same number; else (Sedad says none) the only one of its bank
 * with the same amount, the same way, at its time. */
export function noticesOf(op: ReceiptOp, pending: BankSuggestion[]): string[] {
  const ref = normalizeRef(op.ref);
  const waiting = pending.filter((s) => s.status === "pending");
  const same = waiting.filter((s) => s.txId && normalizeRef(s.txId) === ref);
  if (same.length) return same.map((s) => s.id);
  const at = op.on && op.on.length > 10 ? Date.parse(op.on) : Number.NaN;
  if (!Number.isFinite(at)) return [];
  const like = waiting.filter((s) => !s.txId && (s.kind === "transfer" ? (op.out ? s.fromApp : s.toApp) === op.bank : s.app === op.bank && s.kind === (op.out ? "out" : "in")) && s.amount !== undefined && Math.abs(s.amount - op.amount) < 0.5 && Math.abs(s.at - at) <= NEAR_MS);
  return like.length === 1 ? [like[0]!.id] : [];
}

/** A receipt's «MRU» is the new ouguiya; the app counts in the old one (his «100 MRU = 1000 MRO»). */
export const receiptOuguiya = (mru: number): number => Math.round(mru * OLD_OUGUIYA_PER_MRU * 100) / 100;
