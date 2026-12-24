/**
 * ⏱️ How often each phone asks the team's Worker. Its free plan has 100,000 requests a day for the whole team - the operator's phones and the reps'
 * together - and past that nothing syncs until midnight (UTC). So a phone asks often while something is going on, and rarely while nothing is:
 * asking at one fast pace day and night, six phones and eleven reps used all of it (the Dec 24 2026 review). `repSyncPace.test.ts` counts a whole
 * day of his team with these numbers.
 *
 * «Quiet» = how long ago something moved on this page: a touch, a save, news from the server (`noteMoved`).
 */

// ---- what moved, and when (this page only) ----

let movedAt = Date.now();
/** Something is going on: the fast pace again. */
export function noteMoved(now: number = Date.now()): void {
  movedAt = now;
}
export const quietMs = (now: number = Date.now()): number => Math.max(0, now - movedAt);

/** The day's free requests are used up (cfSync.ts `cfCall`): every phone asks rarely until they come back. */
const LIMIT_REST_MS = 10 * 60_000;
let limitAt = 0;
export function noteDayLimit(now: number = Date.now()): void {
  limitAt = now;
}
export const dayLimitHit = (now: number = Date.now()): boolean => limitAt > 0 && now - limitAt < LIMIT_REST_MS;

/** Tests only. */
export function resetPace(now: number = Date.now()): void {
  movedAt = now;
  limitAt = 0;
}

const BUSY_MS = 2 * 60_000;
const LATELY_MS = 30 * 60_000;

// ---- the team's own round (components/DeviceLinkRunner.tsx) ----

/** The app in use, or something just moved: a change reaches the others in about ten seconds (his Nov 5 2026 choice). */
export const LINK_BUSY_MS = 8_000;
/** The app in front and nobody touches it. */
export const LINK_AWAY_MS = 24_000;
/** The app closed (the background page): something just moved, something moved in the last half hour, nothing did. */
export const LINK_BACK_BUSY_MS = 16_000;
export const LINK_BACK_MS = 32_000;
export const LINK_BACK_QUIET_MS = 64_000;

export function linkPaceMs(i: { bg: boolean; quietMs: number; limited?: boolean }): number {
  if (i.limited) return LIMIT_REST_MS;
  if (!i.bg) return i.quietMs < BUSY_MS ? LINK_BUSY_MS : LINK_AWAY_MS;
  return i.quietMs < BUSY_MS ? LINK_BACK_BUSY_MS : i.quietMs < LATELY_MS ? LINK_BACK_MS : LINK_BACK_QUIET_MS;
}

/** What the team's round told about the rest (lib/cfHints.ts) is believed this long - longer than two of its rounds are apart. */
export const hintsAgeMs = (bg: boolean): number => (bg ? 100_000 : 45_000);

// ---- the reps' link (components/RepSyncRunner.tsx) ----

/** The rep's phone, the app open: in use, or lying there. */
export const REP_FRONT_MS = 15_000;
export const REP_AWAY_MS = 30_000;
/** The rep's phone, the app closed (the background page): while something moves, and when nothing did for a while. */
export const REP_BACK_MS = 60_000;
export const REP_BACK_QUIET_MS = 180_000;
/** The operator's phones: a round with nothing new asks the server for nothing (lib/cfHints.ts), and a change there wakes them at once besides. */
export const TEAM_FRONT_MS = 10_000;
export const TEAM_BACK_MS = 20_000;
/** «📶 إنترنت ضعيف»: like the team's own link - once a minute, never stopped. */
export const LOW_NET_MS = 60_000;
/** The first version (a phone whose app is not updated yet): as before. */
export const OLD_REP_MS = 45_000;
export const OLD_TEAM_MS = 60_000;

export function paceMs(i: { rep: boolean; bg: boolean; lowNet: boolean; quietMs?: number; limited?: boolean }): number {
  const quiet = i.quietMs ?? 0;
  const ms = !i.rep ? (i.bg ? TEAM_BACK_MS : TEAM_FRONT_MS) : i.bg ? (quiet < LATELY_MS / 3 ? REP_BACK_MS : REP_BACK_QUIET_MS) : quiet < BUSY_MS ? REP_FRONT_MS : REP_AWAY_MS;
  return Math.max(ms, i.lowNet ? LOW_NET_MS : 0, i.limited ? LIMIT_REST_MS : 0);
}

/**
 * 📦 Must the first version's box be looked at now? At once when the server says something moved in it; every minute while a rep's phone still
 * speaks that version (his snapshot is put there too); otherwise only as a safety net.
 */
export function oldBoxDue(i: { hint: number | null; seen: number | null; sinceMs: number; oldReps: boolean }): boolean {
  if (i.hint !== null && i.hint !== i.seen) return true;
  if (i.oldReps) return i.sinceMs >= OLD_TEAM_MS;
  return i.sinceMs >= (i.hint === null ? 10 : 60) * 60_000;
}
