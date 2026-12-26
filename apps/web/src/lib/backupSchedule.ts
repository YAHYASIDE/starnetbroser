/**
 * 🗓️ When may an automatic backup start? One pure answer (his Dec 14 2026 decisions): not in the first 2 minutes after the
 * app opens, only after 60 s without a touch, never two at once, the daily copy first (the Drive copy then takes the same
 * file, lib/backupShared.ts), Drive only every 6 hours and only if the data changed (the runner checks that), and a failed
 * try waits before it tries again. Works from the layout, so it does not matter which page he is on.
 */
import { IDLE_REQUIRED_MS } from "./userIdle";
import { BACKUP_AFTER_OPEN_MS } from "./backgroundParts";

export const RETRY_AFTER_FAIL_MS = 15 * 60_000;
/** Drive's «data is the same» answer is not asked again for this long. */
export const RECHECK_UNCHANGED_MS = 30 * 60_000;

export interface BackupWanted {
  now: number;
  openedAt: number;
  idleMs: number;
  /** the backup password is set (both copies are encrypted with it) */
  passwordSet: boolean;
  dailyDue: boolean;
  driveLinked: boolean;
  driveDue: boolean;
  /** a backup (any) is running now */
  busy: boolean;
  lowNet: boolean;
  /** no automatic try of this kind before this time (epoch ms; 0 = none) */
  dailyNotBefore?: number;
  driveNotBefore?: number;
}

export type BackupKind = "daily" | "drive";

export function backupWanted(i: BackupWanted): BackupKind | null {
  if (!i.passwordSet || i.busy) return null;
  if (i.now - i.openedAt < BACKUP_AFTER_OPEN_MS) return null;
  if (i.idleMs < IDLE_REQUIRED_MS) return null;
  if (i.dailyDue && i.now >= (i.dailyNotBefore ?? 0)) return "daily";
  if (i.driveLinked && i.driveDue && !i.lowNet && i.now >= (i.driveNotBefore ?? 0)) return "drive";
  return null;
}
