"use client";

import { useEffect } from "react";
import { DATA_RELOAD_EVENT } from "@/lib/dataReload";
import { MY_REMINDERS_CHANGED } from "@/lib/myReminders";
import { syncReminderAlarms } from "@/lib/reminderAlarms";

/** ⏰ Keeps this phone's alarms on the team's open reminders (lib/reminderAlarms.ts): at the start, when one is written, ended or
 * put off here, and when the team's data comes in - also in the background page, with the app closed. */
export function ReminderAlarmRunner() {
  useEffect(() => {
    const sync = () => void syncReminderAlarms();
    const onVisible = () => document.visibilityState === "visible" && sync();
    sync();
    window.addEventListener(MY_REMINDERS_CHANGED, sync);
    window.addEventListener(DATA_RELOAD_EVENT, sync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(MY_REMINDERS_CHANGED, sync);
      window.removeEventListener(DATA_RELOAD_EVENT, sync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}
