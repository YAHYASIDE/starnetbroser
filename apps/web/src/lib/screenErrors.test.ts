import { describe, expect, it } from "vitest";
import { addScreenError, parseScreenErrors, type ScreenError } from "./screenErrors";

const e = (at: string, message = "TypeError: x is undefined", where = "screen"): ScreenError => ({ at, where, page: "/clients", message, stack: "\n    at Card\n    at List\n" });

describe("screenErrors", () => {
  it("keeps the newest first, trims the stack, and caps at 20", () => {
    let list: ScreenError[] = [];
    for (let i = 0; i < 25; i++) list = addScreenError(list, e(new Date(Date.UTC(2026, 11, 21, 0, i * 2)).toISOString(), `Error ${i}`));
    expect(list).toHaveLength(20);
    expect(list[0]!.message).toBe("Error 24");
    expect(list[0]!.stack).toBe("at Card\nat List");
  });

  it("the same error on the same screen within a minute is one line", () => {
    const one = addScreenError([], e("2026-12-21T10:00:00.000Z"));
    expect(addScreenError(one, e("2026-12-21T10:00:30.000Z"))).toBe(one);
    expect(addScreenError(one, e("2026-12-21T10:02:00.000Z"))).toHaveLength(2);
    expect(addScreenError(one, e("2026-12-21T10:00:30.000Z", "TypeError: x is undefined", "repSync"))).toHaveLength(2);
  });

  it("a broken record reads as empty", () => {
    expect(parseScreenErrors("{oops")).toEqual([]);
    expect(parseScreenErrors(null)).toEqual([]);
    expect(parseScreenErrors(JSON.stringify([e("2026-12-21T10:00:00.000Z"), { at: 1 }]))).toHaveLength(1);
  });
});
