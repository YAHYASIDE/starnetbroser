/**
 * 🔎 «افحص المزامنة» on a rep's sync sheet (his Dec 21 2026 report: «مازالت المزامنة لا تعمل بيني وبين المندوبين»): every link of
 * the chain, in his words, with the first broken one on top - this phone (Cloudflare, background jobs, weak internet), the Worker
 * (is the rep's link active, when did HIS phone last reach it, how many messages wait in his box) and this phone's last pull.
 * Pure: the sheet gathers the facts (lib/repSyncRun.ts `checkRepSync`) and shows these lines.
 */

import { ageWords } from "./repDownlink";

export type CheckLevel = "bad" | "warn" | "ok" | "info";
export interface CheckLine {
  level: CheckLevel;
  text: string;
}

/** What this phone last saw when it pulled the reps' box (lib/repSyncRun.ts `runOwnerPull`). */
export interface OwnerPullState {
  at: string;
  error?: string;
  /** Messages applied in that pull. */
  handled?: number;
  /** Messages that were waiting in the box (all reps). */
  waiting?: number;
}

export type ServerView =
  | { error: string }
  | { found: false }
  | { found: true; revoked: boolean; created?: string; lastSeen: string | null; pending: number };

export interface RepSyncCheckInput {
  now: Date;
  repName: string;
  /** Cloudflare sync switched on (with its address and secret) on this phone. */
  cloudflare: boolean;
  /** Settings → «أعمال الخلفية» → the reps' jobs run on this phone. */
  partOn: boolean;
  /** «📶 ضعيف» is on: the reps' sync waits. */
  lowNet: boolean;
  /** His token is on this phone (made here, or arrived with the team link - copies sent from here carry it). */
  tokenHere: boolean;
  server: ServerView;
  pull: OwnerPullState | null;
  /** The last message of his that arrived (the sync log). */
  lastArrived?: string;
}

const HOUR = 3_600_000;

/** «رسالة واحدة / رسالتان / 5 رسائل / 12 رسالة». */
function messagesWord(n: number): string {
  if (n === 1) return "رسالة واحدة";
  if (n === 2) return "رسالتان";
  return n <= 10 ? `${n} رسائل` : `${n} رسالة`;
}

export function repSyncChecklist(i: RepSyncCheckInput): CheckLine[] {
  const lines: CheckLine[] = [];
  const age = (iso: string) => ageWords(iso, i.now);
  const name = i.repName;

  // 1. this phone
  if (!i.cloudflare) lines.push({ level: "bad", text: "مزامنة Cloudflare غير مفعّلة على هذا الهاتف - الإعدادات ← النسخ ← ☁️ مزامنة Cloudflare" });
  if (!i.partOn) lines.push({ level: "bad", text: "أعمال الخلفية «🤝 المندوبين» متوقفة على هذا الهاتف - الإعدادات ← الأمان ← أعمال الخلفية ← ▶️ شغّل" });
  if (i.lowNet) lines.push({ level: "bad", text: "وضع «📶 إنترنت ضعيف» يعمل - مزامنة المندوبين تنتظر حتى تطفئه من أعلى الرئيسية" });

  // 2. the Worker: his link and his phone
  const s = i.server;
  if ("error" in s) {
    // without Cloudflare on this phone the server is not asked - the line above already says why
    if (i.cloudflare) lines.push({ level: "bad", text: `تعذّر سؤال الخادم: ${s.error}` });
  } else if (!s.found) {
    lines.push({ level: "bad", text: `لا ربط لـ${name} على الخادم - اضغط «🔑 تفعيل المزامنة وإرسال نسخة» ثم يفتح النسخة على هاتفه` });
  } else if (s.revoked) {
    lines.push({ level: "bad", text: `رمز ${name} ملغى - اضغط «♻️ رمز جديد وإرسال نسخة» ثم يفتح النسخة على هاتفه` });
  } else {
    lines.push({ level: "ok", text: `ربط ${name} فعّال على الخادم${s.created ? ` (صدر ${age(s.created)})` : ""}` });
    if (!s.lastSeen) {
      lines.push({ level: "bad", text: `هاتف ${name} لم يتصل بالخادم أبدًا - يحدّث تطبيقه، ثم يفتح آخر نسخة أرسلتها له (فيها الربط)، ويترك التطبيق مفتوحًا دقيقة` });
    } else if (i.now.getTime() - Date.parse(s.lastSeen) > 24 * HOUR) {
      lines.push({ level: "warn", text: `آخر اتصال من هاتف ${name}: ${age(s.lastSeen)} - المزامنة تعمل حين يفتح التطبيق عنده` });
    } else {
      lines.push({ level: "ok", text: `آخر اتصال من هاتف ${name}: ${age(s.lastSeen)}` });
    }
    if (s.pending > 0) lines.push({ level: "warn", text: `${messagesWord(s.pending)} منه تنتظر في صندوقه ولم يأخذها هاتفك بعد` });
    else lines.push({ level: "ok", text: "لا شيء ينتظر في صندوقه - كل ما أرسله أُخذ" });
  }

  // 3. this phone's last pull
  if (!i.pull) {
    lines.push({ level: i.cloudflare ? "warn" : "info", text: "هذا الهاتف لم يسحب صندوق المندوبين بعد - يسحب كل دقيقة والتطبيق مفتوح" });
  } else if (i.pull.error) {
    lines.push({ level: "bad", text: `آخر سحب على هذا الهاتف (${age(i.pull.at)}) فشل: ${i.pull.error}` });
  } else {
    const stale = i.now.getTime() - Date.parse(i.pull.at) > 10 * 60_000;
    lines.push({ level: stale ? "warn" : "ok", text: `آخر سحب على هذا الهاتف: ${age(i.pull.at)}${i.pull.handled ? ` · دخل ${i.pull.handled}` : ""}` });
  }

  // 4. what arrived, and where the copies come from
  lines.push({ level: "info", text: i.lastArrived ? `آخر ما وصل منه: ${age(i.lastArrived)}` : "لم يصل منه شيء بعد - يصلك فقط جهاز جديد أو تغيّر، أو جلسة دخول جديدة" });
  if (!i.tokenHere && "found" in s && s.found && !s.revoked) {
    lines.push({ level: "warn", text: "رمز ربطه لم يصل هذا الهاتف بعد (يصل مع ربط الفريق) - هذا الهاتف يأخذ ما يرسله، ونسخه لا تحمل الربط (ولا تمسحه عنده)" });
  }

  // the first broken link on top
  const order: CheckLevel[] = ["bad", "warn", "ok", "info"];
  return lines.map((l, n) => ({ l, n })).sort((a, b) => order.indexOf(a.l.level) - order.indexOf(b.l.level) || a.n - b.n).map((x) => x.l);
}

/** The one-line answer on top of the list. */
export function checkVerdict(lines: CheckLine[]): string {
  const bad = lines.filter((l) => l.level === "bad").length;
  if (bad > 0) return bad === 1 ? "❌ وُجد سبب يوقف المزامنة - أصلحه أولًا (في الأعلى)" : bad === 2 ? "❌ وُجد سببان يوقفان المزامنة - ابدأ بالأول" : `❌ وُجدت ${bad} أسباب توقف المزامنة - ابدأ بالأول`;
  if (lines.some((l) => l.level === "warn")) return "⚠️ المزامنة متصلة لكن هناك ما ينتظر - انظر التنبيه";
  return "✓ السلسلة كلها سليمة";
}

/** One rep as the Worker sees him (`/v1/rep/list`). */
export interface ServerRep {
  repId: string;
  created?: string;
  revoked: boolean;
  lastSeen: string | null;
  pending: number;
}

/**
 * 🤝 «المندوبون في المزامنة» under the team link (his Dec 21 2026 «مسار واحد»: one place for everyone's sync): one line per rep
 * the Worker knows, the worst first, and how many reps have no link. Pure.
 */
export function repsOverview(list: ServerRep[], names: Record<string, string>, now: Date): CheckLine[] {
  const age = (iso: string) => ageWords(iso, now);
  const lines: CheckLine[] = [];
  const known = new Set<string>();
  for (const r of list) {
    const name = names[r.repId];
    if (!name) continue;
    known.add(r.repId);
    const waiting = r.pending > 0 ? ` · ${messagesWord(r.pending)} تنتظر` : "";
    if (r.revoked) lines.push({ level: "info", text: `${name}: رمزه ملغى` });
    else if (!r.lastSeen) lines.push({ level: "bad", text: `${name}: هاتفه لم يتصل أبدًا - يحدّث تطبيقه ويفتح آخر نسخة${waiting}` });
    else if (now.getTime() - Date.parse(r.lastSeen) > 24 * HOUR) lines.push({ level: "warn", text: `${name}: آخر اتصال ${age(r.lastSeen)}${waiting}` });
    else lines.push({ level: r.pending > 0 ? "warn" : "ok", text: `${name}: آخر اتصال ${age(r.lastSeen)}${waiting}` });
  }
  const order: CheckLevel[] = ["bad", "warn", "ok", "info"];
  lines.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  const unlinked = Object.keys(names).filter((id) => !known.has(id)).length;
  // starts with words, not a digit (a leading number jumps to the wrong side in Arabic text)
  if (unlinked > 0) lines.push({ level: "info", text: `بلا ربط مزامنة: ${unlinked === 1 ? "مندوب واحد" : unlinked === 2 ? "مندوبان" : `${unlinked} مندوبين`} - «🔄 مزامنة» على بطاقته ← «🔑 تفعيل المزامنة وإرسال نسخة»` });
  return lines;
}
