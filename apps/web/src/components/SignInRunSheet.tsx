"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { TEAM_SESSIONS_EVENT, TEAM_SESSIONS_NOW_EVENT, TEAM_SESSIONS_PROGRESS_EVENT } from "@/components/DeviceLinkRunner";
import { LinkProgress } from "@/components/LinkProgress";
import { daysRemainingNumber } from "@/lib/date";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { demoAccounts } from "@/lib/demoData";
import { openOverlaySettings } from "@/lib/localBrowser";
import { loadMailDomain } from "@/lib/mailDomain";
import { loadRepresentativeStore } from "@/lib/repStore";
import {
  isGoodOutcome,
  leftText,
  NOT_STARTED_TEXT,
  OUTCOME_TEXT,
  planSignIns,
  runCounts,
  runHoursText,
  runIsOn,
  runLine,
  triedLast,
  TRIAL_COUNT,
  type SignInPlan,
  type SignInRun,
} from "@/lib/signInRun";
import { onSignInRun, readSignInRun, startSignInRun, stopSignInRun, tellReps, type RepsTold } from "@/lib/signInRunNative";
import type { SessionRoundResult } from "@/lib/teamSessions";

const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** 🔑 «أعد تسجيل الدخول تلقائيًا»: what the team has is taken first; what is signed out everywhere is counted, tried, then signed in one by one. */
export function SignInRunSheet({ onClose }: { onClose: () => void }) {
  const [run, setRun] = useState<SignInRun | null>(null);
  const [missing, setMissing] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [looking, setLooking] = useState<{ done: number; total: number } | null>(null);
  const [notStarted, setNotStarted] = useState<string | null>(null);
  const [told, setTold] = useState<RepsTold | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);

  const readRun = useCallback(async () => {
    const r = await readSignInRun();
    setRun(r);
    return r;
  }, []);

  const look = useCallback(() => {
    setProblem(null);
    setMissing(null);
    window.dispatchEvent(new Event(TEAM_SESSIONS_NOW_EVENT));
  }, []);

  useEffect(() => {
    const onDone = (e: Event) => {
      const r = (e as CustomEvent<SessionRoundResult>).detail;
      setLooking(null);
      if (!r.ok) return setProblem(r.message);
      setMissing((r.missing ?? []).filter((m) => m.reason !== "failed").map((m) => m.id));
    };
    const onProgress = (e: Event) => setLooking((e as CustomEvent<{ done: number; total: number }>).detail);
    window.addEventListener(TEAM_SESSIONS_EVENT, onDone);
    window.addEventListener(TEAM_SESSIONS_PROGRESS_EVENT, onProgress);
    const stop = onSignInRun(() => void readRun());
    const timer = window.setInterval(() => void readRun(), 5000);
    void readRun().then((r) => {
      // while it works the browsers are busy: the list is read once it ended
      if (asked.current || runIsOn(r)) return;
      asked.current = true;
      look();
    });
    return () => {
      window.removeEventListener(TEAM_SESSIONS_EVENT, onDone);
      window.removeEventListener(TEAM_SESSIONS_PROGRESS_EVENT, onProgress);
      stop();
      window.clearInterval(timer);
    };
  }, [look, readRun]);

  const reps = useMemo(() => loadRepresentativeStore(), []);
  const repName = useCallback((id: string) => reps[id]?.name ?? "مندوب", [reps]);
  const plan: SignInPlan | null = useMemo(() => {
    if (!missing) return null;
    const accounts = loadDemoAccounts(demoAccounts);
    const days = new Map(accounts.map((a) => [a.id, daysRemainingNumber(a.rechargeDate || a.standbyDate || "")]));
    const out = new Set(missing.filter((id) => !run?.signed[id]));
    const p = planSignIns(accounts, out, loadMailDomain(), (id) => days.get(id) ?? null);
    return { ...p, ready: triedLast(p.ready, run) };
  }, [missing, run]);

  async function start(trial: boolean) {
    if (!plan || busy) return;
    setBusy(true);
    setNotStarted(null);
    try {
      const why = await startSignInRun(trial ? plan.ready.slice(0, TRIAL_COUNT) : plan.ready, trial, trial ? "" : leftText(plan, repName));
      setNotStarted(why);
      if (!why && !trial && Object.keys(plan.reps).length > 0) setTold(await tellReps(plan.reps));
      await readRun();
    } finally {
      setBusy(false);
    }
  }

  async function tell() {
    if (!plan || busy) return;
    setBusy(true);
    try {
      setTold(await tellReps(plan.reps));
    } finally {
      setBusy(false);
    }
  }

  const on = runIsOn(run);
  const repRows = Object.entries(plan?.reps ?? {});
  return (
    <PartySheet title="🔑 أعد تسجيل الدخول تلقائيًا" onClose={onClose}>
      <div className="sign-in-run">
        {run && run.startedAt > 0 && <RunCard run={run} onStop={() => void stopSignInRun().then(readRun)} />}

        {!on && !plan && !problem && (
          <>
            <p className="settings-hint">⏳ يأخذ أولًا ما عند الفريق من جلسات، ثم يعدّ الأجهزة التي خرجت من كل الهواتف…</p>
            {looking && looking.total > 0 && <LinkProgress label="🔐 نقل الجلسات" done={looking.done} total={looking.total} />}
            {asked.current ? null : (
              <button type="button" className="dialog-secondary" onClick={look}>
                🔄 اعرض الأجهزة الباقية
              </button>
            )}
          </>
        )}
        {!on && problem && (
          <div className="device-link-pending">
            <p className="settings-hint">⚠️ {problem}</p>
            <button type="button" className="dialog-secondary" onClick={look}>
              🔄 أعد
            </button>
          </div>
        )}

        {!on && plan && (
          <>
            <ul className="sign-in-counts">
              <li className="sign-in-ready">
                <b>{plan.ready.length}</b>
                <span>جاهزة للدخول (على نطاقك وكلمة سرها محفوظة)</span>
              </li>
              <Left count={plan.noPassword.length} label="بلا كلمة سر محفوظة - تُترك" names={plan.noPassword.map((d) => d.name)} />
              <Left count={plan.otherMail.length} label="إيميلها ليس على نطاقك - تُترك" names={plan.otherMail.map((d) => d.name)} />
            </ul>
            {plan.ready.length > 0 ? (
              <>
                {!run?.startedAt && <p className="settings-hint">ابدأ بتجربة {TRIAL_COUNT} أجهزة. إن نجحت يظهر زر «ابدأ الكل».</p>}
                <div className="sign-in-buttons">
                  {run && run.startedAt > 0 && (
                    <button type="button" className="dialog-primary" disabled={busy} onClick={() => void start(false)}>
                      ▶️ ابدأ الكل ({plan.ready.length})
                    </button>
                  )}
                  <button type="button" className={run?.startedAt ? "dialog-secondary" : "dialog-primary"} disabled={busy} onClick={() => void start(true)}>
                    🧪 جرّب {Math.min(TRIAL_COUNT, plan.ready.length)} أجهزة
                  </button>
                </div>
                <p className="settings-hint">
                  25 جهازًا ثم راحة 20 دقيقة، ويكمل وحده: الكل {runHoursText(plan.ready.length)}. اترك الهاتف على الشاحن - تبقى شاشته مضاءة. الأفضل ليلًا.
                </p>
              </>
            ) : (
              <p className="device-link-linked">✅ لا جهاز يحتاج الدخول التلقائي.</p>
            )}
            {notStarted && (
              <div className="device-link-pending">
                <p className="settings-hint">⚠️ {NOT_STARTED_TEXT[notStarted] ?? NOT_STARTED_TEXT.refused}</p>
                {notStarted === "overlay" && (
                  <button type="button" className="dialog-primary" onClick={() => void openOverlaySettings()}>
                    ⚙️ افتح الإذن
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {repRows.length > 0 && !on && (
          <section className="sign-in-reps">
            <h3>🤝 عند المندوبين</h3>
            <p className="settings-hint">لا ندخل نحن في أجهزتهم: يصل كل مندوب تنبيه واحد بأسماء أجهزته. ومع «ابدأ الكل» يُرسل وحده.</p>
            <ul>
              {repRows.map(([id, list]) => (
                <li key={id}>
                  <span>{repName(id)}</span>
                  <b>{list.length}</b>
                </li>
              ))}
            </ul>
            <button type="button" className="dialog-secondary" disabled={busy} onClick={() => void tell()}>
              🔔 نبّه المندوبين الآن
            </button>
          </section>
        )}
        {told && (
          <ul className="sign-in-told">
            {Object.entries(told.told).map(([id, n]) => (
              <li key={id}>
                ✅ {repName(id)}: أُرسل تنبيه بـ {n} {n > 10 ? "جهازًا" : "أجهزة"}
              </li>
            ))}
            {told.before.length > 0 && <li>⏳ نُبّهوا خلال 3 أيام: {told.before.map(repName).join("، ")}</li>}
            {told.unreachable.length > 0 && <li>⚠️ هاتفه غير مربوط، أخبره بنفسك: {told.unreachable.map(repName).join("، ")}</li>}
          </ul>
        )}
      </div>
    </PartySheet>
  );
}

function Left({ count, label, names }: { count: number; label: string; names: string[] }) {
  if (count === 0) return null;
  return (
    <li>
      <details className="device-link-missing">
        <summary>
          <b>{count}</b> <span>{label}</span>
        </summary>
        <p>{names.join("، ")}</p>
      </details>
    </li>
  );
}

/** Where the run is, and each device's end. */
function RunCard({ run, onStop }: { run: SignInRun; onStop: () => void }) {
  const { good, bad, left } = runCounts(run);
  const on = runIsOn(run);
  const failed = run.items.filter((i) => !isGoodOutcome(i.outcome));
  return (
    <section className="sign-in-card" aria-live="polite">
      <b className="sign-in-line">{runLine(run, clock)}</b>
      {on && <LinkProgress label={run.trial ? "🧪 التجربة" : "🔑 الدخول"} done={run.items.length} total={run.total} />}
      <div className="sign-in-result">
        <span className="sign-in-good">✅ نجح {good}</span>
        <span className="sign-in-bad">❌ فشل {bad}</span>
        {left > 0 && <span>⏳ باقٍ {left}</span>}
      </div>
      {failed.length > 0 && (
        <details className="device-link-missing" open={!on && failed.length <= 5}>
          <summary>لماذا فشلت ({failed.length})</summary>
          <ul>
            {failed.map((i) => (
              <li key={i.id}>
                <b>{i.name}</b>: {OUTCOME_TEXT[i.outcome] ?? i.outcome}
                {i.seen && (i.outcome === "unknown" || i.outcome === "stuck") ? (
                  <>
                    {" - ظهر: "}
                    <bdi>{i.seen}</bdi>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      )}
      {on && (
        <button type="button" className="dialog-secondary" onClick={onStop}>
          ⏹ إيقاف
        </button>
      )}
    </section>
  );
}
