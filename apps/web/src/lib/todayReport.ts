/**
 * 📋 «تقرير اليوم» inside the assistant (his Dec 28 2026 choices: today's figures, devices that need attention, reminders and
 * promises, and the reps' activity - the last one is the reps page's own «يحتاج انتباهك» list, components/RepAttentionList).
 * Built on the phone from the records already there (the same pure functions as «ملخص آخر اليوم», the reminders page and the
 * promises tool); nothing is sent anywhere. Pure.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import type { CashEntryList } from "./cashStore";
import { buildEveningSummary } from "./eveningSummary";
import type { LedgerByAccount } from "./ledgerStore";
import { dueReminders, type MyReminder } from "./myReminders";
import { bucketPromises, type PaymentPromise } from "./paymentPromises";
import { computeRenewalReminders, computeRestrictedDeviceReminders } from "./reminders";
import { needsLogin, type SessionCheckResults } from "./sessionCheck";
import { isStoppedAccount } from "./telegramMessages";

export interface AttentionDevice {
  id: string;
  name: string;
  /** Why, in Arabic: several reasons joined with « · ». */
  why: string;
}

export interface TodayReport {
  /** Today's money lines (each figure in its own currency), or one line saying nothing moved. */
  figures: string[];
  attention: AttentionDevice[];
  /** Promises due today or overdue, then reminders due today - one line each. */
  promises: string[];
  reminders: string[];
}

function renewalWhy(daysRemaining: number): string {
  if (daysRemaining < 0) return `التجديد متأخر ${-daysRemaining} يوم`;
  if (daysRemaining === 0) return "يتجدد اليوم";
  return daysRemaining === 1 ? "يتجدد غدًا" : `يتجدد بعد ${daysRemaining} أيام`;
}

export function buildTodayReport(input: {
  day: string;
  now: number;
  accounts: StarlinkAccountSummary[];
  ledgerStore: LedgerByAccount;
  cash: CashEntryList;
  sessions: SessionCheckResults;
  promises: PaymentPromise[];
  reminders: MyReminder[];
}): TodayReport {
  const live = input.accounts.filter((a) => !a.deletedAt && !a.archivedAt);

  const summary = buildEveningSummary({ day: input.day, accounts: input.accounts, ledgerStore: input.ledgerStore, cash: input.cash });
  const figures = summary && summary.lines.length > 0 ? summary.lines : ["لا حركة مسجّلة اليوم."];

  const reasons = new Map<string, string[]>();
  const add = (id: string, why: string) => {
    const list = reasons.get(id);
    if (list) list.push(why);
    else reasons.set(id, [why]);
  };
  for (const account of live) {
    if (needsLogin(input.sessions[account.id]?.status)) add(account.id, "خرج من الحساب");
  }
  for (const account of live) if (isStoppedAccount(account)) add(account.id, "موقوف");
  for (const { account } of computeRestrictedDeviceReminders(live)) add(account.id, "مقيّد");
  for (const { account, daysRemaining } of computeRenewalReminders(live, 1)) add(account.id, renewalWhy(daysRemaining));
  const byId = new Map(live.map((a) => [a.id, a]));
  const attention = [...reasons.entries()].map(([id, why]) => ({ id, name: byId.get(id)?.name || id, why: why.join(" · ") }));

  const buckets = bucketPromises(input.promises, input.day);
  const promise = (p: PaymentPromise, when: string) => `${p.name} · ${p.amount.toLocaleString("en-US")} ${p.currency} · ${when}`;
  const promises = [...buckets.overdue.map((p) => promise(p, `متأخر منذ ${p.dueDate}`)), ...buckets.today.map((p) => promise(p, "اليوم"))];

  const reminders = dueReminders(input.reminders, input.now).map((r) => (r.note ? `${r.name} · ${r.note}` : r.name));

  return { figures, attention, promises, reminders };
}
