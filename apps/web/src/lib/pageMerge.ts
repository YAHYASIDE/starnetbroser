/**
 * 🤝 One store saved by both pages of the app since they last agreed on it (the app in front and the background page of the team link share
 * one IndexedDB, each with its own copy in memory - lib/bigStorage.ts). The page that writes second used to put its whole older copy over the
 * other's: a device he had just added in front was gone, a rep's device the server says was taken was not on the phone any more (the Dec 24
 * 2026 review, tried on simulated phones). Now the two are put together record by record: what either side added stays, what one side removed
 * unchanged goes, the same field changed on both is the one of the app in front (`mineWins`). Pure.
 */
import { combineJson } from "./deviceSync";

/** `base` = what both had before (null = nothing was stored; undefined = not known: then nothing is taken as removed). null = no such store. */
export function mergeStored(base: string | null | undefined, mine: string | null, theirs: string | null, mineWins: boolean): string | null {
  if (mine === theirs) return mine;
  if (base !== undefined) {
    if (theirs === base) return mine;
    if (mine === base) return theirs;
  }
  // one side removed the whole store, the other changed it
  if (mine === null || theirs === null) return base === undefined ? (mine ?? theirs) : mineWins ? mine : theirs;
  try {
    const was = typeof base === "string" ? (JSON.parse(base) as unknown) : undefined;
    return JSON.stringify(combineJson(was, JSON.parse(mine), JSON.parse(theirs), mineWins));
  } catch {
    // plain text: one of the two
    return mineWins ? mine : theirs;
  }
}
