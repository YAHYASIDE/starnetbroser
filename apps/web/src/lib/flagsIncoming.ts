"use client";

/**
 * 🚩 What the reps warned of - whichever way it came (Cloudflare: docsRound.ts, or the older Firebase channels: RepFlagRunner): kept, and
 * told on this phone once, even when another phone of the team read it first.
 */

import { notifyPhone } from "./appEvents";
import { addIncomingFlags, flagsToAnnounce, loadAnnouncedFlags, loadOwnerFlags, ownerFlagMessage, saveAnnouncedFlags, saveOwnerFlags, withAnnounced, type RepFlag } from "./repFlags";
import { loadRepresentativeStore } from "./repStore";
import { sendTelegramText } from "./telegram";

/** `sentAt`: when each reached the server. `fresh` = something new was in it; `kept` false = no room on the phone (taken again later). */
export function takeRepFlags(flags: RepFlag[], sentAt: Record<string, number>, now: number = Date.now()): { fresh: boolean; kept: boolean } {
  if (flags.length === 0) return { fresh: false, kept: true };
  const before = loadOwnerFlags();
  const announce = flagsToAnnounce(flags, sentAt, loadAnnouncedFlags(), before, now);
  const { store, added } = addIncomingFlags(before, flags, now);
  if (added.length > 0 && !saveOwnerFlags(store)) return { fresh: false, kept: false };
  if (announce.length > 0) saveAnnouncedFlags(withAnnounced(loadAnnouncedFlags(), announce.map((f) => f.id)));
  const reps = loadRepresentativeStore();
  const firstHere = new Set(added.map((f) => f.id));
  for (const f of announce) {
    const text = ownerFlagMessage(f, reps[f.repId]?.name ?? "");
    if (firstHere.has(f.id)) void sendTelegramText(text); // his own bot, once (the phone that stored it first)
    void notifyPhone(text);
  }
  return { fresh: added.length > 0 || announce.length > 0, kept: true };
}
