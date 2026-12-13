"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { addLongTask, LONG_TASKS_KEY, parseLongTasks } from "@/lib/longTasks";
import { markWork, workDuring } from "@/lib/workSpans";
import { addSlowParse, installSlowParseWatch, keyOfText, parseSlowParses, SLOW_PARSES_KEY } from "@/lib/slowParse";

/** 🩺 Records the page's long tasks (lib/longTasks.ts) - shown in «🩺 فحص التعليق». Writes at most once every few seconds. */
export function LongTaskWatch() {
  // the page opening is work too: a screen builds its data in the first seconds (its own span, so a freeze there is named)
  const pathname = usePathname();
  useEffect(() => {
    markWork(`فتح صفحة ${pathname}`, 5000);
  }, [pathname]);
  useEffect(() => {
    markWork("فتح التطبيق", 20_000);
  }, []);
  useEffect(() => {
    // 🐢 a slow read of a big store is named (lib/slowParse.ts) - kept in memory, written a few seconds later (never inside the read)
    let pending: ReturnType<typeof parseSlowParses> | null = null;
    let timer = 0;
    installSlowParseWatch((text, ms) => {
      const ls = window.localStorage;
      const keys: string[] = [];
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k && k.startsWith("starnet")) keys.push(k);
      }
      const key = keyOfText(text, keys, (k) => ls.getItem(k), new Error().stack ?? "");
      pending = addSlowParse(pending ?? parseSlowParses(ls.getItem(SLOW_PARSES_KEY)), { at: Date.now(), key, chars: text.length, ms: Math.round(ms), page: window.location.pathname });
      if (!timer) {
        timer = window.setTimeout(() => {
          timer = 0;
          try {
            if (pending) ls.setItem(SLOW_PARSES_KEY, JSON.stringify(pending));
          } catch {
            // storage full: the probe is optional
          }
          pending = null;
        }, 4000);
      }
    });
  }, []);
  useEffect(() => {
    // what the browser itself saw (Chromium 123+): the kind of call and the script file - a fallback when no span fits
    const frames: { from: number; to: number; scripts: string[] }[] = [];
    let frameObserver: PerformanceObserver | null = null;
    try {
      if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame")) {
        frameObserver = new PerformanceObserver((entries) => {
          for (const e of entries.getEntries() as unknown as { startTime: number; duration: number; scripts?: { invoker?: string; sourceURL?: string; sourceFunctionName?: string; duration: number }[] }[]) {
            const top = [...(e.scripts ?? [])].sort((a, b) => b.duration - a.duration).slice(0, 2);
            frames.push({
              from: Math.round(performance.timeOrigin + e.startTime),
              to: Math.round(performance.timeOrigin + e.startTime + e.duration),
              scripts: top.map((x) => `${x.invoker ?? "?"} ${(x.sourceURL ?? "").split("/").pop()?.split("?")[0] ?? ""}${x.sourceFunctionName ? ` ${x.sourceFunctionName}` : ""}`.trim()),
            });
          }
          frames.splice(0, Math.max(0, frames.length - 30));
        });
        frameObserver.observe({ type: "long-animation-frame", buffered: true });
      }
    } catch {
      frameObserver = null;
    }
    const scriptsFor = (from: number, to: number) => frames.find((f) => f.from <= to && f.to >= from)?.scripts;
    if (typeof PerformanceObserver === "undefined" || !PerformanceObserver.supportedEntryTypes?.includes("longtask")) return () => frameObserver?.disconnect();
    let pending: ReturnType<typeof addLongTask> | null = null;
    let timer = 0;
    const flush = () => {
      timer = 0;
      if (!pending) return;
      try {
        window.localStorage.setItem(LONG_TASKS_KEY, JSON.stringify(pending));
      } catch {
        // stays
      }
      pending = null;
    };
    const observer = new PerformanceObserver((entries) => {
      let list = pending ?? parseLongTasks(window.localStorage.getItem(LONG_TASKS_KEY));
      for (const e of entries.getEntries()) {
        const from = Math.round(performance.timeOrigin + e.startTime);
        const to = Math.round(from + e.duration);
        const work = workDuring(from, to).slice(0, 6);
        const scripts = scriptsFor(from, to);
        list = addLongTask(list, { at: from, ms: Math.round(e.duration), page: window.location.pathname, ...(work.length ? { work } : {}), ...(scripts && scripts.length ? { scripts } : {}) });
      }
      pending = list;
      if (!timer) timer = window.setTimeout(flush, 5000);
    });
    observer.observe({ type: "longtask", buffered: true });
    return () => {
      frameObserver?.disconnect();
      observer.disconnect();
      if (timer) window.clearTimeout(timer);
      flush();
    };
  }, []);
  return null;
}
