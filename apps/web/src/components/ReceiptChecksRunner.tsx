"use client";

import { useEffect } from "react";
import { requestDataReload } from "@/lib/dataReload";
import { appIsFrontNative, inLinkBg } from "@/lib/linkBackground";
import { receiptChecksRound } from "@/lib/receiptChecksRun";
import { isRepWorkspace } from "@/lib/repMode";
import { canReadShots } from "@/lib/waShots";
import { tracked } from "@/lib/workSpans";
import { readOtherPage } from "./DeviceLinkRunner";

const FRONT_MS = 10_000;
const CLOSED_MS = 30_000;
/** The phone calls this the moment a receipt was checked (LinkBackgroundService.receiptChecked). */
const CHECKED = "starnet:receipt-checked";
/** After a check the team's round goes at once; what it brings back is looked for soon after. */
const TEAM_ANSWER_MS = [4_000, 12_000];

/** 🧾 Keeps the receipts checked on «كلاص» for the team, and the phone's list of known ones fresh - with the app open, and closed in the background page. */
export function ReceiptChecksRunner() {
  useEffect(() => {
    if (!canReadShots() || isRepWorkspace()) return;
    const bg = inLinkBg();
    let running = false;
    let again = false;
    const turn = async () => {
      if (running) return void (again = true);
      if (bg ? appIsFrontNative() : document.visibilityState !== "visible") return;
      running = true;
      try {
        if (bg) await readOtherPage(true);
        const kept = await tracked("فحص الإيصالات", () => receiptChecksRound(() => readOtherPage(bg)));
        if (kept > 0 && !bg) requestDataReload();
      } catch {
        // the next turn tries again
      } finally {
        running = false;
      }
      if (again) {
        again = false;
        void turn();
      }
    };
    const now = () => void turn();
    const timers = new Set<number>();
    const checked = () => {
      now();
      for (const ms of TEAM_ANSWER_MS) timers.add(window.setTimeout(now, ms));
    };
    now();
    const timer = window.setInterval(now, bg ? CLOSED_MS : FRONT_MS);
    window.addEventListener(CHECKED, checked);
    document.addEventListener("visibilitychange", now);
    return () => {
      window.clearInterval(timer);
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener(CHECKED, checked);
      document.removeEventListener("visibilitychange", now);
    };
  }, []);
  return null;
}
