"use client";

import { useEffect } from "react";
import { requestDataReload } from "@/lib/dataReload";
import { appIsFrontNative, inLinkBg } from "@/lib/linkBackground";
import { LINE_EVENT, refreshMoneyLine, takeQuickOps } from "@/lib/moneyLineRun";
import { isRepWorkspace } from "@/lib/repMode";
import { canReadShots } from "@/lib/waShots";
import { tracked } from "@/lib/workSpans";
import { readOtherPage } from "./DeviceLinkRunner";

const FRONT_MS = 10_000;
const CLOSED_MS = 45_000;
/** The phone calls this the moment a bank's or the card's notification came (LinkBackgroundService.bankNews). */
export const BANK_NEWS = "starnet:bank-news";

/** 📌 Keeps «خط الرصيد» true: with the app open, and in the background page with it closed (no lock: it must follow at once
 * when he leaves the app; an operation written on the screen is handed by the phone to one page at a time). Never on a rep's phone. */
export function MoneyLineRunner() {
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
        // what the app wrote while it was open
        if (bg) await readOtherPage(true);
        await tracked("خط الرصيد", async () => {
          // ➕ what he wrote on the screen, first: the numbers then hold it
          const wrote = await takeQuickOps(() => readOtherPage(bg));
          if (wrote > 0 && !bg) requestDataReload();
          await refreshMoneyLine();
        });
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
    now();
    const timer = window.setInterval(now, bg ? CLOSED_MS : FRONT_MS);
    window.addEventListener(BANK_NEWS, now);
    window.addEventListener(LINE_EVENT, now);
    document.addEventListener("visibilitychange", now);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(BANK_NEWS, now);
      window.removeEventListener(LINE_EVENT, now);
      document.removeEventListener("visibilitychange", now);
    };
  }, []);
  return null;
}
