/**
 * 🧠 One job of «كلاص» over another app, from his words to the answer shown there (lib/klasPhone.ts): the same knowledge, memory and ready tools as in
 * STAR NET, with the phone's screen in place of the app's page. Runs in the hidden page (components/KlasPhoneRunner.tsx), so it works with STAR NET
 * closed; each record it makes is saved to the phone before the next step.
 */

import { askAssistant, type AssistantTool } from "./claudeClient";
import { localDay } from "./eveningSummary";
import { klasDataTool } from "./klasData";
import { klasSystem } from "./klasKnowledge";
import { canUndoKlas, loadKlasLog, undoKlasAction } from "./klasLog";
import { loadFacts, loadWays } from "./klasMemory";
import { phoneTools, screenText, type Phone, type PhoneAnswer } from "./klasPhone";
import { askWhen, keepReply, replyContext, replyTools, type ReplyState } from "./klasReply";
import { withoutSeen } from "./klasSeen";
import { addKlasStep, OVER_LIMIT, overKlasLimit, stepCost } from "./klasSpend";
import { allowedTools, changesRecords } from "./klasPolicy";
import { closeLostTasks, endTask, keepTask, newTask, startStep, whyOf, type KlasTask } from "./klasTasks";
import { askForMany, klasTools, wasKept, type KlasEffects } from "./klasTools";

const CHAT_KEY = "starnet.klasPhoneChat";
/** His Jan 2 2027 choice: it remembers the last day's talk, with what it did. */
const TALK_MS = 24 * 60 * 60_000;
const KEEP_TURNS = 24;
const TURN_CHARS = 600;
const DID_CHARS = 120;
/** «محادثة جديدة» alone: from here on nothing of before, and nothing is asked of Claude. */
const NEW_TALK = /^\s*(?:ابد[أا]\s+)?محادث[ةه]\s+جديد[ةه]\s*[.!]?\s*$/;
const MAX_STEPS = 45;
/** The phone waits for a sign of life while it thinks. */
const ALIVE_MS = 20_000;

interface Turn {
  role: "user" | "assistant";
  text: string;
  at: number;
  /** Its answer: what it recorded in that job. His words: the app he said them over. */
  did?: { id: string; text: string }[];
  over?: string;
}

/** A turn as the model reads it: what was done is said as done, so it is not done again. */
function turnText(t: Turn, undone: Set<string>): string {
  const when = new Date(t.at).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  if (t.role === "user") return `[${when}${t.over ? ` · ${t.over}` : ""}] ${t.text}`;
  return t.did?.length ? `${t.text}\n(done then, already recorded: ${t.did.map((d) => (undone.has(d.id) ? `${d.text} [he took this back]` : d.text)).join(" ؛ ")})` : t.text;
}

function loadTalk(now: number): Turn[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(CHAT_KEY) ?? "[]");
    const turns = Array.isArray(v) ? (v as Turn[]) : [];
    const day = turns.filter((t) => t && typeof t.text === "string" && now - t.at < TALK_MS);
    // the model's talk starts with his words
    const first = day.findIndex((t) => t.role === "user");
    return first < 0 ? [] : day.slice(first);
  } catch {
    return [];
  }
}

function saveTalk(turns: Turn[]): void {
  try {
    window.localStorage.setItem(CHAT_KEY, JSON.stringify(turns.slice(-KEEP_TURNS).map((t) => ({ ...t, text: withoutSeen(t.text).slice(0, TURN_CHARS), ...(t.did ? { did: t.did.map((d) => ({ id: d.id, text: withoutSeen(d.text).slice(0, DID_CHARS) })) } : {}) }))));
  } catch {
    // storage full
  }
}

/** Said on the phone while a ready tool works. */
const WORDS: Record<string, string> = {
  add_customer: "👤 يضيف الزبون",
  edit_customer: "✏️ يعدّل الزبون",
  edit_device: "✏️ يعدّل الجهاز",
  device_logins: "🔑 يقرأ بيانات الجهاز",
  record_payment: "💵 يسجّل الدفعة",
  add_expense: "💵 يسجّل المصروف",
  add_reminder: "🔔 يضيف التذكير",
  find_customer: "🔎 يبحث عن الزبون",
  prepare_whatsapp: "💬 يفتح المحادثة",
  save_followup: "💬 يحفظ المتابعة",
  remember_fact: "🧠 يحفظ ما علّمته",
};

export interface PhoneRunHost {
  phone: Phone;
  /** What STAR NET's own page wrote meanwhile comes in first. */
  before(): Promise<void>;
  /** On the phone's disk, for the other page and the team. false = the disk did not take it. */
  saved(): Promise<boolean | void>;
  signal?: AbortSignal;
}

export async function runPhoneJob(task: { id: string; text: string; reply?: boolean; device?: string }, host: PhoneRunHost): Promise<void> {
  // 💬 «رد عليه»: what it learns on the way, to keep the conversation's file
  const state: ReplyState | null = task.reply ? { device: task.device } : null;
  const phone: Phone = async (ask) => {
    const a = await host.phone({ ...ask, id: task.id });
    if (state && a.sent) state.sent = a.sent;
    return a;
  };
  closeLostTasks();
  const record: KlasTask = newTask(task.id, task.text || "رد عليه", task.reply ? "reply" : "job");
  let ended: { state: "done" | "failed" | "stopped"; why?: string } | null = null;
  // a step he stopped half way may end after the job: it is added to the ended record, never opens it again
  const note = () => keepTask(ended ? endTask(record, ended.state, ended.why) : record);
  const close = (state: "done" | "failed" | "stopped", why?: string) => {
    ended = { state, why };
    note();
  };
  note();
  const alive = window.setInterval(() => void phone({ do: "alive" }), ALIVE_MS);
  const started = new Date().toISOString();
  const end = (text: string) =>
    phone({
      do: "end",
      text,
      undo: loadKlasLog()
        .filter((a) => a.at >= started)
        .reverse()
        .map((a) => ({ id: a.id, text: a.text, can: canUndoKlas(a) })),
    });
  try {
    await host.before();
    if (!state && NEW_TALK.test(task.text)) {
      saveTalk([]);
      close("done");
      return void (await end("🆕 بدأنا من جديد. ما علّمته لي باقٍ."));
    }
    if (overKlasLimit()) {
      close("failed", OVER_LIMIT);
      return void (await end(`⚠️ ${OVER_LIMIT}`));
    }
    const confirm = async (q: string) => (await phone({ do: "ask", text: q })).yes === true;
    const effects: KlasEffects = { changed: false, jobId: task.id, confirm, fresh: () => host.before() };
    const now = Date.now();
    // a reply is about what is on the screen, not about what was said before
    const kept = loadTalk(now);
    const talk = state ? [] : kept;
    const undone = new Set(loadKlasLog().filter((a) => a.undoneAt).map((a) => a.id));
    const first = await phone({ do: "look" });
    if (first.stopped) {
      close("stopped");
      return void (await end("أوقفته."));
    }
    const message = `${task.text}\n\n${state ? `${replyContext(task.device)}\n\n` : ""}<phone_screen_now>\n${screenText({ ...first, said: "" })}\n</phone_screen_now>`;

    const ready = klasTools(effects);
    const own = [...ready, klasDataTool()].map((tool): AssistantTool => ({
      ...tool,
      ...(tool.name === "prepare_whatsapp"
        ? { description: "Opens the WhatsApp conversation of a customer (by name) or a number with the text already written in it, and returns that screen: then press send there (he is asked)." }
        : {}),
      run: async (input) => {
        if (host.signal?.aborted) return "أوقفك هو - لا تكمل.";
        await phone({ do: "step", text: `${WORDS[tool.name] ?? "📖 يقرأ بيانات STAR NET"}…` });
        await host.before();
        if (host.signal?.aborted) return "أوقفك هو - لا تكمل.";
        effects.wrote = undefined;
        let said: Awaited<ReturnType<AssistantTool["run"]>>;
        let broke: unknown = null;
        try {
          said = await tool.run(input);
        } catch (err) {
          if (!changesRecords(tool.name)) throw err;
          broke = err;
          said = "";
        }
        // 🔎 what was written is looked for again after saving: the answer says what is in the books, not what was meant
        const wrote = effects.wrote as KlasEffects["wrote"];
        if (effects.changed || broke) {
          effects.changed = false;
          const onDisk = (await host.saved()) !== false;
          const kept = onDisk && (wrote ? wasKept(wrote) : !broke);
          const step = [...record.steps].reverse().find((s) => s.tool === tool.name && s.state === "running");
          if (step) {
            if (wrote) step.record = { kind: wrote.kind, id: wrote.id };
            else if (!broke) step.record = { kind: tool.name, id: "" };
            step.saved = kept;
            if (broke) step.why = whyOf(broke);
          }
          if (broke) return kept ? `سُجّل رغم خطأ بعده (${whyOf(broke)}). لا تسجّله مرة ثانية.` : `خطأ أثناء التسجيل (${whyOf(broke)}). لا تُعد التسجيل: اقرأ السجلات أولًا، وقل له ما وجدت.`;
          if (!kept) return `${typeof said === "string" ? said : said.caption}\n⚠️ لم يتأكد حفظه على الهاتف. لا تسجّله مرة ثانية، وقل له أن يراجعه.`;
        }
        if (tool.name === "prepare_whatsapp" && effects.whatsapp) {
          const { link } = effects.whatsapp;
          effects.whatsapp = undefined;
          return screenText(await phone({ do: "chat", link }));
        }
        return said;
      },
    }));
    // one at a time: two questions never cover each other, and the second of two equal payments sees the first
    let last: Promise<unknown> = Promise.resolve();
    const inTurn = (tool: AssistantTool): AssistantTool => ({
      ...tool,
      run: (input) => {
        const now = last.then(() => tool.run(input));
        last = now.catch(() => undefined);
        return now;
      },
    });
    /** 🧾 Each tool it uses is a step of the job's record: its name and its end, never what it was given. */
    const noted = (tool: AssistantTool): AssistantTool => ({
      ...tool,
      run: async (input) => {
        const step = startStep(record, tool.name);
        note();
        const at = Date.now();
        try {
          const said = await tool.run(input);
          if (step) step.state = step.why ? "failed" : "ok";
          return said;
        } catch (err) {
          if (step) {
            step.state = "failed";
            step.why = whyOf(err);
          }
          throw err;
        } finally {
          if (step) step.ms = Date.now() - at;
          note();
        }
      },
    });
    const tools = allowedTools([...phoneTools(phone), ...(state ? replyTools(phone, state) : []), ...askForMany(own, confirm)]).map(noted).map(inTurn);

    const answer = await askAssistant(
      klasSystem(loadFacts(), localDay(new Date()), loadWays(), true, Boolean(state)),
      [...talk.map((t) => ({ role: t.role, text: turnText(t, undone) })), { role: "user", text: message }],
      tools,
      { maxIterations: MAX_STEPS, effort: "low", signal: host.signal, onStep: (used) => {
        addKlasStep(used);
        record.calls++;
        record.cost += stepCost(used);
      }, halt: () => (overKlasLimit() ? OVER_LIMIT : null) },
    );
    let said = answer.ok ? answer.value : host.signal?.aborted ? "أوقفته." : `⚠️ ${answer.message}`;
    const did = loadKlasLog().filter((a) => a.at >= started && !a.undoneAt).reverse().map(({ id, text }) => ({ id, text })).slice(0, 8);
    saveTalk([...kept, { role: "user", text: task.text || "رد عليه", at: now, ...(first.label ? { over: first.label } : {}) }, { role: "assistant", text: said, at: Date.now(), ...(did.length ? { did } : {}) }]);
    if (state && !host.signal?.aborted) {
      await host.before();
      keepReply(state, effects);
      if (effects.followId) {
        await host.saved();
        const when = await askWhen(phone, effects.followId);
        said = [said, when].filter(Boolean).join("\n");
      }
    }
    await host.saved();
    if (host.signal?.aborted) close("stopped");
    else if (answer.ok) close("done");
    else close("failed", answer.message);
    await end(said);
  } catch (err) {
    close(host.signal?.aborted ? "stopped" : "failed", whyOf(err));
    await end(`⚠️ تعذّر إكمال العمل. السبب: ${whyOf(err)}\nانظر ما تم ثم أعد الطلب.`);
  } finally {
    window.clearInterval(alive);
  }
}

/** ↩️ on the answer's card. */
export async function undoPhoneAct(task: { id: string; undo: string }, host: PhoneRunHost): Promise<void> {
  await host.before();
  const ok = undoKlasAction(task.undo);
  if (ok) await host.saved();
  await host.phone({ do: "end", id: task.id, ok });
}

/** Everything that waits on the phone, one after the other. */
export async function phoneRounds(host: Omit<PhoneRunHost, "signal">, signal: () => AbortSignal): Promise<void> {
  for (;;) {
    const task: PhoneAnswer = await host.phone({ do: "task" });
    if (!task.id) return;
    if (task.undo) await undoPhoneAct({ id: task.id, undo: task.undo }, host);
    else await runPhoneJob({ id: task.id, text: task.text ?? "", reply: task.reply, device: task.device }, { ...host, signal: signal() });
  }
}
