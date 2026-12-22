"use client";

import { useEffect } from "react";
import { readOtherPage } from "@/components/DeviceLinkRunner";
import { partsOff } from "@/lib/backgroundParts";
import { bigStore } from "@/lib/bigStorage";
import { appIsFrontNative, inLinkBg, LINK_BG_WROTE_KEY, loadLinkBackgroundWanted, REP_BG_AUTO_KEY, repBackgroundAutoDue, saveLinkBackgroundWanted } from "@/lib/linkBackground";
import { applyLinkBackground } from "@/lib/linkBackgroundNative";
import { claimOwner, REP_SYNC_OWNER_KEY } from "@/lib/linkOwner";
import { lowNetOn } from "@/lib/lowNet";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { loadRepCopy } from "@/lib/repCopy";
import { isRepWorkspace } from "@/lib/repMode";
import { runOwnerPull, runRepTick } from "@/lib/repSyncRun";
import { tracked } from "@/lib/workSpans";

const REP_EVERY_MS = 45_000;
const OWNER_EVERY_MS = 60_000;

/** 📲 The rep's phone: the background service on once, when his copy brings the sync link (lib/linkBackground.ts). */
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
    .catch(() => undefined);
  try {
    window.localStorage.setItem(LINK_BG_WROTE_KEY, String(Date.now()));
  } catch {
    // the next change writes it again
  }
}

/**
 * 🔄 The reps' Cloudflare sync: the rep's phone sends what changed on his devices (and their sessions) into his own box; the
 * operator's phone takes them out and applies them (lib/repSync.ts rules - devices, customers and sessions only, never money).
 * 🔔 One path with the team link (his Dec 21 2026 choice): it also runs in the background page (`/linkbg`) with the app closed -
 * records, customers, renewals and the rep's inbox go at once; the Starlink sessions wait for the app (only it reaches the browsers).
 * The app in front does the work while it is up; the background page only while it is not.
 */
export function RepSyncRunner() {
  useEffect(() => {
    const bg = inLinkBg();
    if (!bg && !isRunningInAndroidApp()) return;
    const rep = isRepWorkspace();
    let busy = false;
    const tick = async () => {
      if (busy || lowNetOn()) return;
      if (bg) {
        // the app is up (it syncs itself), or he paused the reps' jobs; and never while the app's beat is fresh (lib/linkOwner.ts)
        if (appIsFrontNative() || partsOff().includes("reps") || !claimOwner(REP_SYNC_OWNER_KEY, "bg", Date.now())) return;
      } else {
        if (rep) repBackgroundOnce();
        // hidden with the background service on: the background page does it (never both at once)
        if (document.visibilityState !== "visible" && loadLinkBackgroundWanted()) return;
      }
      busy = true;
      try {
        // 🔄 the background page reads what the app wrote since (it would send / compare with the copy it loaded at start)
        if (bg) await readOtherPage(true);
        const changed = await tracked(rep ? "repSyncSend" : "repSyncPull", async () =>
          rep ? (await runRepTick({ background: bg })).changed : (await runOwnerPull(new Date(), { background: bg })).handled > 0,
        );
        if (bg && changed) await tellTheApp();
      } catch {
        // tried again next round
      } finally {
        busy = false;
      }
    };
    // 🔒 the app in front beats every 20 s: the background page stays out while it is up (both share one storage)
    const beat = () => {
      if (!bg && document.visibilityState === "visible") claimOwner(REP_SYNC_OWNER_KEY, "app", Date.now());
    };
    beat();
    void tick();
    const id = window.setInterval(() => void tick(), rep ? REP_EVERY_MS : OWNER_EVERY_MS);
    const beatId = bg ? 0 : window.setInterval(beat, 20_000);
    // 🔑 back in the app (e.g. from a device's browser he signed into): a round at once - its session goes now, not 45 s later
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      beat();
      void tick();
    };
    if (!bg) document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      if (beatId) window.clearInterval(beatId);
      if (!bg) document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
