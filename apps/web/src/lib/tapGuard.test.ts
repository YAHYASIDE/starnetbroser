import { describe, expect, it } from "vitest";
import { isRepeatTap, REPEAT_TAP_MS } from "./tapGuard";

describe("isRepeatTap", () => {
  it("the first tap on an element is never a repeat", () => {
    expect(isRepeatTap(undefined, 1_000)).toBe(false);
  });

  it("a tap within the window of the last accepted one is a repeat", () => {
    expect(isRepeatTap(1_000, 1_000 + REPEAT_TAP_MS - 1)).toBe(true);
  });

  it("a tap after the window is a new request", () => {
    expect(isRepeatTap(1_000, 1_000 + REPEAT_TAP_MS)).toBe(false);
  });
});
