"use client";

import { useState } from "react";
import { RepPairPaste } from "@/components/RepPairPaste";
import { formatRepDeviceCode, saveRepMode } from "@/lib/repDeviceTransfer";

/** Settings: this phone becomes a rep's (📱 وضع المندوب) - he pastes the message the operator sent him (his Dec 24 2026 «بدون البوت»); the typed
 * code is the way of before, for a phone that cannot be linked. */
export function RepModeEntrySection() {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function enter() {
    const formatted = formatRepDeviceCode(code);
    if (!formatted) return setError("الرمز غير صحيح - 12 حرفاً ورقماً كما أعطاك المسؤول");
    if (!window.confirm("تحويل هذا الهاتف إلى وضع المندوب؟ تصله أجهزتك عبر البوت، لا وحدها.")) return;
    saveRepMode({ code: formatted, ...(name.trim() ? { name: name.trim() } : {}) });
  }

  return (
    <section className="section">
      <h2 className="section-title">📱 وضع المندوب</h2>
      <p className="settings-hint">لهاتف المندوب فقط. انسخ رسالة الربط التي أرسلها لك المسؤول على واتساب (كلها)، ثم اضغط الزر - تصلك أجهزتك وحدها:</p>
      <RepPairPaste />
      <details className="rep-mode-entry">
        <summary>عندك رمز من 12 حرفًا بدل الرسالة؟</summary>
        <p className="settings-hint">الطريقة القديمة: تصلك أجهزتك وتُرسلها ملفات عبر بوت المندوبين.</p>
        <input className="search-input" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" aria-label="رمز المندوب" />
        <input className="search-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك (اختياري)" aria-label="اسمك" />
        {error && <p className="settings-hint telegram-stopped">{error}</p>}
        <div className="settings-actions">
          <button type="button" className="dialog-secondary" onClick={enter}>
            تفعيل وضع المندوب بالرمز
          </button>
        </div>
      </details>
    </section>
  );
}
