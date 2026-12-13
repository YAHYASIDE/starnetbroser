/**
 * 🤝 One backup build at a time, shared (his Dec 13 2026: the daily copy and the Drive copy were built at the same moment -
 * «تجهيز الجلسات…» twice - and the page froze 3.2-3.5 s; the process was also closed: 8 exits). The daily copy and the Drive
 * copy are the same file (same password), so whichever starts first builds it and the other takes it: while a build runs, the
 * second caller joins it, and a file built less than `REUSE_MS` ago is handed over again (a forced tap - «نسخ الآن» /
 * «رفع الآن» - always builds a fresh one). The file text is kept in memory only that long. Pure apart from the clock.
 */
import type { CreateBackupResult } from "./accountBackup";
import { singleFlight } from "./singleFlight";

export const REUSE_MS = 20 * 60_000;

let last: { at: number; sig: string; result: Extract<CreateBackupResult, { ok: true }> } | null = null;

/** `sig` tells copies apart that must not be shared (the password and the devices' count): a different one builds again. */
export async function sharedBackup(
  sig: string,
  fresh: boolean,
  build: () => Promise<CreateBackupResult>,
  now: () => number = Date.now,
): Promise<{ result: CreateBackupResult; reused: boolean }> {
  if (!fresh && last && last.sig === sig && now() - last.at < REUSE_MS) return { result: last.result, reused: true };
  let built = false;
  const result = await singleFlight(`backup-build:${sig}`, async () => {
    built = true;
    const r = await build();
    if (r.ok) {
      const kept = { at: now(), sig, result: r };
      last = kept;
      // the big text does not stay in memory longer than it can be reused
      if (typeof setTimeout === "function") setTimeout(() => void (last === kept && (last = null)), REUSE_MS + 1000);
    }
    return r;
  });
  return { result, reused: !built };
}

/** Lets go of the kept file text (after its last use) so a big string does not stay in memory. */
export function forgetSharedBackup(): void {
  last = null;
}

/** The text in pieces (never one big string over the web bridge); `pause` lets the screen draw between pieces. */
export const WRITE_PIECE = 512 * 1024;
export async function writeInPieces(
  text: string,
  write: (piece: string, first: boolean) => Promise<void>,
  pause: () => Promise<void> = async () => undefined,
  piece: number = WRITE_PIECE,
): Promise<void> {
  await write(text.slice(0, piece), true);
  for (let at = piece; at < text.length; at += piece) {
    await pause();
    await write(text.slice(at, at + piece), false);
  }
}
