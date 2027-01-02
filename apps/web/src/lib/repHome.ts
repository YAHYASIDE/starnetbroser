/**
 * 🏠 «أجهزتي»: the rep's home page (the operator's Dec 24 2026 «عدّل كل هذه الأشياء»): three questions he has every day - what ends soon, who
 * owes, which devices are signed out - and his devices with the nearest end first. Pure: dates and amounts come from outside, nothing is stored.
 */

import type { Balances } from "./repDownlink";

export type RepTile = "soon" | "debt" | "login";

/** Ends within this many days (the same as the operator's «تنتهي قريبًا»). */
export const SOON_DAYS = 3;
/** Ended at most this many days ago: still waiting for a renewal. Older ones are left out of the tile and go down the list. */
export const JUST_ENDED_DAYS = 7;

export const REP_TILES: Record<RepTile, { label: string; title: string; hint: string; empty: string }> = {
  soon: { label: "تنتهي قريبًا", title: "تنتهي قريبًا", hint: "انتهت هذا الأسبوع أو تنتهي خلال 3 أيام", empty: "لا جهاز ينتهي قريبًا 👍" },
  debt: { label: "عليها دين", title: "عليها دين", hint: "الدين كما هو عند المسؤول", empty: "لا دين على أجهزتك 👍" },
  login: { label: "تحتاج دخولًا", title: "تحتاج دخولًا", hint: "افتح الحساب وسجّل الدخول مرة واحدة", empty: "كل أجهزتك مسجّلة الدخول 👍" },
};

export interface RepHomeFacts {
  /** Days to its end (null = no date read yet; 0 = it stopped today). */
  daysLeft: (id: string) => number | null;
  /** 🧾 What is still owed on it, each currency apart. */
  owed: (id: string) => Balances | undefined;
  /** Signed out of Starlink on this phone. */
  signedOut: ReadonlySet<string>;
  /** Broken or cancelled: nothing to renew. */
  resting: (id: string) => boolean;
}

export function inRepTile(id: string, tile: RepTile, facts: RepHomeFacts): boolean {
  if (tile === "login") return facts.signedOut.has(id);
  if (tile === "debt") return Object.values(facts.owed(id) ?? {}).some((v) => v > 0.004);
  const days = facts.daysLeft(id);
  return !facts.resting(id) && days !== null && days >= -JUST_ENDED_DAYS && days <= SOON_DAYS;
}

export function repTileCounts(ids: string[], facts: RepHomeFacts): Record<RepTile, number> {
  const count = (tile: RepTile) => ids.filter((id) => inRepTile(id, tile, facts)).length;
  return { soon: count("soon"), debt: count("debt"), login: count("login") };
}

/** 📅 «الأقرب انتهاءً»: just ended and next to end first; then no date yet; then ended long ago (the latest first); broken and cancelled last. */
export function byNearestEnd<T extends { id: string }>(list: T[], facts: RepHomeFacts): T[] {
  const place = (id: string): [number, number] => {
    const days = facts.daysLeft(id);
    if (facts.resting(id)) return [3, days ?? 0];
    if (days === null) return [1, 0];
    return days >= -JUST_ENDED_DAYS ? [0, days] : [2, -days];
  };
  return list
    .map((item, n) => ({ item, n, at: place(item.id) }))
    .sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1] || a.n - b.n)
    .map((x) => x.item);
}
