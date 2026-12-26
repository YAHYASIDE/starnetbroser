"use client";

import { useMemo, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { cfOn, loadCfConfig } from "@/lib/cfSync";
import { loadCurrencyStore } from "@/lib/currencyStore";
import { browserLinkStorage } from "@/lib/deviceLink";
import { linkedRates, ratesLines, repSendSummary, withSyncedRates, type RepSendRow } from "@/lib/repCopyAuto";
import { sendRatesToAllReps } from "@/lib/repCopySend";
import { pushInboxes } from "@/lib/repDownlinkRun";
import { askServerReps, runRepTeamRound } from "@/lib/repLinkTeam";
import { loadRepSyncTokens, loadServerReps, repOnLink } from "@/lib/repSyncStore";
import type { Representative } from "@/lib/repStore";
import type { StarlinkAccountSummary } from "@starnet/shared";

/**
 * 💱📤 «أرسل العملات لكل المندوبين الآن» (his Nov 27 2026): shows the rates this phone (the main one) holds, then gives them to every rep and says
 * who got them. A rep whose phone is on the link gets them through it at once (a change of a rate reaches him by itself anyway); the others still
 * get a copy through the reps bot.
 */
export function SendRatesToReps({ reps, accounts }: { reps: Representative[]; accounts: StarlinkAccountSummary[] }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [rows, setRows] = useState<RepSendRow[] | null>(null);
  const lines = useMemo(() => (open ? ratesLines(loadCurrencyStore()) : []), [open]);
  const onLink = open ? reps.filter((r) => repOnLink(r.id)).length : 0;

  async function send() {
    setBusy(true);
    setRows(null);
    setProgress("🔄 يرسل الأسعار بالمزامنة…");
    const linked = reps.filter((r) => repOnLink(r.id));
    const others = reps.filter((r) => !repOnLink(r.id));
    let first: RepSendRow[] = [];
    if (linked.length > 0) {
      const round = await runRepTeamRound({ soon: true });
      await askServerReps();
      const seen = Object.fromEntries((loadServerReps()?.reps ?? []).map((r) => [r.repId, r.seen]));
      first = linkedRates(linked, round, Object.keys(loadRepSyncTokens()), seen);
    }
    // a rep whose app is not updated yet: the first version of the link, then his copy through the bot
    const cfg = loadCfConfig(browserLinkStorage());
    const synced = others.length > 0 && cfg && cfOn(browserLinkStorage()) ? await pushInboxes(cfg, loadRepSyncTokens(), new Date(), true, true).catch(() => []) : [];
    const rest = await sendRatesToAllReps(others, accounts, setProgress);
    setRows([...first, ...withSyncedRates(rest, synced)]);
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
          <p className="settings-hint">تصل كل مندوب هذه الأسعار من هذا الهاتف (الرئيسي). تأكد أنها صحيحة قبل الإرسال:</p>
          <ul className="settings-hint" dir="rtl">
            {lines.map((l) => (
              <li key={l}>
                <bdi dir="ltr">{l}</bdi>
              </li>
            ))}
            {lines.length === 0 && <li>لا توجد عملات.</li>}
          </ul>
          <p className="settings-hint">
            المندوبون: {reps.length}. هواتفهم المربوطة: {onLink} - كل تغيير في سعر يصلها وحده.{onLink < reps.length ? " والباقون تُرسل لهم نسخة عبر البوت، حتى تربط هواتفهم." : ""}
          </p>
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
