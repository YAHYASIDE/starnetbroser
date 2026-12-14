import { describe, expect, it } from "vitest";
import { getBackupLog, recordBackupResult } from "./backupLog";

function mem() {
  const m: Record<string, string> = {};
  return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => void (m[k] = v) };
}
const T1 = new Date("2026-12-14T08:00:00Z");
const T2 = new Date("2026-12-14T09:00:00Z");

describe("🧾 automatic vs manual backups (his Dec 14 2026)", () => {
  it("starts empty", () => {
    expect(getBackupLog(mem())).toEqual({ autoDaily: null, autoDrive: null, manual: null, lastTry: null });
  });

  it("a scheduled run lands on its own line, a tapped one on «يدوية» - never mixed", () => {
    const st = mem();
    recordBackupResult({ kind: "daily", auto: true, ok: true }, T1, st);
    recordBackupResult({ kind: "drive", auto: true, ok: true }, T1, st);
    recordBackupResult({ kind: "daily", auto: false, ok: true }, T2, st);
    const log = getBackupLog(st);
    expect(log.autoDaily).toBe(T1.toISOString());
    expect(log.autoDrive).toBe(T1.toISOString());
    expect(log.manual).toBe(T2.toISOString());
  });

  it("a failed scheduled try is remembered (with its reason) without touching the last good time", () => {
    const st = mem();
    recordBackupResult({ kind: "drive", auto: true, ok: true }, T1, st);
    recordBackupResult({ kind: "drive", auto: true, ok: false, message: "لا اتصال" }, T2, st);
    const log = getBackupLog(st);
    expect(log.autoDrive).toBe(T1.toISOString());
    expect(log.lastTry).toEqual({ at: T2.toISOString(), kind: "drive", ok: false, message: "لا اتصال" });
    recordBackupResult({ kind: "drive", auto: true, ok: true }, new Date("2026-12-14T10:00:00Z"), st);
    expect(getBackupLog(st).lastTry?.ok).toBe(true);
  });

  it("an exported file is a manual one; a failed tap is not recorded", () => {
    const st = mem();
    recordBackupResult({ kind: "file", auto: false, ok: true }, T1, st);
    recordBackupResult({ kind: "daily", auto: false, ok: false, message: "x" }, T2, st);
    const log = getBackupLog(st);
    expect(log.manual).toBe(T1.toISOString());
    expect(log.lastTry).toBeNull();
  });
});
