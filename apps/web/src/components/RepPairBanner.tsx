"use client";

import { useEffect, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { RepPairPaste } from "@/components/RepPairPaste";
import { phoneIsEmpty } from "@/lib/repPair";

/** 📱 On the first page of a phone that has nothing yet: a rep who got the operator's message links this phone here - he does not look for it in the
 * settings (his Dec 24 2026 «بدون البوت»). Gone once the phone has devices, or belongs to the team. */
export function RepPairBanner() {
  const [empty, setEmpty] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => setEmpty(phoneIsEmpty()), []);
  if (!empty) return null;
  return (
    <>
      <button type="button" className="rep-send-banner" data-tour="rep-pair-start" onClick={() => setOpen(true)}>
        <span aria-hidden="true">📱</span>
        <span>
          <strong>هاتف مندوب؟ الصق كود الربط</strong>
        </span>
      </button>
      {open && (
        <PartySheet title="🔗 ربط هاتف المندوب" onClose={() => setOpen(false)}>
          <p className="settings-hint">انسخ رسالة الربط التي أرسلها لك المسؤول على واتساب (كلها)، ثم اضغط الزر - تصلك أجهزتك وحدها.</p>
          <RepPairPaste />
        </PartySheet>
      )}
    </>
  );
}
