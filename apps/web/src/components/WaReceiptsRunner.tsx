"use client";

import { useEffect } from "react";
import { appIsFrontNative, inLinkBg } from "@/lib/linkBackground";
import { claimOwner, SHOTS_OWNER_KEY } from "@/lib/linkOwner";
import { isRepWorkspace } from "@/lib/repMode";
import { loadShotsSettings, shotsRound } from "@/lib/waReceiptsRun";
import { realRound } from "@/lib/waReceiptsDeps";
import { canReadShots } from "@/lib/waShots";
import { tracked } from "@/lib/workSpans";

const FRONT_MS = 20_000;
const CLOSED_MS = 60_000;
/** More pictures wait (the first reading): go on after a short rest, so the app stays quick. */
const MORE_MS = 3_000;
/** One round at a time in this page, whoever mounted the runner (the app, and the «لقطات التحويل» page: it starts at once there). */
let running = false;
export const SHOTS_NOW = "starnet:shots-now";

/**
 * 📥 «لقطات التحويل» (lib/waReceiptsRun.ts): reads the new WhatsApp pictures while the app is open, and in the background page with it closed.
 * One page at a time (lib/linkOwner.ts). Never on a rep's phone.
 */
export function WaReceiptsRunner() {
  useEffect(() => {
    if (!canReadShots() || isRepWorkspace()) return;
    const bg = inLinkBg();
    let stopped = false;
    let timer = 0;
    const later = (ms: number) => {
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(() => void turn(), ms);
    };
    const turn = async () => {
      if (running) return later(MORE_MS);
      let next = bg ? CLOSED_MS : FRONT_MS;
      const mine = bg ? !appIsFrontNative() : document.visibilityState === "visible";
      if (mine && loadShotsSettings()?.on && claimOwner(SHOTS_OWNER_KEY, bg ? "bg" : "app", Date.now())) {
        running = true;
        try {
          if ((await tracked("لقطات التحويل", () => shotsRound(realRound()))) > 0) next = MORE_MS;
        } catch {
          // the next turn tries again
        } finally {
          running = false;
        }
      }
      later(next);
    };
    const now = () => later(200);
    const onVisible = () => document.visibilityState === "visible" && now();
    now();
    window.addEventListener(SHOTS_NOW, now);
    if (!bg) document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener(SHOTS_NOW, now);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
