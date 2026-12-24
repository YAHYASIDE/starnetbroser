"use client";

import { useEffect, useState } from "react";
import { TEAM_SESSIONS_EVENT } from "@/components/DeviceLinkRunner";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { browserLinkStorage } from "@/lib/deviceLink";
import { parseSessionsStatus, SESSIONS_STATUS_KEY, statusLines } from "@/lib/sessionsStatus";
import { namedInterval } from "@/lib/workSpans";

/** 🔐 What the last sessions rounds did on this phone (lib/sessionsStatus.ts): last sent, last taken, and where a round stopped. */
export function SessionsStatusList() {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    const read = () => {
      const status = parseSessionsStatus(browserLinkStorage().getSetting(SESSIONS_STATUS_KEY));
      // device names only when a take failed (the devices' text is big - never parsed for nothing)
      let names: Record<string, string> | null = null;
      const name = (id: string) => {
        names ??= Object.fromEntries(loadDemoAccounts([]).map((a) => [a.id, a.name || a.id]));
        return names[id] ?? id;
      };
      setLines(statusLines(status, Date.now(), (status.take?.failures.length ?? 0) > 0 ? name : (id) => id));
    };
    read();
    const timer = namedInterval("حالة جلسات الفريق", read, 6000);
    window.addEventListener(TEAM_SESSIONS_EVENT, read);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(TEAM_SESSIONS_EVENT, read);
    };
  }, []);
  return (
    <div className="sessions-status" data-tour="sessions-status">
      <strong>🔐 حالة جلسات الأجهزة بين الهواتف</strong>
      <ul className="fb-reads-list">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
