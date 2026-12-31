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
import { addKlasStep, OVER_LIMIT, overKlasLimit } from "./klasSpend";
import { askForMany, klasTools, type KlasEffects } from "./klasTools";

const CHAT_KEY = "starnet.klasPhoneChat";
/** «وله أيضًا…» a few minutes later is the same talk; an hour later it is another. */
const SAME_TALK_MS = 30 * 60_000;
const KEEP_TURNS = 8;
const MAX_STEPS = 45;
/** The phone waits for a sign of life while it thinks. */
const ALIVE_MS = 20_000;

interface Turn {
  role: "user" | "assistant";
  text: string;
  at: number;
}

function loadTalk(now: number): Turn[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(CHAT_KEY) ?? "[]");
    const turns = Array.isArray(v) ? (v as Turn[]) : [];
    return turns.length && now - turns[turns.length - 1]!.at < SAME_TALK_MS ? turns : [];
  } catch {
    return [];
  }
}

function saveTalk(turns: Turn[]): void {
  try {
    window.localStorage.setItem(CHAT_KEY, JSON.stringify(turns.slice(-KEEP_TURNS).map((t) => ({ ...t, text: withoutSeen(t.text) }))));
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
};

export interface PhoneRunHost {
  phone: Phone;
  /** What STAR NET's own page wrote meanwhile comes in first. */
  before(): Promise<void>;
  /** On the phone's disk, for the other page and the team. */
  saved(): Promise<void>;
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
    if (overKlasLimit()) return void (await end(`⚠️ ${OVER_LIMIT}`));
    const effects: KlasEffects = { calls: [], changed: false };
    const now = Date.now();
    // a reply is about what is on the screen, not about what was said before
    const talk = state ? [] : loadTalk(now);
    const first = await phone({ do: "look" });
    if (first.stopped) return void (await end("أوقفته."));
    const message = `${task.text}\n\n${state ? `${replyContext(task.device)}\n\n` : ""}<phone_screen_now>\n${screenText({ ...first, said: "" })}\n</phone_screen_now>`;

    const ready = klasTools(effects).filter((t) => t.name !== "open_page");
    const own = [...ready, klasDataTool()].map((tool): AssistantTool => ({
      ...tool,
      ...(tool.name === "prepare_whatsapp"
        ? { description: "Opens the WhatsApp conversation of a customer (by name) or a number with the text already written in it, and returns that screen: then press send there (he is asked)." }
        : {}),
      run: async (input) => {
        if (host.signal?.aborted) return "أوقفك هو - لا تكمل.";
        await phone({ do: "step", text: `${WORDS[tool.name] ?? "📖 يقرأ بيانات STAR NET"}…` });
        await host.before();
        const said = await tool.run(input);
        if (effects.changed) {
          effects.changed = false;
          await host.saved();
        }
        if (tool.name === "prepare_whatsapp" && effects.whatsapp) {
          const { link } = effects.whatsapp;
          effects.whatsapp = undefined;
          return screenText(await phone({ do: "chat", link }));
        }
        return said;
      },
    }));
    const tools = [...phoneTools(phone), ...(state ? replyTools(phone, state) : []), ...askForMany(own, async (q) => (await phone({ do: "ask", text: q })).yes === true)];

    const answer = await askAssistant(
      klasSystem(loadFacts(), localDay(new Date()), loadWays(), true, Boolean(state)),
      [...talk.map(({ role, text }) => ({ role, text })), { role: "user", text: message }],
      tools,
      { maxIterations: MAX_STEPS, effort: "low", signal: host.signal, onStep: addKlasStep, halt: () => (overKlasLimit() ? OVER_LIMIT : null) },
    );
    let said = answer.ok ? answer.value : host.signal?.aborted ? "أوقفته." : `⚠️ ${answer.message}`;
    saveTalk([...talk, { role: "user", text: task.text, at: now }, { role: "assistant", text: said, at: Date.now() }]);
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
    await end(said);
  } catch {
    await end("⚠️ تعذّر إكمال العمل. انظر ما تم ثم أعد الطلب.");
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
