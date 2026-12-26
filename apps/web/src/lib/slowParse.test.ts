import { describe, expect, it } from "vitest";
import { addSlowParse, callerHint, describeUnknown, keyOfText, withBridgeLabel, parseSlowParses, slowByStore, SLOW_PARSE_MIN_CHARS, type SlowParse } from "./slowParse";

const p = (key: string, ms: number, chars = 100_000): SlowParse => ({ at: 1, key, chars, ms, page: "/" });

describe("🐢 slow reads of the big stores", () => {
  it("keeps only big and slow reads, newest first, at most 30", () => {
    expect(addSlowParse([], p("a", 5))).toEqual([]);
    expect(addSlowParse([], p("a", 50, SLOW_PARSE_MIN_CHARS - 1))).toEqual([]);
    let list: SlowParse[] = [];
    for (let i = 0; i < 40; i++) list = addSlowParse(list, p(`k${i}`, 30));
    expect(list).toHaveLength(30);
    expect(list[0]!.key).toBe("k39");
  });

  it("totals per store, the heaviest first", () => {
    const rows = slowByStore([p("a", 30), p("b", 25), p("a", 40), p("b", 22, 200_000)]);
    expect(rows.map((r) => r.key)).toEqual(["a", "b"]);
    expect(rows[0]).toMatchObject({ count: 2, totalMs: 70, worstMs: 40 });
    expect(rows[1]!.chars).toBe(200_000);
  });

  it("names the store whose text it was; «؟» when none matches", () => {
    const data: Record<string, string> = { x: "[1]", y: "[2]" };
    expect(keyOfText("[2]", ["x", "y"], (k) => data[k] ?? null)).toBe("y");
    expect(keyOfText("[3]", ["x", "y"], (k) => data[k] ?? null)).toContain("نص خارج المخازن");
  });

  it("reads a damaged list as empty", () => {
    expect(parseSlowParses("nope")).toEqual([]);
    expect(parseSlowParses(JSON.stringify([p("a", 30), { bad: 1 }]))).toHaveLength(1);
  });

  it("a text that is no stored value is named: the bridge call waiting, else its shape (never its data) and the script", async () => {
    expect(describeUnknown('{"image":"data:image/jpeg;base64,AAAA"}')).toBe("نص خارج المخازن (كائن أول حقل image)");
    expect(describeUnknown('[{"a":1}]')).toBe("نص خارج المخازن (قائمة)");
    expect(describeUnknown('{"a1b2c3-uuid":"secret"}')).not.toContain("secret");
    const stack = "Error\n    at JSON.parse (<anonymous>)\n    at readIt (https://localhost/_next/static/chunks/app/chat/page-ab12.js?v=3:1:2345)\n    at https://localhost/_next/static/chunks/main-9.js:7:8";
    expect(callerHint(stack)).toBe("page-ab12.js:1:2345 < main-9.js:7:8");
    let during = "";
    await withBridgeLabel("exportSessionCookies", async () => {
      during = describeUnknown("[1]");
    });
    expect(during).toBe("جسر أندرويد: exportSessionCookies");
    expect(describeUnknown("[1]")).toContain("نص خارج المخازن");
  });
});
