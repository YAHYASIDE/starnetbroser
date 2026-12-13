/**
 * 🔎 «Did any business store change since the last look?» without cutting or parsing anything (his Dec 12 2026 «YAHYA 1
 * وحده يعلّق»): a background job that rebuilt a result from ALL the data every 20 seconds (the reps' automatic
 * statements: the whole ledger parsed, every rep's statement built) now builds it only when a store it reads changed.
 * A signature is the stores' raw texts themselves (the same string objects while nothing was written), so comparing
 * two of them is a pass over ~100 keys, not over the data. Pure.
 */

export type StorageView = Pick<Storage, "length" | "key" | "getItem">;

/** Every business store (`starnet_…`) as its raw text, plus any extra named text that also decides the result. */
export function businessSignature(storage: StorageView, extra: Record<string, string> = {}): Map<string, string> {
  const out = new Map<string, string>(Object.entries(extra).map(([k, v]) => [`#${k}`, v]));
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !key.startsWith("starnet_")) continue;
    const raw = storage.getItem(key);
    if (raw !== null) out.set(key, raw);
  }
  return out;
}

export function sameSignature(a: Map<string, string> | null, b: Map<string, string>): boolean {
  if (!a || a.size !== b.size) return false;
  for (const [k, v] of b) if (a.get(k) !== v) return false;
  return true;
}

/** When a background job that rebuilds a result from all the data should run again: a store changed, or `maxAgeMs` passed
 * since the last clean run (the result also depends on the clock: today, what is overdue). `last` is null before a clean run. */
export function refreshDue(last: { signal: Map<string, string>; at: number } | null, signal: Map<string, string>, now: number, maxAgeMs: number): boolean {
  if (!last) return true;
  if (now - last.at >= maxAgeMs) return true;
  return !sameSignature(last.signal, signal);
}
