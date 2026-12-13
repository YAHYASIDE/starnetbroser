/**
 * 📊 How much of Firebase's free day this phone uses (his Dec 13 2026 «أعرف من يستهلك»): every read and write this phone
 * makes to Firebase - the REST calls (lib/firestoreRest.ts) and the live listeners' documents (chat, warnings, the
 * team's heads) - counted by what it was for. Approximate: a listener that resumes after half an hour re-reads more than
 * is counted here, and the background service counts its own (native) reads separately. The day is the PACIFIC day,
 * since that is when Firebase's free allowance starts again. Phone-only (`starnet.fbReads`: never backed up or linked).
 */

export const FREE_READS_PER_DAY = 50_000;
export const FREE_WRITES_PER_DAY = 20_000;
/** His rule (Dec 13 2026): past 70 % of the free reads, the sessions move to Cloudflare. */
export const MOVE_AT = 0.7;

export type CountPart = "flags" | "chat" | "sessions" | "team" | "alerts" | "link" | "other";

export const COUNT_PART_LABELS: Record<CountPart, string> = {
  flags: "🚩 تحذيرات المندوبين",
  chat: "💬 الدردشة",
  sessions: "🔐 جلسات الفريق",
  team: "👥 قائمة الفريق",
  alerts: "🔔 تنبيهات الفريق",
  link: "🔗 بيانات الربط",
  other: "غير ذلك",
};

/** What a Firestore path (`starnet/{space}/…`) is for. */
export function partOfPath(path: string): CountPart {
  const rest = path.replace(/^\/+/, "").split("/").slice(2).join("/");
  const head = rest.split("/")[0] ?? "";
  if (head === "flags") return "flags";
  if (head === "chat" || head === "chatRead" || head === "calls") return "chat";
  if (head === "sessions" || head === "sessionIndex") return "sessions";
  if (head === "team") return "team";
  if (head === "alerts") return "alerts";
  if (head === "link" || head === "batches" || head === "records" || head === "state") return "link";
  return "other";
}

export interface DayCount {
  r: Partial<Record<CountPart, number>>;
  w: Partial<Record<CountPart, number>>;
}
/** Pacific day → its counts (the last 7 days are kept). */
export type FbCounts = Record<string, DayCount>;

const KEEP_DAYS = 7;

/** The day Firebase counts on: yyyy-mm-dd on Pacific time. */
export function pacificDay(ms: number): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  } catch {
    return new Date(ms - 8 * 3_600_000).toISOString().slice(0, 10);
  }
}

export function addCount(counts: FbCounts, day: string, kind: "r" | "w", part: CountPart, n: number): FbCounts {
  if (!(n > 0)) return counts;
  const today = counts[day] ?? { r: {}, w: {} };
  const next: FbCounts = { ...counts, [day]: { ...today, [kind]: { ...today[kind], [part]: (today[kind][part] ?? 0) + n } } };
  const days = Object.keys(next).sort();
  for (const old of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) delete next[old];
  return next;
}

export function totalOf(day: DayCount | undefined, kind: "r" | "w"): number {
  return Object.values(day?.[kind] ?? {}).reduce((a, b) => a + (b ?? 0), 0);
}

/** The parts of a day, biggest first. */
export function partsOf(day: DayCount | undefined, kind: "r" | "w"): { part: CountPart; n: number }[] {
  return (Object.entries(day?.[kind] ?? {}) as [CountPart, number][])
    .filter(([, n]) => n > 0)
    .map(([part, n]) => ({ part, n }))
    .sort((a, b) => b.n - a.n);
}

/** A share of the free allowance, 0..1+ (this phone's own use only - the allowance is the whole project's). */
export function shareOf(n: number, limit = FREE_READS_PER_DAY): number {
  return limit > 0 ? n / limit : 0;
}

// ---- the phone's store (a small debounce, so a burst of reads is one write) ----

const KEY = "starnet.fbReads";
const FLUSH_MS = 4000;

export function loadFbCounts(): FbCounts {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as FbCounts;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

let pending: { kind: "r" | "w"; part: CountPart; n: number }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function flushFbCounts(now = Date.now()): void {
  timer = null;
  if (pending.length === 0) return;
  const list = pending;
  pending = [];
  try {
    const day = pacificDay(now);
    let counts = loadFbCounts();
    for (const p of list) counts = addCount(counts, day, p.kind, p.part, p.n);
    window.localStorage.setItem(KEY, JSON.stringify(counts));
  } catch {
    // a count lost is not worth a failure
  }
}

function note(kind: "r" | "w", path: string, n: number): void {
  if (typeof window === "undefined" || !(n > 0)) return;
  pending.push({ kind, part: partOfPath(path), n });
  if (!timer) timer = setTimeout(() => flushFbCounts(), FLUSH_MS);
}

/** One read per document (a listing or a query that returns nothing is still one read). */
export function countRead(path: string, documents = 1): void {
  note("r", path, Math.max(1, documents));
}

export function countWrite(path: string, n = 1): void {
  note("w", path, n);
}

/** A listener's changed documents (0 changes = no read). */
export function countListened(path: string, changes: number): void {
  note("r", path, changes);
}
