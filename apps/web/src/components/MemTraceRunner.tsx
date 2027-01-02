"use client";

import { useEffect } from "react";
import { addSample, jsHeapSample, makeSample, MEM_EVERY_MS, MEM_KEY, parseMemTrace, type NativeMemory } from "@/lib/memTrace";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { quickTracked } from "@/lib/workSpans";

/** 📈 One memory sample a minute and when the app leaves the screen (lib/memTrace.ts) - read in ⚙️ ← 🩺 beside each exit. */
export function MemTraceRunner() {
  useEffect(() => {
    let stopped = false;
    const take = () =>
      void quickTracked("قياس الذاكرة", async () => {
        if (stopped) return;
        let native: NativeMemory | null = null;
        if (isRunningInAndroidApp()) {
          try {
            const { LocalBrowser } = await import("@starnet/local-browser-plugin");
            native = await LocalBrowser.memoryInfo();
          } catch {
            native = null; // an older build without the method: the JS heap alone is still kept
          }
        }
        const sample = makeSample(Date.now(), jsHeapSample(typeof performance === "undefined" ? undefined : performance), native, document.visibilityState === "hidden");
        try {
          window.localStorage.setItem(MEM_KEY, JSON.stringify(addSample(parseMemTrace(window.localStorage.getItem(MEM_KEY)), sample)));
        } catch {
          // storage full / unavailable: the trace just skips this minute
        }
      });
    const first = window.setTimeout(take, 5_000);
    const timer = window.setInterval(take, MEM_EVERY_MS);
    const onHide = () => document.visibilityState === "hidden" && take();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", take);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", take);
    };
  }, []);
  return null;
}
