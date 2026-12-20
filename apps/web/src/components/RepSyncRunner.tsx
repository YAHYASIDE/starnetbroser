"use client";

import { useEffect } from "react";
import { lowNetOn } from "@/lib/lowNet";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { isRepWorkspace } from "@/lib/repMode";
import { runOwnerPull, runRepSend } from "@/lib/repSyncRun";
import { tracked } from "@/lib/workSpans";

const REP_EVERY_MS = 30_000;
const OWNER_EVERY_MS = 60_000;

/**
 * 🔄 The reps' Cloudflare sync, in the background: the rep's phone sends what changed on his devices (and their sessions) into
 * his own box; the operator's phone takes them out and applies them (lib/repSync.ts rules - devices and sessions only, never money).
 */
export function RepSyncRunner() {
  useEffect(() => {
    if (!isRunningInAndroidApp()) return;
    const rep = isRepWorkspace();
    let busy = false;
    const tick = async () => {
      if (busy || lowNetOn()) return;
      busy = true;
      try {
        await tracked(rep ? "repSyncSend" : "repSyncPull", async () => {
          if (rep) await runRepSend();
          else await runOwnerPull();
        });
      } catch {
        // tried again next round
      } finally {
        busy = false;
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), rep ? REP_EVERY_MS : OWNER_EVERY_MS);
    return () => window.clearInterval(id);
  }, []);
  return null;
}
