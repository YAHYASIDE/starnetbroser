"use client";

import { lowNetOn } from "./lowNet";
import { CapacitorHttp } from "@capacitor/core";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { LocalBrowser } from "@starnet/local-browser-plugin";
import { collectAppData, createEncryptedBackupFileSliced } from "./accountBackup";
import { sharedBackup, writeInPieces } from "./backupShared";
import { pagePace } from "./pacer";
import { userPace } from "./userIdle";
import { recordBackupResult } from "./backupLog";
import { dataFingerprint, getDriveDataHash, setDriveDataHash } from "./dataFingerprint";
import { tracked } from "./workSpans";
import { withCfRecovery } from "./cfRecovery";
import { withRepMode } from "./repBackup";
import { withProofsCapped } from "./paymentProofStore";
import { getAutoBackupPassword } from "./autoBackup";
import {
  DriveError,
  DriveFile,
  DriveHttp,
  clearDriveLink,
  downloadDriveBackup,
  driveBackupFileName,
  pruneDriveBackups,
  driveAccountEmail,
  driveCopyElsewhere,
  ensureDriveFolder,
  getDriveEmail,
  getDriveLastUpload,
  isDriveLinked,
  isDriveUploadDue,
  listDriveBackups,
  recordDriveUpload,
  setDriveLinked,
  wrongDriveAccount,
} from "./driveBackup";
import { exportAccountSessions, isRunningInAndroidApp } from "./localBrowser";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { notifyPhone } from "./appEvents";
import { finishBackupProgress, reportBackupProgress } from "./backupProgress";
import { singleFlight } from "./singleFlight";

/**
 * Wires driveBackup.ts to the phone: Google sign-in through the LocalBrowser plugin
 * (DriveAuthorizer.java) and Drive's REST API through Capacitor's native HTTP (no browser CORS in
 * the way, and the upload session's Location header is readable).
 */

export type DriveResult<T = undefined> = ({ ok: true } & (T extends undefined ? unknown : { value: T })) | { ok: false; message: string };

const nativeHttp: DriveHttp = async (request) => {
  const response = await CapacitorHttp.request({
    method: request.method,
    url: request.url,
    headers: request.headers,
    data: request.data,
    responseType: request.responseType === "text" ? "text" : "json",
  });
  return { status: response.status, data: response.data, headers: response.headers ?? {} };
};

function authMessage(err: unknown): string {
  const code = (err as { code?: string })?.code;
  const message = err instanceof Error ? err.message : String(err ?? "");
  if (code === "DRIVE_CONSENT_REQUIRED") return "Google Drive غير مربوط - اربطه من الإعدادات";
  if (code === "DRIVE_CANCELLED") return "لم تتم الموافقة على الوصول إلى Google Drive";
  // ApiException 10 = DEVELOPER_ERROR: no Android OAuth client matches this app's package + SHA-1.
  if (/\b10:/.test(message)) return "التطبيق غير مسجّل في Google Cloud بعد - تحقق من Package name و SHA-1 في OAuth client";
  return message || "تعذر الاتصال بحساب Google";
}

/** The account he picked on a phone that is not linked (a restore: the list of copies, then the download - asked once). */
let picked: string | null = null;

/** A token for the linked account BY NAME: unnamed, Google gives the account this app last used (the shop's Gmail since «بريد الرموز»). */
async function accessToken(interactive: boolean, choose = false): Promise<string> {
  const account = choose ? null : (getDriveEmail() ?? picked);
  const got = await LocalBrowser.authorizeDrive({ interactive, ...(account ? { account } : {}) });
  if (!account) picked = got.account ?? null;
  return got.accessToken;
}

/** Runs `fn` with a Drive token; a token Drive rejects (401) is dropped and retried once. */
async function withDrive<T>(interactive: boolean, fn: (token: string) => Promise<T>, choose = false): Promise<T> {
  let token: string;
  try {
    token = await accessToken(interactive, choose);
  } catch (err) {
    throw new Error(authMessage(err));
  }
  try {
    return await fn(token);
  } catch (err) {
    if (!(err instanceof DriveError) || err.status !== 401) throw err;
    await LocalBrowser.clearDriveToken({ accessToken: token }).catch(() => undefined);
    return fn(await accessToken(interactive));
  }
}

/** The backup text goes to the phone's cache in pieces (never one big string over the web bridge). */
const CACHE_PART = "starnet-drive/backup.part";
const WRITE_PIECE = 512 * 1024;

async function writeCacheFile(path: string, text: string, pause: () => Promise<void>): Promise<void> {
  await writeInPieces(
    text,
    (piece, first) =>
      first
        ? Filesystem.writeFile({ path, data: piece, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true }).then(() => undefined)
        : Filesystem.appendFile({ path, data: piece, directory: Directory.Cache, encoding: Encoding.UTF8 }),
    pause,
    WRITE_PIECE,
  );
}

/** Streams the cache file to Drive from the native side; a rejection keeps its HTTP status (401 = the token is dropped and retried). */
async function uploadFromCache(token: string, folderId: string, name: string): Promise<DriveFile> {
  // 📊 the native side reports the bytes as they go up; the bar follows them
  const progress = await LocalBrowser.addListener("driveUploadProgress", (event) => reportBackupProgress("upload", event.percent / 100));
  try {
    const file = await LocalBrowser.uploadDriveFile({ accessToken: token, folderId, name, path: `${CACHE_PART}` });
    return { id: file.id, name: file.name };
  } catch (err) {
    const code = Number((err as { code?: string })?.code);
    throw new DriveError(err instanceof Error ? err.message : "تعذر الرفع إلى Google Drive", Number.isFinite(code) ? code : -1);
  } finally {
    await progress.remove();
  }
}

function failure(err: unknown): { ok: false; message: string } {
  return { ok: false, message: err instanceof Error ? err.message : "تعذر الاتصال بـ Google Drive" };
}

/** "ربط Google Drive": Google's account/consent screen, then the STARNET folder is created. */
export async function linkGoogleDrive(): Promise<DriveResult<string | null>> {
  if (!isRunningInAndroidApp()) return { ok: false, message: "ربط Google Drive يعمل داخل تطبيق Android فقط" };
  try {
    // he picks the account himself, whatever was linked before
    const email = await withDrive(
      true,
      async (token) => {
        const mail = await driveAccountEmail(nativeHttp, token);
        await ensureDriveFolder(nativeHttp, token);
        return mail ?? picked;
      },
      true,
    );
    setDriveLinked(email);
    return { ok: true, value: email };
  } catch (err) {
    return failure(err);
  }
}

/** Forgets the link on this phone and asks Google to revoke the app's access. Backups already in
 * Drive stay there. */
export async function unlinkGoogleDrive(): Promise<void> {
  try {
    const token = await accessToken(false);
    await CapacitorHttp.request({ method: "POST", url: `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}` });
    await LocalBrowser.clearDriveToken({ accessToken: token });
  } catch {
    // Not linked anymore on Google's side, or offline - forgetting it here is what matters.
  }
  clearDriveLink();
}

/**
 * Encrypts a full backup (same file as the daily auto-backup, same password) and uploads it.
 * Automatic runs (`force` false) happen at most once an hour and never show a Google screen.
 */
export type DriveBackupOutcome = { status: "skipped" } | { status: "unchanged" } | { status: "uploaded"; fileName: string } | { status: "failed"; message: string };

/** One upload at a time: a second tap on «رفع الآن» or the hourly run beside a running one joins it, never a second copy. */
export function runDriveBackup(accounts: StarlinkAccountSummary[], force = false): Promise<DriveBackupOutcome> {
  return singleFlight("drive-backup", () =>
    tracked("النسخ الاحتياطي (Drive)", async () => {
      const outcome = await runDriveBackupOnce(accounts, force);
      // 🧾 the settings tell the scheduled upload from the tapped one (lib/backupLog.ts)
      if (outcome.status === "uploaded" || outcome.status === "failed") recordBackupResult({ kind: "drive", auto: !force, ok: outcome.status === "uploaded", ...(outcome.status === "failed" ? { message: outcome.message } : {}) });
      return outcome;
    }),
  );
}

async function runDriveBackupOnce(accounts: StarlinkAccountSummary[], force: boolean): Promise<DriveBackupOutcome> {
  if (!isRunningInAndroidApp() || !isDriveLinked()) return { status: "skipped" };
  if (!force && !isDriveUploadDue(getDriveLastUpload(), new Date(), getDriveEmail())) return { status: "skipped" };
  // 📶 weak internet (his button): the hourly upload waits - «رفع الآن» still works
  if (!force && lowNetOn()) return { status: "skipped" };
  const password = getAutoBackupPassword();
  if (!password) {
    const message = "فعّل النسخ الاحتياطي التلقائي (كلمة المرور) أولًا - تُشفَّر به نسخة Drive";
    if (force) return { status: "failed", message };
    return { status: "skipped" };
  }
  // 🤚 a scheduled upload follows his hand (small slices while he touches the phone); «رفع الآن» is quick
  const pace = force ? pagePace() : userPace();
  // 🔎 6-hourly and only if the data changed since the last good upload (the fingerprint is taken BEFORE the build and kept only after the upload succeeds)
  const fingerprint = await dataFingerprint(window.localStorage, [JSON.stringify(accounts)], pace);
  if (!force && fingerprint === getDriveDataHash() && !driveCopyElsewhere(getDriveLastUpload(), getDriveEmail())) return { status: "unchanged" };
  reportBackupProgress("sessions", 0, true);
  try {
    // 🤝 the daily copy is the same file: a copy built in the last minutes (or being built now) is taken, not built again
    const { result: created } = await sharedBackup(`${password}|${accounts.length}`, force, async () => {
      const sessions = await exportAccountSessions(accounts.map((a) => a.id), true, { pause: pace.pause, onProgress: (done, total) => reportBackupProgress("sessions", done / total) });
      reportBackupProgress("build", 0);
      return tracked("بناء النسخة (ضغط وتشفير)", async () => createEncryptedBackupFileSliced(accounts, sessions, password, withCfRecovery(withRepMode(await withProofsCapped(collectAppData(window.localStorage)), window.localStorage), window.localStorage), pace));
    });
    if (!created.ok) throw new Error(created.message);
    reportBackupProgress("cache", 0);
    await writeCacheFile(CACHE_PART, created.fileContents, pace.pause);
    reportBackupProgress("cache", 1);
    const file = await withDrive(force, async (token) => {
      // 🔎 whose Drive is it? «رُفعت» is said only about the account the settings name
      const actual = await driveAccountEmail(nativeHttp, token);
      const wrong = wrongDriveAccount(getDriveEmail(), actual);
      if (wrong) throw new Error(wrong);
      if (!getDriveEmail() && (actual ?? picked)) setDriveLinked(actual ?? picked);
      const folderId = await ensureDriveFolder(nativeHttp, token);
      const uploaded = await uploadFromCache(token, folderId, driveBackupFileName(new Date()));
      await pruneDriveBackups(nativeHttp, token, folderId);
      return uploaded;
    });
    await Filesystem.deleteFile({ path: CACHE_PART, directory: Directory.Cache }).catch(() => undefined);
    recordDriveUpload({ at: new Date().toISOString(), ok: true, fileName: file.name, ...(getDriveEmail() ? { account: getDriveEmail()! } : {}) });
    setDriveDataHash(fingerprint);
    return { status: "uploaded", fileName: file.name };
  } catch (err) {
    await Filesystem.deleteFile({ path: CACHE_PART, directory: Directory.Cache }).catch(() => undefined);
    const message = failure(err).message;
    recordDriveUpload({ at: new Date().toISOString(), ok: false, message });
    // 🔔 an automatic try that fails says so once (the operator sees it even with the app closed)
    if (!force) void notifyPhone(`☁️ فشل رفع النسخة إلى Google Drive: ${message}\nافتح الإعدادات ← النسخ الاحتياطي.`, "/settings");
    return { status: "failed", message };
  } finally {
    finishBackupProgress();
  }
}

export async function listGoogleDriveBackups(): Promise<DriveResult<DriveFile[]>> {
  try {
    const files = await withDrive(true, async (token) => listDriveBackups(nativeHttp, token, await ensureDriveFolder(nativeHttp, token)));
    return { ok: true, value: files };
  } catch (err) {
    return failure(err);
  }
}

export async function downloadGoogleDriveBackup(fileId: string): Promise<DriveResult<string>> {
  try {
    return { ok: true, value: await withDrive(true, (token) => downloadDriveBackup(nativeHttp, token, fileId)) };
  } catch (err) {
    return failure(err);
  }
}
