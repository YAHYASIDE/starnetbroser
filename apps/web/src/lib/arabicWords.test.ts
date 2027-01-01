import { describe, expect, it } from "vitest";
import { APP_PAGES, foldArabic } from "./arabicWords";

describe("foldArabic", () => {
  it("folds letters and punctuation", () => {
    expect(foldArabic("  الإعدادات،  المَخزن! ")).toBe("الاعدادات المخزن");
    expect(foldArabic("مدرسة")).toBe("مدرسه");
  });
});

it("every page has one name and one place", () => {
  expect(new Set(APP_PAGES.map((p) => p.route)).size).toBe(APP_PAGES.length);
  expect(new Set(APP_PAGES.map((p) => p.label)).size).toBe(APP_PAGES.length);
});
