/**
 * 🔒 Who runs the team link on this phone right now: the app in front, or the background page (lib/linkBackground.ts).
 * Both share one storage, so a lock there decides: the app in front always takes it (and keeps it fresh every round);
 * the background page takes it only when it is free or the app has not refreshed it for OWNER_STALE_MS (the app was
 * closed or sent to the back). Pure, plus a tiny storage wrapper. Phone-only (`starnet.linkOwner`).
 */

export const LINK_OWNER_KEY = "starnet.linkOwner";
export const OWNER_STALE_MS = 60_000;
export type LinkRunner = "app" | "bg";
export interface LinkOwnerLock {
  who: LinkRunner;
  at: number;
}

/** May `me` run a round now, given the stored lock. Pure. */
export function mayRun(stored: LinkOwnerLock | null, me: LinkRunner, now: number): boolean {
  if (me === "app") return true;
  if (!stored) return true;
  if (stored.who === "bg") return true;
  return now - stored.at > OWNER_STALE_MS;
}

export function readLinkOwner(raw: string | null): LinkOwnerLock | null {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<LinkOwnerLock> | null;
    if (v && (v.who === "app" || v.who === "bg") && typeof v.at === "number") return { who: v.who, at: v.at };
  } catch {
    // broken - treated as free
  }
  return null;
}

/** Takes the lock if `me` may run; returns whether it may. */
export function claimLinkOwner(me: LinkRunner, now: number): boolean {
  return claimOwner(LINK_OWNER_KEY, me, now);
}

/** 🔄 The reps' sync has its own lock (a rep's phone has no team link to keep the team's one fresh) - same rule. */
export const REP_SYNC_OWNER_KEY = "starnet.repSyncOwner";

/** 📥 «لقطات التحويل»: one page reads WhatsApp's pictures at a time (lib/waReceiptsRun.ts). */
export const SHOTS_OWNER_KEY = "starnet.waShotsOwner";

export function claimOwner(key: string, me: LinkRunner, now: number): boolean {
  try {
    const stored = readLinkOwner(window.localStorage.getItem(key));
    if (!mayRun(stored, me, now)) return false;
    window.localStorage.setItem(key, JSON.stringify({ who: me, at: now }));
    return true;
  } catch {
    // storage unavailable: run as before
    return true;
  }
}
