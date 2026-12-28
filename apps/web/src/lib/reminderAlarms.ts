"use client";

import { LocalNotifications } from "@capacitor/local-notifications";
import { LocalBrowser } from "@starnet/local-browser-plugin";
import { isRunningInAndroidApp } from "./localBrowser";
import { hasLinkBgBridge } from "./linkBackground";
import { loadMyReminders, reminderAlarms } from "./myReminders";
import { isRepWorkspace } from "./repMode";

/**
 * ⏰ This phone's alarms for the team's reminders (lib/myReminders.ts): set to exactly the open ones. The alarms are Android's
 * own (DeviceReminderReceiver), so they ring with the app closed and after a restart. The background page sets them too when a
 * reminder comes from another phone while the app is closed («الفريق يعمل في الخلفية»). A rep's phone holds none.
 */
export async function syncReminderAlarms(): Promise<void> {
  const reminders = isRepWorkspace() ? [] : reminderAlarms(loadMyReminders());
  try {
    if (hasLinkBgBridge()) {
      (window as unknown as { StarnetLinkBg: { setSharedReminders?: (json: string) => void } }).StarnetLinkBg.setSharedReminders?.(JSON.stringify(reminders));
      return;
    }
    if (isRunningInAndroidApp()) await LocalBrowser.setSharedReminders({ reminders });
  } catch {
    // an older app build: the reminder still waits on the home page
  }
}

/** Asks once for Android's notification permission. False = notifications are off, nothing can ring. */
export async function reminderCanRing(): Promise<boolean> {
  if (!isRunningInAndroidApp()) return true;
  try {
    let permission = await LocalNotifications.checkPermissions();
    if (permission.display === "prompt" || permission.display === "prompt-with-rationale") permission = await LocalNotifications.requestPermissions();
    return permission.display === "granted";
  } catch {
    return true;
  }
}
