"use client";

import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { loadCurrencyStore } from "./currencyStore";
import { exportAccountSessions, isRunningInAndroidApp } from "./localBrowser";
import { buildRepCopy, buildRepCopyFileSliced, copySnapshot, loadRepCopySentDevices, sessionIdsNeeded, markRepCopySent, markRepCopySentDevices, repCopyAccounts, repCopyFileName } from "./repCopy";
import { ensureRepDeviceCode, repPhoneKey } from "./repDeviceTransfer";
import { readStores, repStoreSlice } from "./repWorkspace";
import { rejectedVersions } from "./repChanges";
import { markSentRates, copyExtrasFingerprint, type RepSendRow } from "./repCopyAuto";
import { repDecisions } from "./repInbox";
import type { Representative } from "./repStore";
import { loadRepChats, sendRepDocument } from "./telegram";
import { permissionsOf } from "./repPermissions";
import { ensureFlagChannel, markFlagLinkSent, ownerFirebase } from "./repFlags";
import { browserLinkStorage, loadLinkConfig } from "./deviceLink";
import { loadLiveSyncConfig, newSpaceId } from "./liveSyncConfig";
import { newLinkKey } from "./deviceSyncCrypto";
import { loadCallTurnText } from "./callIceLoad";
import { repSeenDevices, repSyncFor } from "./repSyncRun";
import { REP_TEAM_NOW_EVENT, repOnLink } from "./repSyncStore";
import { writeInPieces } from "./backupShared";
import { pagePace } from "./pacer";

/** Above this many characters the copy never goes through the bot's base64 bridge call - it goes as a file (the Dec 20 2026 crash). */
const BOT_MAX_CHARS = 2_000_000;

/** 🚩 The operator's Firebase for the warnings (the team link, else the older live link). */
export function flagFirebase() {
  return ownerFirebase({ link: () => loadLinkConfig(browserLinkStorage()), live: loadLiveSyncConfig });
}

/** 🚩 His warnings' channel, when the operator has a Firebase (repFlags.ts). */
export function flagLinkFor(repId: string) {
  const firebase = flagFirebase();
  if (!firebase) return undefined;
  const channel = ensureFlagChannel(repId, () => ({ spaceId: newSpaceId(), key: newLinkKey() }));
  return { ...firebase, ...channel };
}

/** «sync» = his phone is on the link: nothing was sent as a file, everything of his goes there by itself. */
export type SendCopyResult = { ok: true; devices: number; via: "bot" | "share" | "sync" } | { ok: false; message: string };

/**
 * 📤 «إرسال نسخته»: the rep's devices (with every operation, the customer, the rates and each
 * device's Starlink + mailbox session) encrypted with his code, sent to his chat through the reps
 * bot - or, when he isn't linked to the bot, handed to the share sheet (WhatsApp…).
 * 🔗 A rep whose phone is on the link gets no file (his Dec 24 2026 «بدون البوت»): only when he asks for one (`file`, the reserve way).
 */
export async function sendRepCopy(rep: Representative, accounts: StarlinkAccountSummary[], opts: { file?: boolean } = {}): Promise<SendCopyResult> {
  if (!opts.file && repOnLink(rep.id)) {
    window.dispatchEvent(new Event(REP_TEAM_NOW_EVENT));
    return { ok: true, devices: repCopyAccounts(accounts, rep.id).length, via: "sync" };
  }
  if (!isRunningInAndroidApp()) return { ok: false, message: "الإرسال يعمل داخل تطبيق Android فقط" };
  // 🔗 Only to his own phone: until it's linked, no copy leaves (a file + code alone open nowhere).
  const phoneKey = repPhoneKey(rep.id);
  if (!phoneKey) return { ok: false, message: `🔗 هاتف ${rep.name} غير مربوط بعد - يضغط في تطبيقه «🔗 ربط هاتفي» ويرسل الملف للبوت، ثم أرسل نسخته` };
  const rates: Record<string, number> = {};
  for (const [code, currency] of Object.entries(loadCurrencyStore())) rates[code] = currency.rateFromUsd;
  const copy = buildRepCopy({
    repId: rep.id,
    repName: rep.name,
    commissionPercent: rep.commissionPercent,
    accounts,
    // 💼 Each one keeps his own debts (his Oct 13 2026 rule): no operation of mine travels.
    ledger: {},
    // 👥 Devices only - never the operator's customers (his Oct 2026 rule).
    clients: {},
    rates,
  });
  // 🔄 With his own sync the rep already holds the sessions of the devices he sent / got before - only what he lacks travels.
  const repSync = repSyncFor(rep.id);
  const allIds = copy.devices.map((d) => d.account.id);
  const needIds = sessionIdsNeeded(allIds, Boolean(repSync), repSeenDevices(rep.id), loadRepCopySentDevices()[rep.id]);
  let sessions: Awaited<ReturnType<typeof exportAccountSessions>>;
  try {
    sessions = await exportAccountSessions(needIds, true);
  } catch {
    return { ok: false, message: "تعذّر تصدير جلسات الأجهزة - لم تُرسل النسخة" };
  }
  // His slice of every store, so his app is the full STAR NET on his devices only.
  const stores = repStoreSlice(readStores(), rep.id);
  // ❌ What the operator rejected leaves his phone (repChangesApply.ts).
  const rejected = rejectedVersions(repDecisions(rep.id));
  // ☁️ No live link any more: it only carried customers, which now stay on each phone.
  // 🔑 What his phone may open (chosen before sending - RepPermissionsSheet).
  const permissions = [...permissionsOf(rep)].sort();
  const flagLink = flagLinkFor(rep.id);
  const callTurn = loadCallTurnText();
  let text: string;
  try {
    // 🍰 built piece by piece and compressed - never the whole copy as one string (lib/repCopy.ts)
    text = await buildRepCopyFileSliced({ ...copy, stores, rejected, sessions, permissions, ...(flagLink ? { flagLink } : {}), ...(callTurn ? { callTurn } : {}), ...(repSync ? { repSync } : {}) }, ensureRepDeviceCode(rep.id), phoneKey, pagePace());
  } catch {
    return { ok: false, message: "تعذّر بناء النسخة (الذاكرة لا تكفي) - لم تُرسل" };
  }
  const fileName = repCopyFileName(rep.id);
  const caption = `📋 نسختك من الأجهزة (${copy.devices.length} جهاز)\nاضغط الملف ← «فتح بـ STAR NET»، أو اضغطه مطولاً ← مشاركة ← STAR NET.`;
  const markSent = () => {
    if (flagLink) markFlagLinkSent(rep.id, flagLink.spaceId);
    markRepCopySent(rep.id, copy.sentAt);
    markRepCopySentDevices(rep.id, copySnapshot(accounts, rep.id));
    markSentRates(rep.id, copyExtrasFingerprint(loadCurrencyStore(), accounts, rep.id));
  };

  if (loadRepChats()[rep.id] && text.length <= BOT_MAX_CHARS) {
    const sent = await sendRepDocument(rep.id, fileName, text, caption);
    if (!sent.ok) return sent;
    markSent();
    return { ok: true, devices: copy.devices.length, via: "bot" };
  }
  // 📁 To disk in pieces, then shared as a FILE (a FileProvider uri) - never the text over the bridge or inside the Intent.
  let uri: string;
  try {
    await writeInPieces(
      text,
      (piece, first) =>
        first
          ? Filesystem.writeFile({ path: fileName, data: piece, directory: Directory.Cache, encoding: Encoding.UTF8 }).then(() => undefined)
          : Filesystem.appendFile({ path: fileName, data: piece, directory: Directory.Cache, encoding: Encoding.UTF8 }),
      pagePace().pause,
    );
    uri = (await Filesystem.getUri({ path: fileName, directory: Directory.Cache })).uri;
  } catch {
    return { ok: false, message: "تعذّر كتابة ملف النسخة على الهاتف (المساحة؟) - لم تُرسل" };
  }
  try {
    await Share.share({ title: `نسخة ${rep.name}`, text: caption, files: [uri], dialogTitle: "أرسل النسخة للمندوب" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (/cancel/i.test(message)) return { ok: false, message: "لم تُرسل النسخة" };
    return { ok: false, message: "تعذّر فتح المشاركة - الملف جاهز لكنه لم يُرسل" };
  }
  markSent();
  return { ok: true, devices: copy.devices.length, via: "share" };
}

/**
 * 💱📤 «أرسل العملات لكل المندوبين الآن» (his Nov 27 2026 «خذ نسخة الآن من YAHYA 1 وأرسل لكل المندوبين العملات صالحة»): every
 * rep's copy - with the main phone's rates as they are now - goes out through the reps bot, one after the other. Only to a rep
 * linked to the bot whose phone is linked (never the share sheet, nothing leaves otherwise); each result is returned.
 */
export async function sendRatesToAllReps(reps: Representative[], accounts: StarlinkAccountSummary[], progress: (text: string) => void = () => undefined): Promise<RepSendRow[]> {
  const chats = loadRepChats();
  const rows: RepSendRow[] = [];
  for (const [i, rep] of reps.entries()) {
    if (!chats[rep.id]) {
      rows.push({ repId: rep.id, name: rep.name, status: "skipped", note: "غير مربوط بالبوت" });
      continue;
    }
    if (!repPhoneKey(rep.id)) {
      rows.push({ repId: rep.id, name: rep.name, status: "skipped", note: "هاتفه غير مربوط (🔗 ربط هاتفي)" });
      continue;
    }
    progress(`📤 ${rep.name} (${i + 1}/${reps.length})…`);
    const sent = await sendRepCopy(rep, accounts);
    rows.push(sent.ok ? { repId: rep.id, name: rep.name, status: "sent", note: `${sent.devices} جهاز` } : { repId: rep.id, name: rep.name, status: "failed", note: sent.message });
  }
  return rows;
}

