import { WebPlugin } from "@capacitor/core";
import type {
  LessonRecord,
  NotificationReaderStatus,
  DeviceReminder,
  AppEventRaw,
  BankNoticeRaw,
  WhatsAppAgentMessageRaw,
  WhatsAppAgentSeen,
  WhatsAppAgentNativeEntry,
  WhatsAppMessageRaw,
  FillCardItem,
  KastDeposit,
  KastDevice,
  AckPendingAccountSyncsOptions,
  AckPendingAccountSyncsResult,
  AuthorizeDriveOptions,
  AuthorizeDriveResult,
  CheckSessionOptions,
  ClearDriveTokenOptions,
  CheckSessionResult,
  DeleteAccountSessionOptions,
  DeleteAccountSessionResult,
  ExportSessionCookiesOptions,
  ExportSessionCookiesResult,
  ImportSessionCookiesOptions,
  ImportSessionCookiesResult,
  IsSupportedResult,
  ListPendingAccountSyncsResult,
  VerificationCode,
  AutoSyncResult,
  LocalBrowserPlugin,
  OpenAccountBrowserOptions,
  OpenMailBrowserOptions,
  ListMailSessionsResult,
  SetAutoSyncAccountIdsOptions,
  ScheduledSyncsOptions,
  SetAutoSyncAccountIdsResult,
  SetAutoSyncEnabledOptions,
  SetAutoSyncEnabledResult,
  TelegramBot,
  TelegramInboxMessage,
  TelegramPollResult,
  TelegramStatus,
  SyncNowOptions,
} from "./definitions";

const WEB_UNSUPPORTED_MESSAGE =
  "هذه الميزة متاحة فقط داخل تطبيق STAR NET لنظام Android - المتصفحات المعزولة لكل حساب تحتاج WebView أصلي ولا يمكن توفيرها من متصفح الويب.";

/**
 * The web/GitHub Pages fallback. There is no native WebView here, so there
 * is no way to give two accounts isolated cookie jars - per the product
 * requirement, this must say so plainly rather than silently opening a
 * shared session.
 */
export class LocalBrowserWeb extends WebPlugin implements LocalBrowserPlugin {
  async isSupported(): Promise<IsSupportedResult> {
    return { supported: false };
  }

  async openAccountBrowser(_options: OpenAccountBrowserOptions): Promise<void> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async openMailBrowser(_options: OpenMailBrowserOptions): Promise<void> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async listMailSessions(): Promise<ListMailSessionsResult> {
    return { sessions: [] };
  }

  async deleteAccountSession(_options: DeleteAccountSessionOptions): Promise<DeleteAccountSessionResult> {
    return { deleted: false };
  }

  async listPendingAccountSyncs(): Promise<ListPendingAccountSyncsResult> {
    return { syncs: [] };
  }

  async listVerificationCodes(): Promise<{ codes: VerificationCode[] }> {
    return { codes: [] };
  }

  async clearVerificationCodes(): Promise<void> {}

  async setCodeDevices(): Promise<void> {}

  async takeAutoSyncResults(): Promise<{ results: AutoSyncResult[] }> {
    return { results: [] };
  }

  async backgroundSyncStatus(): Promise<{ canRun: boolean }> {
    return { canRun: false };
  }

  async assistantStatus(): Promise<{ canOverlay: boolean; running: boolean }> {
    return { canOverlay: false, running: false };
  }

  async assistantStart(): Promise<{ started: boolean }> {
    return { started: false };
  }

  async assistantStop(): Promise<void> {}

  async listenVoice(): Promise<{ text?: string; error?: string }> {
    return { error: "not-android" };
  }

  async stopVoice(): Promise<void> {}

  async listLessons(): Promise<{ lessons: LessonRecord[] }> {
    return { lessons: [] };
  }

  async lessonPicture(): Promise<{ data?: string }> {
    return {};
  }

  async voiceCapability(): Promise<{ onDevice: boolean; sdk: number }> {
    return { onDevice: false, sdk: 0 };
  }

  async openAppDetails(): Promise<void> {}

  async recipeServiceStatus(): Promise<{ enabled: boolean; connected: boolean }> {
    return { enabled: false, connected: false };
  }

  async openAccessibilitySettings(): Promise<void> {}

  async launchableApps(): Promise<{ apps: { package: string; label: string }[] }> {
    return { apps: [] };
  }

  async recipeRecordStart(_options: { package: string }): Promise<{ started: boolean }> {
    return { started: false };
  }

  async recipeRecordStop(): Promise<{ steps: [] }> {
    return { steps: [] };
  }

  async recipeTakeRecording(): Promise<{ steps: [] }> {
    return { steps: [] };
  }

  async recipeRun(_options: { name: string; package: string; steps: [] }): Promise<{ started: boolean; error?: string }> {
    return { started: false, error: "no-service" };
  }

  async recipeApprove(): Promise<void> {}

  async recipeStop(): Promise<void> {}

  async recipeState(): Promise<{ state: "idle" | "running" | "waiting"; name: string; index: number; total: number; detail: string }> {
    return { state: "idle", name: "", index: 0, total: 0, detail: "" };
  }

  async openOverlaySettings(): Promise<void> {
    return;
  }

  async startBackgroundSync(_options: { accounts: { accountId: string; accountName: string }[]; label?: string; travelCheck?: boolean }): Promise<{ started: boolean }> {
    return { started: false };
  }

  async stopBackgroundSync(): Promise<void> {
    return;
  }

  async startSignInRun(_options: { accounts: { accountId: string; accountName: string; email: string; password: string }[]; trial: boolean; extra?: string }): Promise<{ started: boolean; reason?: string }> {
    return { started: false, reason: "unsupported" };
  }

  async stopSignInRun(): Promise<void> {
    return;
  }

  async signInRun(): Promise<{ json: string }> {
    return { json: "{}" };
  }

  async setMailDomain(options: { domain: string }): Promise<{ domain: string }> {
    return { domain: options.domain };
  }

  async setScheduledSyncs(_options: ScheduledSyncsOptions): Promise<void> {
    return;
  }

  async setLinkBackground(_options: { on: boolean }): Promise<{ running: boolean }> {
    return { running: false };
  }

  async scheduleSyncRetry(_options: { accounts: { accountId: string; accountName: string }[]; label?: string; travelCheck?: boolean }): Promise<{ minutes: number }> {
    return { minutes: 0 };
  }

  async scheduleBillCheck(_options: { accountId: string; accountName: string; delaysMs: number[] }): Promise<void> {
    return;
  }

  async cancelBillCheck(_options: { accountId: string }): Promise<void> {
    return;
  }

  async ackPendingAccountSyncs(_options: AckPendingAccountSyncsOptions): Promise<AckPendingAccountSyncsResult> {
    return { acked: true };
  }

  // There is no isolated browser (and so no background worker) to schedule anything for on web -
  // resolving `saved: true` with nothing stored is not a lie, since there was never anything to
  // save in the first place, just like ackPendingAccountSyncs above.
  async setAutoSyncAccountIds(_options: SetAutoSyncAccountIdsOptions): Promise<SetAutoSyncAccountIdsResult> {
    return { saved: true };
  }

  // No background worker on web - the choice is simply echoed back.
  async setAutoSyncEnabled(options: SetAutoSyncEnabledOptions): Promise<SetAutoSyncEnabledResult> {
    return { enabled: options.enabled };
  }

  // The Telegram bot lives in the Android app (its token in native storage) - on web it's simply
  // not connected, and anything that would send is refused rather than silently dropped.
  async telegramConnect(_options: { token: string; bot?: TelegramBot }): Promise<{ botName: string; chatName: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async telegramStatus(): Promise<TelegramStatus> {
    return { configured: false, stoppedEnabled: false };
  }

  async telegramDisconnect(_options?: { bot?: TelegramBot }): Promise<void> {
    return;
  }

  async telegramSetOptions(_options: { stopped?: boolean; repsStopped?: boolean }): Promise<void> {
    return;
  }

  async telegramSetRepChats(_options: { chatReps: Record<string, string> }): Promise<void> {
    return;
  }

  async prefetchAppUpdate(_options: { url: string; commit: string; wifiOnly?: boolean }): Promise<{ ready: boolean }> {
    return { ready: false };
  }

  async uploadDriveFile(_options: { accessToken: string; folderId: string; name: string; path: string }): Promise<{ id: string; name: string }> {
    throw this.unavailable("uploadDriveFile is only available in the Android app");
  }

  async exitReasons(): Promise<{ items: { at: number; reason: string; process?: string; text: string; stack?: string }[] }> {
    return { items: [] };
  }

  async memoryInfo(): Promise<{ totalPssMb: number; javaHeapMb: number; nativeHeapMb: number; availMb: number; thresholdMb: number; lowMemory: boolean }> {
    throw this.unavailable("memoryInfo is only available in the Android app");
  }

  async saveIdentity(_options: { people: string }): Promise<void> {
    // nothing to keep off the Android app
  }

  async saveIdentityPhoto(_options: { kind: "passport" | "selfie"; dataUrl: string }): Promise<void> {
    throw this.unavailable("saveIdentityPhoto is only available in the Android app");
  }

  async deleteIdentityPhoto(_options: { kind: "passport" | "selfie" }): Promise<void> {
    // nothing to delete off the Android app
  }

  async identityStatus(): Promise<{ passport: boolean; selfie: boolean }> {
    return { passport: false, selfie: false };
  }

  async setWhatsAppApp(_options: { app: "personal" | "business" | "ask" }): Promise<void> {
    // nothing to keep off the Android app
  }

  async readClipboard(): Promise<{ text: string }> {
    return { text: "" };
  }

  async whatsappApps(): Promise<{ apps: { id: "personal" | "business"; installed: boolean }[] }> {
    return { apps: [] };
  }

  async openWhatsAppLink(_options: { url: string; app: "personal" | "business" }): Promise<void> {
    throw this.unavailable("openWhatsAppLink is only available in the Android app");
  }

  async shareImageToWhatsApp(_options: { base64: string; fileName?: string; phone?: string; text?: string; app?: "personal" | "business" }): Promise<{ direct: boolean }> {
    throw this.unavailable("shareImageToWhatsApp is only available in the Android app");
  }

  async telegramSend(_options: { text: string; bot?: TelegramBot; chatId?: string; reply?: boolean; replyMarkup?: string; html?: boolean }): Promise<{ queued: boolean }> {
    return { queued: false };
  }

  async telegramSchedule(_options: { key: string; at: number; text: string; bot?: TelegramBot; chatId?: string; replyMarkup?: string }): Promise<void> {
    return;
  }

  async telegramCancel(_options: { key: string }): Promise<void> {
    return;
  }

  async takeSharedFile(): Promise<{ text: string | null }> {
    return { text: null };
  }

  async telegramSendDocument(_options: { fileName: string; base64: string; caption?: string; bot?: TelegramBot; chatId?: string; photo?: boolean; contentType?: string }): Promise<void> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async telegramPoll(_options: { offset?: number; bot?: TelegramBot }): Promise<TelegramPollResult> {
    return { messages: [], nextOffset: 0 };
  }

  async telegramSetInstant(_options: { enabled: boolean }): Promise<void> {
    return;
  }

  async telegramSetReplies(_options: { snapshot: string }): Promise<void> {
    return;
  }

  async telegramTakeInbox(): Promise<{ messages: TelegramInboxMessage[]; running: boolean }> {
    return { messages: [], running: false };
  }

  async openAutostartSettings(): Promise<{ opened: "maker" | "app" }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async requestBatteryUnrestricted(): Promise<void> {
    return;
  }

  async telegramResolveEdit(_options: { id: string }): Promise<void> {
    return;
  }

  async telegramForgetRequest(_options: { chatId: string }): Promise<void> {
    return;
  }

  async pinShortcut(_options: { id: string; label: string; route: string; emoji?: string; color?: string }): Promise<{ pinned: boolean; unsupported: boolean }> {
    return { pinned: false, unsupported: true };
  }

  async readImageText(): Promise<{ text: string }> {
    throw this.unavailable("Reading a picture's text requires the native Android app.");
  }

  async whatsappShots(): Promise<{ answer: Record<string, unknown> }> {
    return { answer: { error: "no phone" } };
  }

  async moneyLine(): Promise<{ canOverlay: boolean; canNotify: boolean; running: boolean }> {
    return { canOverlay: false, canNotify: false, running: false };
  }

  async klasScreen(): Promise<{ on: boolean }> {
    return { on: false };
  }

  async phoneContacts(): Promise<{ answer: Record<string, unknown> }> {
    return { answer: { error: "no phone" } };
  }

  async askPhotoAccess(): Promise<void> {
    return;
  }

  async downloadAppUpdate(): Promise<{ status: "installing" | "needsPermission" }> {
    throw this.unavailable("Downloading the app update requires the native Android app.");
  }

  async takeShortcutRoute(): Promise<{ route: string | null }> {
    return { route: null };
  }

  async postAppEvent(_options: { text: string; route?: string }): Promise<{ posted: boolean }> {
    return { posted: false };
  }

  async biometricStatus(): Promise<{ available: boolean }> {
    return { available: false };
  }

  async authenticateBiometric(_options: { title: string; subtitle?: string; cancel: string }): Promise<{ ok: boolean; error?: string }> {
    return { ok: false, error: "unavailable" };
  }

  async telegramResolveActivation(_options: { id: string }): Promise<void> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async telegramDownloadFile(_options: { fileId: string }): Promise<{ text: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async telegramDownloadImage(_options: { fileId: string; bot?: "reps" | "money" }): Promise<{ dataUrl: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async syncNow(_options?: SyncNowOptions): Promise<void> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  // No isolated profile exists on web, so there is genuinely nothing to read - an empty result is
  // accurate, not a lie, same reasoning as listPendingAccountSyncs above.
  async exportSessionCookies(_options: ExportSessionCookiesOptions): Promise<ExportSessionCookiesResult> {
    return { sessions: {} };
  }

  async importSessionCookies(_options: ImportSessionCookiesOptions): Promise<ImportSessionCookiesResult> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async checkSession(_options: CheckSessionOptions): Promise<CheckSessionResult> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  // There is no OS notification-settings screen to open outside the native app - a silent no-op,
  // not an error, same reasoning as setAutoSyncAccountIds above.
  async openNotificationSettings(): Promise<void> {
    return;
  }

  // Google Drive sign-in goes through Google Play services on the phone - nothing to do on web.
  async authorizeDrive(_options?: AuthorizeDriveOptions): Promise<AuthorizeDriveResult> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async clearDriveToken(_options: ClearDriveTokenOptions): Promise<void> {
    return;
  }

  async linkGmailCodes(_options: { email: string }): Promise<{ email: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async gmailCodesStatus(): Promise<{ email?: string }> {
    return {};
  }

  async unlinkGmailCodes(): Promise<void> {
    return;
  }

  async linkCardGmail(_options: { email: string }): Promise<{ email: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async listDeviceReminders(): Promise<{ reminders: DeviceReminder[] }> {
    return { reminders: [] };
  }

  async doneDeviceReminder(_options: { id: string }): Promise<void> {
    return;
  }

  async ringCall(_options: { title: string; body: string }): Promise<void> {
    return;
  }

  async stopCallRing(): Promise<void> {
    return;
  }

  async saveMedia(_options: { fileName: string; base64: string; mimeType: string; open?: boolean }): Promise<{ saved: boolean; where: string }> {
    return { saved: false, where: "" };
  }

  async callAudio(_options: { active: boolean; speaker: boolean }): Promise<void> {
    return;
  }

  async setAlertWatch(_options: { config: string }): Promise<{ running: boolean; readsToday?: number }> {
    return { running: false, readsToday: 0 };
  }

  async setSharedReminders(_options: { reminders: { id: string; at: number; device: string; note: string; route: string }[] }): Promise<void> {
    // no alarms outside the Android app
  }

  async addDeviceReminder(_options: { accountId: string; device: string; at: number; note: string }): Promise<{ id: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async cardGmailStatus(): Promise<{ email?: string }> {
    return {};
  }

  async unlinkCardGmail(): Promise<void> {
    return;
  }

  async checkCardGmail(): Promise<{ email: string; lastCodeMailAt?: number }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async cardCodeMails(): Promise<{ mails: { email: string; lost: boolean }[]; klas: boolean; team?: boolean; shared?: boolean; eyes?: boolean }> {
    return { mails: [], klas: false };
  }

  async shareCardCodes(_options: { on: boolean }): Promise<void> {
    return;
  }

  async linkCardCodeMail(_options: { email?: string }): Promise<{ email: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async unlinkCardCodeMail(_options: { email: string }): Promise<void> {
    return;
  }

  async checkCardCodeMails(): Promise<{ mails: { email: string; problem?: string; lastAt?: number }[] }> {
    return { mails: [] };
  }

  async tryCardCode(): Promise<{ shown: boolean }> {
    return { shown: false };
  }

  async latestGmailCode(): Promise<{ code?: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async linkDeviceGmail(_options: { email: string }): Promise<{ email: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async deviceGmailStatus(): Promise<{ emails: string[] }> {
    return { emails: [] };
  }

  async unlinkDeviceGmail(_options: { email: string }): Promise<void> {
    return;
  }

  async latestDeviceGmailCode(_options: { email: string }): Promise<{ code?: string }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async openAddGoogleAccount(): Promise<void> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async kastSetDevices(_options: { devices: KastDevice[] }): Promise<void> {
    return;
  }

  async kastCheckNow(): Promise<void> {
    return;
  }

  async kastPendingDeposits(): Promise<{ deposits: KastDeposit[] }> {
    return { deposits: [] };
  }

  async kastAckDeposits(_options: { ids: string[] }): Promise<void> {
    return;
  }

  async kastNotificationsStatus(): Promise<NotificationReaderStatus> {
    return { enabled: false };
  }

  async kastReading(_options: { on?: boolean }): Promise<{ on: boolean }> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async restartNotificationReader(): Promise<NotificationReaderStatus> {
    return { enabled: false };
  }

  async openKastNotificationAccess(): Promise<void> {
    throw this.unavailable(WEB_UNSUPPORTED_MESSAGE);
  }

  async bankPendingNotices(): Promise<{ notices: BankNoticeRaw[] }> {
    return { notices: [] };
  }

  async bankAckNotices(_options: { ids: string[] }): Promise<void> {
    return;
  }

  async whatsappPending(): Promise<{ messages: WhatsAppMessageRaw[] }> {
    return { messages: [] };
  }

  async whatsappAck(_options: { ids: string[] }): Promise<void> {
    return;
  }

  async whatsappSetup(_options: { answers?: string; enabled: boolean }): Promise<void> {
    return;
  }

  async whatsappAgentSetup(_options: { on: boolean; everyone: boolean; numbers: string[]; repKeys: string[] }): Promise<void> {
    return;
  }

  async whatsappAgentPending(): Promise<{ messages: WhatsAppAgentMessageRaw[] }> {
    return { messages: [] };
  }

  async whatsappAgentPack(_options: { pack: string }): Promise<void> {
    return;
  }

  async whatsappAgentHeartbeat(_options?: { away?: boolean }): Promise<void> {
    return;
  }

  async whatsappAgentTakeNative(): Promise<{ entries: WhatsAppAgentNativeEntry[] }> {
    return { entries: [] };
  }

  async whatsappAgentLastSeen(): Promise<{ seen?: WhatsAppAgentSeen; batteryUnrestricted?: boolean }> {
    return {};
  }

  async whatsappAgentAck(_options: { ids: string[] }): Promise<void> {
    return;
  }

  async whatsappAgentReply(_options: { id: string; key?: string; text: string }): Promise<{ sent: boolean }> {
    return { sent: false };
  }

  async whatsappStatus(): Promise<{ access: boolean; enabled: boolean; log: { name: string; question: string; at: number }[] }> {
    return { access: false, enabled: false, log: [] };
  }

  async setFillCards(_options: { cards: FillCardItem[] }): Promise<void> {
    return;
  }

  async appEventsPending(): Promise<{ events: AppEventRaw[] }> {
    return { events: [] };
  }

  async appEventsAck(_options: { ids: string[] }): Promise<void> {
    return;
  }
}
