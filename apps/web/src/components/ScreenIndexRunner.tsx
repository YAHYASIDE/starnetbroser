"use client";

import { useEffect } from "react";
import { appIsFrontNative, inLinkBg } from "@/lib/linkBackground";
import { sealOldClaudeKey } from "@/lib/claudeKey";
import { refreshScreenIndex } from "@/lib/screenIndexRun";
import { tracked } from "@/lib/workSpans";
import { readOtherPage } from "./DeviceLinkRunner";

const EVERY_MS = 120_000;

/** 👁 Keeps the list the floating «كلاص» searches fresh: when he leaves the app, and every two minutes (nothing changed → nothing is done). */
export function ScreenIndexRunner() {
  useEffect(() => {
    const bg = inLinkBg();
    let running = false;
    const turn = async () => {
      if (running || (bg && appIsFrontNative())) return;
      running = true;
      try {
        if (bg) await readOtherPage(true);
        await tracked("كلاص: قائمة الأجهزة", () => refreshScreenIndex());
      } catch {
        // the next turn tries again
      } finally {
        running = false;
      }
    };
    // 🔐 a Claude key kept the old way goes into the phone's vault
    if (!bg) void sealOldClaudeKey();
    void turn();
    const timer = window.setInterval(() => void turn(), EVERY_MS);
    const left = () => document.visibilityState === "hidden" && !bg && void turn();
    document.addEventListener("visibilitychange", left);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", left);
    };
  }, []);
  return null;
}
