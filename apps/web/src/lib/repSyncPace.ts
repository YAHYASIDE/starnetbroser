/**
 * ⏱️ How often the reps' link looks (components/RepSyncRunner.tsx). A round with nothing new costs the rep's phone one small question, and the
 * operator's phones none at all (lib/cfHints.ts) - so it can look often. The Worker's free plan has 100,000 requests a day: a team phone's
 * own round (every 8 s) is 10,800 of them, a rep's phone in the background 1,440.
 */

/** The rep's phone, the app open. */
export const REP_FRONT_MS = 15_000;
/** The rep's phone, the app closed (the background page). */
export const REP_BACK_MS = 60_000;
/** The operator's phones (a change on the server wakes them at once besides - CF_HINTS_EVENT). */
export const TEAM_FRONT_MS = 10_000;
export const TEAM_BACK_MS = 20_000;
/** «📶 إنترنت ضعيف»: like the team's own link - once a minute, never stopped. */
export const LOW_NET_MS = 60_000;
/** The first version (a phone whose app is not updated yet): as before. */
export const OLD_REP_MS = 45_000;
export const OLD_TEAM_MS = 60_000;

export function paceMs(i: { rep: boolean; bg: boolean; lowNet: boolean }): number {
  const ms = i.rep ? (i.bg ? REP_BACK_MS : REP_FRONT_MS) : i.bg ? TEAM_BACK_MS : TEAM_FRONT_MS;
  return i.lowNet ? Math.max(ms, LOW_NET_MS) : ms;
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
