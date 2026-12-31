"use client";

import { isOnMailDomain, loadMailDomain } from "./mailDomain";
import { bgCheckSession, bgExportSessions, bgImportSessions, hasBgSessions } from "./bgSessions";
import { inLinkBg } from "./linkBackground";
import { exportInChunks } from "./sessionChunks";
import { withBridgeLabel } from "./slowParse";
import { customerMessages, loadMessageEdits, messagesForBrowser } from "./customerMessages";
import { Capacitor, PluginListenerHandle } from "@capacitor/core";
import {
  AccountDataSyncedEvent,
  KastDevice,
  LocalBrowser,
  NotificationReaderStatus,
  OpenMailBrowserOptions,
  PendingAccountSync,
  STARLINK_ACCOUNT_HOME_URL,
  STARLINK_ACTIVATE_URL,
  SessionStatus,
} from "@starnet/local-browser-plugin";
import type { DeviceReminder, LessonRecord } from "@starnet/local-browser-plugin";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { SIGNUP_RECOVERY_EMAIL, outlookSignupFor, starlinkActivationFor } from "./accountCreation";
import { passwordSuggestionsFor } from "./usedPasswords";
import { CANCEL_SUBSCRIPTION_REASON } from "./subscriptionCancel";
import { loadDemoAccounts } from "./demoAccountStore";
import { identityJson, loadIdentityMap } from "./identityStore";
import { type CardDeposit, loadCardDeposits, loadPaymentCards, mergeCardDeposits, saveCardDeposits, settleSeenTopUps } from "./kastCards";
import { loadCardTopUps } from "./starlinkDebt";
import { devicesPerCard, fillItems, loadCardFillBook } from "./cardFill";
import { isRepWorkspace } from "./repMode";
import { tracked } from "./workSpans";
import { forgetUnreadSeen, ingestBankNotices, loadBankInbox, saveBankInbox, type BankInbox } from "./bankNotices";
import { SessionsByAccount } from "./accountBackup";
import { markInternalLeave } from "./appLock";
import { loadCurrencyStore } from "./currencyStore";
import { getAccountEntries, loadLedgerStore } from "./ledgerStore";
import { lastChargePrice } from "./chargeDefault";
import { alertsForBrowser, loadDeviceAlerts } from "./deviceAlerts";
import { DESKTOP_SYNC_LATER_MESSAGE, desktopBridge } from "./desktop";

export interface AutoSyncAccountRef {
  id: string;
  name: string;
  /** See autoSyncList.ts - omitted for a device that must not be synced automatically. */
  renewalDate?: string;
  serviceStatus?: string;
  representativeId?: string;
  /** A limited (non-main) email - never in a ⏰ scheduled run. */
  limited?: boolean;
}

/**
 * Isolated per-account browsing only exists as a real native WebView
 * profile inside the STAR NET Android app (see packages/local-browser-
 * plugin). GitHub Pages and any other plain-browser build of this same
 * code have no way to give two accounts separate cookie jars, so this
 * module must never resolve as if it opened one there - every non-Android
 * path returns a clear reason instead.
 */
export const ANDROID_ONLY_MESSAGE = "هذه الميزة متاحة فقط داخل تطبيق STAR NET لنظام Android.";
export const UNSUPPORTED_DEVICE_MESSAGE = "هذا الجهاز لا يدعم المتصفحات المستقلة";

export type OpenResult = { ok: true } | { ok: false; message: string };

export function isRunningInAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** What the Starlink login form is filled with: the device's main email, and as the password its
 * "كود الواي فاي" (the operator uses it as the Starlink password), else the email's own code. */
export function starlinkLoginFor(
  account: Pick<StarlinkAccountSummary, "expectedEmail" | "wifiPassword" | "expectedEmailPassword" | "starlinkPassword">,
): StarlinkLogin {
  const loginEmail = account.expectedEmail?.trim() || undefined;
  // The Starlink password itself first (the one that last worked), then the codes as before.
  const loginPassword = account.starlinkPassword?.trim() || account.wifiPassword?.trim() || account.expectedEmailPassword?.trim() || undefined;
  return { ...(loginEmail ? { loginEmail } : {}), ...(loginPassword ? { loginPassword } : {}) };
}

export interface StarlinkLogin {
  loginEmail?: string;
  loginPassword?: string;
  /** The email's own password - for «📧 البريد» inside the Starlink browser. */
  mailPassword?: string;
  /** Offered there when that password is missing or wrong. */
  mailSuggestions?: string[];
  /** Typed into Microsoft's «Add an email address» there. */
  mailRecoveryEmail?: string;
  /** 📸 The device's customer (the screenshot's ready messages go to his WhatsApp). */
  customerName?: string;
  customerPhone?: string;
}

/** The mailbox extras for a device's Starlink browser («📧 البريد» inside it): its email's code,
 * the codes to offer, and the shop's recovery email. */
export function mailExtrasFor(account: StarlinkAccountSummary, accounts: StarlinkAccountSummary[] = []): Pick<StarlinkLogin, "mailPassword" | "mailSuggestions" | "mailRecoveryEmail"> {
  const mail = mailLoginFor(account, accounts);
  return {
    ...(mail.password ? { mailPassword: mail.password } : {}),
    ...(mail.suggestions ? { mailSuggestions: mail.suggestions } : {}),
    mailRecoveryEmail: SIGNUP_RECOVERY_EMAIL,
  };
}

export interface MailLogin {
  email?: string;
  password?: string;
  /** Offered when the password field is empty or the password was wrong. */
  suggestions?: string[];
  /** Typed into Microsoft's «Add an email address» (no recovery email yet): the shop's Gmail. */
  recoveryEmail?: string;
}

/** 📧 البريد: the device's main email and that email's own password ("كود الإيميل"), plus the
 * passwords to offer when that one is missing or wrong (its other codes, then the most used). */
export function mailLoginFor(
  account: Pick<StarlinkAccountSummary, "expectedEmail" | "expectedEmailPassword" | "extraEmails" | "starlinkPassword" | "wifiPassword">,
  accounts: StarlinkAccountSummary[] = [],
): MailLogin {
  const email = account.expectedEmail?.trim() || undefined;
  const password = account.expectedEmailPassword?.trim() || undefined;
  // The saved one is already typed in; offering it again after it was refused is no help.
  const suggestions = passwordSuggestionsFor({ name: "", ...account }, accounts).filter((v) => v !== password);
  return { ...(email ? { email } : {}), ...(password ? { password } : {}), ...(suggestions.length ? { suggestions } : {}), recoveryEmail: SIGNUP_RECOVERY_EMAIL };
}

/** The devices whose mailbox is signed in on this phone (the green «📧 البريد»). Empty off-app. */
export async function listMailSessions(): Promise<{ accountId: string; email: string; signedInAt: number }[]> {
  const desktop = desktopBridge();
  if (desktop?.listMailSessions) {
    try {
      return await desktop.listMailSessions();
    } catch {
      return [];
    }
  }
  if (!isRunningInAndroidApp()) return [];
  try {
    const { sessions } = await LocalBrowser.listMailSessions();
    return sessions;
  } catch {
    return [];
  }
}

/** Opens the device's Outlook mailbox inside the app, in its own isolated profile. */
export async function openIsolatedMailbox(accountId: string, accountName: string, login: MailLogin = {}): Promise<OpenResult> {
  const desktop = desktopBridge();
  if (desktop) {
    // 🖥️ The Windows app: the device's own mailbox window (desktop/mail.js).
    if (!desktop.openMailbox) return { ok: false, message: "حدّث برنامج STAR NET على اللابتوب لفتح البريد" };
    try {
      const result = await desktop.openMailbox({
        accountId,
        accountName,
        ...(login.email ? { email: login.email } : {}),
        ...(login.password ? { password: login.password } : {}),
      });
      return result.ok ? { ok: true } : { ok: false, message: result.message || "تعذر فتح البريد" };
    } catch {
      return { ok: false, message: "تعذر فتح البريد" };
    }
  }
  if (!isRunningInAndroidApp()) {
    return { ok: false, message: ANDROID_ONLY_MESSAGE };
  }
  try {
    const { supported } = await LocalBrowser.isSupported();
    if (!supported) {
      return { ok: false, message: UNSUPPORTED_DEVICE_MESSAGE };
    }
    markInternalLeave();
    await LocalBrowser.openMailBrowser({ accountId, accountName, ...login });
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر فتح البريد" };
  }
}

export async function openIsolatedAccountBrowser(accountId: string, accountName: string, login: StarlinkLogin = {}): Promise<OpenResult> {
  const desktop = desktopBridge();
  if (desktop) {
    // 🖥️ The Windows app: the device's own Starlink window (desktop/devices.js).
    if (!desktop.openDevice) return { ok: false, message: "حدّث برنامج STAR NET على اللابتوب لفتح الأجهزة" };
    try {
      const result = await desktop.openDevice({
        accountId,
        accountName,
        ...(login.loginEmail ? { loginEmail: login.loginEmail } : {}),
        ...(login.loginPassword ? { loginPassword: login.loginPassword } : {}),
        // 🔑 its mailbox's code: the two-step code is read from it and typed (desktop/codes.js).
        ...(login.mailPassword ? { mailPassword: login.mailPassword } : {}),
      });
      return result.ok ? { ok: true } : { ok: false, message: result.message || "تعذر فتح الجهاز" };
    } catch {
      return { ok: false, message: "تعذر فتح الجهاز" };
    }
  }
  if (!isRunningInAndroidApp()) {
    return { ok: false, message: ANDROID_ONLY_MESSAGE };
  }

  try {
    const { supported } = await LocalBrowser.isSupported();
    if (!supported) {
      return { ok: false, message: UNSUPPORTED_DEVICE_MESSAGE };
    }
    // The device browser is its own Activity - STAR NET going to the background for it must not
    // count as "left the app" for the PIN re-lock.
    markInternalLeave();
    await LocalBrowser.openAccountBrowser({ accountId, accountName, url: STARLINK_ACCOUNT_HOME_URL, ...login, ...balanceRatesOption(), ...customerMessagesOption(), ...chargeDefaultOption(accountId), ...deviceAlertsOption(accountId) });
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر فتح المتصفح المحلي" };
  }
}

/** 📨 His ready messages as edited in Settings, for the browser's «📸 لقطة ذكية» (lib/customerMessages.ts). */
export function customerMessagesOption(): { customerMessages?: string } {
  try {
    return { customerMessages: messagesForBrowser(customerMessages(loadMessageEdits())) };
  } catch {
    return {};
  }
}

/** 🚨 The device's persistent alerts (lib/deviceAlerts.ts) for the 🚩 tab's red number and list; in a rep's app they are read-only
 * and the 🛑 STOP tab is hidden (his Dec 14 2026: admins only). */
export function deviceAlertsOption(accountId: string): { deviceAlerts?: string; repMode?: boolean } {
  try {
    return { deviceAlerts: alertsForBrowser(loadDeviceAlerts(), accountId), ...(isRepWorkspace() ? { repMode: true } : {}) };
  } catch {
    return {};
  }
}

/** ⏳ The device's last charge (price + currency) - «شحن بانتظار الفاتورة» opens filled with it (lib/chargeDefault.ts). */
export function chargeDefaultOption(accountId: string): { chargeDefault?: string } {
  try {
    const last = lastChargePrice(getAccountEntries(loadLedgerStore(), accountId));
    return last ? { chargeDefault: JSON.stringify(last) } : {};
  } catch {
    return {};
  }
}

/** 💱 The rates the device browser's balance strip needs for its أوقية / سيفا (rateFromUsd per code). */
export function balanceRatesOption(): { balanceRates?: string } {
  try {
    const rates: Record<string, number> = {};
    // 6 significant digits: a rate like 1.9703259757345417 made the list too long for the browser (dropped whole)
    for (const c of Object.values(loadCurrencyStore())) if (c.rateFromUsd > 0) rates[c.code.toUpperCase()] = Number(c.rateFromUsd.toPrecision(6));
    return Object.keys(rates).length ? { balanceRates: JSON.stringify(rates) } : {};
  } catch {
    return {};
  }
}

/** 🔄 «تحديث من Starlink» / «مزامنة الآن»: the device's browser opens, runs «مزامنة» (the same
 * read as the button) and closes back to the app. A device not signed in to Starlink is skipped at
 * once (the operator's choice - no sign-in attempt) and reported (takeAutoSyncResults). */
export async function openAutoSync(account: StarlinkAccountSummary, label?: string, homeOnly = false): Promise<OpenResult> {
  const desktop = desktopBridge();
  if (desktop) {
    // 🖥️ One device from its card: its window reads Starlink's pages (desktop/sync.js). A run over
    // many devices (`label`) or a travel check stays the phone's.
    if (label || homeOnly || !desktop.syncDevice) return { ok: false, message: desktop.syncDevice ? DESKTOP_SYNC_LATER_MESSAGE : "حدّث برنامج STAR NET على اللابتوب ليعمل «تحديث»" };
    try {
      const result = await desktop.syncDevice({
        accountId: account.id,
        accountName: account.name || "حساب Starlink",
        ...starlinkLoginFor(account),
        ...(account.expectedEmailPassword?.trim() ? { mailPassword: account.expectedEmailPassword.trim() } : {}),
      });
      return result.ok ? { ok: true } : { ok: false, message: result.message || "تعذر التحديث من Starlink" };
    } catch {
      return { ok: false, message: "تعذر التحديث من Starlink" };
    }
  }
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    const { supported } = await LocalBrowser.isSupported();
    if (!supported) return { ok: false, message: UNSUPPORTED_DEVICE_MESSAGE };
    markInternalLeave();
    await LocalBrowser.openAccountBrowser({
      accountId: account.id,
      accountName: account.name || "حساب Starlink",
      url: STARLINK_ACCOUNT_HOME_URL,
      autoSync: true,
      ...(label ? { autoSyncLabel: label } : {}),
      ...(homeOnly ? { autoSyncHomeOnly: true } : {}),
      ...balanceRatesOption(),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر فتح المتصفح المحلي" };
  }
}

// ---- 🔄 Sync fully in the background (BackgroundSyncService) ----

const BACKGROUND_SYNC_KEY = "starnet.backgroundSync";

/** The operator chose to sync in the background (settings) - phone-only choice, not backed up. */
export function isBackgroundSyncEnabled(): boolean {
  try {
    return window.localStorage.getItem(BACKGROUND_SYNC_KEY) === "1";
  } catch {
    return false;
  }
}

export function setBackgroundSyncEnabled(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.setItem(BACKGROUND_SYNC_KEY, "1");
    else window.localStorage.removeItem(BACKGROUND_SYNC_KEY);
  } catch {
    // storage unavailable - stays off
  }
}

/** «الظهور فوق التطبيقات» is granted (the background sync can run). */
export async function backgroundSyncCanRun(): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    return (await LocalBrowser.backgroundSyncStatus()).canRun;
  } catch {
    return false;
  }
}

/** 🎤 One spoken command in Arabic, recognized on the phone only (no sound is sent anywhere). `text` when heard;
 * otherwise `error`: offline-unavailable | language-unavailable | permission | no-speech | busy | stopped | not-android |
 * failed (Arabic for each: lib/voiceCommands.ts `voiceProblem`). Never throws. */
export async function listenVoice(): Promise<{ text?: string; error?: string }> {
  if (!isRunningInAndroidApp()) return { error: "not-android" };
  try {
    return await LocalBrowser.listenVoice();
  } catch {
    return { error: "failed" };
  }
}

/** 🎤 Stops the listening now («⏹ أوقف الاستماع» or closing the sheet). Never throws. */
export async function stopVoice(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.stopVoice();
  } catch {
    // an older app: nothing to stop
  }
}

/** 📚 His lessons from the device browsers, for «كلاص» ([] off Android or on an older app). Never throws. */
export async function listLessons(): Promise<LessonRecord[]> {
  if (!isRunningInAndroidApp()) return [];
  try {
    return (await LocalBrowser.listLessons()).lessons ?? [];
  } catch {
    return [];
  }
}

/** 📷 One lesson step's picture (JPEG base64), or null. Never throws. */
export async function lessonPicture(id: string, image: string): Promise<string | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return (await LocalBrowser.lessonPicture({ id, image })).data ?? null;
  } catch {
    return null;
  }
}

/** 🎤 Can this phone recognize speech on the phone itself? false off Android, or on an older app / phone. */
export async function voiceOnDevice(): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    return (await LocalBrowser.voiceCapability()).onDevice === true;
  } catch {
    return false;
  }
}

/** Opens STAR NET's Android settings page (to allow the microphone). */
export async function openAppDetails(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.openAppDetails();
  } catch {
    // nothing to open
  }
}

/** 🎙️ The floating assistant button: permission and whether it is showing. */
export async function assistantStatus(): Promise<{ canOverlay: boolean; running: boolean }> {
  if (!isRunningInAndroidApp()) return { canOverlay: false, running: false };
  try {
    return await LocalBrowser.assistantStatus();
  } catch {
    return { canOverlay: false, running: false };
  }
}

/** 🎙️ Shows the floating button; false when the overlay permission is missing or the call fails. */
export async function assistantStart(): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    return (await LocalBrowser.assistantStart()).started;
  } catch {
    return false;
  }
}

/** 🎙️ Removes the floating button. */
export async function assistantStop(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.assistantStop();
  } catch {
    // already gone
  }
}

export async function openOverlaySettings(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.openOverlaySettings();
  } catch {
    // nothing to open
  }
}

/** Starts the background sync of these devices; false when it can't (permission missing, web).
 * `travelCheck`: a «🛂 كشف توثيق» - each device's Home only, nothing else changes. */
export async function startBackgroundSync(accounts: { id: string; name: string }[], label: string, travelCheck = false): Promise<boolean> {
  if (!isRunningInAndroidApp() || accounts.length === 0) return false;
  try {
    const { started } = await LocalBrowser.startBackgroundSync({
      accounts: accounts.map((a) => ({ accountId: a.id, accountName: a.name || "" })),
      label,
      ...(travelCheck ? { travelCheck: true } : {}),
    });
    return started;
  } catch {
    return false;
  }
}

/** ⏹ Stops the 🌙 background sync (nothing when it isn't running). */
export async function stopBackgroundSync(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.stopBackgroundSync();
  } catch {
    // not running
  }
}

/** 🔄 How each auto-sync ended since the last call - and forgets them ([] on web). */
export async function takeAutoSyncResults(): Promise<{ accountId: string; outcome: "ok" | "nothing" | "saveFailed" | "signedOut" | "stuck" | "closed" | "rateLimited"; trace?: string }[]> {
  if (!isRunningInAndroidApp()) return [];
  try {
    const { results } = await LocalBrowser.takeAutoSyncResults();
    return results;
  } catch {
    return [];
  }
}

/** 🛑 «إلغاء الاشتراك»: the device's Starlink browser cancels every subscription by itself (signing
 * in first if needed). Only called after the operator pressed the card's button and confirmed. */
export async function openCancelSubscription(account: StarlinkAccountSummary, accounts: StarlinkAccountSummary[] = []): Promise<OpenResult> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    const { supported } = await LocalBrowser.isSupported();
    if (!supported) return { ok: false, message: UNSUPPORTED_DEVICE_MESSAGE };
    markInternalLeave();
    await LocalBrowser.openAccountBrowser({
      accountId: account.id,
      accountName: account.name || "حساب Starlink",
      url: STARLINK_ACCOUNT_HOME_URL,
      ...starlinkLoginFor(account),
      ...mailExtrasFor(account, accounts),
      autoLogin: true,
      cancelSubscriptionReason: CANCEL_SUBSCRIPTION_REASON,
      ...balanceRatesOption(),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر فتح المتصفح المحلي" };
  }
}

/**
 * 🤖 «إضافة الحساب» for a device that already has an email: its mailbox first, signed in by itself
 * (the saved «كود البريد», else a code to the shop's Gmail), then its Starlink browser, signed in
 * by itself too («التالي», «تسجيل الدخول», the «التحقق بخطوتين» code from the mailbox). A Gmail
 * device skips the mailbox step (Google refuses its sign-in inside the app).
 */
export function autoSignInOptionsFor(account: StarlinkAccountSummary, accounts: StarlinkAccountSummary[] = []): OpenMailBrowserOptions {
  const mail = mailLoginFor(account, accounts);
  return {
    accountId: account.id,
    accountName: account.name || "حساب Starlink",
    ...mail,
    auto: true,
    then: {
      accountName: account.name || "حساب Starlink",
      url: STARLINK_ACCOUNT_HOME_URL,
      ...starlinkLoginFor(account),
      ...mailExtrasFor(account, accounts),
      autoLogin: true,
    },
  };
}

export async function openAutoSignIn(account: StarlinkAccountSummary, accounts: StarlinkAccountSummary[] = []): Promise<OpenResult> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    const { supported } = await LocalBrowser.isSupported();
    if (!supported) return { ok: false, message: UNSUPPORTED_DEVICE_MESSAGE };
    markInternalLeave();
    const options = autoSignInOptionsFor(account, accounts);
    // 📮 an email on his domain has no mailbox to open (its codes come from the Gmail): Starlink directly
    if (isOnMailDomain(account.starlinkAccountEmail || account.expectedEmail, loadMailDomain())) {
      await LocalBrowser.openAccountBrowser({ accountId: account.id, ...options.then!, ...balanceRatesOption() });
      return { ok: true };
    }
    await LocalBrowser.openMailBrowser(options);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر فتح البريد" };
  }
}

/**
 * 🆕 «إنشاء حساب جديد», continued from `step`: "mail" opens Microsoft's signup (filled with the
 * new email, its password and the customer's name) and, once the new inbox opens, «تفعيل
 * Starlink»; "starlink" opens «تفعيل Starlink» directly (KIT, then name/email/phone).
 */
export async function openAccountCreation(account: StarlinkAccountSummary, step: "mail" | "starlink"): Promise<OpenResult> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  const activation = starlinkActivationFor(account);
  const signup = outlookSignupFor(account);
  if (!activation || !signup) return { ok: false, message: "هذا الجهاز ليس قيد الإنشاء" };
  const name = account.name || "حساب جديد";
  const starlink = {
    accountName: name,
    url: STARLINK_ACTIVATE_URL,
    loginEmail: signup.email,
    ...(signup.password ? { loginPassword: signup.password, mailPassword: signup.password } : {}),
    activation,
  };
  try {
    const { supported } = await LocalBrowser.isSupported();
    if (!supported) return { ok: false, message: UNSUPPORTED_DEVICE_MESSAGE };
    markInternalLeave();
    // 📮 an email on his domain needs no mailbox signup - never Microsoft's page (his Nov 22 2026 rule)
    if (step === "starlink" || isOnMailDomain(signup.email, loadMailDomain())) {
      await LocalBrowser.openAccountBrowser({ accountId: account.id, ...starlink, ...balanceRatesOption() });
    } else {
      await LocalBrowser.openMailBrowser({
        accountId: account.id,
        accountName: name,
        email: signup.email,
        password: signup.password,
        signup: { firstName: signup.firstName, lastName: signup.lastName, recoveryEmail: signup.recoveryEmail },
        then: starlink,
      });
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر فتح صفحة الإنشاء" };
  }
}

/** 📨 «بريد الرموز»: link the shop's Gmail (read-only) - see LocalBrowser.linkGmailCodes. */
export async function linkGmailCodes(email: string): Promise<{ ok: true; email: string } | { ok: false; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    const result = await LocalBrowser.linkGmailCodes({ email: email.trim() });
    return { ok: true, email: result.email };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر ربط Gmail" };
  }
}

export async function gmailCodesEmail(): Promise<string | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return (await LocalBrowser.gmailCodesStatus()).email ?? null;
  } catch {
    return null;
  }
}

export async function unlinkGmailCodes(): Promise<void> {
  if (isRunningInAndroidApp()) await LocalBrowser.unlinkGmailCodes().catch(() => undefined);
}

/** 💳 «بريد رمز البطاقة»: link the Gmail that receives card verification codes (read-only). */
export async function linkCardGmail(email: string): Promise<{ ok: true; email: string } | { ok: false; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    const result = await LocalBrowser.linkCardGmail({ email: email.trim() });
    return { ok: true, email: result.email };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر ربط Gmail" };
  }
}

/** ⏰ The reminders set in devices' browsers (not done). Empty outside the Android app. */
export async function listDeviceReminders(): Promise<DeviceReminder[]> {
  if (!isRunningInAndroidApp()) return [];
  try {
    return (await LocalBrowser.listDeviceReminders()).reminders ?? [];
  } catch {
    return [];
  }
}

/** 📞 The phone's own ringing for an incoming call, and where the voice goes - nothing off the Android app (false). */
export async function ringCall(title: string, body: string): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    await LocalBrowser.ringCall({ title, body });
    return true;
  } catch {
    return false;
  }
}

export async function stopCallRing(): Promise<void> {
  if (isRunningInAndroidApp()) await LocalBrowser.stopCallRing().catch(() => undefined);
}

export async function callAudio(active: boolean, speaker: boolean): Promise<void> {
  if (isRunningInAndroidApp()) await LocalBrowser.callAudio({ active, speaker }).catch(() => undefined);
}

/**
 * ⬇️ A chat picture / voice / file (a data URL) saved on the phone: the gallery, music or downloads (STAR NET folder);
 * `open` also shows it (the statement PDF). Off Android (the laptop) it's a normal download. The words to show back.
 */
export async function saveChatMedia(dataUrl: string, fileName: string, open = false): Promise<string> {
  const m = /^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/.exec(dataUrl);
  if (!m) return "⚠️ تعذّر الحفظ";
  const mimeType = m[1]!;
  if (isRunningInAndroidApp()) {
    try {
      const r = await LocalBrowser.saveMedia({ fileName, base64: m[2]!, mimeType, open });
      if (!r.saved) return "⚠️ تعذّر الحفظ على الهاتف";
      if (r.where === "gallery") return "✓ حُفظت في المعرض (الصور / STAR NET)";
      if (r.where === "music") return "✓ حُفظ في الموسيقى / STAR NET";
      if (r.where === "downloads") return "✓ حُفظ في التنزيلات / STAR NET";
      return "✓ فُتح - احفظه من العارض";
    } catch {
      return "⚠️ تعذّر الحفظ على الهاتف";
    }
  }
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return "✓ نُزّل";
}

/** 🔴🟡 What the background service watches while the app is closed (lib/alertWatch.ts) - null off the Android app;
 * `running` = the service «رد البوت والتطبيق مغلق» runs. */
export async function setAlertWatch(config: string): Promise<{ running: boolean; readsToday?: number } | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return await LocalBrowser.setAlertWatch({ config });
  } catch {
    return null;
  }
}

/** ⏰ A reminder on this phone (his «⏸️ إطفاء 3 أيام» message) - false off the Android app or when it failed. */
export async function addDeviceReminder(input: { accountId: string; device: string; at: number; note: string }): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    await LocalBrowser.addDeviceReminder(input);
    return true;
  } catch {
    return false;
  }
}

/** ⏰ «تم». */
export async function doneDeviceReminder(id: string): Promise<void> {
  if (isRunningInAndroidApp()) await LocalBrowser.doneDeviceReminder({ id }).catch(() => undefined);
}

export async function cardGmailEmail(): Promise<string | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return (await LocalBrowser.cardGmailStatus()).email ?? null;
  } catch {
    return null;
  }
}

/** 🔍 «فحص» the card Gmail: still readable without asking, and when its last card-code mail came. */
export async function checkCardGmail(): Promise<{ ok: true; email: string; lastCodeMailAt?: number } | { ok: false; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    const result = await LocalBrowser.checkCardGmail();
    return { ok: true, email: result.email, lastCodeMailAt: result.lastCodeMailAt };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر فحص Gmail" };
  }
}

export async function unlinkCardGmail(): Promise<void> {
  if (isRunningInAndroidApp()) await LocalBrowser.unlinkCardGmail().catch(() => undefined);
}

// ---- 🔑 the mails of the KAST / RedotPay codes («كلاص» shows them) ----

export interface CardCodeMail {
  email: string;
  /** Google wants to ask him again. */
  lost: boolean;
}

export interface CardCodeState {
  mails: CardCodeMail[];
  klas: boolean;
  /** 👥 Other managers' phones are linked with this one, and whether they see its codes. */
  team?: boolean;
  shared?: boolean;
  /** ✍️ «كلاص» may write in other apps (Android's accessibility). */
  eyes?: boolean;
}

export async function shareCardCodes(on: boolean): Promise<void> {
  if (isRunningInAndroidApp()) await LocalBrowser.shareCardCodes({ on }).catch(() => undefined);
}

export async function cardCodeMails(): Promise<CardCodeState> {
  if (!isRunningInAndroidApp()) return { mails: [], klas: false };
  try {
    return await LocalBrowser.cardCodeMails();
  } catch {
    return { mails: [], klas: false };
  }
}

/** No `email`: he picks one of the phone's accounts. */
export async function linkCardCodeMail(email?: string): Promise<{ ok: true; email: string } | { ok: false; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    return { ok: true, email: (await LocalBrowser.linkCardCodeMail(email ? { email } : {})).email };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر ربط Gmail" };
  }
}

export async function unlinkCardCodeMail(email: string): Promise<void> {
  if (isRunningInAndroidApp()) await LocalBrowser.unlinkCardCodeMail({ email }).catch(() => undefined);
}

export async function checkCardCodeMails(): Promise<{ email: string; problem?: string; lastAt?: number }[]> {
  if (!isRunningInAndroidApp()) return [];
  try {
    return (await LocalBrowser.checkCardCodeMails()).mails;
  } catch {
    return [];
  }
}

export async function tryCardCode(): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    return (await LocalBrowser.tryCardCode()).shown;
  } catch {
    return false;
  }
}

// ---- 🖐 app lock by fingerprint ----

/** A fingerprint (or face) can unlock the app on this phone right now. */
export async function biometricAvailable(): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    return (await LocalBrowser.biometricStatus()).available;
  } catch {
    return false;
  }
}

/** Android's fingerprint prompt: true only when the finger was accepted (cancel = use the PIN). */
export async function unlockWithBiometric(subtitle?: string): Promise<boolean> {
  return (await askBiometric(subtitle)).ok;
}

/** The fingerprint prompt's answer - `canceled` when he chose «استخدم الرمز» (never asked again by itself). */
export async function askBiometric(subtitle?: string): Promise<{ ok: boolean; canceled: boolean }> {
  if (!isRunningInAndroidApp()) return { ok: false, canceled: true };
  try {
    const result = await LocalBrowser.authenticateBiometric({ title: "فتح STAR NET", ...(subtitle ? { subtitle } : {}), cancel: "استخدم الرمز" });
    return { ok: result.ok, canceled: result.error === "canceled" };
  } catch {
    return { ok: false, canceled: false };
  }
}

// ---- 📧 a device's own Gmail (Starlink's codes, read through Google) ----

let linkedDeviceGmails: Promise<Set<string>> | null = null;

/** The devices' Gmail addresses linked on this phone (asked once, refreshed after a change). */
export function deviceGmailLinked(): Promise<Set<string>> {
  if (!isRunningInAndroidApp()) return Promise.resolve(new Set());
  linkedDeviceGmails ??= LocalBrowser.deviceGmailStatus()
    .then((r) => new Set(r.emails.map((e) => e.toLowerCase())))
    .catch(() => new Set<string>());
  return linkedDeviceGmails;
}

export type DeviceGmailLinkResult = { ok: true } | { ok: false; notOnPhone: boolean; message: string };

export async function linkDeviceGmail(email: string): Promise<DeviceGmailLinkResult> {
  if (!isRunningInAndroidApp()) return { ok: false, notOnPhone: false, message: ANDROID_ONLY_MESSAGE };
  try {
    await LocalBrowser.linkDeviceGmail({ email: email.trim() });
    linkedDeviceGmails = null;
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "تعذر ربط Gmail";
    // DRIVE_AUTH_FAILED: Google couldn't use that account - mostly it isn't on the phone yet.
    const code = (err as { code?: string } | null)?.code;
    return { ok: false, notOnPhone: code === "DRIVE_AUTH_FAILED", message };
  }
}

export async function unlinkDeviceGmail(email: string): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  await LocalBrowser.unlinkDeviceGmail({ email }).catch(() => undefined);
  linkedDeviceGmails = null;
}

/** The newest Starlink code of the last day in a linked device Gmail. `notLinked`: Google no
 * longer allows reading it (link it again). */
export async function latestDeviceGmailCode(
  email: string,
): Promise<{ ok: true; code: string | null } | { ok: false; notLinked: boolean; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, notLinked: false, message: ANDROID_ONLY_MESSAGE };
  try {
    return { ok: true, code: (await LocalBrowser.latestDeviceGmailCode({ email })).code ?? null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "تعذر القراءة من Gmail";
    return { ok: false, notLinked: message === "NOT_LINKED", message };
  }
}

export async function openAddGoogleAccount(): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    await LocalBrowser.openAddGoogleAccount();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "افتح إعدادات الهاتف ← الحسابات ← إضافة حساب ← Google" };
  }
}

/** «🔍 جرّب»: the newest code of the last day, or a message saying why there is none. */
export async function latestGmailCode(): Promise<{ ok: true; code: string | null } | { ok: false; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, message: ANDROID_ONLY_MESSAGE };
  try {
    return { ok: true, code: (await LocalBrowser.latestGmailCode()).code ?? null };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر القراءة من Gmail" };
  }
}

/** Only call after the user separately confirms deleting the local session - never automatic. */
export async function deleteIsolatedAccountSession(accountId: string): Promise<boolean> {
  const desktop = desktopBridge();
  if (desktop?.deleteSession) {
    try {
      return await desktop.deleteSession(accountId);
    } catch {
      return false;
    }
  }
  if (!isRunningInAndroidApp()) return false;
  try {
    const { deleted } = await LocalBrowser.deleteAccountSession({ accountId });
    return deleted;
  } catch {
    return false;
  }
}

/**
 * Fires after a "تحديث من Starlink" tap that found something on an allow-listed Starlink page.
 * Never fires on web (no isolated browser exists there to sync from). Callers must remove the
 * returned handle on unmount.
 */
export function onAccountDataSynced(
  handler: (event: AccountDataSyncedEvent) => void,
): Promise<PluginListenerHandle> {
  const desktop = desktopBridge();
  if (desktop?.onSynced) {
    // 🖥️ a read saved by the laptop's «تحديث» (desktop/sync.js).
    const remove = desktop.onSynced((entry) => handler(entry as unknown as AccountDataSyncedEvent));
    return Promise.resolve({ remove: async () => remove() });
  }
  return LocalBrowser.addListener("accountDataSynced", handler);
}

/**
 * Every "تحديث من Starlink" result not yet acknowledged, oldest first. Always empty on web/when
 * not running in the Android app. Callers must drain this on app open and on every resume - the
 * live accountDataSynced event alone is not enough, since it is silently dropped whenever the
 * app's Bridge/WebView wasn't attached and resumed at the moment AccountBrowserActivity fired it.
 */
/** 🔑 The devices' details «بوت الأكواد» sends with each code (phone only, never throws). */
export async function setCodeDevices(devices: Record<string, { name?: string; client?: string; email?: string; kit?: string }>): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.setCodeDevices({ devices });
  } catch {
    // an older app - codes still go to «الأكواد»
  }
}

/** 🔑 «الأكواد»: the verification codes the app read from mailboxes, newest first (phone only). */
export async function listVerificationCodes(): Promise<{ at: number; accountId: string; kind: "starlink" | "mail" | "card"; code: string }[]> {
  const desktop = desktopBridge();
  if (desktop?.listVerificationCodes) {
    try {
      return await desktop.listVerificationCodes();
    } catch {
      return [];
    }
  }
  if (!isRunningInAndroidApp()) return [];
  try {
    const { codes } = await LocalBrowser.listVerificationCodes();
    return codes;
  } catch {
    return [];
  }
}

export async function clearVerificationCodes(): Promise<void> {
  const desktop = desktopBridge();
  if (desktop?.clearVerificationCodes) {
    await desktop.clearVerificationCodes().catch(() => {});
    return;
  }
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.clearVerificationCodes();
  } catch {
    // older app: nothing kept
  }
}

export async function listPendingAccountSyncs(): Promise<PendingAccountSync[]> {
  const desktop = desktopBridge();
  if (desktop?.listPendingSyncs) {
    try {
      return (await desktop.listPendingSyncs()) as unknown as PendingAccountSync[];
    } catch {
      return [];
    }
  }
  if (!isRunningInAndroidApp()) return [];
  try {
    const { syncs } = await LocalBrowser.listPendingAccountSyncs();
    return syncs;
  } catch {
    return [];
  }
}

/**
 * Only call after the corresponding result has actually been merged into the account and saved -
 * acking first and failing to save after would lose it permanently. Returns whether the ack
 * actually reached disk; a false/thrown result means the caller must keep these syncIds around
 * to retry the ack later, without merging or messaging them again (they are already applied).
 */
export async function ackPendingAccountSyncs(syncIds: string[]): Promise<boolean> {
  const desktop = desktopBridge();
  if (desktop?.ackSyncs) {
    if (syncIds.length === 0) return true;
    try {
      return await desktop.ackSyncs(syncIds);
    } catch {
      return false;
    }
  }
  if (!isRunningInAndroidApp() || syncIds.length === 0) return true;
  try {
    const { acked } = await LocalBrowser.ackPendingAccountSyncs({ syncIds });
    return acked;
  } catch {
    return false;
  }
}

/**
 * Tells the native side which accounts to sync automatically in the background - the important
 * ones by their renewal date and status, see SyncPriority.java/autoSyncList.ts, replacing whatever list was set before. Call this every
 * time the account list changes so a closed/killed app's next scheduled run reflects the current
 * list - it never establishes a login itself, so an account that was never opened via "فتح" simply
 * yields nothing on every run, exactly like a manual sync tap on a logged-out page. No-op on web.
 */
export async function syncAutoSyncAccountList(accounts: AutoSyncAccountRef[]): Promise<boolean> {
  if (!isRunningInAndroidApp()) return true;
  try {
    const { saved } = await LocalBrowser.setAutoSyncAccountIds({
      accounts: accounts.map((account) => ({
        accountId: account.id,
        accountName: account.name,
        renewalDate: account.renewalDate,
        serviceStatus: account.serviceStatus,
        representativeId: account.representativeId,
        ...(account.limited ? { limited: true } : {}),
      })),
    });
    return saved;
  } catch {
    return false;
  }
}

/**
 * "مزامنة الآن": triggers an immediate background sync of every account instead of waiting for
 * the next scheduled run. Only hands the job to the native side - actual results still arrive
 * through the normal accountDataSynced/listPendingAccountSyncs pipeline already wired in
 * HomeView, not through this call's own return value.
 */
// ---- المزامنة التلقائية on/off (الإعدادات) ----

const AUTO_SYNC_OFF_KEY = "starnet.autoSyncOff";

/** On unless turned off. */
export function isAutoSyncEnabled(): boolean {
  try {
    return window.localStorage.getItem(AUTO_SYNC_OFF_KEY) !== "1";
  } catch {
    return true;
  }
}

/** Saves the choice and applies it natively right away (Android app). */
export async function setAutoSyncEnabled(enabled: boolean): Promise<boolean> {
  try {
    if (enabled) window.localStorage.removeItem(AUTO_SYNC_OFF_KEY);
    else window.localStorage.setItem(AUTO_SYNC_OFF_KEY, "1");
  } catch {
    // Storage blocked - the native side still gets the choice below.
  }
  if (!isRunningInAndroidApp()) return true;
  try {
    await LocalBrowser.setAutoSyncEnabled({ enabled });
    return true;
  } catch {
    return false;
  }
}

/** Omit `accountId` to sync every registered account (the header's "مزامنة الآن"); pass it to
 * scope this run to just that one (a single card's own "تحديث" button). */
export async function triggerImmediateSync(accountId?: string): Promise<OpenResult> {
  if (!isRunningInAndroidApp()) {
    return { ok: false, message: ANDROID_ONLY_MESSAGE };
  }
  try {
    await LocalBrowser.syncNow(accountId ? { accountId } : undefined);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذر بدء المزامنة" };
  }
}

/**
 * Reads the raw login-session cookies for the given accounts, for the "protected backup" feature
 * (see accountBackup.ts) - the caller is responsible for encrypting this before it ever touches
 * disk. Empty on web/failure, never throws: an empty export is safe, just not useful.
 */
export async function exportAccountSessions(
  accountIds: string[],
  includeMailbox = false,
  opts: { pause?: () => Promise<void>; onProgress?: (done: number, total: number) => void; onError?: (message: string) => void } = {},
): Promise<SessionsByAccount> {
  const desktop = desktopBridge();
  if (desktop?.exportSessions) {
    try {
      return await desktop.exportSessions(accountIds, includeMailbox);
    } catch {
      return {};
    }
  }
  // 🔔 the background page (the app closed): its own bridge to the same browsers (lib/bgSessions.ts)
  if (inLinkBg() && hasBgSessions()) {
    return exportInChunks(
      accountIds,
      async (chunk) => {
        const { sessions, error } = await bgExportSessions(chunk);
        if (error) opts.onError?.(error);
        return sessions;
      },
      opts.pause ?? (() => new Promise<void>((resolve) => void setTimeout(resolve, 0))),
      undefined,
      opts.onProgress,
    );
  }
  if (!isRunningInAndroidApp()) return {};
  try {
    // 🍰 ~40 devices per native answer (lib/sessionChunks.ts), not all of them in one 100 MB text; a chunk that fails
    // gives no sessions for ITS devices only (the others still come)
    return await exportInChunks(
      accountIds,
      (chunk) =>
        withBridgeLabel("exportSessionCookies", async () => {
          try {
            const { sessions } = await LocalBrowser.exportSessionCookies({ accountIds: chunk, ...(includeMailbox ? { mailbox: true } : {}) });
            return sessions;
          } catch (e) {
            // told, not hidden: the sessions round shows how many chunks the phone refused (lib/sessionsStatus.ts)
            opts.onError?.(e instanceof Error ? e.message : "رفض الهاتف تصدير دفعة");
            return {};
          }
        }),
      opts.pause ?? (() => new Promise<void>((resolve) => void setTimeout(resolve, 0))),
      undefined,
      opts.onProgress,
    );
  } catch {
    return {};
  }
}

/**
 * Restores previously-exported session cookies into their accounts' isolated profiles. Only call
 * this after the sessions have actually been decrypted from a backup file (see
 * accountBackup.ts#readEncryptedBackupFile) - this function itself has no idea where they came
 * from and does no validation beyond what the native side already does.
 */
export async function importAccountSessions(sessions: SessionsByAccount): Promise<{ ok: boolean; importedCount: number }> {
  const desktop = desktopBridge();
  if (desktop?.importSessions) {
    // 🖥️ Into each device's own windows on the laptop (Starlink and 📧 its mailbox).
    try {
      const { importedCount } = await desktop.importSessions(sessions);
      return { ok: true, importedCount };
    } catch {
      return { ok: false, importedCount: 0 };
    }
  }
  if (inLinkBg() && hasBgSessions()) return bgImportSessions(sessions);
  if (!isRunningInAndroidApp()) return { ok: false, importedCount: 0 };
  try {
    const { importedCount } = await LocalBrowser.importSessionCookies({ sessions });
    return { ok: true, importedCount };
  } catch {
    return { ok: false, importedCount: 0 };
  }
}

/**
 * Whether one account's isolated browser is still signed in to Starlink (see
 * LocalBrowserPlugin#checkSession). "unknown" on web/failure, never throws.
 */
/** 📥 The file last opened with STAR NET from Telegram (once); null when none / not on Android. */
export async function takeSharedFile(): Promise<string | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return (await LocalBrowser.takeSharedFile()).text;
  } catch {
    return null;
  }
}

export async function checkAccountSession(accountId: string): Promise<SessionStatus> {
  if (inLinkBg() && hasBgSessions()) return (await bgCheckSession(accountId)) as SessionStatus;
  if (!isRunningInAndroidApp()) return "unknown";
  try {
    const { status } = await LocalBrowser.checkSession({ accountId });
    return status;
  } catch {
    return "unknown";
  }
}

/**
 * Opens Android's own per-app notification settings screen - the one switch that already
 * controls both sync-result and reminder notifications (see SyncNotifier.java). A no-op outside
 * the Android app; never throws, since there's nothing the caller can usefully do about a failed
 * "open a settings screen" beyond letting the button appear to do nothing.
 */
export async function openNotificationSettings(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.openNotificationSettings();
  } catch {
    // Nothing to recover - see doc comment above.
  }
}

// ---- 💳 filling Starlink's card form with my own cards (CardFillController on the phone) ----

/** The completed cards go to the device browsers (this phone only); [] removes them. Never on a
 * rep's phone. No-op on web. */
export async function pushFillCards(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    const cards = isRepWorkspace() ? [] : fillItems(loadPaymentCards(), loadCardFillBook(), devicesPerCard(loadDemoAccounts([])));
    await LocalBrowser.setFillCards({ cards });
  } catch {
    // the next change pushes again
  }
}

/** 🪪 What he saved for Starlink's identity page goes to the device browsers (this phone only) - on opening the app too, so data saved
 * before it could reach them gets there by itself. No-op on web. */
export async function pushIdentity(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.saveIdentity({ people: identityJson(loadIdentityMap()) });
  } catch {
    // the next opening pushes again
  }
}

// ---- 💳 KAST card mail (KastWatch on the phone) ----

/** The devices' expected Starlink dollars and cards, for the refused-payment alert (also starts
 * the hourly check). No-op on web. */
export async function pushKastDevices(devices: KastDevice[]): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.kastSetDevices({ devices });
  } catch {
    // the next change pushes again
  }
}

/** One check of the KAST mail now (the app just opened / came back). */
export async function kastCheckNow(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.kastCheckNow();
  } catch {
    // the hourly check still runs
  }
}

/** 💳 Whether STAR NET reads the KAST app's notifications («Notification access»). */
export async function kastNotificationsEnabled(): Promise<boolean | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return (await LocalBrowser.kastNotificationsStatus()).enabled;
  } catch {
    return null;
  }
}

/** ⏯️ Whether the KAST app's notifications are read on this phone; `on` changes it. Null off the phone or on an older build. */
export async function kastReading(on?: boolean): Promise<boolean | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return (await LocalBrowser.kastReading(on === undefined ? {} : { on })).on;
  } catch {
    return null;
  }
}

/** 🔔 The notification reader: access on, and really bound right now (null off the phone). */
export async function notificationReaderStatus(): Promise<NotificationReaderStatus | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return await LocalBrowser.kastNotificationsStatus();
  } catch {
    return null;
  }
}

/** 🔄 Turns the reader off and on (after an update some phones never bind it again). */
export async function restartNotificationReader(): Promise<NotificationReaderStatus | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    return await LocalBrowser.restartNotificationReader();
  } catch {
    return null;
  }
}

/** Opens Android's «Notification access» screen. */
export async function openKastNotificationAccess(): Promise<void> {
  if (!isRunningInAndroidApp()) return;
  try {
    await LocalBrowser.openKastNotificationAccess();
  } catch {
    // nothing to open on this phone
  }
}

/** Moves the dollars received (KAST mail) from the phone into the app's own store, then forgets
 * them there. Returns the ones that are new to the app. */
export async function drainKastDeposits(): Promise<CardDeposit[]> {
  if (!isRunningInAndroidApp()) return [];
  try {
    const { deposits } = await LocalBrowser.kastPendingDeposits();
    if (!deposits.length) {
      // approved after KAST's word was already here
      const kept = loadCardDeposits();
      const settled = settleSeenTopUps(kept, loadCardTopUps());
      if (settled !== kept) saveCardDeposits(settled);
      return [];
    }
    const before = loadCardDeposits();
    const after = settleSeenTopUps(mergeCardDeposits(before, deposits), loadCardTopUps());
    saveCardDeposits(after);
    await LocalBrowser.kastAckDeposits({ ids: deposits.map((d) => d.id) });
    const known = new Set(before.map((d) => d.id));
    return after.filter((d) => !known.has(d.id) && d.status === "pending");
  } catch {
    return [];
  }
}

/** 🏦 Moves the bank / wallet notifications kept on the phone into «حسابي»'s suggestions (saved
 * before they're forgotten there). `ownNumbers`: my numbers, to tell my own transfers apart. */
export function drainBankNotices(ownNumbers: string[]): Promise<{ inbox: BankInbox; added: number } | null> {
  // 🩺 named in the freeze report: «صندوق البنك» (his Dec 14 2026: no work may stay «لا عمل مُسمّى»)
  return tracked("صندوق البنك", () => drainBankNoticesOnce(ownNumbers));
}

async function drainBankNoticesOnce(ownNumbers: string[]): Promise<{ inbox: BankInbox; added: number } | null> {
  if (!isRunningInAndroidApp()) return null;
  try {
    const { notices } = await LocalBrowser.bankPendingNotices();
    if (!notices.length) return null;
    const result = ingestBankNotices(forgetUnreadSeen(loadBankInbox()), notices, ownNumbers);
    saveBankInbox(result.inbox);
    await LocalBrowser.bankAckNotices({ ids: notices.map((n) => n.id) });
    return result;
  } catch {
    return null;
  }
}

/** 📷 «البحث بصورة»: the text of a picture, read on the phone (Android only). */
export async function readImageText(dataUrl: string): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, message: "البحث بصورة يعمل في تطبيق الهاتف" };
  try {
    const result = await LocalBrowser.readImageText({ dataUrl });
    return { ok: true, text: result.text ?? "" };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذّرت قراءة الصورة" };
  }
}

/** 🆕 Downloads the update APK inside the Android app and opens the installer (no browser - his
 * Oct 22 2026 report: the link opened in Edge and never downloaded). `onPercent` gets 0-100, or -1
 * when the size is unknown. */
export async function downloadAppUpdate(
  url: string,
  onPercent: (percent: number) => void,
  /** The build wanted: a file already downloaded for it in the background installs at once. */
  commit?: string,
): Promise<{ ok: true; status: "installing" | "needsPermission" } | { ok: false; message: string }> {
  if (!isRunningInAndroidApp()) return { ok: false, message: "التنزيل داخل التطبيق يعمل في أندرويد فقط" };
  const handle = await LocalBrowser.addListener("appUpdateProgress", (event) => onPercent(event.percent));
  try {
    const result = await LocalBrowser.downloadAppUpdate({ url, ...(commit ? { commit } : {}) });
    return { ok: true, status: result.status };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "تعذّر تنزيل التحديث" };
  } finally {
    void handle.remove();
  }
}

/** 📲 Downloads `commit`'s APK in the background on Wi-Fi (nothing opens) - true once one tap installs it.
 * Never throws: offline, mobile data or an old app build just means "not ready" (the tap downloads then). */
export async function prefetchAppUpdate(url: string, commit: string): Promise<boolean> {
  if (!isRunningInAndroidApp()) return false;
  try {
    return (await LocalBrowser.prefetchAppUpdate({ url, commit, wifiOnly: true })).ready === true;
  } catch {
    return false;
  }
}
