"use client";

import { useState } from "react";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { RepPairSheet } from "@/components/RepPairSheet";
import { RepPermissionsSheet } from "@/components/RepPermissionsSheet";
import { APK_DOWNLOAD_URL } from "@/lib/appUpdate";
import { cfOn } from "@/lib/cfSync";
import { browserLinkStorage } from "@/lib/deviceLink";
import { copyGaps, copyGapsText, loadRepCopySentAt, loadRepCopySentDevices, repCopyAccounts } from "@/lib/repCopy";
import { flagFirebase, sendRepCopy } from "@/lib/repCopySend";
import { ensureRepDeviceCode, repDeviceCode, repPhoneKey } from "@/lib/repDeviceTransfer";
import { repNeedsFlagLink } from "@/lib/repFlags";
import { permissionsOf, REP_FEATURES } from "@/lib/repPermissions";
import { loadRepresentativeStore, saveRepresentativeStore, setRepPermissions, type Representative } from "@/lib/repStore";
import { REP_TEAM_NOW_EVENT, repOnLink } from "@/lib/repSyncStore";
import { loadRepChats, sendRepText } from "@/lib/telegram";

/**
 * 📱 «تطبيق المندوب» (إدارة): his phone is linked with one message, and what his app opens is chosen here - it reaches him by itself (his Dec 24
 * 2026 «بدون البوت»). The typed code and the copy file through the bot are the way of before: open only for a rep who is not on the link yet.
 */
export function RepAppCodePanel({ rep, accounts }: { rep: Representative; accounts: StarlinkAccountSummary[] }) {
  const [permissions, setPermissions] = useState(rep.permissions);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [pairing, setPairing] = useState(false);
  const [sentAt, setSentAt] = useState(() => loadRepCopySentAt()[rep.id]);
  const cloudflare = cfOn(browserLinkStorage());
  const synced = repOnLink(rep.id);
  const deviceCount = repCopyAccounts(accounts, rep.id).length;

  async function choose(chosen: string[]) {
    // saved on him first: the link and the automatic copies carry the same list
    saveRepresentativeStore(setRepPermissions(loadRepresentativeStore(), rep.id, chosen));
    setPermissions([...chosen].sort());
    setStatus(null);
    if (synced) {
      window.dispatchEvent(new Event(REP_TEAM_NOW_EVENT));
      setChoosing(false);
      return setStatus("✓ حُفظت - تصل هاتفه وحدها");
    }
    setBusy(true);
    const result = await sendRepCopy({ ...rep, permissions: chosen }, accounts, { file: true });
    setBusy(false);
    setChoosing(false);
    if (!result.ok) return setStatus(`✓ حُفظت الصلاحيات. النسخة لم تُرسل: ${result.message}`);
    setSentAt(new Date().toISOString());
    setStatus(result.via === "bot" ? `✓ أُرسلت النسخة (${result.devices} جهاز) في البوت - يفتحها بـ STAR NET` : `✓ جاهزة (${result.devices} جهاز) - أرسلها له`);
  }

  return (
    <div className="rep-app-code">
      <div className="rep-app-part">
        <strong>🔗 هاتفه</strong>
        <p className="settings-hint">
          {synced
            ? "مربوط: أجهزته وجلساتها والأسعار وصلاحياته تصله وحدها، وما يضيفه يصلك وحده. بلا بوت وبلا ملف."
            : cloudflare
              ? "رسالة واحدة على واتساب: يلصقها في تطبيقه، فتصله أجهزته وجلساتها والأسعار وحدها، وما يضيفه يصلك وحده."
              : "الربط بلا بوت يحتاج مزامنة Cloudflare على هذا الهاتف: الإعدادات ← النسخ ← ☁️"}
        </p>
        {cloudflare && (
          <button type="button" className={synced ? "dialog-secondary" : "dialog-primary"} onClick={() => setPairing(true)}>
            {synced ? "🔗 هاتف جديد له" : "🔗 اربط هاتفه"}
          </button>
        )}
      </div>
      <div className="rep-app-part">
        <strong>🔑 صلاحياته</strong>
        <p className="settings-hint">
          ما يفتحه في تطبيقه: {permissionsOf({ ...rep, permissions }).size} من {REP_FEATURES.length}
        </p>
        <button type="button" className="dialog-secondary" disabled={busy} onClick={() => setChoosing(true)}>
          {synced ? "🔑 غيّر صلاحياته" : `🔑 صلاحياته وإرسال نسخته (${deviceCount} جهاز)`}
        </button>
        {!synced && sentAt && (
          <small className="settings-hint">
            آخر نسخة: <bdi dir="ltr">{sentAt.slice(0, 16).replace("T", " ")}</bdi>
          </small>
        )}
        {status && <p className="settings-hint">{status}</p>}
      </div>
      <details className="rep-mode-entry" open={!cloudflare}>
        <summary>📦 الطريقة القديمة: رمز ونسخة عبر البوت</summary>
        <BotWay rep={rep} accounts={accounts} synced={synced} />
      </details>
      {choosing && <RepPermissionsSheet rep={{ ...rep, permissions }} deviceCount={deviceCount} synced={synced} busy={busy} onSend={(chosen) => void choose(chosen)} onClose={() => setChoosing(false)} />}
      {pairing && <RepPairSheet repId={rep.id} linkedNow={synced} onClose={() => setPairing(false)} />}
    </div>
  );
}

/** The code he types in «وضع المندوب» (his device files open with it only), and a copy of his devices as a file. */
function BotWay({ rep, accounts, synced }: { rep: Representative; accounts: StarlinkAccountSummary[]; synced: boolean }) {
  const [code, setCode] = useState(() => repDeviceCode(rep.id) ?? ensureRepDeviceCode(rep.id));
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 🔗 His copies open on his own phone only, once it's linked (repDeviceTransfer.ts).
  const [phoneBound, setPhoneBound] = useState(() => Boolean(repPhoneKey(rep.id)));
  const gaps = loadRepCopySentAt()[rep.id] ? copyGaps(loadRepCopySentDevices()[rep.id], accounts, rep.id) : null;

  async function sendCode() {
    const sent = await sendRepText(
      rep.id,
      [
        "📱 تطبيق STAR NET للمندوب",
        `1) ثبّت التطبيق: ${APK_DOWNLOAD_URL}`,
        "2) الإعدادات ← «📱 وضع المندوب» ← «عندك رمز من 12 حرفًا» واكتب هذا الرمز:",
        code,
        "3) اضغط «🔗 ربط هاتفي» وأرسل الملف هنا في هذه المحادثة - تصلك بعدها نسخة أجهزتك، ولا تُفتح إلا على هاتفك.",
      ].join("\n"),
    );
    setStatus(sent ? "✓ أُرسل الرمز للمندوب في البوت" : "المندوب غير مربوط ببوت المندوبين - أعطه الرمز يدوياً");
  }

  async function sendFile() {
    setBusy(true);
    setStatus(null);
    const result = await sendRepCopy(rep, accounts, { file: true });
    setBusy(false);
    setStatus(!result.ok ? result.message : result.via === "bot" ? `✓ أُرسلت النسخة (${result.devices} جهاز) في البوت - يفتحها بـ STAR NET` : `✓ جاهزة (${result.devices} جهاز) - أرسلها له`);
  }

  function renew() {
    const warn = synced ? "رمز جديد؟ يتوقف ربط هاتفه الآن، ويحتاج «🔗 هاتف جديد له» من جديد." : "رمز جديد؟ القديم يتوقف، ويُفك ربط هاتفه: يدخل الرمز الجديد في تطبيقه ثم «🔗 ربط هاتفي» من جديد.";
    if (!window.confirm(warn)) return;
    setCode(ensureRepDeviceCode(rep.id, true));
    setPhoneBound(false);
    setStatus(null);
  }

  return (
    <>
      <p className="settings-hint">يكتب هذا الرمز في تطبيقه (الإعدادات ← «📱 وضع المندوب»)، ثم تصله أجهزته ويرسلها ملفات عبر بوت المندوبين. لا تعطِ الرمز لغيره.</p>
      <p className="rep-app-code-value">
        <bdi dir="ltr">{code}</bdi>
      </p>
      <div className="settings-actions">
        {Boolean(loadRepChats()[rep.id]) && (
          <button type="button" className="dialog-secondary" onClick={() => void sendCode()}>
            ✈️ إرسال الرمز له في البوت
          </button>
        )}
        <button type="button" className="text-action" onClick={renew}>
          🔄 رمز جديد
        </button>
      </div>
      <p className={`settings-hint rep-phone-bound${phoneBound ? " is-bound" : ""}`}>
        {phoneBound ? "🔗 ملفاته تُفتح على هاتفه وحده ✓" : "⚠️ لا تُرسل له نسخة قبل أن يضغط في تطبيقه «🔗 ربط هاتفي» ويرسل الملف إلى بوت المندوبين."}
      </p>
      <button type="button" className="dialog-secondary" disabled={busy || !phoneBound} onClick={() => void sendFile()}>
        {busy ? "⏳ جارِ التجهيز…" : "📤 أرسل نسخته ملفًا"}
      </button>
      {!synced && gaps && !status && <p className="rep-copy-stale">{copyGapsText(gaps)}</p>}
      {/* 🚩 «تحذير المندوب» needs his channel on his phone (repFlags.ts) */}
      {flagFirebase() === null ? (
        <p className="rep-copy-stale">🚩 لتصلك «تحذيرات المندوب» وحدها اربط Firebase أولًا: الإعدادات ← «🔗 ربط اللابتوب والهاتف».</p>
      ) : (
        !synced && repNeedsFlagLink(rep.id, true) && <p className="rep-copy-stale">🚩 هاتفه لم يستلم ربط «التحذيرات» بعد - يصله مع ربط هاتفه أو مع نسخة.</p>
      )}
      {status && <p className="settings-hint">{status}</p>}
    </>
  );
}
