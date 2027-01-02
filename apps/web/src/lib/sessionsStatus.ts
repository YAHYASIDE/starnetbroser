/**
 * 🔐 «آخر إرسال / آخر استقبال» for the team's Starlink sessions (his Dec 15 2026 «الجهاز يصل دائمًا خارج الجلسة» while the
 * manual «📤 نسخ الجلسة» ← «📋 لصق جلسة» works): the sessions round used to say nothing when it did nothing (a skipped round, a
 * device without a detected ticket, a chunk of the export that failed, an import that kept fewer devices than it was given).
 * This keeps, on this phone only (`starnet.teamSessionsStatus`, never in a backup or the link), what the last rounds did and
 * where they stopped - counts, times and cookie NAMES with their lengths (never a value) - so the cause shows on the screen.
 */

export const SESSIONS_STATUS_KEY = "starnet.teamSessionsStatus";

export type RoundStage = "skipped" | "export" | "send" | "read" | "take" | "import" | "done" | "error";

export interface RoundNote {
  at: number;
  kind: "full" | "fast";
  stage: RoundStage;
  /** What it did or why it stopped, in words. */
  message: string;
  /** Devices the round looked at / that gave any cookies / that carry a sign-in ticket / that have cookies but no ticket (never sent). */
  asked: number;
  withCookies: number;
  withTicket: number;
  noTicket: number;
  /** Export chunks the phone's native side refused (the devices of such a chunk came back empty). */
  chunksFailed: number;
  /** One device with cookies but no ticket: its cookie names and lengths, so a renamed ticket shows. */
  noTicketSample?: string;
  ms: number;
}

export interface SendNote {
  at: number;
  count: number;
}

export interface TakeFailure {
  id: string;
  reason: "failed" | "empty" | "notImported" | "keptSignedIn" | "unverified";
}

export interface TakeNote {
  at: number;
  /** Devices the other members offered that this phone looked at / fetched readable / the native side kept. */
  offered: number;
  fetched: number;
  imported: number;
  /** Fetched and handed to the native side, but it kept fewer devices than it was given. */
  notKept: number;
  /** Sessions offered for devices this phone does not have under that id (a full round only). */
  foreign?: number;
  failures: TakeFailure[];
}

export interface SessionsStatus {
  round?: RoundNote;
  send?: SendNote;
  take?: TakeNote;
}

export const FAILURE_TEXT: Record<TakeFailure["reason"], string> = {
  failed: "تعذّر جلب جلسته من الخادم",
  empty: "وصلت بلا تذكرة دخول",
  notImported: "الهاتف لم يثبّتها في متصفح الجهاز",
  keptSignedIn: "الجهاز مسجّل الدخول هنا فعلًا فلم أكتب فوقه",
  unverified: "عنده هنا كوكيز لم يُتحقق بعد أنها منتهية (يُفحص 5 أجهزة في كل جولة)",
};

const MAX_FAILURES = 20;

export function parseSessionsStatus(text: string | null): SessionsStatus {
  if (!text) return {};
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as SessionsStatus) : {};
  } catch {
    return {};
  }
}

/** Merges one part into the stored status (the others stay) and returns the text to store. */
export function mergeSessionsStatus(text: string | null, part: Partial<SessionsStatus>): string {
  const next: SessionsStatus = { ...parseSessionsStatus(text), ...part };
  if (next.take) next.take = { ...next.take, failures: next.take.failures.slice(0, MAX_FAILURES) };
  return JSON.stringify(next);
}

/** Cookie names + lengths of a device's session («name(123)», never a value) - what a ticket under a new name looks like. */
export function cookieNameSample(cookies: Record<string, string> | undefined, max = 14): string {
  const out: string[] = [];
  for (const line of Object.values(cookies ?? {})) {
    for (const part of (line ?? "").split(";")) {
      const eq = part.indexOf("=");
      if (eq <= 0) continue;
      const name = part.slice(0, eq).trim();
      const chars = part.slice(eq + 1).trim().length;
      const label = `${name}(${chars})`;
      if (name && !out.includes(label)) out.push(label);
      if (out.length >= max) return out.join(" ");
    }
  }
  return out.join(" ");
}

function ago(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return "الآن";
  if (min < 60) return `منذ ${min} د`;
  if (min < 1440) return `منذ ${Math.round(min / 60)} س`;
  return `منذ ${Math.round(min / 1440)} يوم`;
}

/** The lines the screen shows - last send, last take, and the last round with where it stopped. */
export function statusLines(status: SessionsStatus, now: number = Date.now(), name: (id: string) => string = (id) => id): string[] {
  const lines: string[] = [];
  lines.push(status.send ? `📤 آخر إرسال: ${status.send.count} جهاز · ${ago(status.send.at, now)}` : "📤 آخر إرسال: لم يُرسل هذا الهاتف أي جلسة بعد");
  if (status.take) {
    const t = status.take;
    // «وصل X، ثُبّت Y، رُفض Z (والسبب)» - his Dec 15 2026 wording
    const rejected = t.failures.length + t.notKept;
    const counts = new Map<string, number>();
    for (const f of t.failures) counts.set(FAILURE_TEXT[f.reason], (counts.get(FAILURE_TEXT[f.reason]) ?? 0) + 1);
    if (t.notKept > 0) counts.set("الهاتف لم يثبّتها في متصفح الجهاز", (counts.get("الهاتف لم يثبّتها في متصفح الجهاز") ?? 0) + t.notKept);
    const because = [...counts].map(([text, n]) => `${n}: ${text}`).join("، ");
    lines.push(`📥 آخر استقبال ${ago(t.at, now)}: وصل ${t.fetched}، ثُبّت ${t.imported}، رُفض ${rejected}${because ? ` (${because})` : ""}`);
    for (const f of t.failures.slice(0, 6)) lines.push(`   ✖ ${name(f.id)}: ${FAILURE_TEXT[f.reason]}`);
    if (t.foreign && t.foreign > 0) lines.push(`   ⚠️ ${t.foreign} جلسة عُرضت لأجهزة ليست عند هذا الهاتف بهذا الرقم (جهاز مكرر بمعرّف آخر؟)`);
  } else {
    lines.push("📥 آخر استقبال: لم يأخذ هذا الهاتف أي جلسة بعد");
  }
  const r = status.round;
  if (r) {
    lines.push(`🔄 آخر جولة (${r.kind === "full" ? "كاملة" : "سريعة"}) ${ago(r.at, now)}: ${r.stage === "done" ? "انتهت" : r.stage === "skipped" ? "تخطّتها" : "توقفت عند «" + STAGE_TEXT[r.stage] + "»"} - ${r.message}`);
    if (r.asked > 0) {
      lines.push(`   فُحص ${r.asked} جهاز: ${r.withCookies} فيه كوكيز · ${r.withTicket} فيه تذكرة دخول (يُرسل) · ${r.noTicket} كوكيز بلا تذكرة (لا يُرسل)${r.chunksFailed ? ` · ⚠️ ${r.chunksFailed} دفعة تصدير رفضها الهاتف` : ""}`);
    }
    if (r.noTicketSample) lines.push(`   مثال جهاز بلا تذكرة (أسماء الكوكيز وأطوالها فقط): ${r.noTicketSample}`);
  } else {
    lines.push("🔄 لم تجرِ جولة جلسات على هذا الهاتف بعد");
  }
  return lines;
}

const STAGE_TEXT: Record<RoundStage, string> = {
  skipped: "التخطي",
  export: "قراءة جلسات الأجهزة",
  send: "الإرسال",
  read: "قراءة ما عرضه الآخرون",
  take: "جلب الجلسات",
  import: "التثبيت في متصفح الجهاز",
  done: "الانتهاء",
  error: "خطأ",
};
