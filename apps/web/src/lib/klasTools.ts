"use client";

/**
 * 🛠️ «كلاص»'s hands: the app's read tools (lib/assistantTools.ts) + answers from the records (lib/assistantAnswers.ts) +
 * actions he chose it may do by itself (his Dec 29 2026 «كل شيء وحده تمامًا»): record a customer's payment, an expense
 * from «الكاش», a reminder, remember a fact, prepare a WhatsApp message. Every action is a normal record
 * (reviewable, deletable) and goes in «ما فعله كلاص» (lib/klasLog.ts) with «↩️ تراجع».
 */

import type { AssistantTool } from "./claudeClient";
import { assistantTools } from "./assistantTools";
import { answerIntent } from "./assistantAnswers";
import type { AssistantIntent, DeviceQuestion } from "./assistantIntents";
import { buildTodayReport } from "./todayReport";
import { loadAccounts } from "./telegramCommands";
import { loadClientStore } from "./clientStore";
import { loadRepresentativeStore } from "./repStore";
import { loadLedgerStore, type LedgerCurrency, type PaymentMethod, PAYMENT_METHODS } from "./ledgerStore";
import { loadCashEntries, saveCashEntries } from "./cashStore";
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
import { addFact, addWay, factByCode, factsFull, forgetFact, loadFacts, updateFacts, updateWays } from "./klasMemory";
import { clientNotesLine, noteClient, noteDevice } from "./klasNotes";
import { logKlasAction } from "./klasLog";
import { withoutSeen } from "./klasSeen";
import { clientsOf, devicesOf, klasRecordTools, several } from "./klasRecords";
import { klasFollowTool } from "./klasFollow";
import { expenseCategory, expensesLike, moneyId, nextMoneyId, paymentsLike } from "./klasMoney";
import { changesRecords } from "./klasPolicy";
import { loadExpenseTree } from "./expenseTreeStore";
import { customersSifaRate } from "./moneyLineOps";
import { isUsableRef, normalizeRef } from "./paymentRefs";
import { addPersonalExpense, loadPersonalExpenses, savePersonalExpenses, syncExpenseCash } from "./personalExpenses";
import { receiptDateLabel } from "./receiptCheck";
import { receiptMoneyNow } from "./receiptMoneyRun";
import type { StarlinkAccountSummary } from "@starnet/shared";

/** What a run did besides its words: a WhatsApp message ready, whether records changed. */
export interface KlasEffects {
  whatsapp?: { link: string; text: string; to: string };
  changed: boolean;
  /** 💬 the open conversation it wrote down (save_followup) */
  followId?: string;
  /** the job whose way it kept (save_way) */
  learned?: string;
  /** The job on the phone it works for: its records carry it. */
  jobId?: string;
  /** Asks him on the screen. Absent = it cannot be asked here: nothing is recorded. */
  confirm?: (question: string) => Promise<boolean>;
  /** What the app's own page wrote while he was answering comes in first. */
  fresh?: () => Promise<void>;
  /** The money record being written, set just before: it is looked for after saving (wasKept). */
  wrote?: { kind: "payment" | "expense"; id: string; on?: string };
}

/** The record is really in the books now. */
export function wasKept(w: NonNullable<KlasEffects["wrote"]>): boolean {
  return w.kind === "payment" ? (loadLedgerStore()[w.on ?? ""] ?? []).some((e) => e.id === w.id) : loadPersonalExpenses().some((e) => e.id === w.id);
}

/** «هل هذه ثانية؟» - null = he said yes; else why nothing was recorded. */
async function another(effects: KlasEffects, question: string): Promise<string | null> {
  if (!effects.confirm) return `لم أسجّل شيئًا. ${question} اسأله، فلا يمكن سؤاله من هنا.`;
  if (!(await effects.confirm(question))) return "لم أسجّل شيئًا: قال إنها نفسها أو لم يجب. لا تُعد المحاولة.";
  await effects.fresh?.();
  return null;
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

/** The tools. What a run did besides its words goes in `effects`. */
export function klasTools(effects: KlasEffects): AssistantTool[] {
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
        const noted = name && (kind === "owe" || kind === "find") ? clientsOf(name).slice(0, 5).map((c) => [c.name, clientNotesLine(c.id)]).filter(([, n]) => n).map(([who, n]) => `📝 ملاحظات «${who}»: ${n}`) : [];
        return [answer.title, answer.hint ?? "", ...answer.lines.slice(0, 40).map((l) => `- ${l.text}`), ...noted].filter(Boolean).join("\n");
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
        "Records a customer's payment on one of his devices, by itself (he chose no confirmation). who = customer or device name; amount > 0; currency MRU|USD|SIFA; method cash|bankily|masrvi|sedad|orange|nita (default cash). If the name fits several devices it lists them and records nothing - ask him which (then call again with the device's exact name). receipt = the operation's number when it is paid by a receipt on the screen: one receipt is recorded once. A payment like one already there is asked about by itself.",
      schema: {
        type: "object",
        properties: { who: { type: "string" }, amount: { type: "number" }, currency: { type: "string" }, method: { type: "string" }, receipt: { type: "string" } },
        required: ["who", "amount", "currency"],
      },
      run: async (input) => {
        const who = str(input.who);
        const amount = num(input.amount);
        const currency = str(input.currency).toUpperCase() as LedgerCurrency;
        const method = (PAYMENT_METHODS.includes(str(input.method) as PaymentMethod) ? str(input.method) : "cash") as PaymentMethod;
        const ref = str(input.receipt);
        if (!who || !(amount > 0) || !CURRENCIES.includes(currency)) return "ناقص: الاسم والمبلغ والعملة (MRU أو USD أو SIFA).";
        const devices = await devicesFor(who);
        if (devices.length === 0) return `لم أجد زبونًا أو جهازًا باسم «${who}».`;
        if (devices.length > 1) return `«${who}» له ${devices.length} أجهزة - على أيها؟\n${devices.slice(0, 12).map((d) => `- ${d.name}`).join("\n")}`;
        const device = devices[0]!;
        const all = await liveDevices();
        const used = () => (isUsableRef(ref) ? receiptMoneyNow((id) => all.find((d) => d.id === id)?.name ?? "").get(normalizeRef(ref)) : undefined);
        const before = used();
        if (before) return `لم أسجّلها: هذا الإيصال ${before.text}.`;
        const date = localDay(new Date());
        const words = `${amount.toLocaleString("en-US")} ${currency}`;
        // 🔒 the same customer, amount and days: his word first - it may be the payment of a receipt he checked a minute ago
        const alike = paymentsLike(
          { ledger: loadLedgerStore(), adjustments: loadPartyAdjustments() },
          { devices: device.clientId ? all.filter((d) => d.clientId === device.clientId) : [device], clientId: device.clientId ?? undefined, amount, currency, date, ...(isUsableRef(ref) ? { receipt: ref } : {}) },
        );
        if (alike.length > 0) {
          const why = await another(effects, `💵 دفعة ${words} مسجّلة من قبل على ${alike[0]!.on} يوم ${receiptDateLabel(alike[0]!.date)}.\nهل هذه دفعة ثانية غيرها؟`);
          if (why) return why;
          const now = used();
          if (now) return `لم أسجّلها: هذا الإيصال ${now.text}.`;
        }
        const ledger = loadLedgerStore();
        const entryId = nextMoneyId(moneyId(effects.jobId, ["payment", device.id, amount, currency, method]), (id) => (ledger[device.id] ?? []).some((e) => e.id === id));
        const rate = customersSifaRate(currency);
        effects.wrote = { kind: "payment", id: entryId, on: device.id };
        const result = saveClientDevicePayment(
          ledger,
          { id: device.id, name: device.name, email: device.expectedEmail || device.starlinkAccountEmail || undefined },
          { amount, currencyCode: currency, date, paymentMethod: method, cashMoved: method === "cash", note: "🤖 كلاص", entryId, ...(isUsableRef(ref) ? { receiptRef: ref } : {}), ...(rate ? { sifaMruPer1000: rate } : {}) },
        );
        if (!result.ok) {
          effects.wrote = undefined;
          return `لم أسجّلها: ${result.message}`;
        }
        effects.changed = true;
        const text = `💵 دفعة ${words} على «${device.name}» (${method})`;
        logKlasAction({ text, undo: { kind: "payment", deviceId: device.id, entryId: result.entryId } });
        return `تم: ${text}.${currency === "SIFA" && !rate ? " لا يوجد «سعر سيفا للزبائن» مسجّل، فبقيت بلا سعر بالأوقية - قل له ذلك." : ""}`;
      },
    },
    {
      name: "add_expense",
      description: "Records an expense paid from «الكاش» (money out). amount > 0, currency MRU|USD|SIFA, category (e.g. نقل، أكل، رصيد هاتف), note.",
      schema: { type: "object", properties: { amount: { type: "number" }, currency: { type: "string" }, category: { type: "string" }, note: { type: "string" } }, required: ["amount", "currency"] },
      run: async (input) => {
        const amount = num(input.amount);
        const currency = str(input.currency).toUpperCase();
        if (!(amount > 0) || !CURRENCIES.includes(currency as LedgerCurrency)) return "ناقص: المبلغ والعملة.";
        const date = localDay(new Date());
        const words = `${amount.toLocaleString("en-US")} ${currency}`;
        const alike = expensesLike({ expenses: loadPersonalExpenses(), cash: loadCashEntries() }, { amount, currency, date });
        if (alike.length > 0) {
          const why = await another(effects, `🧾 مصروف ${words} مسجّل من قبل في ${alike[0]!.on} يوم ${receiptDateLabel(alike[0]!.date)}.\nهل هذا مصروف ثانٍ غيره؟`);
          if (why) return why;
        }
        // the same record as «➖ مصروف» on the windows: in «المصروفات», with its line in «الكاش»
        const tree = loadExpenseTree();
        const said = str(input.category);
        const category = expenseCategory(said, tree);
        const list = loadPersonalExpenses();
        const made = addPersonalExpense(list, { categoryId: category.id, amount, currencyCode: currency, date, fromCash: true, note: ["🤖 كلاص", category.known ? "" : said, str(input.note)].filter(Boolean).join(" · ") });
        if (!made.ok) return `لم أسجّله: ${made.message}`;
        const id = nextMoneyId(moneyId(effects.jobId, ["expense", amount, currency, said]), (x) => list.some((e) => e.id === x));
        const expense = { ...made.expense, id };
        effects.wrote = { kind: "expense", id };
        saveCashEntries(syncExpenseCash(loadCashEntries(), expense, tree));
        savePersonalExpenses([...list, expense]);
        effects.changed = true;
        const text = `🧾 مصروف ${words}${said ? ` (${said})` : ""} من الكاش`;
        logKlasAction({ text, undo: { kind: "expense", id } });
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
        let kept = false;
        updateWays((list) => {
          const next = addWay(list, str(input.task), withoutSeen(str(input.steps)).split(/←|\n/));
          kept = next !== list;
          return next;
        });
        if (!kept) return "لم أحفظها (الاسم أو الخطوات ناقصة، أو علّمك هو هذه الطريقة بنفسه).";
        effects.changed = true;
        effects.learned = str(input.task);
        return "حفظت الطريقة.";
      },
    },
    {
      name: "remember_fact",
      description:
        "Keeps something he taught you, for good. About ONE customer or device: who = their name / email / KIT - it becomes a note on their card, and you see it when you look for them. About the work in general: no who - it comes with every command. replaces = the #code of a fact above that is no longer true (his correction); with an empty text it is forgotten.",
      schema: { type: "object", properties: { text: { type: "string" }, who: { type: "string" }, replaces: { type: "string" } }, required: ["text"] },
      run: (input) => {
        const text = str(input.text);
        const who = str(input.who);
        const code = str(input.replaces);
        if (who) {
          if (!text) return "لا شيء لأتذكره.";
          const clients = clientsOf(who);
          const devices = clients.length === 0 ? devicesOf(who) : [];
          if (clients.length + devices.length === 0) return `لم أجد «${who}». اسأله من يقصد، أو احفظها عامة بلا who.`;
          if (clients.length + devices.length > 1) return several(who, [...clients, ...devices].map((x) => x.name));
          const owner = (clients[0] ?? devices[0])!;
          const words = `📝 ملاحظة على «${owner.name}»: ${text}`;
          if (clients[0]) {
            const noteId = noteClient(owner.id, text);
            if (!noteId) return "هذه الملاحظة موجودة عنده من قبل.";
            logKlasAction({ text: words, undo: { kind: "client-note", clientId: owner.id, noteId } });
          } else {
            const made = noteDevice(owner.id, text);
            if (!made) return "هذه الملاحظة موجودة على الجهاز من قبل.";
            logKlasAction({ text: words, undo: { kind: "device-note", deviceId: owner.id, ...made } });
          }
          effects.changed = true;
          return `تم: ${words}.`;
        }
        const facts = loadFacts();
        const old = code ? factByCode(facts, code) : undefined;
        if (code && !old) return "لا معلومة بهذا الرمز. لم أغيّر شيئًا.";
        if (!text && !old) return "لا شيء لأتذكره.";
        const left = old ? forgetFact(facts, old.id) : facts;
        if (text && factsFull(left)) return "ذاكرتي ممتلئة، لم أحفظها. قل له أن يحذف ما لا يلزم: الإعدادات ← الاختصارات ← 🧠 ما تعلّمه وما سجّله.";
        const wanted = text ? addFact(left, text) : left;
        updateFacts((list) => {
          const rest = old ? forgetFact(list, old.id) : list;
          return text ? addFact(rest, text) : rest;
        });
        effects.changed = true;
        if (!text) return "نسيتها.";
        return wanted === left ? "أعرفها من قبل." : old ? "صحّحتها." : "تذكرت.";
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
  ];
  return [...assistantTools(), ...own, ...klasRecordTools(effects), klasFollowTool(effects)];
}

/** This many changes in one job need no question; the next one asks once (his Dec 30 2026 «الحذف والإرسال والجملة»). */
const FEW = 3;

/** ✋ Many changes at once: asks him before the fourth, one time for the whole job. */
export function askForMany(tools: AssistantTool[], confirm: (question: string) => Promise<boolean>): AssistantTool[] {
  let done = 0;
  let allowed: Promise<boolean> | null = null;
  return tools.map((t) =>
    changesRecords(t.name)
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
