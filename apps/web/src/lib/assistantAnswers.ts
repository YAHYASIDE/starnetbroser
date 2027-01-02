/**
 * 🧠 The assistant's answers from the phone's own records (his Dec 29 2026 choices): who a name is, how much a customer
 * owes, what is in «الكاش», what came in today, which devices end / stopped / signed out, a rep's devices, and a payment
 * to prepare. Each answer is lines he can tap to open the place - nothing is saved, paid or sent from here. Pure: the
 * records come in (components/AssistantAnswerView.tsx loads them), lib/assistantIntents.ts says what was asked.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import type { AssistantIntent, DeviceQuestion } from "./assistantIntents";
import { computeCashBalanceByCurrency, type CashEntryList } from "./cashStore";
import type { ClientStore } from "./clientStore";
import { homePaymentHref, homeSearchHref } from "./homeActions";
import { computeTodaySummary, deviceMatchesQuery, fuzzyMatches, matches } from "./homeInsights";
import type { LedgerByAccount } from "./ledgerStore";
import { computeRestrictedDeviceReminders } from "./reminders";
import { repPageHref } from "./repCards";
import type { RepresentativeStore } from "./repStore";
import { needsLogin, type SessionCheckResults } from "./sessionCheck";
import { isStoppedAccount, money, renewalGroups } from "./telegramMessages";

export interface AnswerLine {
  text: string;
  /** Tapping the line opens this place (and closes the assistant). */
  href?: string;
}

export interface AssistantAnswer {
  title: string;
  lines: AnswerLine[];
  /** Said under the title (how to use the lines, or why there are none). */
  hint?: string;
}

export interface AssistantRecords {
  today: string;
  accounts: StarlinkAccountSummary[];
  clients: ClientStore;
  reps: RepresentativeStore;
  ledger: LedgerByAccount;
  /** «الكاش» as cash in hand - the money page's own entries (lib/moneyAccounts.ts cashInHandEntries). */
  cashInHand: CashEntryList;
  /** Every cash entry (today's in / out). */
  cash: CashEntryList;
  sessions: SessionCheckResults;
  /** What a customer still owes, per currency (his account: devices + store + adjustments - lib/clientAccount.ts). */
  remainingOf: (clientId: string) => Record<string, number>;
}

/** How many lines one answer lists (the view folds the rest behind «عرض الكل»). */
export const ANSWER_LIMIT = 60;

const live = (accounts: StarlinkAccountSummary[]) => accounts.filter((a) => !a.deletedAt && !a.archivedAt);

/** Names that match: exact words first, then with a slip («مخمد» → «محمد»), like the home search. */
function byName<T>(query: string, list: T[], fields: (item: T) => (string | undefined)[]): T[] {
  const exact = list.filter((item) => matches(query, ...fields(item)));
  return exact.length > 0 ? exact : list.filter((item) => fuzzyMatches(query, ...fields(item)));
}

function owed(remaining: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(remaining).filter(([, v]) => v > 0.005));
}

function deviceLine(account: StarlinkAccountSummary, records: AssistantRecords, extra = ""): AnswerLine {
  const client = account.clientId ? records.clients[account.clientId]?.name : undefined;
  return { text: [account.name, client, extra].filter(Boolean).join(" · "), href: homeSearchHref(account.name) };
}

const clientHref = (name: string) => `/clients?q=${encodeURIComponent(name)}`;

const DEVICE_TITLES: Record<DeviceQuestion, string> = {
  today: "📅 تنتهي اليوم",
  tomorrow: "📅 تنتهي غدًا",
  week: "📅 تنتهي خلال 7 أيام",
  expired: "⛔ انتهت خلال 3 أيام",
  stopped: "⛔ الأجهزة الموقوفة",
  signedOut: "🔑 خرجت من الحساب",
  restricted: "🚫 الأجهزة المقيّدة",
};

function devicesFor(which: DeviceQuestion, records: AssistantRecords): StarlinkAccountSummary[] {
  const accounts = live(records.accounts);
  const groups = renewalGroups(accounts, records.today);
  switch (which) {
    case "today":
      return groups.today;
    case "tomorrow":
      return groups.tomorrow;
    case "week":
      return [...groups.today, ...groups.tomorrow, ...groups.in3, ...groups.in7];
    case "expired":
      return groups.expired;
    case "stopped":
      return accounts.filter(isStoppedAccount);
    case "signedOut":
      return accounts.filter((a) => needsLogin(records.sessions[a.id]?.status));
    case "restricted":
      return computeRestrictedDeviceReminders(accounts).map((r) => r.account);
  }
}

export function answerIntent(intent: AssistantIntent, records: AssistantRecords): AssistantAnswer {
  const clients = Object.values(records.clients);
  switch (intent.kind) {
    case "till": {
      const balance = money(computeCashBalanceByCurrency(records.cashInHand));
      return { title: "💵 الكاش", lines: [{ text: balance ? `في الكاش الآن: ${balance}` : "الكاش فارغ", href: "/money" }] };
    }
    case "todayIn": {
      const t = computeTodaySummary(records.ledger, records.cash, records.today);
      const lines: AnswerLine[] = [
        { text: `💵 تحصّل اليوم من الأجهزة: ${money(t.collected) || "لا شيء"}` },
        { text: `📥 دخل الكاش: ${money(t.cashIn) || "لا شيء"}` },
        { text: `📤 خرج من الكاش: ${money(t.cashOut) || "لا شيء"}` },
        { text: `🧾 عمليات اليوم: ${t.operations}` },
      ];
      return { title: "📥 اليوم", lines: lines.map((l) => ({ ...l, href: "/reports" })) };
    }
    case "debtors": {
      const rows = clients
        .map((c) => ({ c, rest: owed(records.remainingOf(c.id)) }))
        .filter((r) => Object.keys(r.rest).length > 0)
        .sort((a, b) => a.c.name.localeCompare(b.c.name, "ar"));
      return {
        title: `⏳ على الزبائن (${rows.length})`,
        hint: rows.length === 0 ? "✓ لا ديون على الزبائن." : undefined,
        lines: rows.map((r) => ({ text: `${r.c.name} · ${money(r.rest)}`, href: clientHref(r.c.name) })),
      };
    }
    case "owe": {
      const found = byName(intent.name, clients, (c) => [c.name, c.phone]);
      if (found.length === 0) return { title: "🔎 بحث", lines: [], hint: "لم أجد زبونًا بهذا الاسم." };
      return {
        title: "💳 كم عليه",
        lines: found.slice(0, ANSWER_LIMIT).map((c) => {
          const rest = owed(records.remainingOf(c.id));
          return { text: `${c.name} · ${Object.keys(rest).length > 0 ? `عليه ${money(rest)}` : "✓ لا شيء عليه"}`, href: clientHref(c.name) };
        }),
      };
    }
    case "devices": {
      const list = devicesFor(intent.which, records);
      return {
        title: `${DEVICE_TITLES[intent.which]} (${list.length})`,
        hint: list.length === 0 ? "✓ لا أجهزة." : intent.which === "signedOut" ? "حسب آخر فحص للجلسات." : "حسب آخر مزامنة.",
        lines: list.map((a) => deviceLine(a, records)),
      };
    }
    case "repDevices": {
      const reps = byName(intent.name, Object.values(records.reps), (r) => [r.name, r.phone]);
      if (reps.length === 0) return { title: "🔎 بحث", lines: [], hint: "لم أجد مندوبًا بهذا الاسم." };
      if (reps.length > 1) {
        return {
          title: `🤝 وجدت ${reps.length} مندوبين`,
          lines: reps.map((r) => ({ text: r.name, href: `/representatives${repPageHref(r.id, "devices")}` })),
        };
      }
      const rep = reps[0]!;
      const devices = live(records.accounts).filter((a) => a.representativeId === rep.id);
      return {
        title: `🤝 أجهزة ${rep.name} (${devices.length})`,
        lines: [{ text: `📂 افتح صفحة ${rep.name}`, href: `/representatives${repPageHref(rep.id, "devices")}` }, ...devices.map((a) => deviceLine(a, records))],
      };
    }
    case "find": {
      const accounts = live(records.accounts);
      const lines: AnswerLine[] = [
        ...byName(intent.name, clients, (c) => [c.name, c.phone]).map((c) => ({ text: `👤 ${c.name}`, href: clientHref(c.name) })),
        ...byName(intent.name, Object.values(records.reps), (r) => [r.name, r.phone]).map((r) => ({
          text: `🤝 ${r.name}`,
          href: `/representatives${repPageHref(r.id)}`,
        })),
        ...accounts
          .filter((a) => deviceMatchesQuery(intent.name, a, a.clientId ? records.clients[a.clientId] : undefined))
          .map((a) => ({ ...deviceLine(a, records), text: `📡 ${deviceLine(a, records).text}` })),
      ];
      return { title: `🔎 وجدت ${lines.length}`, lines, hint: lines.length === 0 ? "لم أجد زبونًا أو مندوبًا أو جهازًا بهذا الاسم." : undefined };
    }
    case "payment": {
      const accounts = live(records.accounts);
      const ofClients = new Set(byName(intent.name, clients, (c) => [c.name, c.phone]).map((c) => c.id));
      const devices = accounts.filter((a) => (a.clientId && ofClients.has(a.clientId)) || matches(intent.name, a.name));
      const amount = intent.currency ? money({ [intent.currency]: intent.amount }) : intent.amount.toLocaleString("en-US");
      return {
        title: `💵 دفعة ${amount}`,
        hint:
          devices.length === 0
            ? "لم أجد جهازًا لهذا الاسم."
            : "اختر الجهاز: يُفتح نموذج الدفعة والمبلغ مكتوب. راجعه واضغط «حفظ» بنفسك - لا يُحفظ شيء من هنا.",
        lines: devices.map((a) => ({ ...deviceLine(a, records), href: homePaymentHref(a.id, { amount: intent.amount, currency: intent.currency }) })),
      };
    }
  }
}
