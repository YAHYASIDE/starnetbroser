"use client";

import { useEffect } from "react";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { listAccounts } from "@/lib/apiClient";
import { isDemoMode } from "@/lib/settingsStore";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { getAutoBackupLastRun, getAutoBackupPassword, isAutoBackupDue } from "@/lib/autoBackup";
import { runAutoBackup } from "@/lib/autoBackupRunner";
import { runDriveBackup } from "@/lib/driveBackupRunner";
import { getDriveEmail, getDriveLastUpload, isDriveLinked, isDriveUploadDue } from "@/lib/driveBackup";
import { isRunningInAndroidApp } from "@/lib/localBrowser";
import { lowNetOn } from "@/lib/lowNet";
import { isRunning } from "@/lib/singleFlight";
import { notifyPhone } from "@/lib/appEvents";
import { backupWanted, RECHECK_UNCHANGED_MS, RETRY_AFTER_FAIL_MS } from "@/lib/backupSchedule";
import { idleMs, startUserIdle } from "@/lib/userIdle";
import { tracked } from "@/lib/workSpans";

/** How often the schedule is looked at (a few reads of the phone's settings - the build itself is the named work). */
const LOOK_EVERY_MS = 30_000;

/**
 * 🗓️ The automatic backups (the daily file in Documents/STARNET and the Drive copy), from the layout: they run on ANY page
 * (his Dec 14 2026: with the timers in the home screen only, no page but «الرئيسية» ever backed up). The rules are in
 * lib/backupSchedule.ts: 2 minutes after the app opens, only after 60 s without a touch, one at a time, Drive every 6 hours and
 * only when the data changed. Android app only (the background page /linkbg is a plain WebView: no files, no Drive there).
 */
export function BackupRunner() {
  useEffect(() => {
    if (!isRunningInAndroidApp()) return;
    startUserIdle();
    const openedAt = Date.now();
    const notBefore = { daily: 0, drive: 0 };
    let working = false;
    let stopped = false;

    // a list that could not be read is `null`: a copy without the devices is never made
    const accountsNow = async (): Promise<StarlinkAccountSummary[] | null> => (isDemoMode() ? loadDemoAccounts([]) : listAccounts().catch(() => null));

    const look = () =>
      void tracked("جدولة النسخ الاحتياطي", async () => {
        if (stopped || working) return;
        const now = Date.now();
        const today = new Date().toISOString().slice(0, 10);
        const kind = backupWanted({
          now,
          openedAt,
          idleMs: idleMs(now),
          passwordSet: Boolean(getAutoBackupPassword()),
          dailyDue: isAutoBackupDue(getAutoBackupLastRun().date, today),
          driveLinked: isDriveLinked(),
          driveDue: isDriveUploadDue(getDriveLastUpload(), new Date(now), getDriveEmail()),
          busy: isRunning("auto-backup") || isRunning("drive-backup"),
          lowNet: lowNetOn(),
          dailyNotBefore: notBefore.daily,
          driveNotBefore: notBefore.drive,
        });
        if (!kind) return;
        working = true;
        try {
          const accounts = await accountsNow();
          if (!accounts) return;
          if (kind === "daily") {
            const outcome = await runAutoBackup(accounts);
            if (outcome.status === "failed") {
              notBefore.daily = Date.now() + RETRY_AFTER_FAIL_MS;
              void notifyPhone(`💾 تعذر النسخ الاحتياطي التلقائي: ${outcome.message}\nافتح الإعدادات ← النسخ الاحتياطي.`, "/settings");
            }
          } else {
            const outcome = await runDriveBackup(accounts);
            if (outcome.status === "unchanged") notBefore.drive = Date.now() + RECHECK_UNCHANGED_MS;
            if (outcome.status === "failed") notBefore.drive = Date.now() + RETRY_AFTER_FAIL_MS;
          }
        } finally {
          working = false;
        }
      });

    const timer = window.setInterval(look, LOOK_EVERY_MS);
    // the first look comes right after the first quiet minute can have passed
    const first = window.setTimeout(look, 2 * 60_000 + 5_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, []);
  return null;
}
