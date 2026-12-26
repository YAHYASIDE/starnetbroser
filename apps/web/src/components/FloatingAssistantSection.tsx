"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { assistantStart, assistantStatus, assistantStop, isRunningInAndroidApp, openOverlaySettings } from "@/lib/localBrowser";

/** 🎙️ The round assistant button over other apps: on/off here. It needs «الظهور فوق التطبيقات». */
export function FloatingAssistantSection() {
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [canOverlay, setCanOverlay] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void assistantStatus().then((status) => {
      if (!alive) return;
      setCanOverlay(status.canOverlay);
      setRunning(status.running);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!isRunningInAndroidApp()) return <p className="settings-hint">الزر العائم متاح داخل تطبيق الهاتف فقط.</p>;

  async function toggle(on: boolean) {
    setMessage(null);
    if (!on) {
      await assistantStop();
      setRunning(false);
      return;
    }
    const started = await assistantStart();
    setRunning(started);
    if (!started) {
      setMessage("اسمح لـSTAR NET بـ«الظهور فوق التطبيقات» ثم أعد المحاولة.");
      setCanOverlay(false);
    }
  }

  return (
    <div className="morning-digest-settings">
      <label className="toggle-switch-row">
        <span>🎙️ الزر العائم فوق كل التطبيقات</span>
        <span className={`toggle-switch${running ? " toggle-switch-on" : ""}`}>
          <input type="checkbox" checked={running} disabled={!loaded} onChange={(e) => void toggle(e.target.checked)} />
          <span className="toggle-switch-thumb" />
        </span>
      </label>
      {loaded && !canOverlay && (
        <button type="button" className="dialog-primary" onClick={() => void openOverlaySettings()}>
          اسمح بـ«الظهور فوق التطبيقات»
        </button>
      )}
      {message && <p className="settings-hint">{message}</p>}
      <button type="button" className="text-action" onClick={() => router.push("/?action=recipes")}>
        📝 وصفاتي
      </button>
      <p className="settings-hint">اسحب الزر إلى أي مكان. اضغط عليه لفتح STAR NET، أو قل الأمر. الوصفات تعمل فقط في التطبيقات التي تعلّمها.</p>
    </div>
  );
}
