"use client";

import { useState } from "react";
import { readClipboardText } from "@/lib/clipboard";
import { readPairCode, takeRepPair } from "@/lib/repPair";

/**
 * 📋 «الصق كود الربط» on the rep's phone (his Dec 24 2026 «بدون البوت»): the message the operator sent him on WhatsApp, copied - one tap reads it and
 * links this phone (lib/repPair.ts). The box is for a phone that does not let the app read what was copied.
 */
export function RepPairPaste({ onLinked }: { onLinked?: (name: string) => void }) {
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function take(value: string) {
    setBusy(true);
    setMessage(null);
    const got = await takeRepPair(value).catch(() => ({ ok: false as const, message: "تعذّر الربط - أعد المحاولة" }));
    setBusy(false);
    if (!got.ok) return setMessage({ ok: false, text: got.message });
    setText("");
    setTyping(false);
    setMessage({ ok: true, text: `رُبط هاتفك باسم ${got.repName} - تصل أجهزتك الآن وحدها` });
    onLinked?.(got.repName);
  }

  async function paste() {
    const copied = await readClipboardText().catch(() => "");
    if (readPairCode(copied) !== "none") return take(copied);
    setTyping(true);
    setMessage({ ok: false, text: copied ? "ما نسخته ليس رسالة الربط - انسخ رسالة المسؤول كلها، ثم اضغط الزر أو الصقها في المربع" : "انسخ رسالة المسؤول كلها، ثم اضغط الزر أو الصقها في المربع" });
  }

  return (
    <div className="rep-pair-paste" data-tour="rep-pair-paste">
      <button type="button" className="dialog-primary" disabled={busy} onClick={() => void paste()}>
        {busy ? "⏳ يربط هاتفك…" : "📋 الصق كود الربط"}
      </button>
      {typing && (
        <>
          <textarea className="search-input paste-session-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="الصق رسالة المسؤول هنا" aria-label="رسالة الربط" />
          <button type="button" className="dialog-secondary" disabled={busy || !text.trim()} onClick={() => void take(text)}>
            🔗 اربط
          </button>
        </>
      )}
      {message && <p className={`link-verdict link-verdict-${message.ok ? "ok" : "warn"}`}>{message.ok ? "✓" : "⚠️"} {message.text}</p>}
    </div>
  );
}
