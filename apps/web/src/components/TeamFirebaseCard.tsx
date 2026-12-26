"use client";

import { useEffect, useState } from "react";
import { namedInterval } from "@/lib/workSpans";
import { DEVICE_LINK_EVENT } from "@/components/DeviceLinkRunner";
import { SessionsStatusList } from "@/components/SessionsStatusList";
import { TeamPhonesCard } from "@/components/TeamPhonesCard";
import { pushAlertWatch } from "@/lib/alertWatchRun";
import { cfOn } from "@/lib/cfSync";
import { browserLinkStorage, loadLinkConfig } from "@/lib/deviceLink";
import { COUNT_PART_LABELS, FREE_READS_PER_DAY, FREE_WRITES_PER_DAY, loadFbCounts, MOVE_AT, pacificDay, partsOf, shareOf, totalOf } from "@/lib/fbReads";
import { setTeamFirebase, TEAM_FIREBASE_EVENT, teamFirebaseOn } from "@/lib/teamFirebase";

/** 👥 «جلسات ودردشة الفريق» under the Cloudflare section: with the team on Cloudflare they travel there; without it, the older Firebase switch. */
export function TeamSessionsCard() {
  const [cloud, setCloud] = useState<boolean | null>(null);
  useEffect(() => {
    const read = () => setCloud(cfOn(browserLinkStorage()));
    read();
    window.addEventListener(DEVICE_LINK_EVENT, read);
    return () => window.removeEventListener(DEVICE_LINK_EVENT, read);
  }, []);
  if (cloud === null) return null;
  return cloud ? <TeamPhonesCard /> : <TeamFirebaseCard />;
}

/**
 * The switch of his Dec 13 2026 decision, for a phone whose team is not on Cloudflare: ONLY the sessions + the team chat over Firebase - no
 * business data goes there (lib/teamFirebase.ts) - and the counter shows how much of Firebase's free day this phone used (lib/fbReads.ts).
 */
function TeamFirebaseCard() {
  const [has, setHas] = useState(false);
  const [on, setOn] = useState(false);
  const [counts, setCounts] = useState(() => ({ r: 0, w: 0, parts: [] as { part: keyof typeof COUNT_PART_LABELS; n: number }[] }));
  const [native, setNative] = useState<number | null>(null);

  useEffect(() => {
    const s = browserLinkStorage();
    const read = () => {
      setHas(Boolean(loadLinkConfig(s)));
      setOn(teamFirebaseOn(s));
      const day = loadFbCounts()[pacificDay(Date.now())];
      setCounts({ r: totalOf(day, "r"), w: totalOf(day, "w"), parts: partsOf(day, "r") });
    };
    read();
    void pushAlertWatch().then((r) => setNative(typeof r?.readsToday === "number" ? r.readsToday : null));
    const timer = namedInterval("بطاقة Firebase للفريق", read, 6000);
    window.addEventListener(TEAM_FIREBASE_EVENT, read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(TEAM_FIREBASE_EVENT, read);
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
      <SessionsStatusList />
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
