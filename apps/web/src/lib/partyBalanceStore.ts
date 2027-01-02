/**
 * Manual balance entries ("إضافة رصيد") for a store client or supplier - an opening balance, a
 * payment received outside any invoice, a correction - recorded as its own reviewable, deletable
 * record rather than by editing an invoice. Every store balance (invoiceStore.ts) adds these on
 * top of the invoice-derived figure, per currency, never mixed.
 */

import { rememberBase, writeMerged } from "./storeMerge";
import { stampList, type Authored } from "./authorMark";
import { currentAuthor } from "./authorName";
import type { PaymentMethod } from "./ledgerStore";
import { adjustmentDeletions, noteDeletions } from "./deletedOps";

export type PartyKind = "client" | "supplier";

/** "owesUs" = عليه (the party owes us more), "weOwe" = له (we owe the party more). Stored in
 * these absolute terms so the same record reads the same way for a client or a supplier. */
export type PartyAdjustmentDirection = "owesUs" | "weOwe";

export interface PartyAdjustment extends Authored {
  id: string;
  partyKind: PartyKind;
  partyId: string;
  direction: PartyAdjustmentDirection;
  amount: number;
  currencyCode: string;
  date: string;
  note?: string;
  /** True when this entry was real money moving through الكاش (a payment received from a
   * client, a payment made to a supplier) - it then has a linked cash entry (cashStore.ts
   * sourceId = this id), removed together with it. */
  cashMoved?: boolean;
  /** How the money moved, for a payment entry (e.g. بنكيلي). */
  paymentMethod?: PaymentMethod;
  /** The bank / wallet of «حسابي» (moneyAccounts.ts) the money went through - set when it was
   * recorded from a bank notification; that account's balance moves with it. */
  accountId?: string;
  /** 💱 A سيفا entry of a CLIENT: how many أوقية 1,000 سيفا were worth when it was recorded («سعر سيفا للزبائن»,
   * customerSifaRate.ts) - locked, never recomputed. Absent on older entries and on non-سيفا ones. */
  sifaMruPer1000?: number;
  /** 🧾 The bank receipt it was recorded from (lib/receiptMoney.ts): the same receipt is never recorded twice. */
  receiptRef?: string;
  createdAt: string;
}

export type PartyAdjustmentList = PartyAdjustment[];

const STORAGE_KEY = "starnet_party_adjustments_v1";

export function loadPartyAdjustments(): PartyAdjustmentList {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? rememberBase(parsed as PartyAdjustmentList, raw) : [];
  } catch {
    return [];
  }
}

export function savePartyAdjustments(list: PartyAdjustmentList): void {
  if (typeof window === "undefined") return;
  // 🛡️ never writes over amounts that arrived after this copy was loaded (storeMerge.ts)
  const { stored, before } = writeMerged(STORAGE_KEY, list, (merged, prev) => stampList(prev, merged, currentAuthor(), { money: true }));
  // 🗑️ a deleted له / عليه amount stays in the statement (lib/deletedOps.ts)
  noteDeletions(adjustmentDeletions(before, stored, new Date().toISOString()));
}

// ---- Pure logic below - independent of localStorage, so this is what is actually unit-tested. ----

export interface RecordPartyAdjustmentInput {
  partyKind: PartyKind;
  partyId: string;
  direction: PartyAdjustmentDirection;
  amount: number;
  currencyCode: string;
  date: string;
  note?: string;
  cashMoved?: boolean;
  paymentMethod?: PaymentMethod;
  /** The bank / wallet of «حسابي» the money moved through (its balance moves with it). Mutually
   * exclusive with cashMoved: money is cash, or through one app, or didn't move at all. */
  accountId?: string;
  /** 💱 Locked on a client's سيفا entry (see PartyAdjustment.sifaMruPer1000). */
  sifaMruPer1000?: number;
}

function lockedSifaRate(input: { currencyCode: string; sifaMruPer1000?: number }): boolean {
  return input.currencyCode === "SIFA" && typeof input.sifaMruPer1000 === "number" && Number.isFinite(input.sifaMruPer1000) && input.sifaMruPer1000 > 0;
}

export type RecordPartyAdjustmentResult =
  | { ok: true; list: PartyAdjustmentList; adjustment: PartyAdjustment }
  | { ok: false; message: string };

export function recordPartyAdjustment(
  list: PartyAdjustmentList,
  input: RecordPartyAdjustmentInput,
): RecordPartyAdjustmentResult {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, message: "المبلغ يجب أن يكون أكبر من صفر" };
  }
  const adjustment: PartyAdjustment = {
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `party-adj-${Date.now()}-${Math.random()}`,
    partyKind: input.partyKind,
    partyId: input.partyId,
    direction: input.direction,
    amount: input.amount,
    currencyCode: input.currencyCode,
    date: input.date,
    note: input.note?.trim() || undefined,
    cashMoved: input.accountId ? undefined : input.cashMoved || undefined,
    paymentMethod: input.paymentMethod,
    accountId: input.accountId || undefined,
    ...(lockedSifaRate(input) ? { sifaMruPer1000: input.sifaMruPer1000 } : {}),
    createdAt: new Date().toISOString(),
  };
  return { ok: true, list: [...list, adjustment], adjustment };
}

export type UpdatePartyAdjustmentInput = Omit<RecordPartyAdjustmentInput, "partyKind" | "partyId">;

/** Edits a balance entry in place (same id and creation time), with the same validation as a new
 * one - the caller re-syncs its linked cash entry. */
export function updatePartyAdjustment(
  list: PartyAdjustmentList,
  id: string,
  input: UpdatePartyAdjustmentInput,
): RecordPartyAdjustmentResult {
  const existing = list.find((a) => a.id === id);
  if (!existing) return { ok: false, message: "الرصيد غير موجود" };
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, message: "المبلغ يجب أن يكون أكبر من صفر" };
  }
  const adjustment: PartyAdjustment = {
    ...existing,
    direction: input.direction,
    amount: input.amount,
    currencyCode: input.currencyCode,
    date: input.date,
    note: input.note?.trim() || undefined,
    cashMoved: input.accountId ? undefined : input.cashMoved || undefined,
    paymentMethod: input.paymentMethod,
    accountId: input.accountId || undefined,
    ...(lockedSifaRate(input) ? { sifaMruPer1000: input.sifaMruPer1000 } : {}),
  };
  return { ok: true, list: list.map((a) => (a.id === id ? adjustment : a)), adjustment };
}

export function deletePartyAdjustment(list: PartyAdjustmentList, id: string): PartyAdjustmentList {
  return list.filter((a) => a.id !== id);
}

export function listPartyAdjustments(list: PartyAdjustmentList, partyKind: PartyKind, partyId: string): PartyAdjustmentList {
  return list.filter((a) => a.partyKind === partyKind && a.partyId === partyId);
}

/** Signed effect on the party's own "remaining" figure, using the same convention as
 * invoiceStore.ts's balances: for a client positive = they owe us, for a supplier positive = we
 * owe them. */
export function adjustmentDelta(adjustment: PartyAdjustment): number {
  const owesUsSign = adjustment.partyKind === "client" ? 1 : -1;
  return adjustment.direction === "owesUs" ? owesUsSign * adjustment.amount : -owesUsSign * adjustment.amount;
}

/** Which way cash moves for a balance entry that went through الكاش: a client's "له" (a payment
 * from them) or a supplier's "عليه" (a payment we made them) are the usual cases; the reverse
 * directions are cash going the other way (a refund to a client, money back from a supplier). */
export function partyAdjustmentCashKind(partyKind: PartyKind, direction: PartyAdjustmentDirection): "in" | "out" {
  if (partyKind === "client") return direction === "weOwe" ? "in" : "out";
  return direction === "owesUs" ? "out" : "in";
}
