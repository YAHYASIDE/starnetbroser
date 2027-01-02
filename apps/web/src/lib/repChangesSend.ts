"use client";

import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { exportAccountSessions, isRunningInAndroidApp } from "./localBrowser";
import { buildRepChangeSet, buildRepChangesFile, countRepChanges, PAIRING_REP, repChangesFileName, sessionDeviceIds } from "./repChanges";
import { loadRepCopy } from "./repCopy";
import { repDevicesOf } from "./repDevices";
import { ensureRepPhoneKey, loadRepMode } from "./repDeviceTransfer";
import { ACCOUNTS_KEY, loadRepBase, readStores } from "./repWorkspace";

export type SendChangesResult = { ok: true; count: number } | { ok: false; message: string };

/**
 * 📤 «إرسال تسجيلاتي» on the rep's phone: everything he recorded since the last copy, with the
 * Starlink (and mailbox) sessions of the devices he added, encrypted with his code and handed to
 * the share sheet - he picks Telegram and the reps bot chat (or sends it to the operator directly).
 */
export async function shareRepChanges(): Promise<SendChangesResult> {
  if (!isRunningInAndroidApp()) return { ok: false, message: "الإرسال يعمل داخل تطبيق Android فقط" };
  const mode = loadRepMode();
  const copy = loadRepCopy();
  if (!mode || !copy) return { ok: false, message: "افتح نسخة أجهزتك من المسؤول أولاً" };
  const base = loadRepBase();
  const changes = buildRepChangeSet(readStores(), base);
  const count = countRepChanges(changes);
  if (count === 0) return { ok: false, message: "لا توجد تسجيلات جديدة" };
  return shareChangesFile(mode.code, copy.repId, changes, count, copy.sentAt);
}

/**
 * 🔗 «ربط هاتفي»: a small file (encrypted with his code) carrying only this phone's own key - once
 * the operator's app receives it, his copies open on this phone only. `repId`: from the code's
 * owner - the rep's first copy may not have arrived yet, so the operator matches it by the bot chat.
 */
export async function shareRepPairing(): Promise<SendChangesResult> {
  if (!isRunningInAndroidApp()) return { ok: false, message: "الإرسال يعمل داخل تطبيق Android فقط" };
  const mode = loadRepMode();
  if (!mode) return { ok: false, message: "فعّل وضع المندوب أولاً" };
  return shareChangesFile(mode.code, loadRepCopy()?.repId ?? PAIRING_REP, {}, 0, undefined);
}


/**
 * 🔑 «أرسل أجهزتي وجلساتها»: ALL this phone's devices with their Starlink sessions (no customers, no money) in one file,
 * for the operator's «🔑 الأجهزة والجلسات فقط» (lib/repDevices.ts). The rep opens each device and signs in first.
 */
export async function shareRepDevices(): Promise<SendChangesResult> {
  if (!isRunningInAndroidApp()) return { ok: false, message: "الإرسال يعمل داخل تطبيق Android فقط" };
  const mode = loadRepMode();
  const copy = loadRepCopy();
  if (!mode || !copy) return { ok: false, message: "افتح نسخة أجهزتك من المسؤول أولاً" };
  const devices = repDevicesOf(readStores());
  const count = Object.keys(devices).length;
  if (count === 0) return { ok: false, message: "لا أجهزة في هاتفك" };
  return shareChangesFile(mode.code, copy.repId, {}, 0, undefined, devices);
}

/** 📱 The devices on this phone now (not trashed here) - see RepChangesPayload.deviceIds. */
function myDeviceIds(): string[] {
  const list = readStores()[ACCOUNTS_KEY];
  return Array.isArray(list) ? list.filter((a) => a && typeof a === "object" && !(a as { deletedAt?: unknown }).deletedAt).map((a) => String((a as { id?: unknown }).id ?? "")).filter(Boolean) : [];
}

async function shareChangesFile(code: string, repId: string, changes: ReturnType<typeof buildRepChangeSet>, count: number, baseSentAt: string | undefined, devices?: Record<string, Record<string, unknown>>): Promise<SendChangesResult> {
  // 🔑 every device in the file carries its session (not only the new ones) - his Nov 2 2026 report
  const ids = devices ? Object.keys(devices) : sessionDeviceIds(changes);
  const sessions = ids.length ? await exportAccountSessions(ids, true) : {};
  const now = new Date();
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `rc-${now.getTime()}`;
  try {
    const text = await buildRepChangesFile(
      { id, repId, sentAt: now.toISOString(), ...(baseSentAt ? { baseSentAt } : {}), changes, sessions, phoneKey: ensureRepPhoneKey(), deviceIds: myDeviceIds(), ...(devices ? { devices } : {}) },
      code,
    );
    const written = await Filesystem.writeFile({ path: repChangesFileName(repId, now), data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: devices ? "أجهزتي وجلساتها لـ STAR NET" : count ? "تسجيلاتي لـ STAR NET" : "ربط هاتفي بـ STAR NET", files: [written.uri], dialogTitle: "أرسله إلى بوت المندوبين في تيليغرام" });
    if (count) markRepChangesSent(now.toISOString(), count);
    return { ok: true, count };
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (/cancel/i.test(message)) return { ok: false, message: "لم يُرسل - اختر تيليغرام ثم محادثة البوت" };
    return { ok: false, message: "تعذّر تجهيز الملف" };
  }
}

// ---- when he last sent (a convenience on his phone, not business data) ----

const SENT_KEY = "starnet.repChangesSent";

export interface RepChangesSent {
  at: string;
  count: number;
}

export function loadRepChangesSent(): RepChangesSent | null {
  try {
    const raw = window.localStorage.getItem(SENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as RepChangesSent) : null;
    return parsed && typeof parsed.at === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function markRepChangesSent(at: string, count: number): void {
  try {
    window.localStorage.setItem(SENT_KEY, JSON.stringify({ at, count }));
  } catch {
    // only the "sent" line is lost
  }
}
