"use client";

/**
 * Storage glue for repClients.ts (the pure part): the rep handing us money, spread over his
 * customers' devices, and his bot's book entries.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { loadCashEntries, postRepSettlementToCash, saveCashEntries } from "./cashStore";
import { loadClientStore } from "./clientStore";
import { saveClientDevicePayment } from "./clientDevicePaymentSave";
import { loadDemoAccounts } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { LEDGER_CURRENCIES, loadLedgerStore, type LedgerCurrency, type PaymentMethod } from "./ledgerStore";
import { devicePaymentAccountId, loadAccountsBook } from "./moneyAccounts";
import { planRepHandover, replayRepClients, loadRepBook } from "./repClients";
import { loadRepresentativeStore, loadRepSettlements, recordRepSettlement, saveRepSettlements, type RepSettlementList } from "./repStore";
import type { LedgerByAccount } from "./ledgerStore";

/** 🔒 A money-bot message (RepRequest.botId) already has a record - on a device or on the rep. */
export function isBotMessageRecorded(botId: string, ledger: LedgerByAccount, settlements: RepSettlementList): boolean {
  return settlements.some((s) => s.botId === botId) || Object.values(ledger).some((entries) => entries.some((e) => e.botId === botId));
}
import { isDemoMode } from "./settingsStore";

export function loadStoredAccounts(): StarlinkAccountSummary[] {
  return isDemoMode() ? loadDemoAccounts(demoAccounts) : [];
}

export interface RepHandoverOutcome {
  ok: true;
  /** 🔒 This bot message was already recorded - nothing was added. */
  alreadyRecorded?: boolean;
  /** Paid onto his customers' devices (his debt to us for them). */
  toDevices: number;
  /** The rest, recorded as before: a cash handover on his account. */
  remainder: number;
}

/** The rep hands us money: first it settles what he owes us for his own customers' devices
 * (largest first, each a device payment tagged with him, with its cash-register entry); whatever
 * is left is a cash handover on his account, exactly as before. */
/** 👀 What `recordRepMoneyHandover` would do with this sum, without recording anything: the devices of his
 * customers it pays first (with their names) and the rest that goes into his account. */
export function previewRepMoneyHandover(
  repId: string,
  amount: number,
  currencyCode: string,
  accounts: StarlinkAccountSummary[] = loadStoredAccounts(),
): { toDevices: { accountId: string; name: string; amount: number }[]; remainder: number } {
  if (!Number.isFinite(amount) || amount <= 0) return { toDevices: [], remainder: 0 };
  if (!LEDGER_CURRENCIES.includes(currencyCode as LedgerCurrency)) return { toDevices: [], remainder: amount };
  const ledger = loadLedgerStore();
  const plan = planRepHandover(repId, amount, currencyCode, accounts, ledger, replayRepClients(loadClientStore(), accounts, ledger, loadRepBook()));
  let remainder = plan.remainder;
  const toDevices: { accountId: string; name: string; amount: number }[] = [];
  for (const a of plan.allocations) {
    const device = accounts.find((d) => d.id === a.accountId);
    if (!device) remainder += a.amount;
    else toDevices.push({ accountId: a.accountId, name: device.name || device.expectedEmail || "جهاز", amount: a.amount });
  }
  return { toDevices, remainder: Math.round(remainder * 100) / 100 };
}

export function recordRepMoneyHandover(
  repId: string,
  input: { amount: number; currencyCode: string; date: string; note?: string; rates?: Record<string, number>; paymentMethod?: PaymentMethod; botId?: string; opId?: string; receiptRef?: string },
  accounts: StarlinkAccountSummary[] = loadStoredAccounts(),
): RepHandoverOutcome | { ok: false; message: string } {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return { ok: false, message: "المبلغ يجب أن يكون أكبر من صفر" };
  // 🔒 The council's Oct 22 2026 finding: one bot message approved twice was recorded twice. Its parts
  // carry the message's botId - a second approval finds them and records nothing.
  if (input.botId && isBotMessageRecorded(input.botId, loadLedgerStore(), loadRepSettlements())) return { ok: true, toDevices: 0, remainder: 0, alreadyRecorded: true };
  // 📌 Written from the icons or «كلاص»: the first part carries the operation's own id, so the same one is never written twice.
  if (input.opId && (loadRepSettlements().some((s) => s.id === input.opId) || Object.values(loadLedgerStore()).some((entries) => entries.some((e) => e.id === input.opId)))) return { ok: true, toDevices: 0, remainder: 0, alreadyRecorded: true };
  let first = { ...(input.opId ? { id: input.opId } : {}), ...(input.receiptRef ? { receiptRef: input.receiptRef } : {}) };
  // 🏦 Sent through an app of «حسابي» (his Oct 11 2026 report: 70,000 فرانك on أورانج and 130,000 on نيتا
  // from his rep landed in الكاش): the money goes to that account, not to الكاش.
  const method = input.paymentMethod && input.paymentMethod !== "cash" ? input.paymentMethod : undefined;
  const moneyAccountId = method ? devicePaymentAccountId({ paymentMethod: method, currency: input.currencyCode }, loadAccountsBook().accounts) : null;
  let ledger = loadLedgerStore();
  // 🤲 Every part of this one sum shares an id - the statement shows it as one line (his Oct 22 2026 ask).
  const handoverId = `ho-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let toDevices = 0;
  let remainder = input.amount;
  if (LEDGER_CURRENCIES.includes(input.currencyCode as LedgerCurrency)) {
    const replays = replayRepClients(loadClientStore(), accounts, ledger, loadRepBook());
    const plan = planRepHandover(repId, input.amount, input.currencyCode, accounts, ledger, replays);
    remainder = plan.remainder;
    for (const { accountId, amount } of plan.allocations) {
      const device = accounts.find((a) => a.id === accountId);
      if (!device) {
        remainder += amount;
        continue;
      }
      const result = saveClientDevicePayment(ledger, { id: device.id, name: device.name, email: device.expectedEmail }, {
        amount,
        currencyCode: input.currencyCode,
        date: input.date,
        note: input.note || "سلّمها المندوب",
        paymentMethod: moneyAccountId ? method : "cash",
        cashMoved: !moneyAccountId,
        heldByRepId: repId,
        handoverId,
        ...(input.botId ? { botId: input.botId } : {}),
        ...(first.id ? { entryId: first.id } : {}),
        ...(first.receiptRef ? { receiptRef: first.receiptRef } : {}),
      });
      if (!result.ok) return result;
      first = {};
      ledger = result.ledgerStore;
      toDevices += amount;
    }
  }
  if (remainder > 0.005) {
    const result = recordRepSettlement(loadRepSettlements(), {
      representativeId: repId,
      kind: "cashHandover",
      amount: Math.round(remainder * 100) / 100,
      currencyCode: input.currencyCode,
      date: input.date,
      note: input.note,
      rates: input.rates,
      handoverId,
      ...(input.botId ? { botId: input.botId } : {}),
      ...(moneyAccountId ? { accountId: moneyAccountId } : {}),
      ...first,
    });
    if (!result.ok) return result;
    saveRepSettlements(result.settlements);
    if (!moneyAccountId) saveCashEntries(postRepSettlementToCash(loadCashEntries(), result.settlement, loadRepresentativeStore()[repId]?.name ?? ""));
  }
  return { ok: true, toDevices: Math.round(toDevices * 100) / 100, remainder: remainder > 0.005 ? Math.round(remainder * 100) / 100 : 0 };
}
