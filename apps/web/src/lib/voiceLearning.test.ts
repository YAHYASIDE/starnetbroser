import { describe, expect, it } from "vitest";
import { editDistance, forgetPhrase, learnedList, learnPhrase, matchLoosely, parseLearned, suggestTargets, understand } from "./voiceLearning";

const routeOf = (text: string, learned = {}) => {
  const c = understand(text, learned);
  return c.kind === "open" ? c.route : null;
};

describe("understand: learned words, then built-in, then small slips", () => {
  it("forgives one slip in a longer word, never in a short one", () => {
    expect(routeOf("الزباين")).toBe("/clients"); // ي instead of ئ
    expect(routeOf("المخزم")).toBe("/store");
    expect(routeOf("افتح المندوبن")).toBe("/representatives");
    expect(matchLoosely("زر").kind).toBe("unknown");
  });

  it("uses what he taught, and only after he taught it", () => {
    expect(routeOf("وين الفلوس")).toBeNull();
    const learned = learnPhrase({}, "وين الفلوس", "/reports");
    expect(routeOf("وين الفلوس", learned)).toBe("/reports");
    expect(routeOf("وَيْن الفُلوس!", learned)).toBe("/reports"); // folded the same way
  });

  it("does not remember long pasted texts, unknown places, or words that already work", () => {
    expect(learnPhrase({}, "x".repeat(61), "/clients")).toEqual({});
    expect(learnPhrase({}, "شي", "/nowhere")).toEqual({});
    expect(learnPhrase({}, "افتح الزبائن", "/clients")).toEqual({});
  });

  it("a taught phrase can be forgotten, and the list shows the place's name", () => {
    const learned = learnPhrase({}, "الحسابات كلها", "/tools");
    expect(learnedList(learned)).toEqual([{ phrase: "الحسابات كلها", label: "الأدوات" }]);
    expect(forgetPhrase(learned, "الحسابات كلها")).toEqual({});
  });

  it("reads the memory safely and drops places that no longer exist", () => {
    expect(parseLearned("not json")).toEqual({});
    expect(parseLearned('["x"]')).toEqual({});
    expect(parseLearned('{"a":"/clients","b":"/gone","c":5}')).toEqual({ a: "/clients" });
  });
});

describe("suggestTargets («ماذا تقصد؟»)", () => {
  it("offers the closest places first, at most three", () => {
    const list = suggestTargets("زبون");
    expect(list.length).toBeLessThanOrEqual(3);
    expect(list[0]?.route).toBe("/clients");
    expect(suggestTargets("   ")).toEqual([]);
  });
});

describe("editDistance", () => {
  it("counts changes and stops past the limit", () => {
    expect(editDistance("مخزن", "مخزن")).toBe(0);
    expect(editDistance("مخزن", "مخزم")).toBe(1);
    expect(editDistance("ا", "ابجده", 2)).toBe(3);
  });
});
