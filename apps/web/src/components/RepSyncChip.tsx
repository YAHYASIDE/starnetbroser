"use client";

import { useEffect, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { demoAccounts } from "@/lib/demoData";
import { checkRepSync, issueAndSend, lastSyncOf, loadRepSyncLog, loadRepSyncTokens, REP_SYNC_EVENT, revokeRepSync, runOwnerPull } from "@/lib/repSyncRun";
import { checkVerdict, type CheckLine } from "@/lib/repSyncCheck";

const CHECK_ICON: Record<CheckLine["level"], string> = { bad: "❌", warn: "⚠️", ok: "✓", info: "ℹ️" };

/**
 * 🔄 On the rep's card: «آخر مزامنة: متى، كم جهازًا وصل، كم جلسة ثُبّتت، كم رُفض ولماذا» - and the one-tap issue / cancel of his
 * sync token (his Dec 20 2026 decision; lib/repSync.ts). Opens a bottom sheet so the card does not grow.
 */
export function RepSyncChip({ repId, repName }: { repId: string; repName: string }) {
  const [, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckLine[] | null>(null);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    window.addEventListener(REP_SYNC_EVENT, on);
    return () => window.removeEventListener(REP_SYNC_EVENT, on);
  }, []);
  const hasToken = Boolean(loadRepSyncTokens()[repId]);
  const last = lastSyncOf(repId);
  const when = (iso: string) => iso.slice(0, 16).replace("T", " ");
  const entries = loadRepSyncLog().filter((e) => e.repId === repId).slice(-12).reverse();
  return (
    <>
      <button type="button" className={`party-chip${last && last.rejected.length > 0 ? " party-chip-alert" : ""}`} data-tour="rep-sync-chip" onClick={() => setOpen(true)}>
        🔄 {hasToken ? (last ? `آخر مزامنة ${when(last.at)}` : "مزامنة · لم يصل شيء بعد") : "مزامنة · غير مفعّلة"}
      </button>
      {open && (
        <PartySheet title={`🔄 مزامنة ${repName}`} onClose={() => setOpen(false)}>
          <p className="settings-hint">أجهزته وجلساتها وحدها تصلك تلقائيًا ويدخل ما يصلح مباشرة. لا مال ولا زبائن تمرّ من هنا أبدًا - المال عبر بوت المال فقط.</p>
          {last ? (
            <div className="rep-sync-last">
              <strong>آخر مزامنة: {when(last.at)}</strong>
              <p>{last.line}</p>
              {last.rejected.length > 0 && (
                <ul>
                  {last.rejected.map((r, i) => (
                    <li key={i}>
                      ⚠️ {r.name}: {r.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="settings-hint">{hasToken ? "لم يصلك منه شيء بعد." : "لم تُفعَّل المزامنة له بعد."}</p>
          )}
          {entries.length > 0 && (
            <details>
              <summary>السجل ({entries.length}) - كل جهاز وماذا حدث له</summary>
              <ul>
                {entries.map((e) => (
                  <li key={e.id}>
                    <strong>
                      {when(e.appliedAt)} · {e.devices} جهاز = ثُبّت {e.installed} + جلسة {e.lent} + بلا تغيير {e.kept} + رُفض {e.refused ?? e.rejected.length}
                      {e.edited ? ` · زبائن ${e.edited}` : ""}
                    </strong>
                    {(e.lines ?? []).map((l, i) => (
                      <div key={`l${i}`}>{l}</div>
                    ))}
                    {e.rejected.map((r, i) => (
                      <div key={`r${i}`}>⚠️ {r.name}: {r.reason}</div>
                    ))}
                    {e.notices.map((n, i) => (
                      <div key={`n${i}`}>{n}</div>
                    ))}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="rep-sync-check" data-tour="rep-sync-check">
            <button
              type="button"
              className="dialog-secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setCheck(await checkRepSync(repId).catch(() => [{ level: "bad" as const, text: "تعذّر الفحص - لا اتصال" }]));
                setBusy(false);
              }}
            >
              {busy ? "⏳ …" : "🔎 افحص المزامنة"}
            </button>
            {check && (
              <>
                <strong>{checkVerdict(check)}</strong>
                <ul>
                  {check.map((l, i) => (
                    <li key={i} className={`rep-sync-check-${l.level}`}>
                      {CHECK_ICON[l.level]} {l.text}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="rep-sync-actions">
            <button
              type="button"
              className="dialog-secondary"
              disabled={busy}
              onClick={async () => {
                if (hasToken && !window.confirm(`إصدار رمز جديد يُبطل رمز ${repName} الحالي ويحتاج إرسال نسخة جديدة له. متابعة؟`)) return;
                setBusy(true);
                const result = await issueAndSend(repId, loadDemoAccounts(demoAccounts));
                setBusy(false);
                setMessage(result.message);
              }}
            >
              {busy ? "⏳ …" : hasToken ? "♻️ رمز جديد وإرسال نسخة" : "🔑 تفعيل المزامنة وإرسال نسخة"}
            </button>
            {hasToken && (
              <>
                <button
                  type="button"
                  className="dialog-secondary"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const got = await runOwnerPull().catch(() => null);
                    setBusy(false);
                    setMessage(got?.error ? `⚠️ ${got.error}` : got && got.handled > 0 ? `✓ دخل ${got.handled}` : "لا جديد الآن");
                  }}
                >
                  📥 اسحب الآن
                </button>
                <button
                  type="button"
                  className="dialog-secondary"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm(`إلغاء رمز ${repName}؟ يتوقف إرساله فورًا وتُحذف رسائله المنتظرة.`)) return;
                    setBusy(true);
                    const result = await revokeRepSync(repId);
                    setBusy(false);
                    setMessage(result.ok ? "🚫 أُلغي رمزه" : result.message);
                  }}
                >
                  🚫 إلغاء رمزه
                </button>
              </>
            )}
          </div>
          {message && <p className="settings-hint">{message}</p>}
        </PartySheet>
      )}
    </>
  );
}
