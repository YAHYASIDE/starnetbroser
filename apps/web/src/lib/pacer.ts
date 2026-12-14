/**
 * 🎞️ Work in slices: `tick()` lets the screen draw only when ~12 ms of work have passed, `now()` always does. Without a
 * `pace` (tests, the desktop) it never waits. Shared by the sessions rounds and the backup builder.
 */
export interface Pace {
  pause(): Promise<void>;
  clock(): number;
  /** ms of work before the screen may draw (default SLICE_MS); smaller while he touches the phone (lib/userIdle.ts). */
  slice?(): number;
}

export const SLICE_MS = 12;

export function makePacer(pace?: Pace): { tick(): Promise<void>; now(): Promise<void> } {
  let from = pace ? pace.clock() : 0;
  return {
    async tick() {
      if (!pace) return;
      if (pace.clock() - from < (pace.slice?.() ?? SLICE_MS)) return;
      await pace.pause();
      from = pace.clock();
    },
    async now() {
      if (!pace) return;
      await pace.pause();
      from = pace.clock();
    },
  };
}

/** The page's pace: a macro-task pause and the real clock. */
export function pagePace(): Pace {
  return { pause: () => new Promise<void>((resolve) => void setTimeout(resolve, 0)), clock: () => performance.now() };
}
