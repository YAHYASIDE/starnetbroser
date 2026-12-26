"use client";

import { useState } from "react";
import { shareRepDevices, shareRepPairing } from "@/lib/repChangesSend";

/** 🔗 «ربط هاتفي» (rep's phone): sends this phone's own key to the operator through the reps bot -
 * from then on his copies open on this phone only (repDeviceTransfer.ts). */
export function RepPairButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="rep-pair">
      <button
        type="button"
        className="dialog-secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const result = await shareRepPairing();
          setBusy(false);
          setMessage(result.ok ? "📤 أرسله في محادثة بوت المندوبين - يصلك «🔗 رُبط هاتفك» ثم نسختك." : result.message);
        }}
      >
        {busy ? "⏳ …" : "🔗 ربط هاتفي بالمسؤول"}
      </button>
      <p className="settings-hint">نسخة أجهزتك لا تُفتح إلا على الهاتف المربوط، حتى لو أخذ أحد الملف والرمز.</p>
      <button
        type="button"
        className="dialog-secondary"
        data-tour="rep-devices-send"
        disabled={busy}
        onClick={async () => {
          if (!window.confirm("هل فتحت كل جهاز وتأكدت أنه مسجّل الدخول في Starlink؟ الجهاز بلا جلسة لا يُثبَّت عند المسؤول.")) return;
          setBusy(true);
          const result = await shareRepDevices();
          setBusy(false);
          setMessage(result.ok ? "📤 أرسله في محادثة بوت المندوبين - فيه أجهزتك وجلساتها فقط، بلا زبائن ولا مبالغ." : result.message);
        }}
      >
        🔑 أرسل أجهزتي وجلساتها
      </button>
      <p className="settings-hint">افتح كل جهاز وتأكد أنه مسجّل الدخول ثم أرسل: يصل المسؤول أجهزتك وجلساتها فقط (بلا زبائن ولا مبالغ).</p>
      {message && <p className="settings-hint rep-mode-message">{message}</p>}
    </div>
  );
}
