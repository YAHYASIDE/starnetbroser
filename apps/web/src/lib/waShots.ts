/**
 * 📥 The phone's side of «لقطات التحويل» (native WhatsAppShots.java): WhatsApp's received pictures, their text, and the bank's waiting
 * notifications. The app in front asks through the plugin; the background page (the app closed) has no Capacitor and asks through its own
 * bridge (LinkBackgroundService.java `shots`). Nothing here throws: a phone that can't answer says `error`.
 */

import type { PictureSend } from "./statementOffer";
import { LocalBrowser } from "@starnet/local-browser-plugin";
import type { RawBankNotice } from "./bankNotices";
import type { CardDeposit } from "./kastCards";
import { isRunningInAndroidApp } from "./localBrowser";
import type { LineRow } from "./moneyLine";
import type { ShotText } from "./waReceipts";

export interface ReaderState {
  enabled: boolean;
  connected: boolean;
  lastSeenAt: number;
}
export interface ShotsStatus {
  granted: boolean;
  /** Android 14: he allowed some pictures only. */
  partial: boolean;
  /** The background service is up (works with the app closed). */
  closed: boolean;
  reader: ReaderState;
}
export interface ShotFile {
  id: number;
  /** Seconds. */
  added: number;
  from: { name: string; phone?: string }[];
}

type Answer = Record<string, unknown> & { error?: string };
interface Bridge {
  shots?(op: string, arg: string, ticket: number): void;
  moneyLine?(arg: string): string;
}

const bridge = (): Bridge | null => (typeof window === "undefined" ? null : ((window as unknown as { StarnetLinkBg?: Bridge }).StarnetLinkBg ?? null));
const ANSWER_MS = 45_000;
let ticket = 0;
const waiting = new Map<number, (a: Answer) => void>();

function askBridge(op: string, arg: string): Promise<Answer> {
  (window as unknown as { __starnetShots?: (t: number, text: string) => void }).__starnetShots ??= (t, text) => {
    let answer: Answer = { error: "unreadable" };
    try {
      answer = JSON.parse(text) as Answer;
    } catch {
      // said as an error
    }
    waiting.get(t)?.(answer);
  };
  const mine = ++ticket;
  return new Promise((resolve) => {
    const end = (a: Answer) => {
      clearTimeout(timer);
      waiting.delete(mine);
      resolve(a);
    };
    const timer = setTimeout(() => end({ error: "timeout" }), ANSWER_MS);
    waiting.set(mine, end);
    try {
      bridge()!.shots!(op, arg, mine);
    } catch {
      end({ error: "refused" });
    }
  });
}

/** This page can read WhatsApp's pictures (the Android app, or its background page). */
export function canReadShots(): boolean {
  return typeof bridge()?.shots === "function" || isRunningInAndroidApp();
}

async function ask(op: string, arg: Record<string, unknown> = {}): Promise<Answer> {
  const text = JSON.stringify(arg);
  if (typeof bridge()?.shots === "function") return askBridge(op, text);
  if (!isRunningInAndroidApp()) return { error: "no phone" };
  try {
    return (await LocalBrowser.whatsappShots({ op, arg: text })).answer as Answer;
  } catch {
    return { error: "failed" }; // an older build of the app
  }
}

export async function shotsStatus(): Promise<ShotsStatus | null> {
  const a = await ask("status");
  return a.error ? null : (a as unknown as ShotsStatus);
}

/** The pictures saved after this one, oldest first; `left` = how many more wait. */
export async function listShots(after: number, afterId: number, limit: number): Promise<{ items: ShotFile[]; left: number } | null> {
  const a = await ask("list", { after, afterId, limit });
  return a.error ? null : (a as unknown as { items: ShotFile[]; left: number });
}

/** "gone" = deleted from the phone; null = try again later. */
export async function readShotText(id: number): Promise<ShotText | "gone" | null> {
  const a = await ask("read", { id });
  return a.error === "gone" ? "gone" : a.error ? null : (a as unknown as ShotText);
}

/** The picture as a JPEG (base64), or null when it is no longer on this phone. */
export async function shotPicture(id: number, max = 1100): Promise<string | null> {
  const a = await ask("image", { id, max });
  return typeof a.data === "string" ? a.data : null;
}

/** What waits on the phone for «حسابي»: the banks' notifications, and the KAST card's (`card`). */
export async function bankWaiting(): Promise<{ notices: RawBankNotice[]; card?: Omit<CardDeposit, "status">[]; reader: ReaderState } | null> {
  const a = await ask("notices");
  return a.error ? null : (a as unknown as { notices: RawBankNotice[]; card?: Omit<CardDeposit, "status">[]; reader: ReaderState });
}

export async function askPhotoAccess(): Promise<void> {
  try {
    if (isRunningInAndroidApp()) await LocalBrowser.askPhotoAccess();
  } catch {
    // an older build
  }
}

export interface LineState {
  /** «الظهور فوق التطبيقات» is allowed. */
  canOverlay: boolean;
  /** The app may show notifications. */
  canNotify: boolean;
  running: boolean;
  /** `do: "take"`: what he wrote on the screen and no page wrote down yet. */
  ops?: unknown;
}

type LineAsk = { line: boolean; notice: boolean; size: number; glass: number; rows: LineRow[]; [form: string]: unknown } | { do: "take" | "reset" } | { do: "places"; rows?: unknown[]; [form: string]: unknown } | { do: "done"; results: { id: string; ok: boolean; text: string }[]; offer?: StatementOfferAsk } | { do: "picture"; id: string; base64?: string };

/** 🖼️ «أرسل له كشف حسابه», shown over the apps (native StatementOffer.java); `route` = where STAR NET shows the same when no picture could be made here. */
export interface StatementOfferAsk {
  id: string;
  name: string;
  sends: PictureSend[];
  route: string;
}

/** 📌 «خط الرصيد» (native MoneyLineService.java): shows these rows, stops it (null), or hands over what he wrote on it. Null = not on a phone, or an
 * older build. */
export async function askMoneyLine(input: LineAsk | null): Promise<LineState | null> {
  const arg = input ? JSON.stringify(input) : "";
  try {
    if (typeof bridge()?.moneyLine === "function") return JSON.parse(bridge()!.moneyLine!(arg)) as LineState;
    if (!isRunningInAndroidApp()) return null;
    return (await LocalBrowser.moneyLine({ arg })) as LineState;
  } catch {
    return null;
  }
}
