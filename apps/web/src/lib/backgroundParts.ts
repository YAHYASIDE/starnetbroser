/**
 * 🧩 The background parts (team link, bots, chat, WhatsApp, reps' copies, receipts, device browsers) and his own
 * ▶️ / ⏸️ on each of them (Settings ← الأمان ← «أعمال الخلفية»): a part he stopped stays stopped until HE starts it.
 *
 * 🛟 The «الوضع الآمن» is gone (his Dec 12 2026 decision: «ألغِ الوضع الآمن نهائيًا»): no counter of opens, no boot
 * script, no yellow banner, no «هل أشغّل الوضع الآمن؟» question, nothing that stops a part by itself. `retireSafeMode`
 * clears what an older version left on a phone (so a phone that was stuck in it runs everything again once updated).
 * The team link (which carries Cloudflare's sync too) and the bots are ALWAYS ON: nothing here can stop them.
 */

import { inLinkBg } from "./linkBackground";

/** The parts he stopped himself - they stay stopped until he starts them. Phone-only. */
export const PARTS_OFF_KEY = "starnet.partsOff";
export const PARTS_EVENT = "starnet:background-parts";
/** The automatic backups wait this long after the app opens (never at the moment of opening). */
export const BACKUP_AFTER_OPEN_MS = 2 * 60_000;

/** What the removed safe mode (and its open counter) left in the phone's own storage. */
export const OLD_SAFE_MODE_KEYS = ["starnet.safeMode", "starnet.safeAllowed", "starnet.safeAsk", "starnet.safeAuto", "starnet.boots"] as const;

/** Clears the removed safe mode from this phone: if it was ON, every background part runs again. Idempotent. */
export function retireSafeMode(storage: Pick<Storage, "getItem" | "removeItem"> = window.localStorage): boolean {
  let cleared = false;
  for (const key of OLD_SAFE_MODE_KEYS) {
    try {
      if (storage.getItem(key) !== null) {
        storage.removeItem(key);
        cleared = true;
      }
    } catch {
      // the next open tries again
    }
  }
  return cleared;
}

function read(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readList(key: string): string[] {
  try {
    const v = JSON.parse(read(key) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function partsOff(): string[] {
  return readList(PARTS_OFF_KEY);
}

/**
 * 🔒 These two always run - nothing stops them (his Nov 27 2026 «اجعل البوتات وربط الفريق يعملان دائمًا ولا يمكن
 * إيقافهما»): the bots answer, and the team link (Firebase or Cloudflare) keeps every phone's data the same. The reps' link is part of
 * «link» since Dec 24 2026 (one path for everyone, and nothing that can be left switched off).
 */
export const ALWAYS_ON_PARTS = ["telegram", "link"] as const;

export const isAlwaysOn = (part: string) => (ALWAYS_ON_PARTS as readonly string[]).includes(part);

/** Pure: does a part run, from the saved state. */
export function partRunsIn(state: { off: string[]; bg?: boolean }, part: string): boolean {
  // 🔔 the background page (lib/linkBackground.ts) runs the team link and nothing else
  if (state.bg) return part === "link";
  if (isAlwaysOn(part)) return true;
  return !state.off.includes(part);
}

/** May this background part run now. */
export function partRuns(part: string): boolean {
  return partRunsIn({ off: partsOff(), bg: inLinkBg() }, part);
}

/** His tap on one part: start / stop it - it stays so until his next tap. */
export function setPartRunning(part: string, run: boolean): void {
  if (isAlwaysOn(part)) return;
  const now = partsOff().filter((p) => p !== part);
  try {
    window.localStorage.setItem(PARTS_OFF_KEY, JSON.stringify(run ? now : [...now, part]));
  } catch {
    // stays as it was
  }
  window.dispatchEvent(new Event(PARTS_EVENT));
}

/** The background parts, in his words. */
export const BACKGROUND_PARTS: { id: string; label: string }[] = [
  { id: "telegram", label: "🤖 البوتات (تيليغرام)" },
  { id: "link", label: "👥 ربط الفريق والمندوبين (Cloudflare / Firebase)" },
  { id: "chat", label: "💬 الدردشة والمكالمات" },
  { id: "whatsapp", label: "💬 واتساب (الإيميلات والوكيل)" },
  { id: "reps", label: "🤝 نسخ المندوبين وكشوفهم التلقائية وتحذيراتهم" },
  { id: "receipts", label: "🧾 قارئ الإيصالات ولقطات التحويل" },
  { id: "browser", label: "🌐 أعمال متصفحات الأجهزة" },
];

/**
 * ⏱️ Each background runner starts on its own, a few seconds after the one before (his Dec 12 2026 «التطبيق يعلّق جدًا»:
 * the parts of one group - e.g. the link's four runners - all started in the same second, and all background work came
 * back at once). The team link first, the reps' link right after it (it used to wait 67 s: a rep who opened the app, signed in and closed it
 * sent nothing), the chat and the warnings that came meanwhile, then the rest in this order; the gap is never under RUNNER_GAP_MS.
 */
export const RUNNER_START_MS = {
  deviceLink: 2000,
  repSync: 5500,
  docs: 8500,
  liveSync: 12000,
  teamSyncLine: 15500,
  portal: 19000,
  telegram: 23000,
  whatsapp: 27000,
  waCloud: 31000,
  chat: 36000,
  call: 40000,
  repCopy: 45000,
  repStatement: 50000,
  repFlag: 55000,
  receipts: 60000,
  browser: 65000,
  waReceipts: 70000,
  moneyLine: 74000,
  screenIndex: 80000,
  receiptChecks: 84000,
  contacts: 88000,
} as const;

export type RunnerName = keyof typeof RUNNER_START_MS;

/** The least gap between two runners' starts. */
export const RUNNER_GAP_MS = 3000;
