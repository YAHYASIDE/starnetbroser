/**
 * 🚨 «تنبيه ثابت على الجهاز» (his Dec 14 2026, the 🚩 tab of the device browser): a sentence written once - e.g. «هذا الجهاز
 * لا يمكن تغيير خدمته» - that STAYS on the device until an admin deletes it (unlike «🚩 تنبيه للمسؤول», which is one message
 * that is reviewed and closed). His choices: **any admin of the team may delete it** (a rep never), and **every alert on a
 * rep's device reaches that rep, read-only** (in his copy, lib/repWorkspace.ts), on the card and in the device browser.
 *
 * Business data (`starnet_device_alerts_v1`, in the backup): { accountId: [{id, text, by, at}] } - the shape the team link
 * already merges record by record (a delete on one phone is a delete on the others). Never on the device record, never in
 * a customer message. Pure helpers + a small store.
 */

export interface DeviceAlert {
  /** Random, from the phone that wrote it - the same alert read twice is one alert (`browser-<syncId>` from the browser). */
  id: string;
  text: string;
  /** The member's name in the team link, else «أنا». */
  by: string;
  /** ISO */
  at: string;
}

/** accountId -> its alerts, oldest first. */
export type DeviceAlertsStore = Record<string, DeviceAlert[]>;

export const DEVICE_ALERTS_KEY = "starnet_device_alerts_v1";
export const DEVICE_ALERTS_EVENT = "starnet:device-alerts";
export const MAX_ALERT_TEXT = 200;
export const MAX_ALERTS_PER_DEVICE = 10;

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A stored value → a clean store (anything malformed is dropped, never thrown). */
export function parseDeviceAlerts(raw: unknown): DeviceAlertsStore {
  if (!isRec(raw)) return {};
  const out: DeviceAlertsStore = {};
  for (const [id, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    const clean = list.filter((a): a is DeviceAlert => isRec(a) && typeof a.id === "string" && typeof a.text === "string" && a.text.trim() !== "" && typeof a.at === "string");
    if (clean.length > 0) out[id] = clean.map((a) => ({ id: a.id, text: a.text, by: typeof a.by === "string" && a.by ? a.by : "مسؤول", at: a.at }));
  }
  return out;
}

export function loadDeviceAlerts(): DeviceAlertsStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DEVICE_ALERTS_KEY);
    return raw ? parseDeviceAlerts(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function saveDeviceAlerts(store: DeviceAlertsStore): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DEVICE_ALERTS_KEY, JSON.stringify(store));
  window.dispatchEvent(new Event(DEVICE_ALERTS_EVENT));
}

/** The device's alerts, oldest first (the order they were written). */
export function alertsFor(store: DeviceAlertsStore, accountId: string): DeviceAlert[] {
  return store[accountId] ?? [];
}

export function alertCount(store: DeviceAlertsStore, accountId: string): number {
  return alertsFor(store, accountId).length;
}

export type AddAlertResult = { ok: true; store: DeviceAlertsStore; alert: DeviceAlert } | { ok: false; reason: "empty" | "full" | "same-id" };

/** Adds an alert to a device. `id` repeated (the same browser message drained twice) is refused, never doubled. */
export function addDeviceAlert(store: DeviceAlertsStore, accountId: string, input: { text: string; by?: string; id?: string; now?: Date }): AddAlertResult {
  const text = input.text.trim().slice(0, MAX_ALERT_TEXT);
  if (!text) return { ok: false, reason: "empty" };
  const list = store[accountId] ?? [];
  const id = input.id ?? `a-${(input.now ?? new Date()).getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  if (list.some((a) => a.id === id)) return { ok: false, reason: "same-id" };
  if (list.length >= MAX_ALERTS_PER_DEVICE) return { ok: false, reason: "full" };
  const alert: DeviceAlert = { id, text, by: input.by?.trim() || "أنا", at: (input.now ?? new Date()).toISOString() };
  return { ok: true, store: { ...store, [accountId]: [...list, alert] }, alert };
}

/** Deletes one alert (a device left with none is removed from the store). */
export function removeDeviceAlert(store: DeviceAlertsStore, accountId: string, alertId: string): DeviceAlertsStore {
  const list = store[accountId];
  if (!list || !list.some((a) => a.id === alertId)) return store;
  const rest = list.filter((a) => a.id !== alertId);
  const next = { ...store };
  if (rest.length === 0) delete next[accountId];
  else next[accountId] = rest;
  return next;
}

/** What the device browser gets at opening (JSON): the alerts' ids, texts and authors - nothing else. */
export function alertsForBrowser(store: DeviceAlertsStore, accountId: string): string {
  return JSON.stringify(alertsFor(store, accountId).map((a) => ({ id: a.id, text: a.text, by: a.by })));
}

/**
 * A short fingerprint of the alerts on a rep's devices, so an alert written or deleted sends his copy again (like a rate
 * does, lib/repCopyAuto.ts). Empty when none of his devices has any - then nothing is added to the copy's key, so a phone
 * that never had an alert is not sent a copy because of this feature.
 */
export function alertsFingerprint(store: DeviceAlertsStore, accountIds: string[]): string {
  return accountIds
    .filter((id) => alertCount(store, id) > 0)
    .sort()
    .map((id) => `${id}:${alertsFor(store, id).map((a) => a.id).join("+")}`)
    .join(",");
}

// ---- what the device browser stages (the 🚩 tab's «🚨 تنبيه ثابت») ----

/** A staged read that is an alert written or deleted in the device's browser - never a Starlink read. */
export function isBrowserDeviceAlert(sync: { fields?: unknown }): boolean {
  const f = sync.fields as { deviceAlert?: unknown; deviceAlertRemove?: unknown } | undefined;
  return Boolean(f?.deviceAlert || f?.deviceAlertRemove);
}

/**
 * The browser's staged alerts applied to the store: `fields.deviceAlert = {text}` adds one (id `browser-<syncId>`, so a read
 * drained twice is one alert), `fields.deviceAlertRemove = {id}` deletes one. Returns the store after them, the reads that
 * are done (all of them - a refused one, e.g. a full device, is told in the browser and not kept) and how many were added.
 */
export function applyBrowserAlerts(
  store: DeviceAlertsStore,
  syncs: { syncId: string; accountId: string; fields?: unknown }[],
  by: string,
  now: Date = new Date(),
): { store: DeviceAlertsStore; done: string[]; added: number; removed: number } {
  let next = store;
  const done: string[] = [];
  let added = 0;
  let removed = 0;
  for (const sync of syncs.filter(isBrowserDeviceAlert)) {
    const f = sync.fields as { deviceAlert?: { text?: unknown }; deviceAlertRemove?: { id?: unknown } };
    if (f.deviceAlert && typeof f.deviceAlert.text === "string") {
      const r = addDeviceAlert(next, sync.accountId, { text: f.deviceAlert.text, by, id: `browser-${sync.syncId}`, now });
      if (r.ok) {
        next = r.store;
        added += 1;
      }
    } else if (f.deviceAlertRemove && typeof f.deviceAlertRemove.id === "string") {
      const after = removeDeviceAlert(next, sync.accountId, f.deviceAlertRemove.id);
      if (after !== next) removed += 1;
      next = after;
    }
    done.push(sync.syncId);
  }
  return { store: next, done, added, removed };
}
