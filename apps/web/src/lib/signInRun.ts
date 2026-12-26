/**
 * 🔑 «أعد تسجيل الدخول تلقائيًا» (his Dec 26 2026 ask: 212 devices signed out of Starlink on every phone, so there is no session to bring):
 * which devices the run signs in, which are left and why, what a rep is told, and the run's own words. The run itself is the phone's
 * (SignInRunService.java). Pure.
 *
 * His rules: the device's email is on his domain and its STARLINK password is saved (never another password as a guess); without a password
 * it is left and named; an archived device is left out; a rep's device is never signed in here - the rep is told «سجّل الدخول في جهازك X».
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { isOnMailDomain } from "./mailDomain";

export type SignInDevice = Pick<
  StarlinkAccountSummary,
  "id" | "name" | "expectedEmail" | "starlinkAccountEmail" | "starlinkPassword" | "representativeId" | "archivedAt" | "deletedAt"
>;

export interface SignInJob {
  id: string;
  name: string;
  email: string;
  password: string;
}

export interface SignInPlan {
  ready: SignInJob[];
  noPassword: { id: string; name: string }[];
  /** The email is missing or not on his domain: its code can't be read. */
  otherMail: { id: string; name: string }[];
  reps: Record<string, { id: string; name: string }[]>;
}

/** The first tap: only these many, to see that it works. */
export const TRIAL_COUNT = 3;

const nameOf = (a: SignInDevice) => a.name?.trim() || a.expectedEmail?.trim() || a.starlinkAccountEmail?.trim() || "جهاز";

/** `missing`: signed out here and on every phone of the team (the sessions round's answer). `daysLeft`: null = no date. The nearest end first. */
export function planSignIns(accounts: SignInDevice[], missing: ReadonlySet<string>, domain: string, daysLeft: (id: string) => number | null): SignInPlan {
  const plan: SignInPlan = { ready: [], noPassword: [], otherMail: [], reps: {} };
  const rank = (id: string): [number, number] => {
    const d = daysLeft(id);
    return d === null ? [2, 0] : d >= 0 ? [0, d] : [1, -d];
  };
  const list = accounts
    .filter((a) => missing.has(a.id) && !a.deletedAt && !a.archivedAt)
    .map((a, n) => ({ a, n, r: rank(a.id) }))
    .sort((x, y) => x.r[0] - y.r[0] || x.r[1] - y.r[1] || x.n - y.n);
  for (const { a } of list) {
    const who = { id: a.id, name: nameOf(a) };
    const email = (a.expectedEmail?.trim() || a.starlinkAccountEmail?.trim() || "").toLowerCase();
    if (a.representativeId) (plan.reps[a.representativeId] ??= []).push(who);
    else if (!isOnMailDomain(email, domain)) plan.otherMail.push(who);
    else if (!a.starlinkPassword?.trim()) plan.noPassword.push(who);
    else plan.ready.push({ ...who, email, password: a.starlinkPassword.trim() });
  }
  return plan;
}

/** What failed in the last run goes to the end of the next one (a wrong password must not be tried first again and again). */
export function triedLast(ready: SignInJob[], run: SignInRun | null): SignInJob[] {
  const failed = new Set((run?.items ?? []).filter((i) => !isGoodOutcome(i.outcome)).map((i) => i.id));
  return [...ready.filter((j) => !failed.has(j.id)), ...ready.filter((j) => failed.has(j.id))];
}

/** About how long it takes: 75 seconds a device and 20 minutes after every 25 (SignInRunPlan.java). */
export function runHoursText(count: number): string {
  const minutes = Math.round(count * 1.25 + Math.floor(Math.max(0, count - 1) / 25) * 20);
  if (minutes < 60) return `نحو ${Math.max(1, minutes)} دقيقة`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "نحو ساعة" : hours === 2 ? "نحو ساعتين" : hours <= 10 ? `نحو ${hours} ساعات` : `نحو ${hours} ساعة`;
}

/** «أ، ب، ج و5 غيرها» */
export function someNames(names: string[], most = 30): string {
  return names.length > most ? `${names.slice(0, most).join("، ")} و${names.length - most} غيرها` : names.join("، ");
}

/** What the bot's report ends with: the devices left, by name. */
export function leftText(plan: SignInPlan, repName: (id: string) => string): string {
  const lines: string[] = [];
  if (plan.noPassword.length > 0) lines.push(`⏭️ بلا كلمة سر محفوظة (${plan.noPassword.length}): ${someNames(plan.noPassword.map((d) => d.name))}`);
  if (plan.otherMail.length > 0) lines.push(`⏭️ إيميلها ليس على نطاقك (${plan.otherMail.length}): ${someNames(plan.otherMail.map((d) => d.name), 15)}`);
  const reps = Object.entries(plan.reps);
  if (reps.length > 0) lines.push(`🔔 عند المندوبين: ${reps.map(([id, list]) => `${repName(id)} (${list.length})`).join("، ")}`);
  return lines.join("\n");
}

// ---- 🔔 the rep's alert ----

/** A device already told is not told again before this. */
export const REP_ASK_AGAIN_MS = 3 * 24 * 60 * 60 * 1000;
/** Rep → device → when he was told. */
export type RepAsked = Record<string, Record<string, number>>;

export function repDevicesToTell(list: { id: string; name: string }[], asked: Record<string, number> | undefined, now: number): { id: string; name: string }[] {
  return list.filter((d) => !(now - (asked?.[d.id] ?? 0) < REP_ASK_AGAIN_MS));
}

/** One message with all his devices, never one per device. */
export function repSignInText(names: string[]): string {
  const how = "افتح الجهاز وسجّل الدخول مرة واحدة، والباقي وحده.";
  if (names.length === 1) return `🔑 سجّل الدخول في جهازك «${names[0]}»\nخرج من Starlink. ${how}`;
  const shown = names.slice(0, 40).map((n) => `• ${n}`);
  const more = names.length > 40 ? `\nو${names.length - 40} غيرها، كلها في خانة «تحتاج دخولًا» في أول الصفحة.` : "";
  return `🔑 سجّل الدخول في أجهزتك هذه (${names.length}) - خرجت من Starlink:\n${shown.join("\n")}${more}\n${how}`;
}

// ---- the run as the phone tells it ----

export type SignInOutcome = "ok" | "already" | "wrongPassword" | "noCode" | "codeRefused" | "mail" | "human" | "unknown" | "stuck" | "offline" | "rateLimited";

export interface SignInRunItem {
  id: string;
  name: string;
  outcome: SignInOutcome;
  /** The page's heading. */
  seen?: string;
  at: number;
}

export interface SignInRun {
  startedAt: number;
  endedAt?: number;
  total: number;
  trial: boolean;
  /** `cut` = the phone ended the service in the middle. */
  state: "running" | "rest" | "wait" | "done" | "cut";
  current: string;
  until: number;
  stop?: string;
  items: SignInRunItem[];
  /** Device → when the run signed it in (the last day). */
  signed: Record<string, number>;
}

export function parseSignInRun(json: string): SignInRun | null {
  try {
    const v = JSON.parse(json) as Partial<SignInRun> & { alive?: boolean };
    const signed = v.signed && typeof v.signed === "object" ? v.signed : {};
    if (!v.startedAt) return Object.keys(signed).length > 0 ? { startedAt: 0, total: 0, trial: false, state: "done", current: "", until: 0, items: [], signed } : null;
    const state = v.state === "done" ? "done" : v.alive === false ? "cut" : v.state === "rest" || v.state === "wait" ? v.state : "running";
    return {
      startedAt: v.startedAt,
      ...(v.endedAt ? { endedAt: v.endedAt } : {}),
      total: Number(v.total) || 0,
      trial: v.trial === true,
      state,
      current: String(v.current ?? ""),
      until: Number(v.until) || 0,
      ...(v.stop ? { stop: String(v.stop) } : {}),
      items: Array.isArray(v.items) ? v.items : [],
      signed,
    };
  } catch {
    return null;
  }
}

export const isGoodOutcome = (o: SignInOutcome) => o === "ok" || o === "already";
export const runIsOn = (run: SignInRun | null): boolean => run !== null && (run.state === "running" || run.state === "rest" || run.state === "wait");

export const OUTCOME_TEXT: Record<SignInOutcome, string> = {
  ok: "دخل",
  already: "كان مسجّلًا",
  wrongPassword: "كلمة السر المحفوظة غير صحيحة",
  noCode: "لم يصل رمز Starlink إلى «بريد الرموز»",
  codeRefused: "لم تقبل Starlink الرمز",
  mail: "تعذّرت قراءة «بريد الرموز»",
  human: "طلبت Starlink إثبات أنك إنسان",
  unknown: "شاشة لا يعرفها التطبيق",
  stuck: "الصفحة لم تتقدم بعد الضغط",
  offline: "لم تفتح الصفحة (الإنترنت)",
  rateLimited: "طلبت Starlink الإبطاء (429)",
};

const STOP_TEXT: Record<string, string> = {
  human: "توقفت: طلبت Starlink إثبات أنك إنسان. افتح الجهاز بنفسك وأكمل، ثم ابدأ بعد ساعات.",
  strange: "توقفت: 3 أجهزة متتالية عند شاشة لا يعرفها التطبيق. أرسل لقطة لأحدها.",
  limited: "توقفت: Starlink ما زالت تطلب الإبطاء (429). أعد بعد ساعات.",
  offline: "توقفت: لا إنترنت.",
  mail: "توقفت: تعذّرت قراءة «بريد الرموز». أعد ربطه.",
  battery: "توقفت: البطارية ضعيفة. ضع الهاتف على الشاحن.",
  user: "أوقفتها أنت.",
};

export function runCounts(run: SignInRun): { good: number; bad: number; left: number } {
  const good = run.items.filter((i) => isGoodOutcome(i.outcome)).length;
  return { good, bad: run.items.length - good, left: Math.max(0, run.total - run.items.length) };
}

/** The one line that says where it is. `clock` writes a time of day. */
export function runLine(run: SignInRun, clock: (at: number) => string): string {
  if (run.state === "running") return run.current ? `⏳ الآن: ${run.current}` : "⏳ يبدأ…";
  if (run.state === "wait") return "⏳ ينتظر انتهاء المزامنة";
  if (run.state === "rest") return `☕ راحة حتى ${clock(run.until)} ثم يكمل وحده`;
  if (run.state === "cut") return "⚠️ أغلق الهاتف العملية قبل أن تنتهي. اضغط البدء ليكمل الباقي.";
  if (run.stop) return `🛑 ${STOP_TEXT[run.stop] ?? "توقفت."}`;
  return run.trial ? "✅ انتهت التجربة" : "✅ انتهت";
}

/** Why it did not start. */
export const NOT_STARTED_TEXT: Record<string, string> = {
  overlay: "يحتاج إذن «الظهور فوق التطبيقات». اضغط الزر، فعّل الإذن لـ STAR NET، ثم ارجع وأعد.",
  gmail: "«بريد الرموز» غير مربوط على هذا الهاتف. اربطه من الإعدادات ← عام، أو ابدأ من الهاتف المربوط به.",
  domain: "نطاق بريدك غير محفوظ على هذا الهاتف. احفظه من الإعدادات ← عام ← «📮 بريد على نطاقي».",
  unsupported: "هذا الهاتف أو هذه النسخة لا تدعم العمل في الخلفية. حدّث التطبيق.",
  busy: "العملية تعمل الآن.",
  refused: "رفض الهاتف البدء. أعد المحاولة والتطبيق مفتوح أمامك.",
};

/** The devices the run signed in whose session did not go to the team since. */
export function signedToSend(signed: Record<string, number>, sent: Record<string, { at: number } | undefined>, now: number): string[] {
  return Object.entries(signed).flatMap(([id, at]) => (now - at < 24 * 60 * 60 * 1000 && at > (sent[id]?.at ?? 0) ? [id] : []));
}
