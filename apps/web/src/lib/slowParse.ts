/**
 * 🐢 Slow reads of the big stores (his Dec 13 2026: opening took 1.5-1.8 s and the report could not say which store):
 * every `JSON.parse` of 60,000 characters or more that takes 20 ms or longer is kept - the store's name, its size and
 * the time - the newest 30, phone-only. Names and sizes only, never the data.
 */
export const SLOW_PARSES_KEY = "starnet.slowParses";
export const SLOW_PARSE_MIN_CHARS = 60_000;
export const SLOW_PARSE_MIN_MS = 20;
const KEEP = 30;

export interface SlowParse {
  at: number;
  /** the store's key, or «؟» when the text is not a stored value */
  key: string;
  chars: number;
  ms: number;
  /** the screen (path) */
  page: string;
}

export function addSlowParse(list: SlowParse[], p: SlowParse): SlowParse[] {
  if (p.chars < SLOW_PARSE_MIN_CHARS || !(p.ms >= SLOW_PARSE_MIN_MS)) return list;
  return [p, ...list].slice(0, KEEP);
}

export function parseSlowParses(raw: string | null): SlowParse[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((p): p is SlowParse => !!p && typeof (p as SlowParse).ms === "number" && typeof (p as SlowParse).key === "string") : [];
  } catch {
    return [];
  }
}

/** Per store: how many slow reads, the total and the worst time - the worst store first. */
export function slowByStore(list: SlowParse[]): { key: string; count: number; totalMs: number; worstMs: number; chars: number }[] {
  const by = new Map<string, { key: string; count: number; totalMs: number; worstMs: number; chars: number }>();
  for (const p of list) {
    const e = by.get(p.key) ?? { key: p.key, count: 0, totalMs: 0, worstMs: 0, chars: 0 };
    e.count += 1;
    e.totalMs += p.ms;
    e.worstMs = Math.max(e.worstMs, p.ms);
    e.chars = Math.max(e.chars, p.chars);
    by.set(p.key, e);
  }
  return [...by.values()].sort((a, b) => b.totalMs - a.totalMs);
}

// ---- naming a text that is not a stored value (his Dec 13 2026: «؟ 104102071 حرف») ----

/** The Android bridge calls waiting for their answer: Capacitor reads every native answer with one `JSON.parse` on the page. */
const bridgeCalls = new Map<string, number>();

/** Runs a native plugin call and names it while it waits: a big answer parsed meanwhile is then called after it. */
export async function withBridgeLabel<T>(name: string, fn: () => Promise<T>): Promise<T> {
  bridgeCalls.set(name, (bridgeCalls.get(name) ?? 0) + 1);
  try {
    return await fn();
  } finally {
    const left = (bridgeCalls.get(name) ?? 1) - 1;
    if (left <= 0) bridgeCalls.delete(name);
    else bridgeCalls.set(name, left);
  }
}

/** The name of a text that is no stored value: the native call waiting (the bridge), else its shape and the script that read it. */
export function describeUnknown(text: string, stack = ""): string {
  const calls = [...bridgeCalls.keys()];
  if (calls.length > 0) return `جسر أندرويد: ${calls.join("، ")}`;
  const word = /^\s*[[{]\s*"([A-Za-z_]{1,24})"\s*:/.exec(text.slice(0, 80))?.[1];
  const shape = `${text.trimStart().charAt(0) === "[" ? "قائمة" : "كائن"}${word ? ` أول حقل ${word}` : ""}`;
  const from = callerHint(stack);
  return `نص خارج المخازن (${shape}${from ? `، من ${from}` : ""})`;
}

/** The first script frames outside this file, as «page-ab12.js:1:234» (the minified chunk names the screen). */
export function callerHint(stack: string): string {
  const frames = stack
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("at ") && !/slowParse|JSON\.parse/.test(l));
  const out: string[] = [];
  for (const f of frames.slice(0, 2)) {
    const m = /([^/\s()]+\.js)(?:\?[^:)]*)?(:\d+:\d+)/.exec(f);
    if (m) out.push(`${m[1]}${m[2]}`);
  }
  return out.join(" < ");
}

/** The key whose stored text is exactly `text` (looked up only for a slow read). */
export function keyOfText(text: string, keys: string[], read: (key: string) => string | null, stack = ""): string {
  for (const k of keys) if (read(k) === text) return k;
  return describeUnknown(text, stack);
}

let installed = false;
/** Wraps `JSON.parse` once: big texts are timed, the slow ones are handed to `onSlow`. */
export function installSlowParseWatch(onSlow: (text: string, ms: number) => void): void {
  if (installed || typeof JSON === "undefined") return;
  installed = true;
  const original = JSON.parse;
  JSON.parse = function (this: unknown, text: string, reviver?: (this: unknown, key: string, value: unknown) => unknown): unknown {
    if (typeof text !== "string" || text.length < SLOW_PARSE_MIN_CHARS) return original.call(JSON, text, reviver as never);
    const t0 = performance.now();
    try {
      return original.call(JSON, text, reviver as never);
    } finally {
      const ms = performance.now() - t0;
      if (ms >= SLOW_PARSE_MIN_MS) {
        try {
          onSlow(text, ms);
        } catch {
          // a probe never breaks a read
        }
      }
    }
  } as typeof JSON.parse;
}
