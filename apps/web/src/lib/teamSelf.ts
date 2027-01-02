"use client";

/**
 * 👤 Who this phone is in the team - on Cloudflare when the team runs there, else on the older Firebase link. The chat, the alerts and the
 * sessions ask here, so a phone that joined with a Cloudflare code alone is a full member too (his Dec 24 2026 «نعم، الكل على Cloudflare»).
 */

import { cfOn, loadCfConfig } from "./cfSync";
import { browserLinkStorage, isMainMember, loadLinkConfig, type LinkStorage } from "./deviceLink";

export interface TeamSelf {
  id: string;
  /** Its name in the team («» = none was given). */
  name: string;
  /** YAHYA 1's phone. */
  main: boolean;
  /** Its id on the old link: what it wrote before the move carries that one. */
  was?: string;
}

/** Null = this phone is in no team. */
export function teamSelf(s: LinkStorage = browserLinkStorage()): TeamSelf | null {
  const old = loadLinkConfig(s);
  const cf = cfOn(s) ? loadCfConfig(s) : null;
  if (cf) return { id: cf.memberId, name: cf.name.trim() || old?.name?.trim() || "", main: cf.role === "owner", ...(old ? { was: old.memberId } : {}) };
  return old ? { id: old.memberId, name: old.name?.trim() ?? "", main: isMainMember(old.memberId) } : null;
}
