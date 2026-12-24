"use client";

/** 🗃️ What both versions of the reps' link keep on the operator's phone: each rep's token, and the log of what arrived from him. */

import type { RepSyncLogEntry } from "./repSync";

export const REP_SYNC_EVENT = "starnet:rep-sync";
export const REP_TOKENS_KEY = "starnet.repSyncTokens";
const LOG_KEY = "starnet_rep_sync_log_v1";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Each rep's token (phone-only setting, shared with the team's other phones like the reps' codes). */
export function loadRepSyncTokens(): Record<string, string> {
  return readJson<Record<string, string>>(REP_TOKENS_KEY, {});
}

export function saveRepSyncTokens(tokens: Record<string, string>): boolean {
  try {
    window.localStorage.setItem(REP_TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(REP_SYNC_EVENT));
  return true;
}

export function loadRepSyncLog(): RepSyncLogEntry[] {
  const parsed = readJson<{ entries?: RepSyncLogEntry[] }>(LOG_KEY, {});
  return Array.isArray(parsed.entries) ? parsed.entries : [];
}

export function saveRepSyncLog(entries: RepSyncLogEntry[]): void {
  try {
    window.localStorage.setItem(LOG_KEY, JSON.stringify({ entries }));
  } catch {
    // only the log is lost
  }
  window.dispatchEvent(new Event(REP_SYNC_EVENT));
}
