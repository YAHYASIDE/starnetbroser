"use client";

/**
 * 🗂️ What this phone remembers of the documents on Cloudflare (cloudDocs.ts): up to which number it took each collection, and which phones
 * use the new way already (`who`) - until all of them do, what they write goes over the older Firebase too, for two weeks at most.
 * Phone-only (`starnet.`): never in a backup, never shared.
 */

import { repSpace, spaceMark, TEAM_SPACE } from "./cloudDocs";
import { browserLinkStorage, loadLinkConfig, loadTeam, type TeamMember } from "./deviceLink";
import { teamLinkOn } from "./teamFirebase";

const KEY = "starnet.docsSeen";
const SINCE_KEY = "starnet.docsSince";
/** The phones on the new way changed: who writes where may change with them. */
export const DOCS_WHO_EVENT = "starnet:docs-who";
/** What a phone says of itself: it reads and writes the documents. */
export const DOCS_VERSION = "1";
/** 🔥 For this long after a phone's first look here, a phone that was not updated is still reached over Firebase. */
export const OLD_WAY_MS = 14 * 24 * 60 * 60 * 1000;

/** A phone that uses the new way. */
export interface DocsWho {
  name?: string;
  /** Its id on the old Firebase link. */
  fb?: string;
  at: string;
}

export interface DocsSeen {
  mark: string;
  /** Collection → everything up to this number is here. */
  cur: Record<string, number>;
  /** Space → the mark of the key it was read with. */
  marks: Record<string, string>;
  /** Space → who is on the new way there. */
  who: Record<string, Record<string, DocsWho>>;
  /** Space → what this phone told of itself there. */
  told: Record<string, string>;
  /** The newest number seen (of any collection): nothing new came while the server's is not above it. */
  top: number;
  /** The last cleaning of old documents by this phone. */
  prunedAt?: string;
}

export const freshSeen = (mark: string): DocsSeen => ({ mark, cur: {}, marks: {}, who: {}, told: {}, top: 0 });

let cache: { raw: string | null; seen: DocsSeen } | null = null;

export function loadDocsSeen(): DocsSeen {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (cache && cache.raw === raw) return cache.seen;
  let seen = freshSeen("");
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) seen = { ...seen, ...(parsed as Partial<DocsSeen>) };
  } catch {
    // a damaged note: read from the start
  }
  cache = { raw, seen };
  return seen;
}

export function saveDocsSeen(seen: DocsSeen): boolean {
  const before = loadDocsSeen();
  try {
    window.localStorage.setItem(KEY, JSON.stringify(seen));
    if (JSON.stringify(before.who) !== JSON.stringify(seen.who)) window.dispatchEvent(new Event(DOCS_WHO_EVENT));
    return true;
  } catch {
    return false;
  }
}

/** When this phone first used the documents (null = it has not yet). */
export function docsSince(): number | null {
  try {
    const at = Date.parse(window.localStorage.getItem(SINCE_KEY) ?? "");
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

export function noteDocsStart(now: number): void {
  if (docsSince() !== null) return;
  try {
    window.localStorage.setItem(SINCE_KEY, new Date(now).toISOString());
  } catch {
    // noted at the next look
  }
}

/** The two weeks for the phones that were not updated are over. */
export function oldWayOver(now: number = Date.now()): boolean {
  const since = docsSince();
  return since !== null && now - since > OLD_WAY_MS;
}

/** The team's phones that are on the new way, by their id there. */
export function teamWho(): Record<string, DocsWho> {
  return loadDocsSeen().who[TEAM_SPACE] ?? {};
}

/** 👥 The phones of the old Firebase link that did not come to the new way yet (each says its old id when it does). */
export function teamWaiting(): TeamMember[] {
  const s = browserLinkStorage();
  const me = loadLinkConfig(s);
  if (!me || !teamLinkOn(s)) return [];
  const here = new Set(Object.values(teamWho()).map((w) => w.fb));
  return loadTeam(s).filter((m) => m.id !== me.memberId && !here.has(m.id));
}

/** The old way is still needed inside the team: a phone of it was not updated, and the two weeks are not over. */
export const teamNeedsOldWay = (now: number = Date.now()): boolean => !oldWayOver(now) && teamWaiting().length > 0;

const cameTo = (space: string, id: string): boolean => {
  const seen = loadDocsSeen();
  // his link was made anew: that phone has not come yet
  return seen.marks[space] === spaceMark(space) && Boolean(seen.who[space]?.[id]);
};

/** This rep's phone reads and writes the documents. */
export const repOnDocs = (repId: string): boolean => cameTo(repSpace(repId), "phone");
/** (On a rep's phone) the operator's phones do. */
export const ownerOnDocs = (repId: string): boolean => cameTo(repSpace(repId), "team");
