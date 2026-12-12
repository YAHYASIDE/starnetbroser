/**
 * 🩺 Long tasks: every time the page's own JavaScript blocks the screen for 200 ms or more (the browser's `longtask` entries) is kept -
 * when, how long, and which screen - so a hang can be traced to the page (his Dec 2 2026 «التطبيق يعلق دائمًا»). The newest 40, phone-only.
 */

export const LONG_TASKS_KEY = "starnet.longTasks";
export const LONG_TASK_MIN_MS = 200;
const KEEP = 40;

export interface LongTask {
  /** epoch ms when it started */
  at: number;
  ms: number;
  /** the screen (path) it happened on */
  page: string;
  /** 🩺 the work that was running at that moment (lib/workSpans.ts names) - his Dec 12 2026 «أي عمل كان يجري وقت كل تجمّد» */
  work?: string[];
  /** 🩺 what the browser says ran (long-animation-frame: «TimerHandler:setInterval ‹file›»), when it knows */
  scripts?: string[];
}

/** «🔗 ربط Cloudflare، 🤖 …» or the honest «لا عمل مُسمّى» (the freeze came from something not tracked). */
export function workLine(t: LongTask): string {
  const names = t.work && t.work.length ? t.work.join("، ") : "لا عمل مُسمّى";
  return t.scripts && t.scripts.length ? `${names} | ${t.scripts.join("، ")}` : names;
}

export function addLongTask(list: LongTask[], task: LongTask): LongTask[] {
  if (!(task.ms >= LONG_TASK_MIN_MS)) return list;
  return [task, ...list].slice(0, KEEP);
}

/** The worst ones first, with their share of all the blocked time. */
export function worstTasks(list: LongTask[], n = 8): { task: LongTask; share: number }[] {
  const total = list.reduce((a, t) => a + t.ms, 0) || 1;
  return [...list].sort((a, b) => b.ms - a.ms).slice(0, n).map((task) => ({ task, share: task.ms / total }));
}

export function parseLongTasks(raw: string | null): LongTask[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((t): t is LongTask => !!t && typeof (t as LongTask).ms === "number" && typeof (t as LongTask).at === "number") : [];
  } catch {
    return [];
  }
}

export interface StoreSize {
  key: string;
  chars: number;
  /** travels in the team link (false = lives on this phone only: the log, conflicts, old copies...) */
  shared: boolean;
}

/** The biggest stores, largest first - a freeze that only one phone has is often one of the phone-only ones. Names and sizes only. */
export function biggestStores(sizes: { key: string; chars: number }[], isShared: (key: string) => boolean, n = 10): StoreSize[] {
  return [...sizes]
    .filter((x) => x.key.startsWith("starnet"))
    .sort((a, b) => b.chars - a.chars || a.key.localeCompare(b.key))
    .slice(0, n)
    .map((x) => ({ key: x.key, chars: x.chars, shared: isShared(x.key) }));
}
