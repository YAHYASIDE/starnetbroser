import { describe, expect, it } from "vitest";
import { addMyNumber, okNumber, parseMineAsk } from "./myNumbers";

describe("🔢 my numbers", () => {
  it("a phone or an account, once, digits only", () => {
    const one = addMyNumber([], "1000 0007", { at: "2026-12-31T00:00:00Z", label: " حسابي ", by: "عضو" });
    expect(one).toEqual([{ id: "10000007", at: "2026-12-31T00:00:00Z", label: "حسابي", by: "عضو" }]);
    expect(addMyNumber(one, "10000007", { at: "x" })).toBe(one);
    expect(addMyNumber(one, "123", { at: "x" })).toBe(one);
    expect(okNumber("٢٢٠٠٠٠٠١")).toBe(true);
  });

  it("what the phone's button asks", () => {
    expect(parseMineAsk("mine=33000009")).toBe("33000009");
    expect(parseMineAsk("?mine=12")).toBeNull();
    expect(parseMineAsk("?pay=x")).toBeNull();
  });
});
