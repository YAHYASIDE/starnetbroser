"use client";

import { useEffect, useState } from "react";
import { FOLLOW_UPS_CHANGED, loadFollowUps, type FollowUp } from "./followUps";
import { isRepWorkspace } from "./repMode";

/** 💬 The team's open conversations, live: re-read when one changes here, when «كلاص» wrote one behind the page, and when the app comes back. */
export function useFollowUps(): FollowUp[] {
  const [list, setList] = useState<FollowUp[]>([]);
  useEffect(() => {
    if (isRepWorkspace()) return;
    const read = () => setList(loadFollowUps());
    const onVisible = () => document.visibilityState === "visible" && read();
    read();
    window.addEventListener(FOLLOW_UPS_CHANGED, read);
    window.addEventListener("storage", read);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(FOLLOW_UPS_CHANGED, read);
      window.removeEventListener("storage", read);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return list;
}
