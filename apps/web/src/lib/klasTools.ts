"use client";

/**
 * 🛠️ «كلاص»'s hands: the app's read tools (lib/assistantTools.ts) + answers from the records (lib/assistantAnswers.ts) +
 * actions he chose it may do by itself (his Dec 29 2026 «كل شيء وحده تمامًا»): record a customer's payment, an expense
 * from «الكاش», a reminder, remember a fact, prepare a WhatsApp message, open a page. Every action is a normal record
 * (reviewable, deletable) and goes in «ما فعله كلاص» (lib/klasLog.ts) with «↩️ تراجع». Each call is noted, so a command
 * Claude worked out becomes a skill (lib/klasMemory.ts).
 */

import type { AssistantTool } from "./claudeClient";
import { answerText } from "./toolAnswer";
import { assistantTools } from "./assistantTools";
import { answerIntent } from "./assistantAnswers";
import type { AssistantIntent, DeviceQuestion } from "./assistantIntents";
import { buildTodayReport } from "./todayReport";
import { loadAccounts } from "./telegramCommands";
import { loadClientStore } from "./clientStore";
import { loadRepresentativeStore } from "./repStore";
import { loadLedgerStore, type LedgerCurrency, type PaymentMethod, PAYMENT_METHODS } from "./ledgerStore";
import { loadCashEntries, recordCashEntry, saveCashEntries } from "./cashStore";
import { cashInHandEntries, loadAccountsBook } from "./moneyAccounts";
import { loadSessionCheckResults } from "./sessionCheck";
import { loadPromises } from "./paymentPromises";
import { addReminder, loadMyReminders, reminderAt, updateMyReminders } from "./myReminders";
import { localDay } from "./eveningSummary";
import { clientDevicesWithHistory, loadClientMoves } from "./clientMoves";
import { computeClientCombinedTotals } from "./clientAccount";
import { loadInvoices } from "./invoiceStore";
import { loadPartyAdjustments } from "./partyBalanceStore";
import { saveClientDevicePayment } from "./clientDevicePaymentSave";
import { fuzzyMatches, matches } from "./homeInsights";
import { buildWhatsAppLink } from "./whatsapp";
import { addFact, addWay, loadFacts, loadWays, saveFacts, saveWays, type KlasCall } from "./klasMemory";
import { logKlasAction } from "./klasLog";
import { withoutSeen } from "./klasSeen";
import { klasRecordTools } from "./klasRecords";
import { klasFollowTool } from "./klasFollow";
import { VOICE_TARGETS } from "./voiceCommands";
import type { StarlinkAccountSummary } from "@starnet/shared";

/** What a run did besides its words: a page to open, a WhatsApp message ready, whether records changed. */
export interface KlasEffects {
  calls: KlasCall[];
  openRoute?: string;
  whatsapp?: { link: string; text: string; to: string };
  changed: boolean;
  /** 💬 the open conversation it wrote down (save_followup) */
  followId?: string;
  /** the job whose way it kept (save_way) */
  learned?: string;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(str(v).replace(/[\s,]/g, "")));
const CURRENCIES: LedgerCurrency[] = ["MRU", "USD", "SIFA"];

async function liveDevices(): Promise<StarlinkAccountSummary[]> {
  return (await loadAccounts()).filter((a) => !a.deletedAt && !a.archivedAt);
}

function byName<T>(query: string, list: T[], fields: (t: T) => (string | undefined)[]): T[] {
  const exact = list.filter((t) => matches(query, ...fields(t)));
  return exact.length > 0 ? exact : list.filter((t) => fuzzyMatches(query, ...fields(t)));
}

/** The devices a name means: its customers' devices, or a device by its own name. */
async function devicesFor(who: string): Promise<StarlinkAccountSummary[]> {
  const devices = await liveDevices();
  const clients = Object.values(loadClientStore());
  const ids = new Set(byName(who, clients, (c) => [c.name, c.phone]).map((c) => c.id));
  const ofClients = devices.filter((d) => d.clientId && ids.has(d.clientId));
  return ofClients.length > 0 ? ofClients : byName(who, devices, (d) => [d.name, d.kitNumber]);
}

async function records(accounts?: StarlinkAccountSummary[]) {
  const all = accounts ?? (await loadAccounts());
  const ledger = loadLedgerStore();
  const cash = loadCashEntries();
  const moves = loadClientMoves();
  const invoices = loadInvoices();
  const adjustments = loadPartyAdjustments();
  const kept = all.filter((a) => !a.deletedAt);
  return {
    today: localDay(new Date()),
    accounts: all,
    clients: loadClientStore(),
    reps: loadRepresentativeStore(),
    ledger,
    cash,
    cashInHand: cashInHandEntries(cash, ledger, loadAccountsBook()),
    sessions: loadSessionCheckResults(),
    remainingOf: (clientId: string) => {
      const devices = clientDevicesWithHistory(kept, clientId, moves);
      const totals = computeClientCombinedTotals(invoices, adjustments, clientId, devices, ledger, moves);
      return Object.fromEntries(Object.entries(totals).map(([c, t]) => [c, t.remaining]));
    },
  };
}

const QUESTION_KINDS = ["till", "todayIn", "debtors", "owe", "devices", "repDevices", "find"] as const;
const DEVICE_WHICH: DeviceQuestion[] = ["today", "tomorrow", "week", "expired", "stopped", "signedOut", "restricted"];

/** The tools, each noting its call in `effects`. */
export function klasTools(effects: KlasEffects): AssistantTool[] {
  const noted = (tool: AssistantTool): AssistantTool => ({
    ...tool,
    run: async (input) => {
      effects.calls.push({ tool: tool.name, args: input });
      return tool.run(input);
    },
  });

  const own: AssistantTool[] = [
    {
      name: "records_question",
      description:
        "Answers from the phone's records. kind: till (cash in hand), todayIn (what came in today), debtors (customers who owe), owe (how much a customer owes - needs name), devices (needs which: today|tomorrow|week|expired|stopped|signedOut|restricted), repDevices (a rep's devices - needs name), find (customers, reps and devices by a name - needs name).",
      schema: {
        type: "object",
        properties: { kind: { type: "string", description: QUESTION_KINDS.join("|") }, name: { type: "string" }, which: { type: "string", description: DEVICE_WHICH.join("|") } },
        required: ["kind"],
      },
      run: async (input) => {
        const kind = str(input.kind) as (typeof QUESTION_KINDS)[number];
        if (!QUESTION_KINDS.includes(kind)) return "kind غير معروف";
        const name = str(input.name);
        const which = (DEVICE_WHICH.includes(str(input.which) as DeviceQuestion) ? str(input.which) : "week") as DeviceQuestion;
        const intent: AssistantIntent =
          kind === "devices" ? { kind, which } : kind === "owe" || kind === "repDevices" || kind === "find" ? { kind, name } : { kind };
        const answer = answerIntent(intent, await records());
        return [answer.title, answer.hint ?? "", ...answer.lines.slice(0, 40).map((l) => `- ${l.text}`)].filter(Boolean).join("\n");
      },
    },
    {
      name: "today_report",
      description: "Today's report: figures, devices needing attention, promises and reminders due.",
      schema: { type: "object", properties: {} },
      run: async () => {
        const r = await records();
        const report = buildTodayReport({ day: r.today, now: Date.now(), accounts: r.accounts, ledgerStore: r.ledger, cash: r.cash, sessions: r.sessions, promises: loadPromises(), reminders: loadMyReminders() });
        return [
          "أرقام اليوم:", ...report.figures,
          "أجهزة تحتاج انتباهًا:", ...report.attention.slice(0, 30).map((a) => `- ${a.name}: ${a.why}`),
          "وعود الدفع:", ...report.promises, "التذكيرات:", ...report.reminders,
        ].join("\n");
      },
    },
    {
      name: "record_payment",
      description:
        "Records a customer's payment on one of his devices, by itself (he chose no confirmation). who = customer or device name; amount > 0; currency MRU|USD|SIFA; method cash|bankily|masrvi|sedad|orange|nita (default cash). If the name fits several devices it lists them and records nothing - ask him which (then call again with the device's exact name).",
      schema: {
        type: "object",
        properties: { who: { type: "string" }, amount: { type: "number" }, currency: { type: "string" }, method: { type: "string" } },
        required: ["who", "amount", "currency"],
      },
      run: async (input) => {
        const who = str(input.who);
        const amount = num(input.amount);
        const currency = str(input.currency).toUpperCase() as LedgerCurrency;
        const method = (PAYMENT_METHODS.includes(str(input.method) as PaymentMethod) ? str(input.method) : "cash") as PaymentMethod;
        if (!who || !(amount > 0) || !CURRENCIES.includes(currency)) return "ناقص: الاسم والمبلغ والعملة (MRU أو USD أو SIFA).";
        const devices = await devicesFor(who);
        if (devices.length === 0) return `لم أجد زبونًا أو جهازًا باسم «${who}».`;
        if (devices.length > 1) return `«${who}» له ${devices.length} أجهزة - على أيها؟\n${devices.slice(0, 12).map((d) => `- ${d.name}`).join("\n")}`;
        const device = devices[0]!;
        const date = localDay(new Date());
        const result = saveClientDevicePayment(
          loadLedgerStore(),
          { id: device.id, name: device.name, email: device.expectedEmail || device.starlinkAccountEmail || undefined },
          { amount, currencyCode: currency, date, paymentMethod: method, cashMoved: method === "cash", note: "🤖 كلاص" },
        );
        if (!result.ok) return `لم أسجّلها: ${result.message}`;
        effects.changed = true;
        const text = `💵 دفعة ${amount.toLocaleString("en-US")} ${currency} على «${device.name}» (${method})`;
        logKlasAction({ text, undo: { kind: "payment", deviceId: device.id, entryId: result.entryId } });
        return `تم: ${text}.`;
      },
    },
    {
      name: "add_expense",
      description: "Records an expense paid from «الكاش» (money out). amount > 0, currency MRU|USD|SIFA, category (e.g. نقل، أكل، رصيد هاتف), note.",
      schema: { type: "object", properties: { amount: { type: "number" }, currency: { type: "string" }, category: { type: "string" }, note: { type: "string" } }, required: ["amount", "currency"] },
      run: (input) => {
        const amount = num(input.amount);
        const currency = str(input.currency).toUpperCase();
        if (!(amount > 0) || !CURRENCIES.includes(currency as LedgerCurrency)) return "ناقص: المبلغ والعملة.";
        const result = recordCashEntry(loadCashEntries(), { kind: "out", amount, currencyCode: currency, date: localDay(new Date()), category: str(input.category) || undefined, note: ["🤖 كلاص", str(input.note)].filter(Boolean).join(" · ") });
        if (!result.ok) return `لم أسجّله: ${result.message}`;
        saveCashEntries(result.entries);
        effects.changed = true;
        const text = `🧾 مصروف ${amount.toLocaleString("en-US")} ${currency}${str(input.category) ? ` (${str(input.category)})` : ""} من الكاش`;
        logKlasAction({ text, undo: { kind: "cash", entryId: result.entry.id } });
        return `تم: ${text}.`;
      },
    },
    {
      name: "add_reminder",
      description: "Adds a reminder about a customer or a device. who = name; date YYYY-MM-DD; time HH:MM (default 09:00); note.",
      schema: { type: "object", properties: { who: { type: "string" }, date: { type: "string" }, time: { type: "string" }, note: { type: "string" } }, required: ["who", "date"] },
      run: async (input) => {
        const who = str(input.who);
        const at = reminderAt(str(input.date), str(input.time) || "09:00");
        if (!who || at === null) return "ناقص: الاسم والتاريخ (YYYY-MM-DD).";
        const clients = byName(who, Object.values(loadClientStore()), (c) => [c.name, c.phone]);
        const devices = clients.length === 0 ? byName(who, await liveDevices(), (d) => [d.name]) : [];
        const target = clients[0] ? { kind: "client" as const, id: clients[0].id, name: clients[0].name } : devices[0] ? { kind: "device" as const, id: devices[0].id, name: devices[0].name } : null;
        if (!target) return `لم أجد «${who}».`;
        if (clients.length + devices.length > 1) return `«${who}» يطابق أكثر من واحد - من تقصد؟\n${[...clients.map((c) => c.name), ...devices.map((d) => d.name)].slice(0, 10).map((n) => `- ${n}`).join("\n")}`;
        let id = "";
        updateMyReminders((list) => {
          const next = addReminder(list, { kind: target.kind, targetId: target.id, name: target.name, at, note: str(input.note) });
          id = next[next.length - 1]!.id;
          return next;
        });
        effects.changed = true;
        const text = `⏰ تذكير «${target.name}» يوم ${str(input.date)} ${str(input.time) || "09:00"}${str(input.note) ? `: ${str(input.note)}` : ""}`;
        logKlasAction({ text, undo: { kind: "reminder", id } });
        return `تم: ${text}.`;
      },
    },
    {
      name: "save_way",
      description: "Keeps how a job is done on the app's pages, after you did it by hand and it worked: its short name (his words) and the presses in order, separated by «←». No names or amounts of this time.",
      schema: { type: "object", properties: { task: { type: "string" }, steps: { type: "string" } }, required: ["task", "steps"] },
      run: (input) => {
        const before = loadWays();
        const next = addWay(before, str(input.task), str(input.steps).split(/←|\n/));
        if (next === before) return "لم أحفظها (الاسم أو الخطوات ناقصة، أو علّمك هو هذه الطريقة بنفسه).";
        saveWays(next);
        effects.learned = str(input.task);
        return "حفظت الطريقة.";
      },
    },
    {
      name: "remember_fact",
      description: "Keeps something he taught you about his work, for every next command.",
      schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
      run: (input) => {
        const text = str(input.text);
        if (!text) return "لا شيء لأتذكره.";
        saveFacts(addFact(loadFacts(), withoutSeen(text)));
        return "تذكرت.";
      },
    },
    {
      name: "prepare_whatsapp",
      description: "Opens WhatsApp to a customer (by name) or a phone number, with the message written - he presses send in WhatsApp.",
      schema: { type: "object", properties: { to: { type: "string" }, text: { type: "string" } }, required: ["to", "text"] },
      run: (input) => {
        const to = str(input.to);
        const text = str(input.text);
        if (!to || !text) return "ناقص: لمن والرسالة.";
        const clients = byName(to, Object.values(loadClientStore()), (c) => [c.name, c.phone]);
        if (clients.length > 1) return `«${to}» يطابق ${clients.length} زبائن - من تقصد؟\n${clients.slice(0, 10).map((c) => `- ${c.name}`).join("\n")}`;
        const phone = clients[0]?.phone ?? (/\d{6,}/.test(to.replace(/\D/g, "")) ? to : undefined);
        const link = buildWhatsAppLink(phone, text);
        if (!link) return `لا رقم واتساب لـ«${clients[0]?.name ?? to}».`;
        effects.whatsapp = { link, text, to: clients[0]?.name ?? to };
        return "جاهزة: سيفتح واتساب والرسالة مكتوبة.";
      },
    },
    {
      name: "open_page",
      description: `Opens a page of the app after your answer. route one of: ${VOICE_TARGETS.map((t) => t.route).join(", ")}; or /clients?q=NAME, /?q=DEVICE.`,
      schema: { type: "object", properties: { route: { type: "string" } }, required: ["route"] },
      run: (input) => {
        const route = str(input.route);
        if (!route.startsWith("/")) return "مسار غير صحيح.";
        effects.openRoute = route;
        return "سأفتحها.";
      },
    },
  ];
  return [...assistantTools(), ...own, ...klasRecordTools(effects), klasFollowTool(effects)].map(noted);
}

const WRITES = new Set(["record_payment", "add_expense", "add_reminder", "add_customer", "edit_customer", "edit_device", "save_followup"]);
/** This many changes in one job need no question; the next one asks once (his Dec 30 2026 «الحذف والإرسال والجملة»). */
const FEW = 3;

/** ✋ Many changes at once: asks him before the fourth, one time for the whole job. */
export function askForMany(tools: AssistantTool[], confirm: (question: string) => Promise<boolean>): AssistantTool[] {
  let done = 0;
  let allowed: Promise<boolean> | null = null;
  return tools.map((t) =>
    WRITES.has(t.name)
      ? {
          ...t,
          run: async (input) => {
            if (++done > FEW) {
              allowed ??= confirm(`✏️ سيغيّر أشياء كثيرة دفعة واحدة: سجّل ${FEW} حتى الآن ويريد أن يكمل. أكمل؟`);
              if (!(await allowed)) return "قال لا للجملة. توقف وقل له ما تم.";
            }
            return t.run(input);
          },
        }
      : t,
  );
}

/** A learned skill's calls, run here without Claude: the tools' own words are the answer. */
export async function runCallsLocally(calls: KlasCall[], effects: KlasEffects): Promise<string> {
  const tools = klasTools(effects);
  const out: string[] = [];
  for (const call of calls) {
    const tool = tools.find((t) => t.name === call.tool);
    if (!tool) return "";
    out.push(answerText(await tool.run(call.args)));
  }
  return out.join("\n\n");
}
