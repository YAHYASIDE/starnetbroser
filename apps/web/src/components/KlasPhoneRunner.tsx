"use client";

import { useEffect } from "react";
import { savedToDisk } from "@/lib/bigStorage";
import { askPhone, phoneHere } from "@/lib/klasPhone";
import { phoneRounds } from "@/lib/klasPhoneRun";
import { isRepWorkspace } from "@/lib/repMode";
import { readOtherPage } from "./DeviceLinkRunner";

/** LinkBackgroundService.klasTask / klasStop. */
const TASK = "starnet:klas-task";
const STOP = "starnet:klas-stop";

/** 📱 «كلاص» over the other apps, in the hidden page: takes the job he gave on the button at once (no waiting like the other parts - he is watching). */
export function KlasPhoneRunner() {
  useEffect(() => {
    if (!phoneHere() || isRepWorkspace()) return;
    let running = false;
    let again = false;
    let stopper = new AbortController();
    const go = async () => {
      if (running) return void (again = true);
      running = true;
      try {
        do {
          again = false;
          await phoneRounds({ phone: askPhone, before: () => readOtherPage(true), saved: async () => void (await savedToDisk()) }, () => (stopper = new AbortController()).signal);
        } while (again);
      } finally {
        running = false;
      }
    };
    const task = () => void go();
    const stop = () => stopper.abort();
    window.addEventListener(TASK, task);
    window.addEventListener(STOP, stop);
    task();
    return () => {
      window.removeEventListener(TASK, task);
      window.removeEventListener(STOP, stop);
      stopper.abort();
    };
  }, []);
  return null;
}
