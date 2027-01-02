"use client";

import { useState } from "react";
import { PrintableDocument } from "@/lib/pdfDocument";
import { exportPrintablePdf } from "@/lib/pdfExport";
import { isTelegramConnected, sendTelegramPdf } from "@/lib/telegram";
import type { MessageTarget } from "@/lib/repMessageTarget";
import { askRecipient, sendOptions, type Recipient } from "@/lib/sendChoice";

/** "📄 PDF" - builds the document only when tapped (never on every render). With Telegram
 * connected, it first asks: share/save as before, or send it to the Telegram chat. */
export function PdfButton({ build, className = "party-action", label = "🖨️ PDF", guard, target, onChosen }: { build: () => PrintableDocument; className?: string; label?: string; /** 🤝 false = stop before anything is built (a rep's customer whose rep has no WhatsApp number). */ guard?: () => boolean; /** 📤 A rep's customer (his Dec 19 2026 change): asks «إلى المندوب / إلى الزبون نفسه» first; nothing is built before he picks. */ target?: MessageTarget; /** After a side was picked (the PDF then opens the share list - a PDF can't be addressed to a number). */ onChosen?: (to: Recipient) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);

  /** The PDF goes through the phone's share list, so the choice only tells him whom to pick there. */
  function askWho(go: () => void) {
    if (!target || target.kind === "customer") return go();
    const options = sendOptions(target, (to) => ({
      act: () => {
        go();
        onChosen?.(to);
      },
      hint: to === "rep" ? `اختر المندوب ${target.repName} من قائمة المشاركة` : "اختر الزبون من قائمة المشاركة",
    }));
    askRecipient({ options, title: "📤 إلى من يُرسل الـPDF؟" });
  }

  async function share() {
    if (guard && !guard()) return;
    setChoosing(false);
    setBusy(true);
    setError(null);
    setDone(null);
    const result = await exportPrintablePdf(build());
    setBusy(false);
    if (!result.ok) setError(result.message);
  }

  async function toTelegram() {
    setChoosing(false);
    setBusy(true);
    setError(null);
    setDone(null);
    const result = await sendTelegramPdf(build());
    setBusy(false);
    if (result.ok) setDone("✓ أُرسل إلى تيليغرام");
    else setError(result.message);
  }

  return (
    <>
      <button type="button" className={className} onClick={() => askWho(() => (isTelegramConnected() ? setChoosing(true) : void share()))} disabled={busy}>
        {busy ? "⏳ جارِ التجهيز…" : label}
      </button>
      {error && <span className="account-card-alert ledger-form-error">{error}</span>}
      {done && <span className="pdf-sent-note">{done}</span>}
      {choosing && (
        <div className="party-sheet-backdrop" role="presentation" onClick={() => setChoosing(false)}>
          <div className="party-sheet pdf-choice-sheet" role="dialog" aria-modal="true" aria-label="ملف PDF" onClick={(e) => e.stopPropagation()}>
            <div className="party-sheet-head">
              <strong>ملف PDF</strong>
              <button type="button" className="dialog-close" onClick={() => setChoosing(false)} aria-label="إغلاق">
                ×
              </button>
            </div>
            <button type="button" className="dialog-primary" onClick={() => void toTelegram()}>
              ✈️ إرسال إلى تيليغرام
            </button>
            <button type="button" className="dialog-secondary" onClick={() => void share()}>
              📤 مشاركة / حفظ
            </button>
          </div>
        </div>
      )}
    </>
  );
}
