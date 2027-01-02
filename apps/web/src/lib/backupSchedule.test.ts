import { describe, expect, it } from "vitest";
import { backupWanted, RETRY_AFTER_FAIL_MS, type BackupWanted } from "./backupSchedule";
import { BACKUP_AFTER_OPEN_MS } from "./backgroundParts";
import { IDLE_REQUIRED_MS } from "./userIdle";

const base: BackupWanted = {
  now: 10_000_000,
  openedAt: 10_000_000 - BACKUP_AFTER_OPEN_MS - 1,
  idleMs: IDLE_REQUIRED_MS,
  passwordSet: true,
  dailyDue: true,
  driveLinked: true,
  driveDue: true,
  busy: false,
  lowNet: false,
};

describe("🗓️ when an automatic backup may start (his Dec 14 2026)", () => {
  it("the daily copy goes first, then Drive", () => {
    expect(backupWanted(base)).toBe("daily");
    expect(backupWanted({ ...base, dailyDue: false })).toBe("drive");
    expect(backupWanted({ ...base, dailyDue: false, driveDue: false })).toBeNull();
  });

  it("never in the first 2 minutes after the app opens", () => {
    expect(backupWanted({ ...base, openedAt: base.now - BACKUP_AFTER_OPEN_MS + 1 })).toBeNull();
  });

  it("only after 60 seconds without a touch", () => {
    expect(backupWanted({ ...base, idleMs: IDLE_REQUIRED_MS - 1 })).toBeNull();
    expect(backupWanted({ ...base, idleMs: 0 })).toBeNull();
  });

  it("not without the backup password, not while one runs", () => {
    expect(backupWanted({ ...base, passwordSet: false })).toBeNull();
    expect(backupWanted({ ...base, busy: true })).toBeNull();
  });

  it("Drive waits for the link and for good internet; a failed try waits before the next", () => {
    const driveOnly = { ...base, dailyDue: false };
    expect(backupWanted({ ...driveOnly, driveLinked: false })).toBeNull();
    expect(backupWanted({ ...driveOnly, lowNet: true })).toBeNull();
    expect(backupWanted({ ...driveOnly, driveNotBefore: base.now + RETRY_AFTER_FAIL_MS })).toBeNull();
    expect(backupWanted({ ...driveOnly, driveNotBefore: base.now })).toBe("drive");
    // a daily failure does not hold Drive back
    expect(backupWanted({ ...base, dailyNotBefore: base.now + RETRY_AFTER_FAIL_MS })).toBe("drive");
  });
});
