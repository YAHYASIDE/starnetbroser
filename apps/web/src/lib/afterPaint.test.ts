// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterPaint } from "./afterPaint";

describe("🎨 afterPaint", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => window.setTimeout(cb, 16));
    vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
    // the same functions on window (jsdom's window is the global)
    (window as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame = globalThis.requestAnimationFrame;
    (window as unknown as { cancelAnimationFrame: unknown }).cancelAnimationFrame = globalThis.cancelAnimationFrame;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not run synchronously: only after two frames and an idle moment", () => {
    const fn = vi.fn();
    afterPaint(fn);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("the cancel function stops it", () => {
    const fn = vi.fn();
    const cancel = afterPaint(fn);
    cancel();
    vi.advanceTimersByTime(5000);
    expect(fn).not.toHaveBeenCalled();
  });
});
