/**
 * 🧾 Which backups ran by themselves and which he made (his Dec 14 2026: «افصل آخر نسخة تلقائية عن آخر نسخة يدوية، حتى أعرف
 * هل التلقائي يعمل»). Automatic = a scheduled run (daily file, Drive); manual = a tap (نسخ الآن / رفع الآن / تصدير ملف).
 * Phone-only settings (not in the backup). `starnet.lastBackupAt` (any backup - the reminders read it) stays as it was.
 */
export const AUTO_DAILY_KEY = "starnet.autoDailyAt";
export const AUTO_DRIVE_KEY = "starnet.autoDriveAt";
export const MANUAL_KEY = "starnet.manualBackupAt";
export const AUTO_TRY_KEY = "starnet.autoBackupTry";
export const BACKUP_DONE_EVENT = "starnet:backup-done";

export type BackupKindLog = "daily" | "drive" | "file";
export interface AutoTry {
  at: string;
  kind: "daily" | "drive";
  ok: boolean;
  message?: string;
}
export interface BackupLog {
  autoDaily: string | null;
  autoDrive: string | null;
  manual: string | null;
  lastTry: AutoTry | null;
}

type Store = Pick<Storage, "getItem" | "setItem">;
const ls = (): Store => window.localStorage;

function get(key: string, storage: Store): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string, storage: Store): void {
  try {
    storage.setItem(key, value);
  } catch {
    // storage unavailable - the line just stays empty
  }
}

export function getBackupLog(storage: Store = ls()): BackupLog {
  let lastTry: AutoTry | null = null;
  try {
    const raw = get(AUTO_TRY_KEY, storage);
    const parsed = raw ? (JSON.parse(raw) as AutoTry) : null;
    if (parsed && typeof parsed.at === "string" && typeof parsed.ok === "boolean" && (parsed.kind === "daily" || parsed.kind === "drive")) lastTry = parsed;
  } catch {
    lastTry = null;
  }
  return { autoDaily: get(AUTO_DAILY_KEY, storage), autoDrive: get(AUTO_DRIVE_KEY, storage), manual: get(MANUAL_KEY, storage), lastTry };
}

/** Records one finished backup. `auto` = a scheduled run; a failed manual tap is not recorded (it shows its own message). */
export function recordBackupResult(
  r: { kind: BackupKindLog; auto: boolean; ok: boolean; message?: string },
  now: Date = new Date(),
  storage: Store = ls(),
): void {
  const at = now.toISOString();
  if (!r.auto) {
    if (r.ok) set(MANUAL_KEY, at, storage);
  } else if (r.kind !== "file") {
    if (r.ok) set(r.kind === "daily" ? AUTO_DAILY_KEY : AUTO_DRIVE_KEY, at, storage);
    const t: AutoTry = { at, kind: r.kind, ok: r.ok, ...(r.message ? { message: r.message.slice(0, 160) } : {}) };
    set(AUTO_TRY_KEY, JSON.stringify(t), storage);
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(BACKUP_DONE_EVENT));
}
