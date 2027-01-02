"use client";

import { useEffect, useState } from "react";
import { TEAM_SESSIONS_EVENT, TEAM_SESSIONS_NOW_EVENT, TEAM_SESSIONS_PROGRESS_EVENT } from "@/components/DeviceLinkRunner";
import { LinkProgress } from "@/components/LinkProgress";
import { SignInRunSheet } from "@/components/SignInRunSheet";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { demoAccounts } from "@/lib/demoData";
import { MISSING_REASON_TEXT, sessionsNoteText, type MissingReason, type SessionRoundResult } from "@/lib/teamSessions";

/** 📥 «خذ جلسات الفريق»: the button, how far it is, what the last round did, and the devices still signed out here with the reason. `idle` = said before any round. */
export function TeamSessionsTake({ idle }: { idle: string }) {
  const [note, setNote] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [signIn, setSignIn] = useState(false);
  const [missing, setMissing] = useState<{ id: string; reason: MissingReason }[]>([]);

  useEffect(() => {
    const onDone = (e: Event) => {
      const r = (e as CustomEvent<SessionRoundResult>).detail;
      setNote(sessionsNoteText(r));
      setProgress(null);
      setMissing(r.missing ?? []);
    };
    const onProgress = (e: Event) => setProgress((e as CustomEvent<{ done: number; total: number }>).detail);
    window.addEventListener(TEAM_SESSIONS_EVENT, onDone);
    window.addEventListener(TEAM_SESSIONS_PROGRESS_EVENT, onProgress);
    return () => {
      window.removeEventListener(TEAM_SESSIONS_EVENT, onDone);
      window.removeEventListener(TEAM_SESSIONS_PROGRESS_EVENT, onProgress);
    };
  }, []);

  function take() {
    if (!window.confirm("يبحث في كل هواتف الفريق عن جلسة لكل جهاز، ويأخذ الجلسة الحيّة إن كانت هنا بلا دخول. الجهاز المسجّل هنا لا يُستبدل إلا بجلسة أحدث وحيّة من الفريق، ولا تُكتب جلسة فارغة أبدًا. متابعة؟")) return;
    setNote("⏳ يأخذ الجلسات…");
    window.dispatchEvent(new Event(TEAM_SESSIONS_NOW_EVENT));
  }

  return (
    <>
      <div className="live-sync-status">
        <span>{note ?? idle}</span>
        <button type="button" className="text-action" data-tour="team-sessions-take" onClick={take}>
          📥 خذ جلسات الفريق
        </button>
      </div>
      {progress && progress.total > 0 && <LinkProgress label="🔐 نقل الجلسات" done={progress.done} total={progress.total} />}
      {missing.length > 0 && !progress && <MissingSessions missing={missing} />}
      <button type="button" className="dialog-secondary" data-tour="sign-in-run" onClick={() => setSignIn(true)}>
        🔑 أعد تسجيل الدخول تلقائيًا
      </button>
      {signIn && <SignInRunSheet onClose={() => setSignIn(false)} />}
    </>
  );
}

/** 📵 The devices still signed out here after the sessions round, by name, and why. */
function MissingSessions({ missing }: { missing: { id: string; reason: MissingReason }[] }) {
  const names = new Map(loadDemoAccounts(demoAccounts).map((a) => [a.id, a.name || a.starlinkAccountEmail || a.id]));
  return (
    <details className="device-link-conflicts device-link-missing">
      <summary>📵 أجهزة بلا دخول هنا ({missing.length})</summary>
      <ul>
        {missing.slice(0, 300).map((m) => (
          <li key={m.id}>
            <b>{names.get(m.id) ?? m.id}</b>: {MISSING_REASON_TEXT[m.reason]}
          </li>
        ))}
      </ul>
    </details>
  );
}
