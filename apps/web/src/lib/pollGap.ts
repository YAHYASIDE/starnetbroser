/**
 * ⏱️ How often the operator's phone looks at the reps' warning channels when the live listener doesn't carry them (his Dec 13
 * 2026 cut of Firebase's free reads): never every 45 s - a gap that grows while nothing new comes (2, 3, 5, 8, 10 minutes)
 * and starts again from 2 minutes the moment something arrives. With the listener live it is the 5-minute safety look.
 */

export const FLAG_LIVE_GAP_MS = 5 * 60_000;
export const FLAG_POLL_STEPS_MS = [2, 3, 5, 8, 10].map((m) => m * 60_000);
/** Coming back to the app looks again at once - but not more often than this. */
export const FLAG_VISIBLE_MIN_MS = 60_000;

/** `quiet` = the looks in a row that found nothing new. */
export function flagPollGap(live: boolean, quiet: number): number {
  if (live) return FLAG_LIVE_GAP_MS;
  return FLAG_POLL_STEPS_MS[Math.min(Math.max(0, Math.floor(quiet)), FLAG_POLL_STEPS_MS.length - 1)]!;
}

/** The background service's gap (native): 3 minutes on the operator's phones, 2 on a rep's own chat - while something is still read on Firebase. */
export const ALERT_WATCH_EVERY_MS = 3 * 60_000;
export const ALERT_WATCH_REP_EVERY_MS = 2 * 60_000;
/** ☁️ On Cloudflare alone a look is one small question: every minute and a half on the operator's phones, two minutes on a rep's (the free plan's
 * requests are shared by all of them - lib/repSyncPace.ts). */
export const ALERT_WATCH_CLOUD_EVERY_MS = 90_000;
export const ALERT_WATCH_CLOUD_REP_EVERY_MS = 120_000;
