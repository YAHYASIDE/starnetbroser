"use client";

/**
 * 🗃️ What both versions of the reps' link keep on the operator's phone: each rep's token, the log of what arrived from him, and how his phone is
 * doing as the server last said (which version it speaks).
 */

import type { RepSyncLogEntry } from "./repSync";

export const REP_SYNC_EVENT = "starnet:rep-sync";
export const REP_TOKENS_KEY = "starnet.repSyncTokens";
const LOG_KEY = "starnet_rep_sync_log_v1";
const REPS_KEY = "starnet.repLinkReps";
/** He decided something a rep waits for (a renewal request, a permission): a round now (components/RepSyncRunner.tsx). */
export const REP_TEAM_NOW_EVENT = "starnet:rep-team-now";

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

export interface ServerRepInfo {
  repId: string;
  created: string;
  revoked: boolean;
  /** 2 = his phone speaks the second version. */
  v: number;
  seen: string | null;
  phone: string | null;
  got: number;
  top: number;
  /** When the last record was given to him. */
  topAt?: string | null;
  state: string | null;
  stateAt: string | null;
  waiting: number;
}
export interface ServerReps {
  at: string;
  reps: ServerRepInfo[];
}

let repsRead: { raw: string | null; value: ServerReps | null } | null = null;

/** The reps as the server last described them (asked every 15 minutes, and when a sheet opens). */
export function loadServerReps(): ServerReps | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(REPS_KEY);
  } catch {
    return null;
  }
  if (repsRead?.raw === raw) return repsRead.value;
  const got = readJson<Partial<ServerReps>>(REPS_KEY, {});
  repsRead = { raw, value: got?.at && Array.isArray(got.reps) ? { at: got.at, reps: got.reps } : null };
  return repsRead.value;
}

export function saveServerReps(value: ServerReps): void {
  try {
    window.localStorage.setItem(REPS_KEY, JSON.stringify(value));
  } catch {
    // the last known stays
  }
  window.dispatchEvent(new Event(REP_SYNC_EVENT));
}

/** This rep's phone speaks the second version (as last seen): the bot's copies and the first version's box leave him alone. */
export function repOnLink(repId: string): boolean {
  return loadServerReps()?.reps.some((r) => r.repId === repId && r.v >= 2 && !r.revoked) ?? false;
}
