/**
 * 🧾 The jobs of «كلاص», one record each: what it used, what came out, why it stopped, what it cost, and whether what it recorded was seen on the phone again.
 * For him («آخر أعماله») and for finding what went wrong. On this phone only (`starnet.klasTasks`), the last 50.
 *
 * Never in it: what a tool was given or answered, the screen's words, a password or a code. His own request is kept short, with its secrets and long
 * numbers covered.
 */

import { changesRecords, riskOf, type Risk } from "./klasPolicy";
import { withoutSeen } from "./klasSeen";

export const KLAS_TASKS_KEY = "starnet.klasTasks";
const MAX_TASKS = 50;
const MAX_STEPS = 40;
const MAX_WORDS = 90;

/** interrupted = the phone closed it half way. */
export type TaskState = "running" | "done" | "failed" | "stopped" | "interrupted";
/** saved = every record it made was read again after saving · unsure = one was not · none = it recorded nothing */
export type TaskCheck = "none" | "saved" | "unsure";

export interface TaskStep {
  tool: string;
  risk: Risk | null;
  at: string;
  ms?: number;
  state: "running" | "ok" | "failed";
  /** The record it made, by its id. */
  record?: { kind: string; id: string };
  /** Read again after saving. */
  saved?: boolean;
  why?: string;
}

export interface KlasTask {
  v: 1;
  id: string;
  at: string;
  endAt?: string;
  kind: "job" | "reply";
  words: string;
  state: TaskState;
  why?: string;
  steps: TaskStep[];
  /** Steps past the kept ones. */
  more?: number;
  /** Calls to the model, and about how much ($). */
  calls: number;
  cost: number;
  check: TaskCheck;
  /** Where it may go on from: after this many steps. `safe` false = look at the last record first. */
  resume?: { after: number; safe: boolean };
}

/** Words fit for the record: no secret, no whole phone / account number, short. */
export function taskWords(text: string, max = MAX_WORDS): string {
  return withoutSeen(text)
    .replace(/\d{6,}/g, (n) => `…${n.slice(-3)}`)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** The technical reason of a failure, in one short line. */
export function whyOf(err: unknown): string {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : typeof err === "string" ? err : "سبب غير معروف";
  return taskWords(text, 160) || "سبب غير معروف";
}

export const newTask = (id: string, words: string, kind: KlasTask["kind"] = "job", now = new Date()): KlasTask => ({ v: 1, id, at: now.toISOString(), kind, words: taskWords(words), state: "running", steps: [], calls: 0, cost: 0, check: "none" });

export function startStep(task: KlasTask, tool: string, now = new Date()): TaskStep | null {
  if (task.steps.length >= MAX_STEPS) {
    task.more = (task.more ?? 0) + 1;
    // a step that changes his records is always kept: the oldest look gives its place
    if (!changesRecords(tool)) return null;
    const look = task.steps.findIndex((s) => s.risk !== "record" && s.risk !== "money");
    if (look < 0) return null;
    task.steps.splice(look, 1);
  }
  const step: TaskStep = { tool, risk: riskOf(tool), at: now.toISOString(), state: "running" };
  task.steps.push(step);
  return step;
}

export function checkOf(steps: TaskStep[]): TaskCheck {
  const made = steps.filter((s) => changesRecords(s.tool) && (s.record || s.state !== "ok"));
  if (made.length === 0) return "none";
  return made.every((s) => s.record && s.saved) ? "saved" : "unsure";
}

/** Where it stopped: safe when nothing that changes his records was left open or unseen. */
export function resumeOf(task: KlasTask): NonNullable<KlasTask["resume"]> {
  const open = task.steps.findIndex((s) => s.state === "running");
  return { after: open < 0 ? task.steps.length : open, safe: checkOf(task.steps) !== "unsure" };
}

export function endTask(task: KlasTask, state: Exclude<TaskState, "running">, why?: string, now = new Date()): KlasTask {
  const ended: KlasTask = { ...task, state, endAt: now.toISOString(), check: checkOf(task.steps), ...(why ? { why: taskWords(why, 160) } : {}) };
  return state === "done" ? ended : { ...ended, resume: resumeOf(task) };
}

// ---- storage ----

const isTask = (v: unknown): v is KlasTask => !!v && typeof (v as KlasTask).id === "string" && typeof (v as KlasTask).at === "string" && Array.isArray((v as KlasTask).steps);

export function loadTasks(): KlasTask[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(KLAS_TASKS_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter(isTask) : [];
  } catch {
    return [];
  }
}

/** Newest first; the one with this id is replaced. */
export function keepTask(task: KlasTask): void {
  try {
    window.localStorage.setItem(KLAS_TASKS_KEY, JSON.stringify([task, ...loadTasks().filter((t) => t.id !== task.id)].slice(0, MAX_TASKS)));
  } catch {
    // storage full: the job goes on without its record
  }
}

/** One job runs at a time: whatever still says «running» when another starts was cut by the phone. */
export function closeLostTasks(now = new Date()): void {
  const list = loadTasks();
  if (!list.some((t) => t.state === "running")) return;
  try {
    window.localStorage.setItem(KLAS_TASKS_KEY, JSON.stringify(list.map((t) => (t.state === "running" ? endTask(t, "interrupted", "أغلق الهاتف كلاص قبل أن ينتهي", now) : t))));
  } catch {
    // tried again with the next job
  }
}

const STATE_WORDS: Record<TaskState, string> = { running: "⏳ يعمل", done: "✅ انتهى", failed: "⚠️ لم يكتمل", stopped: "⏹ أوقفته", interrupted: "🔌 انقطع" };
const TOOL_WORDS: Record<string, string> = {
  record_payment: "تسجيل دفعة",
  add_expense: "تسجيل مصروف",
  add_reminder: "تذكير",
  add_customer: "زبون جديد",
  edit_customer: "تعديل زبون",
  edit_device: "تعديل جهاز",
  save_followup: "متابعة",
  device_logins: "قراءة بيانات الجهاز",
  prepare_whatsapp: "فتح واتساب",
  phone_press: "ضغط",
  phone_write: "كتابة",
  phone_scroll: "تمرير",
  phone_go: "تنقل",
  phone_open: "فتح تطبيق",
  phone_look: "نظر إلى الشاشة",
  phone_photo: "صورة الشاشة",
  ask_him: "سألك",
  send_reply: "كتب الرد",
  remember_fact: "تذكّر",
  save_way: "حفظ الطريقة",
};

export const taskStateWords = (t: KlasTask): string => STATE_WORDS[t.state] ?? t.state;
export const stepWords = (s: TaskStep): string => `${s.state === "failed" ? "⚠️ " : ""}${TOOL_WORDS[s.tool] ?? "قراءة بيانات"}${s.record ? (s.saved ? " ✓ محفوظ" : " · لم يتأكد حفظه") : ""}${s.why ? `: ${s.why}` : ""}`;

/** What to do about a job that did not end well; "" = nothing. */
export function taskAdvice(t: KlasTask): string {
  if (t.state === "running") return "";
  if (t.check === "unsure") return "راجع آخر تسجيل قبل أن تعيد الطلب.";
  return t.state === "done" ? "" : "يمكنك إعادة الطلب.";
}
