"use client";

import { useEffect, useRef, useState } from "react";
import { namedInterval } from "@/lib/workSpans";
import { DEVICE_LINK_EVENT, DEVICE_LINK_NOW_EVENT } from "@/components/DeviceLinkRunner";
import { requestDataReload } from "@/lib/dataReload";
import { browserLinkStorage } from "@/lib/deviceLink";
import { loadCfRecovered, type CfRecovery } from "@/lib/cfRecovery";
import { cfBackToFirebase, cfCreate, cfJoin, cfJoinRecovered, cfReset, cfResume, cfSeed, cfShareCode, cfUsage, loadCfConfig, loadCfState, PRE_JOIN, usageLine, type CfConfig, type CfState } from "@/lib/cfSync";
import { storeName } from "@/lib/storeNames";
import { HeldDeletions } from "@/components/HeldDeletions";
import { RepsSyncOverview } from "@/components/RepsSyncOverview";

/**
 * ☁️ Settings → «مزامنة Cloudflare» (his Dec 12 2026 decision, lib/cfSync.ts): the team's sync on his own Cloudflare
 * (Workers + D1, the data sealed on the phones, the key never leaves them). His order of the move: the first upload comes
 * from YAHYA 1 only (after YOUBE was merged into it); every other phone joins fresh and takes a clean copy of it.
 */
export function CfSyncSection() {
  const [cfg, setCfg] = useState<CfConfig | null>(null);
  const [state, setState] = useState<CfState | null>(null);
  const [hasOld, setHasOld] = useState(false);
  const [recovered, setRecovered] = useState<CfRecovery | null>(null);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"none" | "create" | "join">("none");
  const running = useRef(false);

  function refresh() {
    const s = browserLinkStorage();
    setCfg(loadCfConfig(s));
    setState(loadCfState(s));
    setHasOld(s.getSetting(PRE_JOIN) !== null);
    setRecovered(loadCfRecovered({ getItem: (k) => s.getSetting(k) }));
  }
  useEffect(() => {
    refresh();
    window.addEventListener(DEVICE_LINK_EVENT, refresh);
    const t = namedInterval("قسم Cloudflare", refresh, 5000);
    return () => {
      window.removeEventListener(DEVICE_LINK_EVENT, refresh);
      window.clearInterval(t);
    };
  }, []);

  // A ref, not the busy state: a second tap before React re-renders must not start a second upload.
  async function run(work: () => Promise<{ ok: boolean; text: string }>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNote(null);
    try {
      setNote(await work());
    } finally {
      running.current = false;
      setBusy(false);
      refresh();
      window.dispatchEvent(new Event(DEVICE_LINK_EVENT));
    }
  }

  const copy = (text: string) =>
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => undefined);

  const s = () => browserLinkStorage();

  async function create() {
    await run(async () => {
      const r = await cfCreate(s(), url, name || "YAHYA 1");
      return r.ok ? { ok: true, text: "✅ أُنشئ فريق Cloudflare على هذا الهاتف. الخطوة التالية: ارفع البيانات (بعد دمج YOUBE فيه)." } : { ok: false, text: r.message };
    });
  }

  async function seed() {
    await run(async () => {
      const r = await cfSeed(s(), undefined, new Date(), (done, total) => setNote({ ok: true, text: `⏳ يرفع… ${done} من ${total}` }));
      if (r.ok) window.dispatchEvent(new Event(DEVICE_LINK_NOW_EVENT));
      return { ok: r.ok, text: r.message };
    });
  }

  async function join() {
    if (!window.confirm("هذا الهاتف سينضم بنسخة نظيفة: كل بياناته الحالية تُستبدل بنسخة الفريق من Cloudflare (تُحفظ نسخة من بياناته القديمة داخل الهاتف). هل أنت متأكد؟")) return;
    await run(async () => {
      const r = await cfJoin(s(), code, name || "عضو");
      if (r.ok) {
        setCode("");
        requestDataReload();
        window.dispatchEvent(new Event(DEVICE_LINK_NOW_EVENT));
      }
      return { ok: r.ok, text: r.message };
    });
  }

  async function joinRecovered() {
    if (!window.confirm("هذا الهاتف سينضم بنسخة نظيفة: بياناته الحالية (من النسخة الاحتياطية) تُستبدل بنسخة الفريق الحالية من Cloudflare، وتُحفظ نسخة منها داخل الهاتف. هل أنت متأكد؟")) return;
    await run(async () => {
      const r = await cfJoinRecovered(s(), name);
      if (r.ok) {
        requestDataReload();
        window.dispatchEvent(new Event(DEVICE_LINK_NOW_EVENT));
      }
      return { ok: r.ok, text: r.message };
    });
  }

  /** 🔑 A restored backup brought the team's key back: one tap joins with it (the same clean join). */
  const recoveredCard = recovered ? (
    <div className="device-link-code-box" data-tour="cf-recovered">
      <span>
        🔑 استُعيد مفتاح فريق Cloudflare من النسخة الاحتياطية{recovered.ownerSecret ? " (نسخة المالك YAHYA 1: يرجع هذا الهاتف مالكًا)" : ""}. اضغط ليأخذ هذا الهاتف نسخة الفريق الحالية - لا يرسل شيئًا من بياناته القديمة.
      </span>
      <label className="tool-field">
        <span>اسم هذا الهاتف</span>
        <input className="search-input" placeholder={recovered.name || "YOUBE، المسؤول 2…"} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="button" className="dialog-primary" disabled={busy} onClick={() => void joinRecovered()}>
        {busy ? "⏳ ينزّل النسخة…" : "🔑 انضم بالمفتاح المستعاد"}
      </button>
    </div>
  ) : null;

  async function usage() {
    await run(async () => {
      const r = await cfUsage(s());
      return r.ok ? { ok: true, text: `📊 ${usageLine(r.value).text}` } : { ok: false, text: r.message };
    });
  }

  if (!cfg) {
    return (
      <section className="section device-link">
        <h2 className="section-title">☁️ مزامنة Cloudflare (الفريق)</h2>
        <p className="settings-hint">
          المزامنة الجديدة على Cloudflare (مجانية): بياناتك تُشفَّر في الهاتف قبل أن تخرج، ومفتاح التشفير يبقى في هواتف الفريق فقط. الترتيب: هاتف YAHYA 1 وحده ينشئ الفريق ويرفع أول مرة، ثم كل هاتف آخر ينضم من جديد ويأخذ نسخة نظيفة.
        </p>
        {recoveredCard}
        <div className="agent-actions">
          <button type="button" className={mode === "create" ? "dialog-primary" : "dialog-secondary"} onClick={() => setMode("create")}>
            🆕 هذا هاتف YAHYA 1
          </button>
          <button type="button" className={mode === "join" ? "dialog-primary" : "dialog-secondary"} onClick={() => setMode("join")}>
            📥 انضم إلى الفريق
          </button>
        </div>
        {mode === "create" && (
          <>
            <p className="settings-hint">اكتب عنوان الخادم الذي ظهر بعد النشر (يشبه <bdi dir="ltr">starnet-sync.اسمك.workers.dev</bdi>). تأكد أولًا أن بيانات YOUBE دُمجت في هذا الهاتف.</p>
            <label className="tool-field">
              <span>عنوان الخادم</span>
              <input className="search-input" dir="ltr" inputMode="url" autoComplete="off" placeholder="https://starnet-sync.…workers.dev" value={url} onChange={(e) => setUrl(e.target.value)} />
            </label>
            <label className="tool-field">
              <span>اسم هذا الهاتف</span>
              <input className="search-input" placeholder="YAHYA 1" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="button" className="dialog-primary" disabled={busy || !url.trim()} onClick={() => void create()}>
              {busy ? "⏳…" : "☁️ أنشئ فريق Cloudflare"}
            </button>
          </>
        )}
        {mode === "join" && (
          <>
            <p className="settings-hint">الصق الرمز الذي أرسله YAHYA 1 (يبدأ بـ <bdi dir="ltr">STARNET-CF-</bdi>). لن ينضم الهاتف قبل أن يختم YAHYA 1 الرفع الأول.</p>
            <label className="tool-field">
              <span>اسم هذا الهاتف (يظهر على ما يسجّله)</span>
              <input className="search-input" placeholder="YOUBE، المسؤول 2…" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <textarea className="search-input device-link-code" style={{ flex: "none" }} dir="ltr" rows={3} placeholder="STARNET-CF-…" value={code} onChange={(e) => setCode(e.target.value)} />
            <button type="button" className="dialog-primary" disabled={busy || !code.trim()} onClick={() => void join()}>
              {busy ? "⏳ ينزّل النسخة…" : "📥 انضم بنسخة نظيفة"}
            </button>
          </>
        )}
        {note && (
          <p className={note.ok ? "settings-hint" : "account-card-alert"} role={note.ok ? undefined : "alert"}>
            {note.text}
          </p>
        )}
      </section>
    );
  }

  const share = cfShareCode(s());
  const meter = state?.usage ? usageLine(state.usage) : null;

  return (
    <section className="section device-link">
      <h2 className="section-title">☁️ مزامنة Cloudflare (الفريق)</h2>
      <p className="settings-hint" data-tour="cf-status">
        {cfg.ready ? (cfg.enabled ? "✅ شغّالة" : "⏸️ متوقفة (الربط القديم هو العامل)") : "🌱 لم يُرفع شيء بعد"} - هذا الهاتف: «{cfg.name}» {cfg.role === "owner" ? "(المالك)" : ""}
      </p>
      {!cfg.ready && cfg.role !== "owner" && recoveredCard}
      {cfg.role === "owner" && !cfg.ready && (
        <>
          <p className="settings-hint">
            الخطوة 2: ارفع كل بيانات هذا الهاتف إلى Cloudflare. بعد الرفع يعدّ الخادم السجلات ويقارنها بعدد هاتفك: إن تطابقت يُفتح الفريق، وإن اختلفت لا ينضم أحد. إن انقطع الاتصال في المنتصف اضغط الزر ثانية فيُكمل الباقي فقط.
          </p>
          <button type="button" className="dialog-primary" disabled={busy} onClick={() => void seed()}>
            {busy ? "⏳ يرفع…" : "⬆️ ارفع كل البيانات (من هذا الهاتف فقط)"}
          </button>
        </>
      )}
      {cfg.ready && (
        <>
          <div className="live-sync-status">
            <span>{state?.lastMessage ?? "—"}</span>
            <button type="button" className="text-action" onClick={() => window.dispatchEvent(new Event(DEVICE_LINK_NOW_EVENT))}>
              🔄 مزامنة الآن
            </button>
          </div>
          <HeldDeletions />
          {state?.audit && (
            <div className={state.audit.sent + state.audit.pulled + state.audit.unresolved + state.audit.refused > 0 ? "account-card-alert" : "settings-hint"} data-tour="cf-audit">
              <p>
                🔎 آخر فحص ذاتي ({new Date(state.audit.at).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" })}): هنا <bdi dir="ltr">{state.audit.local.toLocaleString("en")}</bdi> سجل · عند الخادم <bdi dir="ltr">{state.audit.server.toLocaleString("en")}</bdi>
              </p>
              {state.audit.sent > 0 && <p>⚠️ {state.audit.sent} سجل كان ناقصًا عند الخادم وأُرسل الآن</p>}
              {state.audit.pulled > 0 && <p>⬇️ {state.audit.pulled} سجل كان أقدم من الخادم وحُدّث هنا</p>}
              {state.audit.refused > 0 && <p>⛔ {state.audit.refused} سجل رفضه الخادم (عنده نسخة أحدث) - يُحسم في الفحص التالي</p>}
              {state.audit.unresolved > 0 && <p>❔ {state.audit.unresolved} سجل يختلف عن الخادم ولا يُعرف أيهما الأحدث - لم يُغيَّر شيء</p>}
              {state.audit.serverOnly > 0 && <p>ℹ️&rlm; {state.audit.serverOnly} سجل عند الخادم وليس هنا (قد يكون حذفًا هنا) - لم يُلمس</p>}
              {state.audit.stores.length > 0 && (
                <ul>
                  {state.audit.stores.map((st) => (
                    <li key={st.k}>
                      <bdi>{storeName(st.k)}</bdi>: هنا {st.local} · الخادم {st.server}
                      {st.sent ? ` · أُرسل ${st.sent}` : ""}
                      {st.pulled ? ` · حُدّث ${st.pulled}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {meter && (
            <p className={meter.level === "ok" ? "settings-hint" : "account-card-alert"} data-tour="cf-usage">
              📊 اليوم: {meter.text}
            </p>
          )}
          <div className="agent-actions">
            <button type="button" className="dialog-secondary" disabled={busy} onClick={() => void usage()}>
              📊 حدّث عدّاد الاستهلاك
            </button>
          </div>
          {/* 🤝 the reps' sync runs on this same path (his Dec 21 2026 choice): their state in one place */}
          <RepsSyncOverview />
        </>
      )}
      {cfg.role === "owner" && cfg.ready && share && (
        <div className="device-link-code-box">
          <span>لإضافة هاتف: انسخ الرمز وأرسله له - سرّي (فيه مفتاح التشفير). الهاتف المنضم يأخذ نسخة نظيفة ويستبدل بياناته.</span>
          <button type="button" className="dialog-secondary" onClick={() => copy(share)}>
            {copied ? "✓ نُسخ" : "📋 نسخ رمز الانضمام"}
          </button>
        </div>
      )}
      {hasOld && (
        <div className="agent-actions">
          <button
            type="button"
            className="text-action"
            onClick={() => {
              if (!window.confirm("تحذف نسخة بيانات هذا الهاتف القديمة (قبل الانضمام)؟ لا رجوع بعدها.")) return;
              s().setSetting(PRE_JOIN, null);
              refresh();
            }}
          >
            🗑️ احذف نسخة بياناتي القديمة (قبل الانضمام)
          </button>
        </div>
      )}
      {cfg.ready && !cfg.enabled && (
        <div className="agent-actions">
          <button
            type="button"
            className="dialog-secondary"
            onClick={() => {
              setNote({ ok: true, text: cfResume(s()).message });
              refresh();
              window.dispatchEvent(new Event(DEVICE_LINK_EVENT));
              window.dispatchEvent(new Event(DEVICE_LINK_NOW_EVENT));
            }}
          >
            ▶️ شغّل Cloudflare
          </button>
        </div>
      )}
      {cfg.ready && (
        <details className="cf-advanced" data-tour="cf-advanced">
          <summary className="cf-advanced-summary">⚙️ متقدّم</summary>
          <p className="settings-hint">أزرار نادرة الاستعمال - لا تلمسها إلا لسبب.</p>
          <div className="agent-actions">
            {cfg.enabled && (
              <button
                type="button"
                className="text-action"
                onClick={() => {
                  if (!window.confirm("ترجع إلى ربط Firebase القديم وتوقف Cloudflare على هذا الهاتف؟ بياناتك لا تُحذف.")) return;
                  setNote({ ok: true, text: cfBackToFirebase(s()).message });
                  refresh();
                  window.dispatchEvent(new Event(DEVICE_LINK_EVENT));
                }}
              >
                ↩️ الرجوع إلى Firebase
              </button>
            )}
            {cfg.role === "owner" && (
              <button
                type="button"
                className="text-action"
                disabled={busy}
                onClick={() => {
                  const typed = window.prompt("هذا يُفرغ Cloudflare كله، وتنضم كل الهواتف من جديد. للتأكيد اكتب: WIPE");
                  if (typed !== "WIPE") return;
                  void run(async () => {
                    const r = await cfReset(s());
                    return { ok: r.ok, text: r.message };
                  });
                }}
              >
                ♻️ ابدأ من جديد
              </button>
            )}
          </div>
        </details>
      )}
      {note && (
        <p className={note.ok ? "settings-hint" : "account-card-alert"} role={note.ok ? undefined : "alert"}>
          {note.text}
        </p>
      )}
    </section>
  );
}
