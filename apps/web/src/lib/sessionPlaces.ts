"use client";

/**
 * 🔐 Where this phone exchanges the team's Starlink sessions now (teamSessions.ts): the operator's Cloudflare; the older Firebase for a team
 * without it, and next to it - for the phones that were not updated yet, two weeks at most (docsState.ts).
 */

import { cfOn } from "./cfSync";
import { cloudSessions } from "./cloudSessions";
import { browserLinkStorage, loadLinkConfig, loadTeam, refreshTeam } from "./deviceLink";
import { teamNeedsOldWay, teamWaiting } from "./docsState";
import type { FetchFn } from "./firestoreRest";
import { timedFetch } from "./lowNet";
import { teamFirebaseOn, teamLinkOn } from "./teamFirebase";
import { firebaseSessions, type SessionStore } from "./teamSessions";

/** `why` = there is no place, in words. The last place is the main one (its round is the one shown). */
export async function sessionPlaces(accountIds: string[], fetchFn: FetchFn = timedFetch): Promise<{ places: SessionStore[]; why?: string }> {
  const s = browserLinkStorage();
  const config = loadLinkConfig(s);
  if (cfOn(s)) {
    const cloud = await cloudSessions(accountIds, fetchFn);
    if (!cloud) return { places: [], why: "هذا الهاتف غير مربوط بمزامنة Cloudflare" };
    // what an updated phone offers is read once, on Cloudflare
    return { places: [...(config && teamNeedsOldWay() ? [firebaseSessions(config, teamWaiting(), fetchFn)] : []), cloud] };
  }
  if (!config) return { places: [], why: "هذا الهاتف غير مربوط بفريق" };
  if (!teamLinkOn(s)) return { places: [], why: "مفتاح «تشغيل الجلسات والدردشة» مطفأ على هذا الهاتف" };
  // who is in the team is read here when the data does not travel over Firebase (never a business record - teamFirebase.ts)
  if (!config.enabled && teamFirebaseOn(s)) await refreshTeam(s, fetchFn, new Date());
  const team = loadTeam(s);
  if (team.length < 2) return { places: [], why: "لا يرى هذا الهاتف عضوًا آخر في قائمة فريق Firebase - اضغط «🔄 مزامنة الآن» على الهاتفين ثم أعد" };
  return { places: [firebaseSessions(config, team, fetchFn)] };
}

/** 🔥 The older place is still looked at: its listener tells when a phone put a session there. */
export function watchesOldSessions(): boolean {
  const s = browserLinkStorage();
  return teamLinkOn(s) && (!cfOn(s) || teamNeedsOldWay());
}
