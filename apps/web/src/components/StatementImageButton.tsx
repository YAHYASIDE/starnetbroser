"use client";

import { useState } from "react";
import { exportStatementImage } from "@/lib/imageExport";
import type { StatementData } from "@/lib/statementDocument";
import { missingRepPhoneAlert, targetLabel, type MessageTarget } from "@/lib/repMessageTarget";

/** «🖼️ صورة الكشف» - the statement as an invoice-style picture, straight to the share sheet
 * (WhatsApp...). Built only when tapped. */
export function StatementImageButton({ build, phone, target }: { build: () => StatementData; /** 💬 his saved number → his WhatsApp chat */ phone?: string; /** 🤝 A rep's customer: the picture goes to the REP'S chat, never the customer's number. */ target?: MessageTarget }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function share() {
    if (target?.kind === "repNoPhone") {
      window.alert(missingRepPhoneAlert(target));
      return;
    }
    setBusy(true);
    setError(null);
    const result = await exportStatementImage(build(), target?.kind === "rep" ? target.number : phone);
    setBusy(false);
    if (!result.ok) setError(result.message);
  }

  return (
    <>
      <button type="button" className="party-action party-action-pdf party-action-image" onClick={share} disabled={busy}>
        {busy ? "⏳ جارِ التجهيز…" : target && target.kind !== "customer" ? `🖼️ صورة الكشف ${targetLabel(target, "")}` : "🖼️ صورة الكشف"}
      </button>
      {error && <span className="account-card-alert ledger-form-error">{error}</span>}
    </>
  );
}
