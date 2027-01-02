"use client";

import { useState } from "react";
import { exportStatementImage } from "@/lib/imageExport";
import type { StatementData } from "@/lib/statementDocument";
import type { MessageTarget } from "@/lib/repMessageTarget";
import { askRecipient, sendOptions, type Recipient } from "@/lib/sendChoice";

/** «🖼️ صورة الكشف» - the statement as an invoice-style picture, straight to the share sheet
 * (WhatsApp...). Built only when tapped. */
export function StatementImageButton({ build, phone, target, onChosen }: { build: () => StatementData; /** 💬 his saved number → his WhatsApp chat */ phone?: string; /** 📤 A rep's customer (his Dec 19 2026 change): asks «إلى المندوب / إلى الزبون نفسه» first; nothing is built or sent before he picks. */ target?: MessageTarget; /** After a side was picked and the picture shared. */ onChosen?: (to: Recipient) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(number: string | undefined, to?: Recipient) {
    setBusy(true);
    setError(null);
    const result = await exportStatementImage(build(), number);
    setBusy(false);
    if (!result.ok) setError(result.message);
    else if (to) onChosen?.(to);
  }

  function share() {
    if (target && target.kind !== "customer") {
      askRecipient({ title: "📤 إلى من تُرسل الصورة؟", options: sendOptions(target, (to, number) => ({ act: () => run(number, to) }), phone) });
      return;
    }
    void run(phone);
  }

  return (
    <>
      <button type="button" className="party-action party-action-pdf party-action-image" onClick={share} disabled={busy}>
        {busy ? "⏳ جارِ التجهيز…" : "🖼️ صورة الكشف"}
      </button>
      {error && <span className="account-card-alert ledger-form-error">{error}</span>}
    </>
  );
}
