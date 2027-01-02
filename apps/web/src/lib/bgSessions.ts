/**
 * 🔐 The devices' Starlink sessions from the background page (`/linkbg`, the app closed): it has no Capacitor, so the phone's service gives it
 * its own small bridge (LinkBackgroundService.java `sessions`). His Dec 26 2026 answer: «أخذ جلسات الفريق… حتى والتطبيق مغلق».
 * Absent in an older build of the app: the sessions then wait for the app, as before.
 */

import type { SessionsByAccount } from "./accountBackup";

interface Bridge {
  sessions?(op: "export" | "import" | "check", arg: string, ticket: number): void;
  signInRun?(): string;
}
type Answer = { sessions?: SessionsByAccount; importedCount?: number; status?: string; error?: string };

/** A phone that never answers must not hold the round for good. */
export const BG_ANSWER_MS = 60_000;

const bridge = (): Bridge | null => (typeof window === "undefined" ? null : ((window as unknown as { StarnetLinkBg?: Bridge }).StarnetLinkBg ?? null));

export const hasBgSessions = (): boolean => typeof bridge()?.sessions === "function";

let ticket = 0;
const waiting = new Map<number, (answer: Answer) => void>();

function ask(op: "export" | "import" | "check", arg: string): Promise<Answer> {
  const to = bridge();
  if (typeof to?.sessions !== "function") return Promise.resolve({ error: "no bridge" });
  (window as unknown as { __starnetSessions?: (t: number, text: string) => void }).__starnetSessions ??= (t, text) => {
    let answer: Answer = { error: "unreadable" };
    try {
      answer = JSON.parse(text) as Answer;
    } catch {
      // said as an error
    }
    waiting.get(t)?.(answer);
  };
  const mine = ++ticket;
  return new Promise((resolve) => {
    const end = (answer: Answer) => {
      clearTimeout(timer);
      waiting.delete(mine);
      resolve(answer);
    };
    const timer = setTimeout(() => end({ error: "timeout" }), BG_ANSWER_MS);
    waiting.set(mine, end);
    try {
      to.sessions!(op, arg, mine);
    } catch {
      end({ error: "refused" });
    }
  });
}

export async function bgExportSessions(ids: string[]): Promise<{ sessions: SessionsByAccount; error?: string }> {
  const a = await ask("export", JSON.stringify(ids));
  return { sessions: a.sessions ?? {}, ...(a.error ? { error: a.error } : {}) };
}

export async function bgImportSessions(sessions: SessionsByAccount): Promise<{ ok: boolean; importedCount: number }> {
  const a = await ask("import", JSON.stringify(sessions));
  return { ok: !a.error, importedCount: a.importedCount ?? 0 };
}

export async function bgCheckSession(id: string): Promise<string> {
  return (await ask("check", id)).status ?? "unknown";
}

/** 🔑 The sign-in run as the phone keeps it (lib/signInRun.ts reads it); "{}" without the bridge. */
export function bgSignInRun(): string {
  try {
    return bridge()?.signInRun?.() ?? "{}";
  } catch {
    return "{}";
  }
}
