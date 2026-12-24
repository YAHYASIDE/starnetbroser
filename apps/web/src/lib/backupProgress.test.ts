import { beforeEach, describe, expect, it } from "vitest";
import { finishBackupProgress, getBackupProgress, phasePercent, reportBackupProgress, subscribeBackupProgress } from "./backupProgress";

beforeEach(() => finishBackupProgress());

describe("phasePercent", () => {
  it("maps each phase into its own slice of 0-100", () => {
    expect(phasePercent("sessions", 0)).toBe(0);
    expect(phasePercent("sessions", 1)).toBe(20);
    expect(phasePercent("build", 0.5)).toBe(33);
    expect(phasePercent("upload", 0)).toBe(55);
    expect(phasePercent("upload", 1)).toBe(100);
  });

  it("clamps out-of-range and non-numeric fractions", () => {
    expect(phasePercent("upload", 2)).toBe(100);
    expect(phasePercent("upload", -1)).toBe(55);
    expect(phasePercent("upload", Number.NaN)).toBe(55);
  });
});

describe("the shared progress value", () => {
  it("is null until something reports", () => {
    expect(getBackupProgress()).toBeNull();
  });

  it("never goes backwards inside one run", () => {
    reportBackupProgress("upload", 0.5);
    reportBackupProgress("build", 1);
    expect(getBackupProgress()?.percent).toBe(78);
  });

  it("a new run starts from its own phase when reset", () => {
    reportBackupProgress("upload", 1);
    reportBackupProgress("sessions", 0.5, true);
    expect(getBackupProgress()).toMatchObject({ phase: "sessions", percent: 10 });
  });

  it("subscribers see every change and the clearing", () => {
    const seen: (number | null)[] = [];
    const off = subscribeBackupProgress((v) => seen.push(v?.percent ?? null));
    reportBackupProgress("sessions", 1);
    reportBackupProgress("build", 0);
    finishBackupProgress();
    off();
    reportBackupProgress("upload", 1);
    expect(seen).toEqual([20, 20, null]);
  });
});
