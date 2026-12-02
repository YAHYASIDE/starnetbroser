"use client";

import { useEffect } from "react";
import { addLongTask, LONG_TASKS_KEY, parseLongTasks } from "@/lib/longTasks";

/** 🩺 Records the page's long tasks (lib/longTasks.ts) - shown in «🩺 فحص التعليق». Writes at most once every few seconds. */
export function LongTaskWatch() {
  useEffect(() => {
    if (typeof PerformanceObserver === "undefined" || !PerformanceObserver.supportedEntryTypes?.includes("longtask")) return;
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
      for (const e of entries.getEntries()) list = addLongTask(list, { at: Math.round(performance.timeOrigin + e.startTime), ms: Math.round(e.duration), page: window.location.pathname });
      pending = list;
      if (!timer) timer = window.setTimeout(flush, 5000);
    });
    observer.observe({ type: "longtask", buffered: true });
    return () => {
      observer.disconnect();
      if (timer) window.clearTimeout(timer);
      flush();
    };
  }, []);
  return null;
}
