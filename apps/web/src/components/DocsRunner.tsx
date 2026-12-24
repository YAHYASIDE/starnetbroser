"use client";

import { useEffect } from "react";
import { pushAlertWatch } from "@/lib/alertWatchRun";
import { CF_HINTS_EVENT, cfHints, repDocsHint } from "@/lib/cfHints";
import { CHAT_LIVE_EVENT, chatView, DOCS_NOW_EVENT } from "@/lib/chatIncoming";
import { CHAT_PREFS_EVENT } from "@/lib/chatList";
import { lookAtDocs } from "@/lib/docsRound";
import { DOCS_WHO_EVENT, loadDocsSeen } from "@/lib/docsState";
import { lowNetOn } from "@/lib/lowNet";
import { loadRepMode } from "@/lib/repDeviceTransfer";
import { REP_LINK_EVENT } from "@/lib/repLinkState";
import { TEAM_FIREBASE_EVENT } from "@/lib/teamFirebase";
import { quickTracked } from "@/lib/workSpans";

/** The chat page is in front: a look this often, and slower once nothing came for a while. */
const CHAT_MS = 2_500;
const CHAT_QUIET_MS = 5_000;
const QUIET_AFTER_MS = 2 * 60_000;
/** Elsewhere in the app the team's round tells that something came (cfHints.ts); this is only for when it does not. */
const ELSE_MS = 30_000;
/** A rep's phone: his link's round is rarer than the team's, and a call must ring while it rings. */
const REP_ELSE_MS = 10_000;
/** 📶 His «weak internet» button. */
const LOW_NET_MS = 60_000;
const LOW_NET_CHAT_MS = 10_000;
/** The round's word is taken for this long (a rep's round is every 15 s: between two of them he is asked anyway). */
const HINT_MS = 45_000;
const REP_HINT_MS = 3_000;

/**
 * 🗂️ The chat, the reps' warnings and the team's sessions over Cloudflare, while the app is in front (lib/docsRound.ts): the look goes when the
 * sync's own round says that something new is there - within seconds, and without asking when nothing is. With the chat open it looks every few
 * seconds by itself.
 */
export function DocsRunner() {
  useEffect(() => {
    let busy = false;
    let again = false;
    let timer = 0;
    let lastCame = Date.now();
    /** (A rep's phone) his space's number at the last look. */
    let repSeen = -1;
    let live = new Set<string>();

    const plan = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      const quiet = Date.now() - lastCame > QUIET_AFTER_MS;
      const elsewhere = lowNetOn() ? LOW_NET_MS : loadRepMode() ? REP_ELSE_MS : ELSE_MS;
      timer = window.setTimeout(tick, chatView.open ? (lowNetOn() ? LOW_NET_CHAT_MS : quiet ? CHAT_QUIET_MS : CHAT_MS) : elsewhere);
    };
    /** The round said, just now, that nothing new is there. */
    const nothingNew = (maxAgeMs = HINT_MS): boolean => {
      if (loadRepMode()) return repDocsHint(maxAgeMs) === repSeen;
      const hints = cfHints(maxAgeMs);
      return hints !== null && hints.d === loadDocsSeen().top;
    };
    const tell = (convs: string[]) => {
      const now = new Set(convs);
      for (const conv of new Set([...live, ...now])) window.dispatchEvent(new CustomEvent(CHAT_LIVE_EVENT, { detail: { conv, live: now.has(conv) } }));
      live = now;
    };
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      const hint = repDocsHint(HINT_MS);
      try {
        const got = await quickTracked("الدردشة والتحذيرات", () => lookAtDocs());
        if (got.ok && hint !== null) repSeen = hint;
        if (got.came > 0) lastCame = Date.now();
        tell(got.ok ? got.convs : []);
      } catch {
        tell([]);
      } finally {
        busy = false;
        if (again) {
          again = false;
          void look();
        } else plan();
      }
    };
    const tick = () => {
      if (!chatView.open && nothingNew(loadRepMode() ? REP_HINT_MS : HINT_MS)) plan();
      else void look();
    };
    const onHint = () => !nothingNew() && void look();
    const onVisible = () => (document.visibilityState === "visible" ? void look() : window.clearTimeout(timer));
    const onNow = () => {
      lastCame = Date.now();
      void look();
    };
    // 🔴🟡 the phone's own service watches the same places while the app is closed: told where again when a phone came to the new way, a rep was
    // linked, a conversation was muted, or the older switch moved
    let toWatch = 0;
    const watch = () => {
      window.clearTimeout(toWatch);
      toWatch = window.setTimeout(() => void pushAlertWatch().catch(() => undefined), 2_000);
    };
    const onRepLink = (e: Event) => (e as CustomEvent<unknown>).detail !== "tick" && watch();
    void look().finally(watch);
    window.addEventListener(DOCS_WHO_EVENT, watch);
    window.addEventListener(TEAM_FIREBASE_EVENT, watch);
    window.addEventListener(CHAT_PREFS_EVENT, watch);
    window.addEventListener(REP_LINK_EVENT, onRepLink);
    window.addEventListener(CF_HINTS_EVENT, onHint);
    window.addEventListener(DOCS_NOW_EVENT, onNow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(toWatch);
      window.removeEventListener(DOCS_WHO_EVENT, watch);
      window.removeEventListener(TEAM_FIREBASE_EVENT, watch);
      window.removeEventListener(CHAT_PREFS_EVENT, watch);
      window.removeEventListener(REP_LINK_EVENT, onRepLink);
      window.removeEventListener(CF_HINTS_EVENT, onHint);
      window.removeEventListener(DOCS_NOW_EVENT, onNow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
