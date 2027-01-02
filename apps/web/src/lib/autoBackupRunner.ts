"use client";

import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { collectAppData, createEncryptedBackupFileSliced } from "./accountBackup";
import { forgetSharedBackup, sharedBackup, writeInPieces } from "./backupShared";
import { isDriveLinked } from "./driveBackup";
import { pagePace } from "./pacer";
import { userPace } from "./userIdle";
import { recordBackupResult } from "./backupLog";
import { tracked } from "./workSpans";
import { withCfRecovery } from "./cfRecovery";
import { withRepMode } from "./repBackup";
import { withProofsCapped } from "./paymentProofStore";
import {
  AUTO_BACKUP_DIR,
  autoBackupFileName,
  filesToPrune,
  getAutoBackupLastRun,
  getAutoBackupPassword,
  isAutoBackupDue,
  recordAutoBackupRun,
} from "./autoBackup";
import { exportAccountSessions, isRunningInAndroidApp } from "./localBrowser";
import { recordBackupExported } from "./settingsStore";
import { singleFlight } from "./singleFlight";
import { finishBackupProgress, reportBackupProgress } from "./backupProgress";

export type AutoBackupOutcome =
  | { status: "skipped" }
  | { status: "saved"; file: string; inAppStorage: boolean }
  | { status: "failed"; message: string };

/** Recorded file paths carry which directory they're in: "data:" marks the app-private fallback. */
const DATA_MARK = "data:";

/** Writes today's encrypted backup to Documents/STARNET (Android only), pruning to the last 7.
 * `force` runs even if today's file already exists (the "نسخ الآن" button). */
export function runAutoBackup(accounts: StarlinkAccountSummary[], force = false): Promise<AutoBackupOutcome> {
  // one copy at a time: a second tap on «نسخ الآن» or a return to the app joins the copy already running
  return singleFlight("auto-backup", () =>
    tracked("النسخ الاحتياطي (يومي)", async () => {
      const outcome = await runAutoBackupOnce(accounts, force);
      // 🧾 the settings tell the scheduled copy from the tapped one (lib/backupLog.ts)
      if (outcome.status !== "skipped") recordBackupResult({ kind: "daily", auto: !force, ok: outcome.status === "saved", ...(outcome.status === "failed" ? { message: outcome.message } : {}) });
      return outcome;
    }),
  );
}

async function runAutoBackupOnce(accounts: StarlinkAccountSummary[], force: boolean): Promise<AutoBackupOutcome> {
  const password = getAutoBackupPassword();
  const today = new Date().toISOString().slice(0, 10);
  if (!password || !isRunningInAndroidApp()) return { status: "skipped" };
  if (!force && !isAutoBackupDue(getAutoBackupLastRun().date, today)) return { status: "skipped" };
  reportBackupProgress("sessions", 0, true);
  // 🤚 a scheduled copy follows his hand (small slices while he touches the phone, never a restart); a tapped one is quick
  const pace = force ? pagePace() : userPace();
  try {
    // 🤝 the Drive copy is the same file: whichever starts first builds it (lib/backupShared.ts)
    const { result: created } = await sharedBackup(`${password}|${accounts.length}`, force, async () => {
      const sessions = await exportAccountSessions(accounts.map((a) => a.id), true, { pause: pace.pause, onProgress: (done, total) => reportBackupProgress("sessions", done / total) });
      reportBackupProgress("build", 0);
      return tracked("بناء النسخة (ضغط وتشفير)", async () => createEncryptedBackupFileSliced(accounts, sessions, password, withCfRecovery(withRepMode(await withProofsCapped(collectAppData(window.localStorage)), window.localStorage), window.localStorage), pace));
    });
    if (!created.ok) return { status: "failed", message: created.message };
    reportBackupProgress("cache", 0);
    const file = `${AUTO_BACKUP_DIR}/${autoBackupFileName(today)}`;
    // Public Documents first (survives uninstalling the app); older Android versions that don't
    // allow it fall back to the app's own storage, from where "مشاركة آخر نسخة" can still copy it.
    // (in pieces, never one 30 MB string over the web bridge)
    const writeTo = (dir: Directory) =>
      writeInPieces(
        created.fileContents,
        (piece, first) =>
          first
            ? Filesystem.writeFile({ path: file, data: piece, directory: dir, encoding: Encoding.UTF8, recursive: true }).then(() => undefined)
            : Filesystem.appendFile({ path: file, data: piece, directory: dir, encoding: Encoding.UTF8 }),
        pace.pause,
      );
    let directory = Directory.Documents;
    try {
      await writeTo(directory);
    } catch {
      directory = Directory.Data;
      await writeTo(directory);
    }
    reportBackupProgress("cache", 1);
    try {
      const listing = await Filesystem.readdir({ path: AUTO_BACKUP_DIR, directory });
      for (const name of filesToPrune(listing.files.map((f) => f.name))) {
        await Filesystem.deleteFile({ path: `${AUTO_BACKUP_DIR}/${name}`, directory });
      }
    } catch {
      // Pruning is best-effort - an extra old file is harmless.
    }
    const inAppStorage = directory === Directory.Data;
    recordAutoBackupRun(today, inAppStorage ? `${DATA_MARK}${file}` : file);
    recordBackupExported();
    // no Drive copy will take this file: the big text does not stay in memory
    if (!isDriveLinked()) forgetSharedBackup();
    return { status: "saved", file, inAppStorage };
  } catch (err) {
    return { status: "failed", message: err instanceof Error ? err.message : "تعذر حفظ النسخة التلقائية" };
  } finally {
    finishBackupProgress();
  }
}

/** Opens the share sheet for the newest auto-backup file (to send it to Drive, WhatsApp, a PC…). */
export async function shareLatestAutoBackup(): Promise<{ ok: true } | { ok: false; message: string }> {
  const { file } = getAutoBackupLastRun();
  if (!file) return { ok: false, message: "لا توجد نسخة تلقائية بعد" };
  try {
    const inAppStorage = file.startsWith(DATA_MARK);
    const { uri } = await Filesystem.getUri({
      path: inAppStorage ? file.slice(DATA_MARK.length) : file,
      directory: inAppStorage ? Directory.Data : Directory.Documents,
    });
    await Share.share({ title: "نسخة احتياطية STAR NET", files: [uri] });
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر مشاركة النسخة" };
  }
}
