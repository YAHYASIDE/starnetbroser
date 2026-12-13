import { describe, expect, it } from "vitest";
import { sumValues } from "./idbUsage";

describe("📦 IndexedDB usage", () => {
  it("counts the values and the characters of the text ones", () => {
    expect(sumValues(["abc", "de", 5, null])).toEqual({ count: 4, chars: 5 });
    expect(sumValues([])).toEqual({ count: 0, chars: 0 });
  });
});
