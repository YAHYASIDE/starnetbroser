import { StarlinkAccountSummary } from "@starnet/shared";
import { isDesktopApp } from "./desktop";
import { noteChanges, storedBefore } from "./changeLogStore";
import { stampList } from "./authorMark";
import { currentAuthor } from "./authorName";
import { mergeList, removedLinks } from "./storeMerge";
import { recordClientMoves } from "./clientMoves";

const STORAGE_KEY = "starnet_demo_accounts_v1";

/**
 * The public preview has no backend yet. This store makes account edits
 * useful on the current device without pretending they are cloud-synced.
 * Once the production API is deployed, HomeView switches to apiClient and
 * this demo-only storage is no longer used.
 */
export function loadDemoAccounts(fallback: StarlinkAccountSummary[]): StarlinkAccountSummary[] {
  if (typeof window === "undefined") return fallback;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    // 🖥️ A new Windows app starts empty (his data comes from the phone), never with the samples.
    if (!raw) return isDesktopApp() ? [] : fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    return parsed as StarlinkAccountSummary[];
  } catch {
    return fallback;
  }
}

/** The ids stay until the stored text changes: the background rounds ask for them every few minutes, and the devices' text
 * is the biggest store (a parse of megabytes each time - his Dec 13 2026 «جلسات الفريق (سريعة) 1790ms»). */
let idsCache: { raw: string | null; ids: string[] } | null = null;

/** When each device's Starlink page was last read with its session (ms; the sync proves the session worked then) - cached like the ids:
 * the sessions round asks every few minutes and the devices' text is the biggest store. */
let scanCache: { raw: string | null; at: Record<string, number> } | null = null;
export function loadAccountScanTimes(fallback: StarlinkAccountSummary[]): Record<string, number> {
  if (typeof window === "undefined") return {};
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (scanCache && scanCache.raw === raw) return scanCache.at;
  const at: Record<string, number> = {};
  for (const a of loadDemoAccounts(fallback)) {
    const t = a.lastSuccessfulScanAt ? Date.parse(a.lastSuccessfulScanAt) : NaN;
    if (Number.isFinite(t)) at[a.id] = t;
  }
  scanCache = { raw, at };
  return at;
}

/** The ids of the devices not in the trash - what the rounds of the team link look at. */
export function loadLiveAccountIds(fallback: StarlinkAccountSummary[]): string[] {
  if (typeof window === "undefined") return fallback.filter((a) => !a.deletedAt).map((a) => a.id);
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (idsCache && idsCache.raw === raw) return idsCache.ids.slice();
  const ids = loadDemoAccounts(fallback).filter((a) => !a.deletedAt).map((a) => a.id);
  idsCache = { raw, ids };
  return ids.slice();
}

export function saveDemoAccounts(accounts: StarlinkAccountSummary[]): void {
  if (typeof window === "undefined") return;
  const before = storedBefore(STORAGE_KEY);
  // ✍️ a new device carries who added it (lib/authorMark.ts)
  accounts = stampList(before, accounts, currentAuthor());
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
  noteChanges("devices", before, accounts);
  // 🔀 a device moved to another customer: its earlier operations stay the old one's (clientMoves.ts)
  recordClientMoves(before, accounts);
}


/** Fired when a save takes a customer off a device without the operator doing it (🔔 + diagnosis). */
export const LINK_REMOVED_EVENT = "starnet:link-removed";

/**
 * 🔗 Saves what a screen changed in the devices - `base` is the list it started from, `next` the
 * list it wants - onto the latest stored list (lib/storeMerge.ts), so an older in-memory copy never
 * writes over a newer change (a customer link). Returns the stored result, for the screen's state.
 * `unlink` = the operator himself took the customer off (the edit dialog, a deleted customer).
 */
export function commitDemoAccounts(
  base: StarlinkAccountSummary[],
  next: StarlinkAccountSummary[],
  source: string,
  options: { unlink?: boolean } = {},
): StarlinkAccountSummary[] {
  if (typeof window === "undefined") return next;
  let fresh: StarlinkAccountSummary[] | null = null;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    if (Array.isArray(parsed)) fresh = parsed as StarlinkAccountSummary[];
  } catch {
    fresh = null;
  }
  const merged = stampList(fresh ?? undefined, fresh ? mergeList(fresh, base, next) : next, currentAuthor());
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  if (fresh) noteChanges("devices", fresh, merged);
  if (fresh) recordClientMoves(fresh, merged);
  if (fresh && !options.unlink) {
    const lost = removedLinks(fresh, merged);
    if (lost.length) window.dispatchEvent(new CustomEvent(LINK_REMOVED_EVENT, { detail: { source, devices: lost } }));
  }
  return merged;
}
