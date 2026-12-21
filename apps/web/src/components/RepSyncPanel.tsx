"use client";

import { useEffect, useState } from "react";
import { partRuns } from "@/lib/backgroundParts";
import { loadLinkBackgroundWanted, saveLinkBackgroundWanted } from "@/lib/linkBackground";
import { applyLinkBackground } from "@/lib/linkBackgroundNative";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { lowNetOn } from "@/lib/lowNet";
import { loadRepCopy } from "@/lib/repCopy";
import { loadRepMode } from "@/lib/repDeviceTransfer";
import { loadRepSyncState, REP_SYNC_EVENT, runRepSend, sendResultText, stateForLink, type RepSyncState } from "@/lib/repSyncRun";

/** 🔄 The rep's line: the automatic sync of his devices + sessions to the operator (nothing about money goes through it). */
export function RepSyncPanel() {
  const [state, setState] = useState<RepSyncState | null>(null);
  const [linked, setLinked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [bgOn, setBgOn] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => {
    setBgOn(loadLinkBackgroundWanted());
    setNative(isRunningInAndroidApp());
  }, []);
  useEffect(() => {
    const read = () => {
      const link = loadRepCopy()?.repSync;
      const code = loadRepMode()?.code;
      // a new copy (new token or code) is not «cancelled» any more, even before its first round saved that
      setState(link && code ? stateForLink(loadRepSyncState(), link.token, code) : loadRepSyncState());
      setLinked(Boolean(link));
      setBgOn(loadLinkBackgroundWanted());
    };
    read();
    window.addEventListener(REP_SYNC_EVENT, read);
    return () => window.removeEventListener(REP_SYNC_EVENT, read);
  }, []);
  if (!state) return null;
  const when = (iso?: string) => (iso ? iso.slice(0, 16).replace("T", " ") : "");
  return (
    <div className="rep-pair" data-tour="rep-sync">
      <p className="settings-hint">
        {!linked
          ? "🔄 المزامنة التلقائية مع المسؤول: لم تُفعَّل بعد - تصلك مع نسخة منه."
          : state.revoked
            ? "🚫 أُلغي ربط المزامنة من المسؤول - أرسل أجهزتك بالطريقة اليدوية."
            : state.lastOkAt
              ? `🔄 المزامنة التلقائية: آخر إرسال ${when(state.lastOkAt)}${state.lastError ? ` · ⚠️ ${state.lastError}` : ""}`
              : state.lastError
                ? `🔄 المزامنة التلقائية: ⚠️ ${state.lastError}`
                : "🔄 المزامنة التلقائية: في الانتظار - تُرسل أجهزتك وجلساتها وحدها."}
      </p>
      {linked && !state.revoked && (
        <button
          type="button"
          className="dialog-secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const got = await runRepSend(true).catch(() => ({ sent: 0, error: "لا اتصال" }));
            setBusy(false);
            setResult(sendResultText(got));
          }}
        >
          {busy ? "⏳ …" : "🔄 أرسل الآن"}
        </button>
      )}
      {linked && !state.revoked && lowNetOn() && <p className="settings-hint">📶 وضع «إنترنت ضعيف» يعمل - المزامنة التلقائية تنتظر حتى تطفئه</p>}
      {linked && !state.revoked && !partRuns("reps") && <p className="settings-hint">⏸️ أعمال الخلفية «🤝 المندوبين» متوقفة - المزامنة التلقائية لا تعمل حتى تشغّلها</p>}
      {result && <p className="settings-hint">{result}</p>}
      {linked && !state.revoked && native && (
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
          <p className="settings-hint">أجهزتك وزبائنك وطلبات التجديد تصل المسؤول، وتحديثاته تصلك، وأنت لا تفتح التطبيق. جلسات Starlink فقط تُرسل حين تفتحه.</p>
        </>
      )}
    </div>
  );
}
