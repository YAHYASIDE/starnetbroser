"use client";

/**
 * 📱 What the REP's phone remembers of its link to the operator (second version - repLinkUp.ts, repLinkDown.ts): how far it read, what the
 * server confirmed, which devices are signed in here. Phone-only (`starnet.` keys): never in a backup, never shared.
 */

import { sha256Hex } from "./cfSync";
import type { SentMap, UpNote } from "./repLinkUp";
import { linkMark } from "./repLinkCrypto";
import { loadRepCopy } from "./repCopy";
import { ensureRepPhoneKey, loadRepMode } from "./repDeviceTransfer";

const STATE_KEY = "starnet.repLink";
const TICK_KEY = "starnet.repLinkTick";
/** The state changed (the rep's line shows it again). `detail: "tick"` = only the time of the last round. */
export const REP_LINK_EVENT = "starnet:rep-link";
/** Something of his should go now (a new device, a renewal request, «أرسل الآن») - not at the next round. */
export const REP_LINK_NOW_EVENT = "starnet:rep-link-now";

export interface RepLinkState {
  /** 🔑 Which link (a mark of the token and his code, never either) all this belongs to: another one starts over. */
  mark: string;
  /** The operator's records are applied here up to this number … */
  cur: number;
  /** … and the sessions among them up to this one (only the app reaches the browsers - the background page leaves them). */
  curSes: number;
  /** What the server confirmed from here, by record name. */
  sent: SentMap;
  /** The operator's records applied here: name → version. */
  have: Record<string, string>;
  /** Signed in to Starlink here or not, as last read. */
  signed: Record<string, 0 | 1>;
  /** When each device's session last went out. */
  sesAt: Record<string, string>;
  /** What the operator answered about a device of his: taken, or refused and why. */
  notes: Record<string, UpNote>;
  /** 👥 Devices that got their customer back from the operator's snapshot: device → customer. Once each - what he takes off after stays off. */
  back?: Record<string, string>;
  /** 🗂️ The copy of what lives only on this phone (repOwnCopy.ts). `read`: what was kept was laid here first - nothing is written over it before.
   * `h` = the version kept now, `at` = since when. */
  own?: { read?: true; h?: string; at?: string };
  /** The operator's list of his devices arrived once: this phone uses the second version only. */
  listed?: true;
  /** His recordings the operator refused (store|path → version). */
  rejected?: Record<string, string>;
  /** Left to the app by the background page: browsers of devices that left, and sign-ins that move to another record of the same device. */
  gone?: string[];
  moves?: { from: string; to: string }[];
  /** Devices whose sign-in is to be read at the next round, not at the half hour (one just moved into its browser). */
  next?: string[];
  /** What he had written on a device of his own when the operator's version of it took its place: told to the operator with the device's
   * record, until one of his phones read it (`f` = the fields, `d` = what names the device as he wrote it). */
  fixes?: Record<string, { f: string[]; d: Record<string, unknown> }>;
  /** The full read of the sessions goes in slices: the devices still to read (it goes on after the app was closed). */
  walk?: string[];
  sessAt?: string;
  mineAt?: string;
  listAt?: string;
  listMembers?: string;
  reportAt?: string;
  report?: string;
  /** Records of the operator that this phone's code did not open. */
  unread?: number;
  /** The operator's phone could not open what this one sent. */
  badKey?: true;
  stopped?: "revoked" | "other_phone";
  stoppedAt?: string;
  /** The day's limit was reached: nothing more goes out until then. */
  pausedUntil?: string;
  /** A mark of what the operator's records were laid down as (REP_BASE_KEY): at the start of the app it must still be what is on the phone. */
  base?: string;
}

/** Written every round (small) - apart from the state, which is written only when something in it moved. */
export interface RepLinkTick {
  lastTryAt?: string;
  lastOkAt?: string;
  error?: string;
  errorAt?: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export const freshRepLink = (mark: string, before?: RepLinkState): RepLinkState => ({
  mark,
  cur: 0,
  curSes: 0,
  sent: {},
  have: {},
  sesAt: {},
  notes: {},
  // about this phone's own browsers, whatever the link
  signed: before?.signed ?? {},
  ...(before?.gone ? { gone: before.gone } : {}),
  ...(before?.moves ? { moves: before.moves } : {}),
  // what he wrote is still untold
  ...(before?.fixes ? { fixes: before.fixes } : {}),
});

export function loadRepLink(): RepLinkState {
  return { ...freshRepLink(""), ...readJson<Partial<RepLinkState>>(STATE_KEY, {}) };
}

export function saveRepLink(state: RepLinkState): boolean {
  try {
    const text = JSON.stringify(state);
    if (window.localStorage.getItem(STATE_KEY) === text) return true;
    window.localStorage.setItem(STATE_KEY, text);
    window.dispatchEvent(new Event(REP_LINK_EVENT));
    return true;
  } catch {
    return false;
  }
}

export const loadRepLinkTick = (): RepLinkTick => readJson<RepLinkTick>(TICK_KEY, {});

export function saveRepLinkTick(tick: RepLinkTick): void {
  try {
    window.localStorage.setItem(TICK_KEY, JSON.stringify(tick));
    window.dispatchEvent(new CustomEvent(REP_LINK_EVENT, { detail: "tick" }));
  } catch {
    // only the «last contact» line is lost
  }
}

/** Leaving the rep mode (or a new link): nothing of it stays. */
export function clearRepLink(): void {
  try {
    for (const key of [STATE_KEY, TICK_KEY, "starnet.repLinkKeys"]) window.localStorage.removeItem(key);
  } catch {
    // nothing stored
  }
}

/** A copy file was opened (the reserve way): what the link gave before is read again and laid over it. */
export function rereadRepLink(): void {
  const state = loadRepLink();
  if (state.mark) saveRepLink({ ...state, cur: 0, curSes: 0, have: {} });
}

/** This phone was linked (again) with the operator's code: a stop from before is over, and both sides are compared at the next round. */
export function linkAgain(): void {
  const state = loadRepLink();
  if (state.mark) {
    // (another phone may have been his meanwhile: what it wrote is read before this one writes)
    const { stopped: _why, stoppedAt: _when, mineAt: _mine, own: _own, ...rest } = state;
    void [_why, _when, _mine, _own];
    saveRepLink(rest);
  }
  saveRepLinkTick({});
}

export interface PhoneLink {
  repId: string;
  url: string;
  token: string;
  code: string;
}

/** His link: the address and token the operator gave this phone, and his code. */
export function phoneLink(): PhoneLink | null {
  const mode = loadRepMode();
  const copy = loadRepCopy();
  return mode && copy?.repSync ? { repId: copy.repId, url: copy.repSync.url, token: copy.repSync.token, code: mode.code } : null;
}

/** This phone uses the second version of the link (the operator's list arrived over it, for the link it has now). */
export function repLinkOn(): boolean {
  if (typeof window === "undefined") return false;
  const link = phoneLink();
  if (!link) return false;
  const state = loadRepLink();
  return state.listed === true && state.mark === linkMark(link.token, link.code);
}

let phoneId: { key: string; id: string } | null = null;

/**
 * 📱 This phone's name on the server: a hash of its own key (the key itself never leaves in the open). A rep's link works on ONE phone; every
 * request with his token names it. Null when the phone can't remember a key (then it would be a new phone at every round).
 */
export async function repPhoneId(): Promise<string | null> {
  const key = ensureRepPhoneKey();
  if (phoneId?.key === key) return phoneId.id;
  if (ensureRepPhoneKey() !== key) return null;
  phoneId = { key, id: (await sha256Hex(`starnet-rep-phone:${key}`)).slice(0, 32) };
  return phoneId.id;
}
