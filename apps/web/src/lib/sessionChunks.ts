/**
 * 🍰 His Dec 13 2026 report: a text of ~104 million characters, parsed in one go (279 ms, ×2), freezes the page and the
 * native side with it. It is the answer of the sessions export for ALL the devices (943 × ~110 KB of cookies): Capacitor
 * parses a native answer whole on the page's thread. The export now asks for `size` devices at a time and lets the screen
 * draw between the calls - the same sessions in the end, ~40 devices (~4 MB) per parse.
 */
export const EXPORT_CHUNK = 40;

export function chunkIds<T>(ids: T[], size: number = EXPORT_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/** Calls `ask` once per chunk (one call when the list is short), pausing between calls, and merges the answers. */
export async function exportInChunks<V>(
  ids: string[],
  ask: (chunk: string[]) => Promise<Record<string, V>>,
  pause: () => Promise<void>,
  size: number = EXPORT_CHUNK,
  /** told after each call how many devices are done (the backup bar moves with it, never stuck at 0 %) */
  onProgress?: (done: number, total: number) => void,
): Promise<Record<string, V>> {
  if (ids.length <= size) {
    const answer = await ask(ids);
    onProgress?.(ids.length, ids.length);
    return answer;
  }
  const merged: Record<string, V> = {};
  let first = true;
  let done = 0;
  for (const chunk of chunkIds(ids, size)) {
    if (!first) await pause();
    first = false;
    Object.assign(merged, await ask(chunk));
    done += chunk.length;
    onProgress?.(done, ids.length);
  }
  return merged;
}
