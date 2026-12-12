/**
 * 🩺 Which work was running when the page froze (his Dec 12 2026: on YAHYA 1 only, the report showed «4288ms /settings»
 * with no hint of WHAT was running). Every background job and big screen step is wrapped in `tracked(name, fn)`: a
 * span {name, from, to} goes into a small in-memory list (the newest SPAN_KEEP), and a long task (lib/longTasks.ts) is
 * stamped with the names of the spans that overlapped it. Names only - no data. Pure and tested.
 */

export interface WorkSpan {
  name: string;
  /** epoch ms */
  from: number;
  /** epoch ms; null while it still runs */
  to: number | null;
}

const SPAN_KEEP = 300;
let spans: WorkSpan[] = [];
let clock: () => number = () => Date.now();

/** Marks a span as begun; call the returned function when it ends. */
export function beginWork(name: string): () => void {
  const span: WorkSpan = { name, from: clock(), to: null };
  spans.push(span);
  if (spans.length > SPAN_KEEP) spans = spans.slice(-SPAN_KEEP);
  return () => {
    if (span.to === null) span.to = clock();
  };
}

/** Runs `fn` as a named span (sync or async; errors pass through and still end the span). */
export async function tracked<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
  const end = beginWork(name);
  try {
    return await fn();
  } finally {
    end();
  }
}

/** A span that ends by itself after `ms` (the page opening, a screen building: work with no single function to wrap). */
export function markWork(name: string, ms: number): void {
  const end = beginWork(name);
  setTimeout(end, ms);
}

/** The names of the spans that overlap [from, to] (epoch ms), most recent first, each once. */
export function workDuring(from: number, to: number, list: WorkSpan[] = spans): string[] {
  const now = clock();
  const out: string[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i]!;
    const end = s.to ?? now;
    if (s.from <= to && end >= from && !out.includes(s.name)) out.push(s.name);
  }
  return out;
}

/** Tests only. */
export function resetWork(now?: () => number): void {
  spans = [];
  clock = now ?? (() => Date.now());
}
