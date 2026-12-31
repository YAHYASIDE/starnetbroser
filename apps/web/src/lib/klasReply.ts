/**
 * 💬 «رد عليه» on the floating «كلاص» (his Dec 31 2026 ask: answer Starlink's support and the customers, ask him «ماذا نريد؟», keep the device's
 * file, remind him where they stopped). This is what the job adds to lib/klasPhoneRun.ts: what is known of the conversation before it reads it,
 * the two tools that go through him, and - after a reply - the file and «متى أذكّرك؟». His choices: ordinary replies go by themselves and the
 * important ones wait for his «نعم» (the phone decides which: ReplyRules.java), and he picks the reminder's day and hour each time.
 */

import type { AssistantTool } from "./claudeClient";
import { loadClientStore } from "./clientStore";
import { reminderWhenLabel } from "./deviceReminders";
import { loadFollowUps, openFollowUps, reminderNote, reminderOf, reminderTarget, saveFollowUp, TURN_LABELS, updateFollowUps, WITH_LABELS, type FollowUp } from "./followUps";
import { logKlasAction } from "./klasLog";
import { screenText, type Phone } from "./klasPhone";
import { live } from "./klasRecords";
import type { KlasEffects } from "./klasTools";
import { dayFromNow, loadMyReminders, reminderAt, remindFollowUp, updateMyReminders } from "./myReminders";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const SHOWN = 15;

/** What the job knows by itself, to keep a file even when the model forgot to. */
export interface ReplyState {
  device?: string;
  situation?: string;
  goal?: string;
  sent?: string;
}

function line(f: FollowUp): string {
  const parts = [`id ${f.id}`, WITH_LABELS[f.with], `«${f.name}»`, `المشكلة: ${f.problem}`, f.goal && `نريد: ${f.goal}`, f.ticket && `التذكرة: ${f.ticket}`, TURN_LABELS[f.turn], f.lastThem && `قالوا: ${f.lastThem}`, f.lastUs && `قلنا: ${f.lastUs}`, f.next && `التالي: ${f.next}`];
  return `- ${parts.filter(Boolean).join(" | ").slice(0, 700)}`;
}

/** Goes with the screen: the device whose browser it is, and the files still open (that device's first). */
export function replyContext(deviceId: string | undefined): string {
  const device = deviceId ? live().find((d) => d.id === deviceId) : undefined;
  const client = device?.clientId ? loadClientStore()[device.clientId] : undefined;
  const open = openFollowUps(loadFollowUps());
  const list = [...open.filter((f) => device && f.deviceId === device.id), ...open.filter((f) => !device || f.deviceId !== device.id)].slice(0, SHOWN);
  return [
    device ? `<this_browser_is_the_device>\nid ${device.id} | «${device.name}»${client ? ` | الزبون «${client.name}»` : ""}\n</this_browser_is_the_device>` : "",
    `<open_followups>\n${list.map(line).join("\n") || "لا شيء"}\n</open_followups>`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function replyTools(phone: Phone, state: ReplyState): AssistantTool[] {
  return [
    {
      name: "ask_him",
      description: "Shows him a question over the app with your suggestions as buttons (he can also write his own words), and returns what he chose. situation = where the conversation stands, in one or two short Arabic lines. about = goal when you ask what we want, fact when you need something he knows.",
      schema: {
        type: "object",
        properties: { question: { type: "string" }, situation: { type: "string" }, options: { type: "array", items: { type: "string" } }, about: { type: "string", description: "goal|fact" } },
        required: ["question", "options"],
      },
      run: async (input) => {
        const options = (Array.isArray(input.options) ? input.options : []).map(str).filter(Boolean).slice(0, 6);
        const a = await phone({ do: "choose", title: str(input.question) || "ماذا نريد؟", text: str(input.situation), options, other: "✍️ شيء آخر أكتبه" });
        if (a.stopped) return "أوقفك هو - لا تكمل.";
        if (!a.chose) return "لم يجب. لا تكتب ردًّا مكانه: قل له أين وصلت وتوقف.";
        if (str(input.about) !== "fact") {
          state.goal = a.chose;
          state.situation = str(input.situation) || state.situation;
        }
        return `اختار: ${a.chose}`;
      },
    },
    {
      name: "send_reply",
      description: "The reply. number = the conversation's own writing box on the last screen; text = the reply in the conversation's language; arabic = its exact Arabic translation (the same words when it is Arabic). The phone shows it to him when it is important, writes it in the box, and gives you the screen: then press the send button at once.",
      schema: { type: "object", properties: { number: { type: "number" }, text: { type: "string" }, arabic: { type: "string" } }, required: ["number", "text", "arabic"] },
      run: async (input) => screenText(await phone({ do: "draft", n: Math.trunc(Number(input.number)) || 0, text: str(input.text), ar: str(input.arabic) })),
    },
  ];
}

/** The model answered and kept no file, though he said what we want: one is kept from what the job saw. */
export function keepReply(state: ReplyState, effects: KlasEffects): void {
  if (effects.followId || !state.sent || !state.goal) return;
  const device = state.device ? live().find((d) => d.id === state.device) : undefined;
  if (!device) return;
  let saved: FollowUp | undefined;
  updateFollowUps((list) => {
    const made = saveFollowUp(list, { with: "support", deviceId: device.id, clientId: device.clientId, name: device.name, problem: state.situation || state.goal!, goal: state.goal, lastUs: state.sent, turn: "them" });
    saved = made?.saved;
    return made?.list ?? list;
  });
  if (!saved) return;
  effects.changed = true;
  effects.followId = saved.id;
  logKlasAction({ text: `💬 متابعة «${saved.name}» مع ${WITH_LABELS[saved.with]}: ${TURN_LABELS[saved.turn]}`, undo: { kind: "follow", id: saved.id } });
}

// ---- «متى أذكّرك؟» ----

const DAYS: [string, number][] = [
  ["غدًا", 1],
  ["بعد يومين", 2],
  ["بعد 3 أيام", 3],
  ["بعد أسبوع", 7],
];
const HOURS: [string, string][] = [
  ["9 صباحًا", "09:00"],
  ["12 ظهرًا", "12:00"],
  ["5 مساءً", "17:00"],
  ["9 مساءً", "21:00"],
];
const OTHER_DAY = "📅 يوم آخر";
const OTHER_HOUR = "🕐 ساعة أخرى";
const NONE = "🔕 لا تذكّرني";
const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

const dayLabel = (date: string): string => {
  const [y, m, d] = date.split("-").map(Number);
  return `${WEEKDAYS[new Date(y!, m! - 1, d!).getDay()]} ${d}/${m}`;
};

/** Asks him the day, then the hour. The words for the end of the job («» = there is nothing to say). */
export async function askWhen(phone: Phone, followId: string, now = Date.now()): Promise<string> {
  const f = loadFollowUps().find((x) => x.id === followId);
  if (!f) return "";
  const target = reminderTarget(f);
  const set = (at: number | null) => updateMyReminders((list) => remindFollowUp(list, { ...target, at, note: reminderNote(f), followId }));
  if (f.turn === "done") {
    set(null);
    return "";
  }
  const old = reminderOf(loadMyReminders(), followId);
  const keep = old ? `✓ اترك التذكير ${reminderWhenLabel({ at: old.at, fired: false }, now)}` : null;
  const choose = async (title: string, text: string, options: string[]) => (await phone({ do: "choose", title, text, options })).chose;

  let day = await choose("⏰ متى أذكّرك بهذه المحادثة؟", `${f.name} · ${f.next || f.goal || f.problem}`, [...(keep ? [keep] : []), ...DAYS.map(([l]) => l), OTHER_DAY, NONE]);
  if (day === keep) return "";
  if (day === NONE) {
    if (old) set(null);
    return "بلا تذكير.";
  }
  let date = DAYS.find(([l]) => l === day)?.[1];
  if (day === OTHER_DAY) {
    const later = Array.from({ length: 27 }, (_, i) => i + 4).filter((n) => n !== 7);
    day = await choose("📅 أي يوم؟", "", later.map((n) => dayLabel(dayFromNow(n, now))));
    date = later.find((n) => dayLabel(dayFromNow(n, now)) === day);
  }
  if (date === undefined) return "⚠️ لم تختر موعدًا، فلا تذكير. أضفه من «💬 المتابعات».";
  let hour = await choose("🕐 في أي ساعة؟", dayLabel(dayFromNow(date, now)), [...HOURS.map(([l]) => l), OTHER_HOUR]);
  let time = HOURS.find(([l]) => l === hour)?.[1];
  if (hour === OTHER_HOUR) {
    const all = Array.from({ length: 17 }, (_, i) => `${String(i + 7).padStart(2, "0")}:00`);
    hour = await choose("🕐 في أي ساعة؟", "", all);
    time = all.find((h) => h === hour);
  }
  if (!time) return "⚠️ لم تختر الساعة، فلا تذكير. أضفه من «💬 المتابعات».";
  const at = reminderAt(dayFromNow(date, now), time)!;
  if (!set(at)) return "⚠️ لم يُحفظ التذكير: ذاكرة الهاتف ممتلئة.";
  return `⏰ أذكّرك ${reminderWhenLabel({ at, fired: false }, now)}.`;
}
