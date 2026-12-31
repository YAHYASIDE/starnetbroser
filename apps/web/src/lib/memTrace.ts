/**
 * 📈 «قياس الذاكرة كل دقيقة» (his Dec 14 2026: 8 exits «killedByOS» at 12:07 - what did the app hold before Android closed
 * it?). Every minute (and when the app leaves the screen) one sample is kept: the page's JS heap (Chromium's
 * performance.memory) and, from Android, the app's own memory (`LocalBrowser.memoryInfo`: its share of RAM, its two heaps,
 * the phone's free RAM and the line where it starts killing apps). The last samples live in the phone's own settings
 * (`starnet.memTrace`, not in the backup) so the last value before a close is still there at the next open - 🩺 shows it
 * next to each exit. Numbers only, no data. Pure apart from the storage and the clock.
 */
export const MEM_KEY = "starnet.memTrace";
/** ~40 minutes of minute samples + the few taken when the app leaves the screen. */
export const MEM_KEEP = 48;
export const MEM_EVERY_MS = 60_000;

export interface MemSample {
  /** epoch ms */
  at: number;
  /** the page's JS heap in use / its limit (MB) - only where the WebView tells (Chromium) */
  js?: number;
  jsLimit?: number;
  /** the app's share of RAM (PSS, MB) and its Java / native heaps (MB) - Android only */
  pss?: number;
  java?: number;
  native?: number;
  /** where the rest of PSS is (MB): screen buffers / WebView drawing, loaded code, other private memory (his Dec 31 2026: 1.4 GB, small heaps) */
  gfx?: number;
  code?: number;
  other?: number;
  /** the phone's free RAM, the line where it starts killing (MB), and whether it is already below it */
  avail?: number;
  line?: number;
  low?: boolean;
  /** the app was off the screen when it was taken */
  hidden?: boolean;
}

const mb = (n: unknown): number | undefined => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined);

/** What the WebView's `performance.memory` says (bytes → MB); nothing where it does not exist. */
export function jsHeapSample(perf: unknown): Pick<MemSample, "js" | "jsLimit"> {
  const m = (perf as { memory?: { usedJSHeapSize?: number; jsHeapSizeLimit?: number } } | undefined)?.memory;
  if (!m) return {};
  const js = mb((m.usedJSHeapSize ?? NaN) / 1048576);
  const jsLimit = mb((m.jsHeapSizeLimit ?? NaN) / 1048576);
  return { ...(js !== undefined ? { js } : {}), ...(jsLimit !== undefined ? { jsLimit } : {}) };
}

export interface NativeMemory {
  totalPssMb?: number;
  javaHeapMb?: number;
  nativeHeapMb?: number;
  graphicsMb?: number;
  codeMb?: number;
  otherMb?: number;
  availMb?: number;
  thresholdMb?: number;
  lowMemory?: boolean;
}

export function makeSample(at: number, js: Pick<MemSample, "js" | "jsLimit">, native: NativeMemory | null, hidden: boolean): MemSample {
  const out: MemSample = { at, ...js };
  if (native) {
    const set = <K extends keyof MemSample>(k: K, v: MemSample[K] | undefined) => v !== undefined && (out[k] = v);
    set("pss", mb(native.totalPssMb));
    set("java", mb(native.javaHeapMb));
    set("native", mb(native.nativeHeapMb));
    set("gfx", mb(native.graphicsMb));
    set("code", mb(native.codeMb));
    set("other", mb(native.otherMb));
    set("avail", mb(native.availMb));
    set("line", mb(native.thresholdMb));
    if (native.lowMemory) out.low = true;
  }
  if (hidden) out.hidden = true;
  return out;
}

export function parseMemTrace(raw: string | null): MemSample[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.filter((s): s is MemSample => typeof s === "object" && s !== null && typeof (s as MemSample).at === "number").slice(-MEM_KEEP);
  } catch {
    return [];
  }
}

export function addSample(list: MemSample[], sample: MemSample, keep: number = MEM_KEEP): MemSample[] {
  return [...list, sample].sort((a, b) => a.at - b.at).slice(-keep);
}

/** The last sample taken at or before `at` (an exit's time) - null when none is that near (`within` ms, default 10 min). */
export function sampleBefore(list: MemSample[], at: number, within: number = 10 * 60_000): MemSample | null {
  let best: MemSample | null = null;
  for (const s of list) if (s.at <= at && (!best || s.at > best.at)) best = s;
  return best && at - best.at <= within ? best : null;
}

/** «JS 120MB · التطبيق 850MB · حر 410MB (يبدأ القتل عند 280MB)» - what 🩺 shows and copies. */
export function memoryLine(s: MemSample): string {
  const parts: string[] = [];
  if (s.js !== undefined) parts.push(`JS ${s.js}MB${s.jsLimit ? `/${s.jsLimit}` : ""}`);
  if (s.pss !== undefined) parts.push(`التطبيق ${s.pss}MB`);
  if (s.java !== undefined || s.native !== undefined) parts.push(`(Java ${s.java ?? "؟"} · native ${s.native ?? "؟"})`);
  if (s.gfx !== undefined || s.code !== undefined || s.other !== undefined)
    parts.push(`(رسوم ${s.gfx ?? "؟"} · كود ${s.code ?? "؟"} · أخرى ${s.other ?? "؟"})`);
  if (s.avail !== undefined) parts.push(`حر ${s.avail}MB${s.line !== undefined ? ` (القتل عند ${s.line})` : ""}`);
  if (s.low) parts.push("⚠️ ذاكرة الهاتف منخفضة");
  if (s.hidden) parts.push("(التطبيق خلف الشاشة)");
  return parts.join(" · ") || "لا قياس";
}
