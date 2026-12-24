import { beforeEach, describe, expect, it } from "vitest";
import { BUSY_BREATH_MS, BUSY_SLICE_MS, idleMs, IDLE_REQUIRED_MS, noteTouch, paceFor, resetUserIdle, TOUCH_RECENT_MS } from "./userIdle";
import { makePacer, SLICE_MS, type Pace } from "./pacer";

describe("🤚 the phone's quiet time (his Dec 14 2026: 60 s without a touch)", () => {
  beforeEach(() => resetUserIdle(1000));

  it("counts the time since the last touch", () => {
    expect(idleMs(1000 + 59_000)).toBe(59_000);
    noteTouch(100_000);
    expect(idleMs(100_000 + IDLE_REQUIRED_MS)).toBe(IDLE_REQUIRED_MS);
    expect(idleMs(50)).toBe(0);
  });

  it("works in small slices with a breath while he touches, normally when the phone is quiet", () => {
    expect(paceFor(0)).toEqual({ slice: BUSY_SLICE_MS, breath: BUSY_BREATH_MS });
    expect(paceFor(TOUCH_RECENT_MS - 1)).toEqual({ slice: BUSY_SLICE_MS, breath: BUSY_BREATH_MS });
    expect(paceFor(TOUCH_RECENT_MS)).toEqual({ slice: SLICE_MS, breath: 0 });
  });

  it("the pacer follows the pace's own slice: a touch makes it breathe sooner, with no restart", async () => {
    let clock = 0;
    let slice = SLICE_MS;
    let pauses = 0;
    const pace: Pace = { clock: () => clock, slice: () => slice, pause: async () => void (pauses += 1) };
    const pacer = makePacer(pace);
    clock = 6;
    await pacer.tick();
    expect(pauses).toBe(0); // 6 ms < 12 ms
    slice = BUSY_SLICE_MS; // he touched the screen
    await pacer.tick();
    expect(pauses).toBe(1); // 6 ms >= 4 ms: it breathes, and goes on from where it was
  });
});
