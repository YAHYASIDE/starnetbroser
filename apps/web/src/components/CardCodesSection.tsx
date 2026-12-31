"use client";

import { useCallback, useEffect, useState } from "react";
import { cardCodeMails, checkCardCodeMails, isRunningInAndroidApp, linkCardCodeMail, shareCardCodes, tryCardCode, unlinkCardCodeMail, type CardCodeState } from "@/lib/localBrowser";
import { agoLabel } from "@/lib/verificationCodes";

/**
 * 🔑 The mails «كلاص» reads the KAST / RedotPay codes from (his Dec 31 2026 ask: «كل ما جاء رمز… يعرضه لي على شكل إشعار وفيه زر نسخ… اربطه بكل بريد أريده»).
 * Any number of the phone's Google accounts, read-only. One phone is enough (his later ask the same day: «أربطهم بالبريد من هذا الهاتف ويكون كل
 * المسؤولين يمكنهم رؤية آخر رمز»): its last codes reach the other managers' «كلاص» sealed, and leave the server after 5 minutes.
 */
export function CardCodesSection() {
  const [android, setAndroid] = useState(true);
  const [state, setState] = useState<CardCodeState>({ mails: [], klas: true });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, string>>({});

  const look = useCallback(async () => {
    setState(await cardCodeMails());
  }, []);

  useEffect(() => {
    setAndroid(isRunningInAndroidApp());
    void look();
    // back from «كلاص»'s own switch
    const back = () => document.visibilityState === "visible" && void look();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [look]);

  async function link(email?: string) {
    setBusy(true);
    setMessage(null);
    const result = await linkCardCodeMail(email);
    setBusy(false);
    setMessage(result.ok ? `✓ مربوط: ${result.email}` : result.message);
    if (result.ok) setChecked((c) => ({ ...c, [result.email]: "" }));
    void look();
  }

  async function check() {
    setBusy(true);
    setMessage(null);
    const list = await checkCardCodeMails();
    setBusy(false);
    setChecked(
      Object.fromEntries(
        list.map((m) => [m.email, m.problem ? `⚠️ ${m.problem}` : m.lastAt ? `✓ يعمل. آخر رسالة من البطاقة ${agoLabel(m.lastAt, Date.now())}` : "✓ يعمل، لكن لا رسالة من البطاقات هنا منذ 30 يومًا"]),
      ),
    );
    void look();
  }

  async function attempt() {
    setMessage((await tryCardCode()) ? "👆 ظهر الإشعار في أعلى الشاشة" : "شغّل زر «كلاص» أولًا");
    void look();
  }

  async function remove(email: string) {
    if (!window.confirm(`إيقاف قراءة رموز البطاقات من ${email}؟`)) return;
    await unlinkCardCodeMail(email);
    void look();
  }

  async function share(on: boolean) {
    setState((s) => ({ ...s, shared: on }));
    await shareCardCodes(on);
    void look();
  }

  const { mails, klas, team, shared, eyes } = state;
  return (
    <section className="section" id="card-codes" data-tour="card-codes">
      <h2 className="section-title">🔑 رموز KAST وRedotPay وRizon</h2>
      <p className="settings-hint">عندما يصل رمز من إحدى البطاقات، يُنسخ وحده، فتلصقه حيث تريد، ويظهر خطًا صغيرًا فوق أي تطبيق 30 ثانية (والضغط عليه ينسخه). وبعدها تجده في «كلاص» 5 دقائق. وإن كنت في الصفحة التي تطلبه، يكتبه «كلاص» وحده.</p>
      {!android && <p className="settings-hint">⚠️ يعمل داخل تطبيق Android فقط.</p>}
      {android && !klas && (
        <p className="account-card-alert">
          زر «كلاص» متوقف، فلن تظهر الرموز.{" "}
          <button type="button" className="text-action" onClick={() => (window.location.hash = "shortcuts")}>
            شغّله من هنا
          </button>
        </p>
      )}
      {android && klas && eyes === false && (
        <p className="account-card-alert">إذن «كلاص» في إعدادات الهاتف متوقف، فلن يكتب الرمز وحده داخل تطبيق البطاقة. اضغط زر «كلاص» ليفتح لك الإذن.</p>
      )}
      <ul className="my-numbers">
        {mails.map((m) => (
          <li key={m.email}>
            <span>
              <bdi dir="ltr">{m.email}</bdi>
              <small>{checked[m.email] || (m.lost ? "⚠️ انتهى إذن Google" : "✓ مربوط")}</small>
            </span>
            {m.lost && (
              <button type="button" className="klas-chip" disabled={busy} onClick={() => void link(m.email)}>
                أعد الربط
              </button>
            )}
            <button type="button" className="klas-chip" disabled={busy} onClick={() => void remove(m.email)} aria-label={`حذف ${m.email}`}>
              🗑️ حذف
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="dialog-primary" disabled={busy || !android} onClick={() => void link()}>
        {busy ? "جارِ…" : "➕ أضف بريد Gmail"}
      </button>
      <div className="settings-actions">
        {mails.length > 0 && (
          <button type="button" className="text-action" disabled={busy} onClick={() => void check()}>
            🔍 فحص
          </button>
        )}
        <button type="button" className="text-action" disabled={!android} onClick={() => void attempt()}>
          👁 جرّب الإشعار
        </button>
      </div>
      <p className="settings-hint">اختر الحساب من قائمة هاتفك، ثم وافق على «قراءة البريد». كرّر ذلك لكل بريد تريده. يكفي هاتف واحد.</p>
      {team && mails.length > 0 && (
        <label className="toggle-switch-row">
          <span>👥 كل المسؤولين يرون آخر رمز (لا يصل المندوبين)</span>
          <span className={`toggle-switch${shared !== false ? " toggle-switch-on" : ""}`}>
            <input type="checkbox" checked={shared !== false} onChange={(e) => void share(e.target.checked)} />
            <span className="toggle-switch-thumb" />
          </span>
        </label>
      )}
      {team && mails.length === 0 && <p className="settings-hint">👥 لا تحتاج ربط بريد هنا إن كان مربوطًا في هاتف مسؤول آخر: اضغط «كلاص» فيظهر آخر رمز.</p>}
      {message && <div className={`account-card-alert${message.startsWith("✓") || message.startsWith("👆") ? " backup-restored" : ""}`}>{message}</div>}
    </section>
  );
}
