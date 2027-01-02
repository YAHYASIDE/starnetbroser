"use client";

import { useEffect, useState } from "react";
import { loadMyReminders, MY_REMINDERS_CHANGED, type MyReminder } from "./myReminders";
import { isRepWorkspace } from "./repMode";

/** ⏰ The team's reminders, live: re-read when one changes here and when the app comes back (a new day). Data coming from
 * another phone remounts the page (lib/dataReload.ts). Always empty on a rep's phone. */
export function useMyReminders(): MyReminder[] {
  const [list, setList] = useState<MyReminder[]>([]);
  useEffect(() => {
    if (isRepWorkspace()) return;
    const read = () => setList(loadMyReminders());
    const onVisible = () => document.visibilityState === "visible" && read();
    read();
    window.addEventListener(MY_REMINDERS_CHANGED, read);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(MY_REMINDERS_CHANGED, read);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return list;
}
