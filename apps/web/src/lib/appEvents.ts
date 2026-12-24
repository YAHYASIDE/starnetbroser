"use client";

import { LocalBrowser } from "@starnet/local-browser-plugin";
import { homeSearchHref } from "./homeActions";
import { addLocalEvent, drainAppEvents } from "./eventLog";
import { isRunningInAndroidApp } from "./localBrowser";
import { hasLinkBgBridge, inLinkBg } from "./linkBackground";
import { sendTelegramText } from "./telegram";

/** Where a tap on an event's notification lands. */
export const REPS_ROUTE = "/representatives";
export const REP_INBOX_ROUTE = "/representatives#rep-inbox";
export const PROMISES_ROUTE = "/tools#promises";
export const TELEGRAM_SETTINGS_ROUTE = "/settings";
export const KAST_ROUTE = "/starlink";
export const HOME_ROUTE = "/";

/** A device's card: the home screen searching for it. */
export function deviceRoute(deviceName: string): string {
  return deviceName.trim() ? homeSearchHref(deviceName.trim()) : HOME_ROUTE;
}

/** 🔔 The event in the phone's notification bar (first line = title); tapping it opens `route`.
 * Best effort - nothing happens outside the Android app or with notifications off. */
export async function notifyPhone(text: string, route: string = HOME_ROUTE): Promise<void> {
  if (!text.trim()) return;
  // 🔔 the background page (lib/linkBackground.ts) posts through the native bridge - no Capacitor there
  if (hasLinkBgBridge()) {
    try {
      (window as unknown as { StarnetLinkBg: { postAppEvent: (t: string, r: string) => boolean } }).StarnetLinkBg.postAppEvent(text, route);
    } catch {
      // the event itself still happened
    }
    return;
  }
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.postAppEvent({ text, route });
    // 🔔 Into the app's own list at once (the native side kept a copy - lib/eventLog.ts).
    void drainAppEvents();
  } catch {
    // An old app build without postAppEvent, or notifications off - the event itself still happened.
  }
}

/**
 * 📝 An event in the app's list - and, from the background page (the app is closed), in the phone's notification bar too (it lands
 * in the list from there, so it is never written twice). Dec 21 2026: the reps' sync runs in the background as well.
 */
export function announce(text: string, route: string = HOME_ROUTE, now = Date.now()): void {
  if (inLinkBg()) void notifyPhone(text, route);
  else addLocalEvent(text, route, now);
}

/** A rep's event for the operator: the Telegram bot and the phone's notification bar. */
export async function tellOwner(text: string, route: string = REPS_ROUTE): Promise<boolean> {
  void notifyPhone(text, route);
  return sendTelegramText(text);
}
