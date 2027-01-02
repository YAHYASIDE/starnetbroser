/**
 * ⚡ Which stores were written on this phone since the last sync round (his Dec 12 2026 «التطبيق يعلّق جدًا»: every
 * round read, cut into records and hashed ALL the data - 5,749 records - on the screen's thread, every 8 seconds). The
 * runner marks a store here when it is written; a round then looks at THOSE stores only, and a round with nothing
 * marked and nothing new from the server never touches the data. Not a promise nobody can break: a full scan still runs
 * at the start, on «مزامنة الآن», and every FULL_SCAN_EVERY_MS - so a write that bypassed the mark is found anyway.
 * Pure state, in memory (each page - the app, the background page - has its own).
 */

export const FULL_SCAN_EVERY_MS = 5 * 60_000;

const dirty = new Set<string>();
let all = true;
let lastFullAt = 0;

/** How many writes this page saw to each store: a cheap «did any of these change?» (lib/moneyLineRun.ts). */
const writes = new Map<string, number>();
export const writeCount = (keys: readonly string[]): number => keys.reduce((n, k) => n + (writes.get(k) ?? 0), 0);

export function markDirty(key: string): void {
  writes.set(key, (writes.get(key) ?? 0) + 1);
  dirty.add(key);
}

/** Everything must be looked at (the app just started, or something unknown changed). */
export function markAllDirty(): void {
  all = true;
}

/** The round wrote this store itself: it is already agreed - not a local change. */
export function forgetDirty(key: string): void {
  dirty.delete(key);
}

export interface DirtyScan {
  /** Look at every store. */
  all: boolean;
  keys: string[];
}

/** What to look at now (and forget it: a failed round marks it again with `markDirty`). */
export function takeDirty(now: number, force = false, everyMs = FULL_SCAN_EVERY_MS): DirtyScan {
  const full = all || force || now - lastFullAt >= everyMs;
  const keys = [...dirty];
  dirty.clear();
  if (full) {
    all = false;
    lastFullAt = now;
  }
  return { all: full, keys };
}

/** A round that could not run: its stores are still to be looked at. */
export function putBack(scan: DirtyScan): void {
  if (scan.all) all = true;
  for (const k of scan.keys) dirty.add(k);
}

/** Tests only. */
export function resetDirty(): void {
  dirty.clear();
  all = true;
  lastFullAt = 0;
}
