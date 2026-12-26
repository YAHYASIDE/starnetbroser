"use client";

import { useEffect, useState } from "react";
import { DEVICE_LINK_EVENT } from "@/components/DeviceLinkRunner";
import { LinkBackgroundToggle } from "@/components/LinkBackgroundToggle";
import { LinkLines } from "@/components/LinkLines";
import { SessionsStatusList } from "@/components/SessionsStatusList";
import { TeamSessionsTake } from "@/components/TeamSessionsTake";
import { offersByMember, SESSION_OFFERS_EVENT } from "@/lib/cloudSessions";
import { DOCS_WHO_EVENT, docsSince, OLD_WAY_MS, oldWayOver, teamNeedsOldWay, teamWaiting, teamWho } from "@/lib/docsState";
import { FREE_READS_PER_DAY, loadFbCounts, pacificDay, shareOf, totalOf } from "@/lib/fbReads";
import type { SheetLine } from "@/lib/repLinkSheet";
import { teamPhoneLines } from "@/lib/teamPhones";
import { teamSelf } from "@/lib/teamSelf";
import { namedInterval } from "@/lib/workSpans";

/**
 * 👥 Under the Cloudflare section when the team runs there (his Dec 24 2026 «نعم، الكل على Cloudflare»): the sessions, the chat, the calls and
 * the reps' warnings travel with the data, so there is nothing to switch on. What is left to know: which phones came to it and which still
 * need the update, what the last sessions round did, and «📥 خذ جلسات الفريق».
 */
export function TeamPhonesCard() {
  const [lines, setLines] = useState<SheetLine[]>([]);
  // 🔥 today's Firebase reads of this phone, only while a phone that was not updated still needs it
  const [reads, setReads] = useState<number | null>(null);

  useEffect(() => {
    const read = () => {
      const now = Date.now();
      setLines(teamPhoneLines({ who: teamWho(), me: teamSelf()?.id, waiting: teamWaiting(), offers: offersByMember(), oldUntil: oldWayOver(now) ? null : (docsSince() ?? now) + OLD_WAY_MS, now }));
      setReads(teamNeedsOldWay(now) ? totalOf(loadFbCounts()[pacificDay(now)], "r") : null);
    };
    read();
    const events = [DOCS_WHO_EVENT, SESSION_OFFERS_EVENT, DEVICE_LINK_EVENT];
    const timer = namedInterval("بطاقة هواتف الفريق", read, 10_000);
    for (const e of events) window.addEventListener(e, read);
    return () => {
      window.clearInterval(timer);
      for (const e of events) window.removeEventListener(e, read);
    };
  }, []);

  return (
    <section className="section device-link" data-tour="team-phones">
      <h2 className="section-title">👥 جلسات ودردشة الفريق</h2>
      <p className="settings-hint">الجلسات والدردشة والمكالمات وتحذيرات المندوبين تمشي مع بياناتك على Cloudflare، وحدها، وبلا مفتاح.</p>
      <LinkLines lines={lines} />
      <SessionsStatusList />
      <TeamSessionsTake idle="🔐 جلسة الجهاز تنتقل وحدها بعد تسجيل الدخول فيه، ومعها فحص كامل كل 30 دقيقة" />
      <LinkBackgroundToggle />
      {reads !== null && (
        <p className="settings-hint" data-tour="fb-reads">
          📊 Firebase اليوم من هذا الهاتف: <bdi dir="ltr">{reads.toLocaleString("en-US")}</bdi> من <bdi dir="ltr">{FREE_READS_PER_DAY.toLocaleString("en-US")}</bdi> قراءة (
          {Math.round(shareOf(reads) * 100)}٪). يتوقف وحده حين تُحدَّث كل الهواتف.
        </p>
      )}
    </section>
  );
}
