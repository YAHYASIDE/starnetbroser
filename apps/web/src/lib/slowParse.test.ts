import { describe, expect, it } from "vitest";
import { addSlowParse, keyOfText, parseSlowParses, slowByStore, SLOW_PARSE_MIN_CHARS, type SlowParse } from "./slowParse";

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
    expect(keyOfText("[3]", ["x", "y"], (k) => data[k] ?? null)).toBe("؟");
  });

  it("reads a damaged list as empty", () => {
    expect(parseSlowParses("nope")).toEqual([]);
    expect(parseSlowParses(JSON.stringify([p("a", 30), { bad: 1 }]))).toHaveLength(1);
  });
});
