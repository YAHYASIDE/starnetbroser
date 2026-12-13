import { describe, expect, it } from "vitest";
import { ALERT_WATCH_EVERY_MS, ALERT_WATCH_REP_EVERY_MS, FLAG_LIVE_GAP_MS, flagPollGap } from "./pollGap";

describe("the warning channels' look gap", () => {
  it("is the 5-minute safety look while the listener is live", () => {
    expect(flagPollGap(true, 0)).toBe(FLAG_LIVE_GAP_MS);
    expect(flagPollGap(true, 50)).toBe(FLAG_LIVE_GAP_MS);
  });

  it("without the listener never looks every 45 seconds: 2 → 3 → 5 → 8 → 10 minutes, then stays", () => {
    const gaps = [0, 1, 2, 3, 4, 5, 40].map((q) => flagPollGap(false, q) / 60_000);
    expect(gaps).toEqual([2, 3, 5, 8, 10, 10, 10]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2);
  });

  it("a negative or odd count is the first step", () => {
    expect(flagPollGap(false, -3)).toBe(120_000);
    expect(flagPollGap(false, 1.9)).toBe(180_000);
  });

  it("the background service looks every 3 minutes, a rep's own chat every 2", () => {
    expect(ALERT_WATCH_EVERY_MS).toBe(180_000);
    expect(ALERT_WATCH_REP_EVERY_MS).toBe(120_000);
  });
});
