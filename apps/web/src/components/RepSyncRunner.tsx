"use client";

import { useEffect } from "react";
import { isIdle, readOtherPage, SAVED_HERE_EVENT, TEAM_SENT_EVENT, teamRoundNow } from "@/components/DeviceLinkRunner";
import { bigStore } from "@/lib/bigStorage";
import { CF_HINTS_EVENT, cfHints } from "@/lib/cfHints";
import { requestDataReload } from "@/lib/dataReload";
import { appIsFrontNative, inLinkBg, LINK_BG_WROTE_KEY, loadLinkBackgroundWanted, REP_BG_AUTO_KEY, repBackgroundAutoDue, saveLinkBackgroundWanted } from "@/lib/linkBackground";
import { applyLinkBackground } from "@/lib/linkBackgroundNative";
import { claimOwner, REP_SYNC_OWNER_KEY } from "@/lib/linkOwner";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { lowNetOn } from "@/lib/lowNet";
import { loadRepCopy } from "@/lib/repCopy";
import { loadRepMode } from "@/lib/repDeviceTransfer";
import { runRepLinkRound } from "@/lib/repLinkPhone";
import { REP_LINK_NOW_EVENT } from "@/lib/repLinkState";
import { runRepTeamRound } from "@/lib/repLinkTeam";
import { dayLimitHit, hintsAgeMs, noteMoved, OLD_REP_MS, oldBoxDue, paceMs, quietMs } from "@/lib/repSyncPace";
import { runOwnerPull, runRepDrops, runRepTick } from "@/lib/repSyncRun";
import { loadRepSyncTokens, REP_TEAM_NOW_EVENT, repOnLink } from "@/lib/repSyncStore";
import { ACCOUNTS_KEY, CLIENTS_KEY } from "@/lib/repWorkspace";
import { tracked } from "@/lib/workSpans";

/** 📲 The rep's phone: the background service on once, when his link arrives (lib/linkBackground.ts). */
function repBackgroundOnce(): void {
  try {
    if (!repBackgroundAutoDue(Boolean(loadRepCopy()?.repSync), window.localStorage.getItem(REP_BG_AUTO_KEY))) return;
    window.localStorage.setItem(REP_BG_AUTO_KEY, "1");
    if (!loadLinkBackgroundWanted()) saveLinkBackgroundWanted(true);
    void applyLinkBackground();
  } catch {
    // storage unavailable - tried again on the next round
  }
}

/** 👀 The background page changed the data: the app reads it again when it comes back (the same marker as the team link's). */
async function tellTheApp(): Promise<void> {
  await bigStore()
    ?.flush()
    .catch(() => false);
  try {
    window.localStorage.setItem(LINK_BG_WROTE_KEY, String(Date.now()));
  } catch {
    // the next change writes it again
  }
}

/** A save goes this soon after (several in a row: once), and never sooner than this after the round before it. */
const SAVED_AFTER_MS = 1_200;
const SAVED_GAP_MS = 5_000;

/** The reps' round waits at most this long for the team's own to end (a slow line). */
const TEAM_ROUND_WAIT_MS = 10_000;

/** Why a round is asked for before its time. */
interface Ask {
  now?: boolean;
  /** He came back to the app. */
  back?: boolean;
  /** The operator decided something a rep waits for. */
  soon?: boolean;
}

/**
 * 🔄 The reps' link with the operator, without a bot or a file (his Dec 24 2026 «إصلاح شامل… لتكون دقيقة وبدون البوت»). On a rep's phone:
 * lib/repLinkPhone.ts; on the operator's phones: lib/repLinkTeam.ts. The first version (lib/repSyncRun.ts) goes on beside it for the side whose
 * app is not updated yet.
 * 🔔 One path with the team link (his Dec 21 2026 choice): it also runs in the background page (`/linkbg`) with the app closed - everything
 * but the Starlink sign-ins (only the app reaches the devices' browsers). The app in front does the work while it is up.
 */
export function RepSyncRunner() {
  useEffect(() => {
    const bg = inLinkBg();
    if (!bg && !isRunningInAndroidApp()) return;
    let busy = false;
    let again: Ask | null = null;
    let last = 0;
    /** The first version's last round, and what its box held then. */
    let oldAt = 0;
    let oldSeen: number | null = null;
    /** Something changed under the open screen: it reads again once he pauses. */
    let reload = false;
    let failed = false;
    // the app came to the screen: it goes on from here (never both pages at once - they share one storage)
    const stop = () => bg && appIsFrontNative();

    const repRound = async (ask: Ask): Promise<boolean> => {
      const light = lowNetOn();
      const round = await runRepLinkRound({ background: bg, idle: isIdle, back: Boolean(ask.back), light, stop });
      // (one that failed is tried again soon, as if something moved - a failure that lasts does not keep his phone asking all day)
      if (round.changed || round.sent > 0 || (round.error && !failed)) noteMoved();
      failed = Boolean(round.error);
      // the operator's phones do not speak the second version yet
      if (round.v2 || round.skipped === "no-link" || light || Date.now() - oldAt < OLD_REP_MS) return round.changed;
      oldAt = Date.now();
      return (await runRepTick({ background: bg })).changed || round.changed;
    };

    const teamRound = async (ask: Ask): Promise<boolean> => {
      await runRepDrops();
      const round = await runRepTeamRound({ background: bg, soon: Boolean(ask.soon), stop });
      const hint = cfHints(hintsAgeMs(bg))?.b ?? null;
      const oldReps = Object.keys(loadRepSyncTokens()).some((id) => !repOnLink(id));
      if (round.skipped === "no-cloudflare" || lowNetOn() || stop() || !oldBoxDue({ hint, seen: oldSeen, sinceMs: Date.now() - oldAt, oldReps })) return round.changed;
      oldAt = Date.now();
      oldSeen = hint;
      return (await runOwnerPull(new Date(), { background: bg })).handled > 0 || round.changed;
    };

    const tick = async (ask: Ask = {}) => {
      if (busy) {
        if (ask.now) again = { ...again, ...ask };
        return;
      }
      // asked at every round: a phone can become a rep's (or stop being one) while the app is open
      const rep = loadRepMode() !== null;
      if (!ask.now && Date.now() - last < paceMs({ rep, bg, lowNet: lowNetOn(), quietMs: quietMs(), limited: dayLimitHit() })) return;
      if (bg) {
        // the app is up (it does the work itself), and never while the app's beat is fresh (lib/linkOwner.ts)
        if (appIsFrontNative() || !claimOwner(REP_SYNC_OWNER_KEY, "bg", Date.now())) return;
      } else {
        if (rep) repBackgroundOnce();
        // hidden with the background service on: the background page does it (never both at once)
        if (document.visibilityState !== "visible" && loadLinkBackgroundWanted()) return;
      }
      busy = true;
      last = Date.now();
      try {
        const team = rep ? null : teamRoundNow();
        if (team) await Promise.race([team, new Promise((resolve) => window.setTimeout(resolve, TEAM_ROUND_WAIT_MS))]);
        // 🔄 what the other page wrote since is read first (a round must never go on from an older copy of the data)
        await readOtherPage(bg);
        const changed = await tracked(rep ? "repSyncSend" : "repSyncPull", () => (rep ? repRound(ask) : teamRound(ask)));
        if (changed) {
          if (bg) await tellTheApp();
          else reload = true;
        }
      } catch {
        // tried again next round
      } finally {
        busy = false;
        if (again) {
          const next = again;
          again = null;
          window.setTimeout(() => void tick(next), 50);
        }
      }
      showChanges();
    };
    const showChanges = () => {
      if (!reload || !isIdle()) return;
      reload = false;
      requestDataReload();
    };

    // 🔒 the app in front beats every 20 s: the background page stays out while it is up (both share one storage)
    const beat = () => {
      if (!bg && document.visibilityState === "visible") claimOwner(REP_SYNC_OWNER_KEY, "app", Date.now());
    };
    beat();
    void tick({ now: true, back: true });
    const id = window.setInterval(() => {
      showChanges();
      void tick();
    }, 5_000);
    const beatId = bg ? 0 : window.setInterval(beat, 20_000);
    // 🔑 back in the app (e.g. from a device's browser he signed into): a round at once - its session goes now
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      beat();
      void tick({ now: true, back: true });
    };
    // 🔔 the server has something new for the reps' link (it came with the answer of the team's own round), or a save here must go now
    const onHints = () => {
      if (loadRepMode() === null) void tick({ now: true });
    };
    const onNow = () => {
      noteMoved();
      void tick({ now: true });
    };
    const onSoon = () => void tick({ now: true, soon: true });
    // 💾 what was just saved does not wait for the next round: a device the rep added goes to the operator, and what the operator changed goes to
    // the rep once the team has it (what a round itself writes asks for nothing)
    let savedTimer = 0;
    const saved = () => {
      window.clearTimeout(savedTimer);
      savedTimer = window.setTimeout(() => void tick({ now: true }), Math.max(SAVED_AFTER_MS, last + SAVED_GAP_MS - Date.now()));
    };
    const onSaved = (event: Event) => {
      const key = (event as CustomEvent<string>).detail;
      if (!busy && (key === ACCOUNTS_KEY || key === CLIENTS_KEY) && !lowNetOn() && loadRepMode() !== null) saved();
    };
    const onSent = () => {
      if (!lowNetOn() && loadRepMode() === null && Object.keys(loadRepSyncTokens()).length > 0) saved();
    };
    if (!bg) document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(CF_HINTS_EVENT, onHints);
    window.addEventListener(REP_LINK_NOW_EVENT, onNow);
    window.addEventListener(REP_TEAM_NOW_EVENT, onSoon);
    window.addEventListener(SAVED_HERE_EVENT, onSaved);
    window.addEventListener(TEAM_SENT_EVENT, onSent);
    return () => {
      window.clearTimeout(savedTimer);
      window.clearInterval(id);
      if (beatId) window.clearInterval(beatId);
      if (!bg) document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(CF_HINTS_EVENT, onHints);
      window.removeEventListener(REP_LINK_NOW_EVENT, onNow);
      window.removeEventListener(REP_TEAM_NOW_EVENT, onSoon);
      window.removeEventListener(SAVED_HERE_EVENT, onSaved);
      window.removeEventListener(TEAM_SENT_EVENT, onSent);
    };
  }, []);
  return null;
}
