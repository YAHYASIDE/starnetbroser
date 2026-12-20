"use client";

import { useEffect, useState } from "react";
import { loadRepCopy } from "@/lib/repCopy";
import { loadRepSyncState, REP_SYNC_EVENT, runRepSend, type RepSyncState } from "@/lib/repSyncRun";

/** 🔄 The rep's line: the automatic sync of his devices + sessions to the operator (nothing about money goes through it). */
export function RepSyncPanel() {
  const [state, setState] = useState<RepSyncState | null>(null);
  const [linked, setLinked] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const read = () => {
      setState(loadRepSyncState());
      setLinked(Boolean(loadRepCopy()?.repSync));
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
            await runRepSend(true).catch(() => undefined);
            setBusy(false);
          }}
        >
          {busy ? "⏳ …" : "🔄 أرسل الآن"}
        </button>
      )}
    </div>
  );
}
