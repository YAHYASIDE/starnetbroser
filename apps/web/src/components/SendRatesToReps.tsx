"use client";

import { useMemo, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { loadCfConfig } from "@/lib/cfSync";
import { loadCurrencyStore } from "@/lib/currencyStore";
import { browserLinkStorage } from "@/lib/deviceLink";
import { ratesLines, repSendSummary, withSyncedRates, type RepSendRow } from "@/lib/repCopyAuto";
import { sendRatesToAllReps } from "@/lib/repCopySend";
import { pushInboxes } from "@/lib/repDownlinkRun";
import { loadRepSyncTokens } from "@/lib/repSyncRun";
import type { Representative } from "@/lib/repStore";
import type { StarlinkAccountSummary } from "@starnet/shared";

/**
 * 💱📤 «أرسل العملات لكل المندوبين الآن» (his Nov 27 2026): shows the rates this phone (the main one) holds, then sends every
 * linked rep his copy with those rates through the reps bot, and says who got it and who is not linked. Reps on the sync get the
 * rates at once through it, with nothing to open (his Dec 23 2026 report: الحافظ saw no أوقية / سيفا after sending).
 */
export function SendRatesToReps({ reps, accounts }: { reps: Representative[]; accounts: StarlinkAccountSummary[] }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [rows, setRows] = useState<RepSendRow[] | null>(null);
  const lines = useMemo(() => (open ? ratesLines(loadCurrencyStore()) : []), [open]);

  async function send() {
    setBusy(true);
    setRows(null);
    setProgress("🔄 يرسل الأسعار بالمزامنة…");
    const cfg = loadCfConfig(browserLinkStorage());
    const synced = cfg?.url && cfg.secret && cfg.enabled ? await pushInboxes(cfg, loadRepSyncTokens(), new Date(), true, true).catch(() => []) : [];
    const result = await sendRatesToAllReps(reps, accounts, setProgress);
    setRows(withSyncedRates(result, synced));
    setProgress("");
    setBusy(false);
  }

  return (
    <>
      <button type="button" className="dialog-secondary" data-tour="send-rates" onClick={() => setOpen(true)}>
        💱 أرسل العملات لكل المندوبين الآن
      </button>
      {open && (
        <PartySheet title="💱 العملات للمندوبين" onClose={() => !busy && setOpen(false)}>
          <p className="settings-hint">
            تُرسل لكل مندوب نسخته من هذا الهاتف (الرئيسي) مع هذه الأسعار الآن، عبر بوت المندوبين. تأكد أنها صحيحة قبل الإرسال:
          </p>
          <ul className="settings-hint" dir="rtl">
            {lines.map((l) => (
              <li key={l}>
                <bdi dir="ltr">{l}</bdi>
              </li>
            ))}
            {lines.length === 0 && <li>لا توجد عملات.</li>}
          </ul>
          <p className="settings-hint">المندوبون: {reps.length}. من على المزامنة تصله الأسعار وحدها خلال دقيقة، ومن ليس عليها يحتاج بوته وهاتفه مربوطين.</p>
          <button type="button" className="dialog-primary" disabled={busy || reps.length === 0} onClick={() => void send()}>
            {busy ? progress || "⏳ يرسل…" : "📤 أرسل الآن"}
          </button>
          {rows && (
            <>
              <p className="settings-hint">{repSendSummary(rows)}</p>
              <ul className="settings-hint" dir="rtl">
                {rows.map((r) => (
                  <li key={r.repId}>
                    {r.status === "sent" ? "✓" : r.status === "skipped" ? "⏭️" : "✗"} {r.name}: {r.note}
                  </li>
                ))}
              </ul>
            </>
          )}
        </PartySheet>
      )}
    </>
  );
}
