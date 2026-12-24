/**
 * 📤 «نسخة المندوب تلقائيًا» (his Oct 17 2026 choice - it replaces «أرسلها بيدي»): when a rep's
 * devices change (a device given to him, its customer changed, one taken back), his copy goes out by
 * itself through the reps bot 10 minutes after the LAST change - one file once he's done editing,
 * not one per tap. Only to a rep linked to the bot and whose phone is linked (never the share sheet);
 * only after a first copy was sent by hand (that's what the gaps are measured against). Runs while
 * the app is open (RepCopyAutoRunner); a change made just before closing goes out at the next open.
 */

import type { StarlinkAccountSummary } from "@starnet/shared";
import { copyGaps, copySnapshot, loadRepCopySentDevices, repCopyAccounts } from "./repCopy";
import { alertsFingerprint, loadDeviceAlerts, type DeviceAlertsStore } from "./deviceAlerts";
import type { CurrencyStore } from "./currencyStore";
import { ageWords } from "./repDownlink";

export const AUTO_COPY_QUIET_MS = 10 * 60_000;
/** 💱 A rate / a pin changed (his Nov 21 2026 «السعر المثبّت يصل للمندوبين فورًا، لا بعد 10 دقائق»): the copy goes after
 * this short pause instead (a few edits in a row still make one copy). */
export const RATES_QUIET_MS = 30_000;
/** After a failed send, wait before trying again (bot offline, phone unlinked…). */
export const AUTO_COPY_RETRY_MS = 30 * 60_000;

export interface AutoCopyState {
  /** What his devices look like now (they changed when this changes). */
  key: string;
  /** When they last changed. */
  since: number;
  failedAt?: number;
}

/**
 * One rep, now: `key` null = his copy is current. Returns the state to keep and whether to send.
 */
export function decideAutoCopy(prev: AutoCopyState | undefined, key: string | null, now: number, quietMs = AUTO_COPY_QUIET_MS): { state?: AutoCopyState; send: boolean } {
  if (key === null) return { send: false };
  if (!prev || prev.key !== key) return { state: { key, since: now }, send: false };
  if (prev.failedAt && now - prev.failedAt < AUTO_COPY_RETRY_MS) return { state: prev, send: false };
  return { state: prev, send: now - prev.since >= quietMs };
}

/**
 * 💱 The rates as a copy carries them (his Nov 18 2026 ask «الأسعار عندما أحدّثها تطلع لكل المندوبين»): each enabled
 * currency's rate to 4 significant digits - a real change, never a read that moves the 5th digit.
 */
export function ratesFingerprint(store: CurrencyStore): string {
  return Object.values(store)
    .filter((c) => c && c.enabled !== false && Number.isFinite(c.rateFromUsd))
    .map((c) => `${c.code}:${Number(c.rateFromUsd.toPrecision(4))}${c.pinnedAt ? "📌" : ""}`)
    .sort()
    .join(",");
}

/**
 * What a rep's copy carries besides his devices, as one fingerprint: the rates, plus - only when one of HIS devices has a
 * persistent alert (lib/deviceAlerts.ts) - the alerts' ids. An alert written or deleted on his device sends his copy again
 * (his Dec 14 2026: «التنبيه يظهر ... لكل المندوبين الذين عندهم الجهاز»); a rep with no alert has exactly the old fingerprint,
 * so nothing is re-sent to him because of this feature.
 */
export function copyExtrasFingerprint(store: CurrencyStore, accounts: StarlinkAccountSummary[], repId: string, alerts: DeviceAlertsStore = loadDeviceAlerts()): string {
  const rates = ratesFingerprint(store);
  const mine = alertsFingerprint(alerts, repCopyAccounts(accounts, repId).map((a) => a.id));
  return mine ? `${rates}|🚨${mine}` : rates;
}

/**
 * His devices' state (and the rates) when his last copy is out of date, else null. `rates` / `sentRates`: the rates now
 * and when his last copy went out - a rate he changed sends the copy too (his Nov 18 2026 ask); none recorded yet =
 * not a change (the first copy after the update records them).
 */
export function autoCopyKey(
  accounts: StarlinkAccountSummary[],
  repId: string,
  sent: Record<string, Record<string, string>> = loadRepCopySentDevices(),
  rates?: string,
  sentRates?: string,
): string | null {
  const ratesMoved = rates !== undefined && sentRates !== undefined && sent[repId] !== undefined && rates !== sentRates;
  if (!copyGaps(sent[repId], accounts, repId) && !ratesMoved) return null;
  const now = copySnapshot(accounts, repId);
  const devices = JSON.stringify(Object.keys(now).sort().map((id) => [id, now[id]]));
  return ratesMoved ? `${devices}|${rates}` : devices;
}

// ---- the rates his last copy carried (phone-only) ----

const SENT_RATES_KEY = "starnet.repCopySentRates";

export function loadSentRates(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(SENT_RATES_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function markSentRates(repId: string, fingerprint: string): void {
  try {
    window.localStorage.setItem(SENT_RATES_KEY, JSON.stringify({ ...loadSentRates(), [repId]: fingerprint }));
  } catch {
    // the next copy records them
  }
}

const KEY = "starnet.repCopyAuto";

export function loadAutoCopyStates(): Record<string, AutoCopyState> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, AutoCopyState>) : {};
  } catch {
    return {};
  }
}

export function saveAutoCopyStates(states: Record<string, AutoCopyState>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(states));
  } catch {
    // the next tick starts the wait again
  }
}

// ---- 📤 «أرسل العملات لكل المندوبين الآن» (his Nov 27 2026) ----

/** One line per enabled currency: «EUR = 0.92 📌» - what the main phone's copy carries now (read before sending). */
export function ratesLines(store: CurrencyStore): string[] {
  return Object.values(store)
    .filter((c) => c && c.enabled !== false && Number.isFinite(c.rateFromUsd))
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((c) => `${c.code} = ${Number(c.rateFromUsd.toPrecision(6))}${c.pinnedAt ? " 📌" : ""}`);
}

export interface RepSendRow {
  repId: string;
  name: string;
  /** "sent" went by the bot; "skipped" has no bot link or no linked phone (nothing leaves); "failed" the send failed. */
  status: "sent" | "skipped" | "failed";
  note: string;
}

/** 🔄 A rep on the sync gets the rates through it whatever happened to the bot copy (`synced` = whose inbox just went). */
export function withSyncedRates(rows: RepSendRow[], synced: string[]): RepSendRow[] {
  const got = new Set(synced);
  return rows.map((r) => (got.has(r.repId) ? { ...r, status: "sent" as const, note: `الأسعار وصلت بالمزامنة · النسخة: ${r.note}` } : r));
}

/** A phone that called this recently takes a new rate within the minute. */
const AWAKE_MS = 5 * 60_000;

/**
 * 🔗 The reps whose phones are on the link: the round that just ran gave them the rates (or says why not). `tokens`: the links this phone holds ·
 * `seen`: when each phone last called.
 */
export function linkedRates(reps: { id: string; name: string }[], round: { error?: string; skipped?: string }, tokens: string[], seen: Record<string, string | null>, now: Date = new Date()): RepSendRow[] {
  return reps.map((r) => {
    const row = (status: RepSendRow["status"], note: string): RepSendRow => ({ repId: r.id, name: r.name, status, note });
    if (round.error) return row("failed", round.error);
    if (round.skipped === "no-cloudflare") return row("failed", "مزامنة Cloudflare غير مفعّلة على هذا الهاتف");
    // his link is on another phone of the team: that one gives him the rates once they reach it
    if (!tokens.includes(r.id)) return row("sent", "تصله من هاتفك الآخر بعد مزامنة الفريق");
    const at = seen[r.id];
    if (at && now.getTime() - Date.parse(at) < AWAKE_MS) return row("sent", "الأسعار عند الخادم - تصل هاتفه خلال دقيقة");
    return row("sent", `الأسعار عند الخادم - يأخذها هاتفه حين يتصل${at ? ` (آخر اتصال ${ageWords(at, now)})` : ""}`);
  });
}

/** The result as words: «✓ 3 أُرسل · ⏭️ 1 غير مربوط · ✗ 0 فشل». */
export function repSendSummary(rows: RepSendRow[]): string {
  const n = (s: RepSendRow["status"]) => rows.filter((r) => r.status === s).length;
  return `✓ ${n("sent")} أُرسل · ⏭️ ${n("skipped")} غير مربوط · ✗ ${n("failed")} فشل`;
}

