"use client";

import { useEffect, useState } from "react";
import { namedInterval } from "@/lib/workSpans";
import { DEVICE_LINK_EVENT, TEAM_SESSIONS_EVENT } from "@/components/DeviceLinkRunner";
import { pushAlertWatch } from "@/lib/alertWatchRun";
import { browserLinkStorage, loadLinkConfig } from "@/lib/deviceLink";
import { COUNT_PART_LABELS, FREE_READS_PER_DAY, FREE_WRITES_PER_DAY, loadFbCounts, MOVE_AT, pacificDay, partsOf, shareOf, totalOf } from "@/lib/fbReads";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { parseSessionsStatus, SESSIONS_STATUS_KEY, statusLines, type SessionsStatus } from "@/lib/sessionsStatus";
import { setTeamFirebase, TEAM_FIREBASE_EVENT, teamFirebaseOn } from "@/lib/teamFirebase";

/**
 * 👥 Under the Cloudflare section (his Dec 13 2026 decision): the team's data is on Cloudflare; the Starlink sessions and
 * the team chat (and the reps' warnings) stay on Firebase. This switch runs ONLY the sessions + the team chat over
 * Firebase - no business data goes there (lib/teamFirebase.ts) - and the counter shows how much of Firebase's free day
 * this phone used (lib/fbReads.ts), so he can see who consumes.
 */
export function TeamFirebaseCard() {
  const [has, setHas] = useState(false);
  const [on, setOn] = useState(false);
  const [counts, setCounts] = useState(() => ({ r: 0, w: 0, parts: [] as { part: keyof typeof COUNT_PART_LABELS; n: number }[] }));
  const [native, setNative] = useState<number | null>(null);
  // 🔐 what the last sessions rounds did (lib/sessionsStatus.ts) - lines ready to show
  const [sessionLines, setSessionLines] = useState<string[]>([]);

  useEffect(() => {
    const s = browserLinkStorage();
    const read = () => {
      setHas(Boolean(loadLinkConfig(s)));
      setOn(teamFirebaseOn(s));
      const day = loadFbCounts()[pacificDay(Date.now())];
      setCounts({ r: totalOf(day, "r"), w: totalOf(day, "w"), parts: partsOf(day, "r") });
      const status: SessionsStatus = parseSessionsStatus(s.getSetting(SESSIONS_STATUS_KEY));
      // device names only when a take failed (the devices' text is big - never parsed for nothing)
      let names: Record<string, string> | null = null;
      const name = (id: string) => {
        names ??= Object.fromEntries(loadDemoAccounts([]).map((a) => [a.id, a.name || a.id]));
        return names[id] ?? id;
      };
      setSessionLines(statusLines(status, Date.now(), (status.take?.failures.length ?? 0) > 0 ? name : (id) => id));
    };
    read();
    void pushAlertWatch().then((r) => setNative(typeof r?.readsToday === "number" ? r.readsToday : null));
    const timer = namedInterval("بطاقة Firebase للفريق", read, 6000);
    window.addEventListener(TEAM_FIREBASE_EVENT, read);
    window.addEventListener(TEAM_SESSIONS_EVENT, read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(TEAM_FIREBASE_EVENT, read);
      window.removeEventListener(TEAM_SESSIONS_EVENT, read);
    };
  }, []);

  function toggle(next: boolean) {
    setTeamFirebase(browserLinkStorage(), next);
    setOn(next);
    window.dispatchEvent(new Event(TEAM_FIREBASE_EVENT));
    window.dispatchEvent(new Event(DEVICE_LINK_EVENT));
  }

  const total = counts.r + (native ?? 0);
  const share = shareOf(total);
  return (
    <section className="section device-link" data-tour="team-firebase">
      <h2 className="section-title">👥 جلسات ودردشة الفريق (Firebase)</h2>
      <p className="settings-hint">
        البيانات على Cloudflare. هذا المفتاح يشغّل على Firebase الجلسات والدردشة وتنبيهات الفريق فقط، ولا يرسل إليه أي سجل أو بيان أبدًا.
      </p>
      <label className="toggle-switch-row">
        <span>تشغيل الجلسات والدردشة</span>
        <span className={`toggle-switch${on && has ? " toggle-switch-on" : ""}`}>
          <input type="checkbox" checked={on && has} disabled={!has} onChange={(e) => toggle(e.target.checked)} />
          <span className="toggle-switch-thumb" />
        </span>
      </label>
      <div className="sessions-status" data-tour="sessions-status">
        <strong>🔐 حالة جلسات الأجهزة بين الهواتف</strong>
        <ul className="fb-reads-list">
          {sessionLines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </div>
      {!has && <p className="settings-hint">لا يوجد إعداد Firebase للفريق على هذا الهاتف (انضمّ قبل ذلك برمز Cloudflare فقط)، فلا يعمل المفتاح هنا.</p>}
      <div data-tour="fb-reads">
        <p className="settings-hint">
          📊 قراءات Firebase اليوم من هذا الهاتف (تقريبي): <bdi dir="ltr">{total.toLocaleString("en-US")}</bdi> من <bdi dir="ltr">{FREE_READS_PER_DAY.toLocaleString("en-US")}</bdi> ({Math.round(share * 100)}٪) · كتابات{" "}
          <bdi dir="ltr">{counts.w.toLocaleString("en-US")}</bdi> من <bdi dir="ltr">{FREE_WRITES_PER_DAY.toLocaleString("en-US")}</bdi>
        </p>
        <div className="fb-reads-bar" aria-hidden="true">
          <span style={{ width: `${Math.min(100, Math.round(share * 100))}%` }} />
        </div>
        {share >= MOVE_AT && (
          <p className="account-card-alert" role="alert">
            هذا الهاتف وحده تجاوز 70٪ من القراءات المجانية. عند هذا الحدّ قرارك: نقل الجلسات إلى Cloudflare.
          </p>
        )}
        <ul className="fb-reads-list">
          {counts.parts.map((p) => (
            <li key={p.part}>
              {COUNT_PART_LABELS[p.part]}: <bdi dir="ltr">{p.n.toLocaleString("en-US")}</bdi>
            </li>
          ))}
          {native !== null && (
            <li>
              🔔 الخدمة الخلفية (والتطبيق مغلق): <bdi dir="ltr">{native.toLocaleString("en-US")}</bdi>
            </li>
          )}
          {counts.parts.length === 0 && native === null && <li>لا قراءات بعد اليوم.</li>}
        </ul>
        <p className="settings-hint">
          الحصة المجانية للمشروع كله (كل الهواتف معًا) وتتجدد منتصف الليل بتوقيت المحيط الهادي، أي نحو الثامنة صباحًا بتوقيت غرينتش شتاءً. اجمع أرقام الهواتف، أو انظر Firebase Console ← Firestore ← Usage.
        </p>
      </div>
    </section>
  );
}
