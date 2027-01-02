"use client";

import { useEffect } from "react";
import { contactRound } from "@/lib/contactSync";
import { appIsFrontNative, inLinkBg } from "@/lib/linkBackground";
import { tracked } from "@/lib/workSpans";
import { readOtherPage } from "./DeviceLinkRunner";

const FRONT_MS = 15_000;
const CLOSED_MS = 60_000;

/** 📇 Numbers for new customers, and their names in the contacts of his main phone (nothing changed → nothing is done). */
export function ContactRunner() {
  useEffect(() => {
    const bg = inLinkBg();
    let running = false;
    const turn = async () => {
      if (running || (bg ? appIsFrontNative() : document.visibilityState !== "visible")) return;
      running = true;
      try {
        if (bg) await readOtherPage(true);
        await tracked("أرقام الزبائن وجهات الاتصال", () => contactRound());
      } catch {
        // the next turn tries again
      } finally {
        running = false;
      }
    };
    void turn();
    const timer = window.setInterval(() => void turn(), bg ? CLOSED_MS : FRONT_MS);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
