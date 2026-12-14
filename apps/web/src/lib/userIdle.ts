/**
 * 🤚 «لم ألمس الهاتف 60 ثانية» (his Dec 14 2026 decision): the automatic backups (daily and Drive) start only when he has not
 * touched the phone for a minute, because building a copy slows the whole app until it ends. If he touches the screen
 * while a build runs, it does NOT stop or start over: it goes on quietly - smaller slices and a longer breath between them
 * (`userPace`) - and speeds up again when his hand leaves. The manual buttons (نسخ الآن / رفع الآن) never wait.
 * Pure apart from the clock and the page's touch events (no data is read from them).
 */
import { SLICE_MS, type Pace } from "./pacer";

/** Quiet time before an automatic backup may start. */
export const IDLE_REQUIRED_MS = 60_000;
/** «Just touched»: inside this the build works in small slices. */
export const TOUCH_RECENT_MS = 5_000;
/** Slice (ms of work) and breath (ms of waiting) while he is touching / while he is not. */
export const BUSY_SLICE_MS = 4;
export const BUSY_BREATH_MS = 24;

let lastTouch = Date.now();
let started = false;

export function noteTouch(now: number = Date.now()): void {
  lastTouch = now;
}

export function idleMs(now: number = Date.now()): number {
  return Math.max(0, now - lastTouch);
}

const EVENTS = ["pointerdown", "touchstart", "touchmove", "keydown", "wheel", "scroll", "click"] as const;

/** Listens to his touches once (passive, capture - no work in the handler beyond one number). */
export function startUserIdle(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  lastTouch = Date.now();
  const on = () => (lastTouch = Date.now());
  for (const name of EVENTS) window.addEventListener(name, on, { passive: true, capture: true });
}

/** The slice / breath for a clock reading: small while a touch is recent, normal when the phone is quiet. */
export function paceFor(idle: number): { slice: number; breath: number } {
  return idle < TOUCH_RECENT_MS ? { slice: BUSY_SLICE_MS, breath: BUSY_BREATH_MS } : { slice: SLICE_MS, breath: 0 };
}

/** A pace that follows his hand: ~4 ms slices with a 24 ms breath while he touches, 12 ms with none when he does not. */
export function userPace(now: () => number = Date.now): Pace {
  return {
    clock: () => performance.now(),
    slice: () => paceFor(idleMs(now())).slice,
    pause: () => new Promise<void>((resolve) => void setTimeout(resolve, paceFor(idleMs(now())).breath)),
  };
}

/** Tests only. */
export function resetUserIdle(at: number = Date.now()): void {
  lastTouch = at;
}
