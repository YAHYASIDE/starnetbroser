/**
 * 🎨 «اعرض الرئيسية أولًا» (his Dec 13 2026: opening the app took 1.5-1.8 s every time): a read of a big store that the
 * first screen does not need waits until the screen is painted - two frames, then an idle moment (or `maxWaitMs`).
 * Returns the cancel function (for an effect's cleanup).
 */
export function afterPaint(fn: () => void, maxWaitMs = 1500): () => void {
  if (typeof window === "undefined") return () => {};
  let done = false;
  let raf = 0;
  let timer = 0;
  let idle = 0;
  const run = () => {
    if (done) return;
    done = true;
    fn();
  };
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  const afterFrames = () => {
    if (w.requestIdleCallback) idle = w.requestIdleCallback(run, { timeout: maxWaitMs });
    else timer = window.setTimeout(run, 50);
  };
  if (typeof window.requestAnimationFrame === "function") {
    raf = window.requestAnimationFrame(() => {
      raf = window.requestAnimationFrame(afterFrames);
    });
  } else {
    timer = window.setTimeout(run, 50);
  }
  return () => {
    done = true;
    if (raf) window.cancelAnimationFrame(raf);
    if (timer) window.clearTimeout(timer);
    if (idle && w.cancelIdleCallback) w.cancelIdleCallback(idle);
  };
}
