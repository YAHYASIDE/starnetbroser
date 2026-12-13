/**
 * 👥 «جلسات ودردشة الفريق (Firebase)» - his Dec 13 2026 switch, under the Cloudflare section. The team's DATA is on
 * Cloudflare; the Starlink sessions the members share and the team's chat still travel over Firebase, and they used to
 * need the whole Firebase link switched on (which also sent the data there). This switch turns on only those two (and
 * the team's alerts + list) - it never lets a business record, a head or a batch go to Firebase: the data round is chosen
 * by `dataRoute` below, and the Firebase data round refuses a link that is not enabled.
 *
 * Phone-only (`starnet.teamFirebase`: never in a backup or the link). It needs this phone's Firebase team setup (the link
 * code it joined with before) - a phone that joined Cloudflare clean has none and the switch says so.
 */

import { cfOn } from "./cfSync";
import { loadLinkConfig, type LinkConfig, type LinkStorage } from "./deviceLink";

export const TEAM_FIREBASE_KEY = "starnet.teamFirebase";
/** Fired when the switch changes: the sessions' and the chat's listeners start or stop. */
export const TEAM_FIREBASE_EVENT = "starnet:team-firebase";

export function teamFirebaseOn(s: LinkStorage): boolean {
  return s.getSetting(TEAM_FIREBASE_KEY) === "1";
}

export function setTeamFirebase(s: LinkStorage, on: boolean): void {
  s.setSetting(TEAM_FIREBASE_KEY, on ? "1" : null);
}

/** The team link's Firebase setup on this phone, if it has one (the switch can only work with it). */
export function teamFirebaseConfig(s: LinkStorage): LinkConfig | null {
  return loadLinkConfig(s);
}

/** Whether the sessions, the team chat and the team's alerts run over Firebase: the full link is on, or only this switch. */
export function teamLinkOn(s: LinkStorage): boolean {
  const config = loadLinkConfig(s);
  return Boolean(config && (config.enabled || teamFirebaseOn(s)));
}

/** Where the business data goes: Cloudflare when it runs here, else Firebase only with the FULL link on - never because of
 * the sessions/chat switch. */
export type DataRoute = "cloudflare" | "firebase" | "none";

export function dataRoute(s: LinkStorage): DataRoute {
  if (cfOn(s)) return "cloudflare";
  return loadLinkConfig(s)?.enabled ? "firebase" : "none";
}
