import { describe, expect, it } from "vitest";
import { applyBrowserAlerts, isBrowserDeviceAlert, addDeviceAlert, alertCount, alertsFingerprint, alertsForBrowser, alertsFor, MAX_ALERTS_PER_DEVICE, MAX_ALERT_TEXT, parseDeviceAlerts, removeDeviceAlert, type DeviceAlertsStore } from "./deviceAlerts";

const NOW = new Date("2026-12-14T10:00:00Z");

function added(store: DeviceAlertsStore, id: string, text: string, alertId?: string, by = "demo-admin") {
  const r = addDeviceAlert(store, id, { text, by, now: NOW, ...(alertId ? { id: alertId } : {}) });
  if (!r.ok) throw new Error(r.reason);
  return r.store;
}

describe("🚨 persistent device alerts (his Dec 14 2026)", () => {
  it("an alert stays on the device (not one message): added, counted, listed in the order written", () => {
    let s: DeviceAlertsStore = {};
    s = added(s, "d1", "هذا الجهاز لا يمكن تغيير خدمته", "a1");
    s = added(s, "d1", "الزبون يدفع نقدًا فقط", "a2");
    expect(alertCount(s, "d1")).toBe(2);
    expect(alertCount(s, "d2")).toBe(0);
    expect(alertsFor(s, "d1").map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(alertsFor(s, "d1")[0]).toMatchObject({ by: "demo-admin", at: NOW.toISOString() });
  });

  it("refuses an empty text, a repeated id (the same browser message drained twice) and too many alerts", () => {
    expect(addDeviceAlert({}, "d1", { text: "   " })).toEqual({ ok: false, reason: "empty" });
    const s = added({}, "d1", "نص", "browser-1");
    expect(addDeviceAlert(s, "d1", { text: "نص", id: "browser-1" })).toEqual({ ok: false, reason: "same-id" });
    let full: DeviceAlertsStore = {};
    for (let i = 0; i < MAX_ALERTS_PER_DEVICE; i++) full = added(full, "d1", `تنبيه ${i}`, `x${i}`);
    expect(addDeviceAlert(full, "d1", { text: "واحد زيادة" })).toEqual({ ok: false, reason: "full" });
  });

  it("a long text is cut, and a missing author is «أنا»", () => {
    const r = addDeviceAlert({}, "d1", { text: "ن".repeat(MAX_ALERT_TEXT + 50), now: NOW });
    expect(r.ok && r.alert.text.length).toBe(MAX_ALERT_TEXT);
    expect(r.ok && r.alert.by).toBe("أنا");
  });

  it("deleting one alert keeps the others; the last one removes the device's entry", () => {
    let s = added(added({}, "d1", "أ", "a1"), "d1", "ب", "a2");
    s = removeDeviceAlert(s, "d1", "a1");
    expect(alertsFor(s, "d1").map((a) => a.id)).toEqual(["a2"]);
    s = removeDeviceAlert(s, "d1", "a2");
    expect(s).toEqual({});
    expect(removeDeviceAlert(s, "d1", "nope")).toBe(s);
  });

  it("is the shape the team link merges record by record (a device → a list of records with ids)", () => {
    const s = added({}, "d1", "أ", "a1");
    expect(Object.values(s).every((l) => Array.isArray(l) && l.every((a) => typeof a.id === "string"))).toBe(true);
  });

  it("the browser gets ids, texts and authors only", () => {
    const s = added({}, "d1", "أ", "a1");
    expect(JSON.parse(alertsForBrowser(s, "d1"))).toEqual([{ id: "a1", text: "أ", by: "demo-admin" }]);
    expect(JSON.parse(alertsForBrowser(s, "d2"))).toEqual([]);
  });

  it("garbage in storage never throws", () => {
    expect(parseDeviceAlerts(null)).toEqual({});
    expect(parseDeviceAlerts([1, 2])).toEqual({});
    expect(parseDeviceAlerts({ d1: [{ id: "a", text: "  ", at: "x" }, { id: "b", text: "ok", at: "2026-12-14" }], d2: "x" })).toEqual({ d1: [{ id: "b", text: "ok", by: "مسؤول", at: "2026-12-14" }] });
  });

  it("the copy fingerprint is empty without alerts and moves when an alert is added or deleted", () => {
    expect(alertsFingerprint({}, ["d1", "d2"])).toBe("");
    const s = added({}, "d1", "أ", "a1");
    const fp = alertsFingerprint(s, ["d2", "d1"]);
    expect(fp).toBe("d1:a1");
    expect(alertsFingerprint(added(s, "d1", "ب", "a2"), ["d1"])).not.toBe(fp);
    expect(alertsFingerprint(s, ["d2"])).toBe(""); // another rep's device
  });
});

describe("🚨 what the device browser stages", () => {
  const add = (syncId: string, text: string) => ({ syncId, accountId: "d1", fields: { deviceAlert: { text } } });

  it("recognises an alert read, never a Starlink read", () => {
    expect(isBrowserDeviceAlert(add("s1", "x"))).toBe(true);
    expect(isBrowserDeviceAlert({ fields: { deviceAlertRemove: { id: "a" } } })).toBe(true);
    expect(isBrowserDeviceAlert({ fields: { balanceDue: 5 } })).toBe(false);
  });

  it("adds from the browser once (a drain twice is one alert) and deletes by id", () => {
    const first = applyBrowserAlerts({}, [add("s1", "هذا الجهاز لا يمكن تغيير خدمته")], "demo-admin", NOW);
    expect(first.added).toBe(1);
    expect(alertsFor(first.store, "d1")[0]).toMatchObject({ id: "browser-s1", by: "demo-admin" });
    const again = applyBrowserAlerts(first.store, [add("s1", "هذا الجهاز لا يمكن تغيير خدمته")], "demo-admin", NOW);
    expect(again.added).toBe(0);
    expect(again.done).toEqual(["s1"]);
    expect(alertCount(again.store, "d1")).toBe(1);
    const gone = applyBrowserAlerts(again.store, [{ syncId: "s2", accountId: "d1", fields: { deviceAlertRemove: { id: "browser-s1" } } }], "demo-admin", NOW);
    expect(gone.removed).toBe(1);
    expect(gone.store).toEqual({});
  });
});
