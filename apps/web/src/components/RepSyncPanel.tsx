"use client";

import { useEffect, useState } from "react";
import { LinkLines, LinkVerdict } from "@/components/LinkLines";
import { RepPairPaste } from "@/components/RepPairPaste";
import { loadLinkBackgroundWanted, saveLinkBackgroundWanted } from "@/lib/linkBackground";
import { applyLinkBackground } from "@/lib/linkBackgroundNative";
import { requestDataReload } from "@/lib/dataReload";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { phoneLinkView, runRepLinkRound, type PhoneLinkView } from "@/lib/repLinkPhone";
import { phonePanel, phoneRoundText } from "@/lib/repLinkSheet";
import { REP_LINK_EVENT } from "@/lib/repLinkState";
import { REP_MODE_EVENT } from "@/lib/repDeviceTransfer";
import { REP_WORKSPACE_EVENT } from "@/lib/repCopyApply";
import { runRepTick } from "@/lib/repSyncRun";

/**
 * 🔗 The rep's own line about his link with the operator (lib/repLinkPhone.ts): matched or not, what waits, what was not accepted and why - and
 * the place to paste the operator's code. Nothing about money goes through it.
 */
export function RepSyncPanel() {
  const [view, setView] = useState<PhoneLinkView | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [bgOn, setBgOn] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => {
    let timer = 0;
    const read = () => {
      timer = 0;
      setView(phoneLinkView());
      setBgOn(loadLinkBackgroundWanted());
    };
    // several saves in one round: read once, a moment later
    const soon = () => {
      if (!timer) timer = window.setTimeout(read, 400);
    };
    setNative(isRunningInAndroidApp());
    read();
    const every = window.setInterval(read, 30_000);
    for (const e of [REP_LINK_EVENT, REP_MODE_EVENT, REP_WORKSPACE_EVENT]) window.addEventListener(e, soon);
    return () => {
      window.clearInterval(every);
      window.clearTimeout(timer);
      for (const e of [REP_LINK_EVENT, REP_MODE_EVENT, REP_WORKSPACE_EVENT]) window.removeEventListener(e, soon);
    };
  }, []);
  if (!view) return null;
  const panel = phonePanel(view, new Date());

  async function now() {
    setBusy(true);
    setResult(null);
    const round = await runRepLinkRound({ force: true, back: true });
    // the operator's phones do not speak the new way yet: the first version, as before
    const old = !round.v2 && !round.error && !round.skipped ? await runRepTick({}).catch(() => null) : null;
    setBusy(false);
    setView(phoneLinkView());
    setResult(phoneRoundText(round));
    if (round.changed || old?.changed) requestDataReload();
  }

  return (
    <div className="rep-link-panel" data-tour="rep-sync">
      <LinkVerdict line={panel.verdict} />
      <LinkLines lines={panel.lines} />
      {panel.pair ? (
        <RepPairPaste />
      ) : (
        <button type="button" className="dialog-secondary" disabled={busy} onClick={() => void now()}>
          {busy ? "⏳ يقارن ويرسل…" : "🔄 زامن الآن"}
        </button>
      )}
      {result && <p className="settings-hint">{result}</p>}
      {view.linked && !view.stopped && native && (
        <>
          <label className="toggle-switch-row" data-tour="rep-sync-background">
            <span>🔔 المزامنة تعمل والتطبيق مغلق</span>
            <span className={`toggle-switch${bgOn ? " toggle-switch-on" : ""}`}>
              <input
                type="checkbox"
                checked={bgOn}
                onChange={(e) => {
                  saveLinkBackgroundWanted(e.target.checked);
                  setBgOn(e.target.checked);
                  void applyLinkBackground();
                }}
              />
              <span className="toggle-switch-thumb" />
            </span>
          </label>
          <p className="settings-hint">أجهزتك وزبائنك وطلبات التجديد تصل المسؤول، وتحديثاته تصلك، وأنت لا تفتح التطبيق. جلسات Starlink فقط تنتقل حين تفتحه.</p>
        </>
      )}
      {!panel.pair && (
        <details className="rep-link-again">
          <summary>📋 عندك رسالة ربط جديدة؟</summary>
          <RepPairPaste />
        </details>
      )}
    </div>
  );
}
