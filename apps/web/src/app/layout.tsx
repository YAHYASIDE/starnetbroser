import type { Metadata, Viewport } from "next";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "./globals.css";
import { BottomNav } from "@/components/BottomNav";
import { AppLockGate } from "@/components/AppLockGate";
import { ActivationGate } from "@/components/ActivationGate";
import { RepModeGate } from "@/components/RepModeGate";
import { LinkBgSwitch } from "@/components/LinkBgSwitch";
import { StorageFullBanner } from "@/components/StorageFullBanner";
import { RepOpFlagsBanner } from "@/components/RepOpFlagsBanner";
import { WhatsAppSuggestionsBadge } from "@/components/WhatsAppSuggestionsBadge";
import { PortalRequestsBadge, PortalRunner } from "@/components/PortalLink";
import { RepFlagRunner, RepFlagsBanner } from "@/components/RepFlagsBanner";
import { TelegramBridge } from "@/components/TelegramBridge";
import { DataReloadBoundary } from "@/components/DataReloadBoundary";
import { RouteRepair } from "@/components/RouteRepair";
import { BrowserActionsRunner } from "@/components/BrowserActionsRunner";
import { ChatRunner } from "@/components/ChatRunner";
import { DocsRunner } from "@/components/DocsRunner";
import { WhatsAppRunner } from "@/components/WhatsAppRunner";
import { WaCloudRunner } from "@/components/WaCloudRunner";
import { CallManager } from "@/components/CallManager";
import { DesktopFocusFix } from "@/components/DesktopFocusFix";
import { ReceiptReaderRunner } from "@/components/ReceiptReaderRunner";
import { PhoneShortcutLayer } from "@/components/PhoneShortcutLayer";
import { RecipeRunPanel } from "@/components/RecipeRunPanel";
import { DeleteCodeHost } from "@/components/DeleteCodePrompt";
import { LatinDigitInputs } from "@/components/LatinDigitInputs";
import { WhatsNewTour } from "@/components/WhatsNewTour";
import { LiveSyncRunner } from "@/components/LiveSyncRunner";
import { DeviceLinkRunner } from "@/components/DeviceLinkRunner";
import { TeamSyncLine } from "@/components/TeamSyncLine";
import { RepCopyAutoRunner } from "@/components/RepCopyAutoRunner";
import { RepAutoStatementRunner } from "@/components/RepAutoStatementRunner";
import { RepSyncRunner } from "@/components/RepSyncRunner";
import { ReminderAlarmRunner } from "@/components/ReminderAlarmRunner";
import { MoneyLineRunner } from "@/components/MoneyLineRunner";
import { ContactRunner } from "@/components/ContactRunner";
import { ScreenIndexRunner } from "@/components/ScreenIndexRunner";
import { KlasPhoneRunner } from "@/components/KlasPhoneRunner";
import { ReceiptChecksRunner } from "@/components/ReceiptChecksRunner";
import { WaReceiptsRunner } from "@/components/WaReceiptsRunner";
import { LinkGuardListener } from "@/components/LinkGuardListener";
import { KlasDock } from "@/components/KlasDock";
import { DeskSidebar, DeskKeys } from "@/components/DeskSidebar";
import { LaunchSplash } from "@/components/LaunchSplash";
import { BigStorageGate } from "@/components/BigStorageGate";
import { LongTaskWatch } from "@/components/LongTaskWatch";
import { TapGuard } from "@/components/TapGuard";
import { WhatsAppAppPicker } from "@/components/WhatsAppAppPicker";
import { SendChoiceHost } from "@/components/SendChoiceHost";
import { StatementOfferBar } from "@/components/StatementOfferBar";
import { BackgroundPart } from "@/components/BackgroundParts";
import { BackupRunner } from "@/components/BackupRunner";
import { MemTraceRunner } from "@/components/MemTraceRunner";
import { ErrorBoundary, ScreenBoundary } from "@/components/ErrorBoundary";

export const metadata: Metadata = {
  title: "STAR NET",
  description: "إدارة حسابات وأجهزة Starlink",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#060A14",
};

// Applies a saved manual light/dark choice (settingsStore.ts's "starnet.theme") before first
// paint, so there's no flash of the wrong theme while React hydrates - kept in sync with
// applyThemePreference's own logic, duplicated here only because this must run as plain JS
// before any module import.
// 🖥️ The Windows app (its preload's bridge is there before any page script) gets the laptop
// layout - html.desk, see "Windows layout" in globals.css - before first paint too.
const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem("starnet.theme");document.documentElement.setAttribute("data-theme",t==="light"||t==="system"?t:"dark");}catch(e){document.documentElement.setAttribute("data-theme","dark");}try{if(window.starnetDesktop){document.documentElement.classList.add("desk");if(localStorage.getItem("starnet.deskSidebar")==="collapsed")document.documentElement.classList.add("desk-collapsed");}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the inline theme script sets data-theme on <html> before React
    // hydrates (to avoid a flash of the wrong theme), which React would otherwise flag.
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* 🌌 the opening screen - first in the page, dark from the very first frame */}
        <LaunchSplash />
        {/* 🗄️ the data is loaded from IndexedDB (moved there once) before anything reads it - lib/bigStorage.ts */}
        <LongTaskWatch />
        {/* 👆 a repeated tap on the same button is one tap - no second session, page or copy */}
        <TapGuard />
        <BigStorageGate>
        {/* 🔐 nothing runs on a phone that wasn't activated with his code - not even the bridges below. */}
        {/* 🔔 the background page (/linkbg) runs the team link only: no activation, lock or rep gate there (lib/linkBackground.ts) */}
        {/* 🔔 … and the reps' sync on the same path (his Dec 21 2026 choice) - their sessions wait for the app (components/RepSyncRunner.tsx) */}
        <LinkBgSwitch
          linkOnly={
            <>
              <BackgroundPart part="link" runner="deviceLink"><DeviceLinkRunner /></BackgroundPart>
              <BackgroundPart part="link" runner="repSync"><RepSyncRunner /></BackgroundPart>
              {/* ⏰ a reminder written on another phone gets its alarm here with the app closed */}
              <ReminderAlarmRunner />
              {/* 📱 «كلاص» working over the other apps: this page is its head */}
              <KlasPhoneRunner />
              {/* 📥 the transfer screenshots WhatsApp saved, with the app closed */}
              <BackgroundPart part="link" runner="waReceipts"><WaReceiptsRunner /></BackgroundPart>
              {/* 📌 «خط الرصيد» follows the bank and his writes with the app closed */}
              <BackgroundPart part="link" runner="moneyLine"><MoneyLineRunner /></BackgroundPart>
              {/* 👁 the devices «كلاص» finds on the screen */}
              <BackgroundPart part="link" runner="screenIndex"><ScreenIndexRunner /></BackgroundPart>
              <BackgroundPart part="link" runner="contacts"><ContactRunner /></BackgroundPart>
              {/* 🧾 the receipts checked on «كلاص» reach the team at once */}
              <BackgroundPart part="link" runner="receiptChecks"><ReceiptChecksRunner /></BackgroundPart>
            </>
          }
        >
        <ActivationGate>
        <AppLockGate>
          <RepModeGate>
            {/* 🧯 an error draws «تعذّر عرض هذه الشاشة» on this screen only - the rest keeps working (components/ErrorBoundary.tsx) */}
            <DataReloadBoundary><ScreenBoundary>{children}</ScreenBoundary></DataReloadBoundary>
            <RouteRepair />
            <BottomNav />
            <DeskSidebar />
            {/* 🎙️ «كلاص» over any page: it stays while the page under it changes */}
            <ErrorBoundary quiet name="klas"><KlasDock /></ErrorBoundary>
            <DeskKeys />
            <ErrorBoundary quiet name="whatsNewTour"><WhatsNewTour /></ErrorBoundary>
            {/* ⏱️ each runner starts on its own, a few seconds after the one before (lib/backgroundParts.ts RUNNER_START_MS) */}
            <BackgroundPart part="link" runner="liveSync"><LiveSyncRunner /></BackgroundPart>
            <BackgroundPart part="link" runner="deviceLink"><DeviceLinkRunner /></BackgroundPart>
            <BackgroundPart part="link" runner="teamSyncLine"><TeamSyncLine /></BackgroundPart>
            <BackgroundPart part="link" runner="portal"><PortalRunner /></BackgroundPart>
            <BackgroundPart part="reps" runner="repCopy"><RepCopyAutoRunner /></BackgroundPart>
            <BackgroundPart part="reps" runner="repStatement"><RepAutoStatementRunner /></BackgroundPart>
            <BackgroundPart part="whatsapp" runner="whatsapp"><WhatsAppRunner /></BackgroundPart>
            <BackgroundPart part="whatsapp" runner="waCloud"><WaCloudRunner /></BackgroundPart>
            <ErrorBoundary quiet name="banners">
              <RepOpFlagsBanner />
              <WhatsAppSuggestionsBadge />
              <PortalRequestsBadge />
              <RepFlagsBanner />
            </ErrorBoundary>
            <BackgroundPart part="reps" runner="repFlag">
              <RepFlagRunner />
            </BackgroundPart>
            <LinkGuardListener />
            <ReminderAlarmRunner />
          </RepModeGate>
        </AppLockGate>
        {/* 🔗 the reps' link: outside the rep gate - a phone just linked as a rep's has no app yet, this brings it (components/RepModeGate.tsx) */}
        <BackgroundPart part="link" runner="repSync"><RepSyncRunner /></BackgroundPart>
        {/* 🗂️ the chat, the warnings and the team's sessions over Cloudflare - on the operator's phones and the reps' (components/DocsRunner.tsx) */}
        <BackgroundPart part="link" runner="docs"><DocsRunner /></BackgroundPart>
        <BackgroundPart part="telegram" runner="telegram">
          <TelegramBridge />
        </BackgroundPart>
        <DesktopFocusFix />
        <BackgroundPart part="receipts" runner="receipts">
          <ReceiptReaderRunner />
        </BackgroundPart>
        <BackgroundPart part="receipts" runner="waReceipts"><WaReceiptsRunner /></BackgroundPart>
        <BackgroundPart part="link" runner="moneyLine"><MoneyLineRunner /></BackgroundPart>
        <BackgroundPart part="link" runner="screenIndex"><ScreenIndexRunner /></BackgroundPart>
        <BackgroundPart part="link" runner="contacts"><ContactRunner /></BackgroundPart>
        <BackgroundPart part="link" runner="receiptChecks"><ReceiptChecksRunner /></BackgroundPart>
        <BackgroundPart part="browser" runner="browser">
          <BrowserActionsRunner />
        </BackgroundPart>
        <BackgroundPart part="chat" runner="chat"><ChatRunner /></BackgroundPart>
        <BackgroundPart part="chat" runner="call"><CallManager /></BackgroundPart>
        {/* 🗓️ the automatic backups: any page, after 60 s of quiet (lib/backupSchedule.ts) */}
        <BackupRunner />
        {/* 📈 a memory sample a minute, for 🩺 (lib/memTrace.ts) */}
        <MemTraceRunner />
        <PhoneShortcutLayer />
        <RecipeRunPanel />
        <StorageFullBanner />
        <DeleteCodeHost />
        <LatinDigitInputs />
        <WhatsAppAppPicker />
        <SendChoiceHost />
        <StatementOfferBar />
        </ActivationGate>
        </LinkBgSwitch>
        </BigStorageGate>
      </body>
    </html>
  );
}
