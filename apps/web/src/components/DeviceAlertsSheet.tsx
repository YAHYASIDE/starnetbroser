"use client";

import { useEffect, useState } from "react";
import { PartySheet } from "./AccountsSection";
import { teamMemberName } from "./TeamFlagSheet";
import { addDeviceAlert, alertsFor, DEVICE_ALERTS_EVENT, loadDeviceAlerts, MAX_ALERT_TEXT, removeDeviceAlert, saveDeviceAlerts, type DeviceAlert } from "@/lib/deviceAlerts";
import { isRepWorkspace } from "@/lib/repMode";

/** A device's persistent alerts, live (every card line and the sheet read the same store). */
export function useDeviceAlerts(deviceId: string): DeviceAlert[] {
  const [list, setList] = useState<DeviceAlert[]>([]);
  useEffect(() => {
    const reload = () => setList(alertsFor(loadDeviceAlerts(), deviceId));
    reload();
    window.addEventListener(DEVICE_ALERTS_EVENT, reload);
    return () => window.removeEventListener(DEVICE_ALERTS_EVENT, reload);
  }, [deviceId]);
  return list;
}

/**
 * 🚨 «تنبيهات ثابتة على الجهاز» (his Dec 14 2026): a sentence that stays on the device until an admin deletes it. Any admin of the
 * team writes and deletes (it reaches every admin phone by the link); a rep sees the alerts of his device here, read-only.
 */
export function DeviceAlertsSheet({ device, onClose }: { device: { id: string; name: string }; onClose: () => void }) {
  const list = useDeviceAlerts(device.id);
  const repApp = isRepWorkspace();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function add() {
    const r = addDeviceAlert(loadDeviceAlerts(), device.id, { text, by: teamMemberName() });
    if (!r.ok) return setError(r.reason === "empty" ? "اكتب التنبيه أولًا" : r.reason === "full" ? "للجهاز أقصى عدد من التنبيهات - احذف قديمًا أولًا" : "موجود");
    saveDeviceAlerts(r.store);
    setText("");
    setError(null);
  }

  function remove(alert: DeviceAlert) {
    if (!window.confirm(`حذف التنبيه «${alert.text}»؟`)) return;
    saveDeviceAlerts(removeDeviceAlert(loadDeviceAlerts(), device.id, alert.id));
  }

  return (
    <PartySheet title={`🚨 تنبيهات ثابتة - ${device.name}`} onClose={onClose}>
      <p className="settings-hint">
        {repApp
          ? "تنبيهات من المسؤول على هذا الجهاز - للقراءة فقط."
          : "يبقى التنبيه على الجهاز حتى يحذفه أي مسؤول، ويصل لكل المسؤولين وللمندوب صاحب الجهاز (قراءة فقط)."}
      </p>
      {list.length === 0 ? (
        <p className="settings-hint">لا تنبيهات ثابتة على هذا الجهاز.</p>
      ) : (
        <ul className="portal-log" data-tour="device-alerts-list">
          {list.map((a) => (
            <li key={a.id}>
              <span dir="auto">{a.text}</span> <small className="settings-hint">- {a.by}</small>
              {!repApp && (
                <button type="button" className="text-action" onClick={() => remove(a)}>
                  🗑️ حذف
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!repApp && (
        <>
          <textarea
            className="search-input team-flag-note"
            rows={2}
            maxLength={MAX_ALERT_TEXT}
            dir="auto"
            placeholder="مثلًا: هذا الجهاز لا يمكن تغيير خدمته"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
          />
          {error && <p className="settings-hint telegram-stopped">{error}</p>}
          <div className="settings-actions">
            <button type="button" className="dialog-primary" onClick={add} disabled={!text.trim()}>
              ➕ أضف تنبيهًا ثابتًا
            </button>
            <button type="button" className="text-action" onClick={onClose}>
              إغلاق
            </button>
          </div>
        </>
      )}
    </PartySheet>
  );
}
