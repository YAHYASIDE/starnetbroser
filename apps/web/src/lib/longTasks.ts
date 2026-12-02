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
