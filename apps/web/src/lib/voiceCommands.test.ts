import { describe, expect, it } from "vitest";
import { foldArabic, matchVoiceCommand, VOICE_TARGETS } from "./voiceCommands";

function routeOf(text: string): string | null {
  const command = matchVoiceCommand(text);
  return command.kind === "open" ? command.route : null;
}

describe("matchVoiceCommand", () => {
  it("opens the page a spoken word names", () => {
    expect(routeOf("افتح الزبائن")).toBe("/clients");
    expect(routeOf("المخزن")).toBe("/store");
    expect(routeOf("اذهب إلى المندوبين")).toBe("/representatives");
    expect(routeOf("التقارير")).toBe("/reports");
  });

  it("ignores tashkeel and the difference between alef forms", () => {
    expect(routeOf("اِفْتَحْ الزَّبَائِن")).toBe("/clients");
    expect(routeOf("الاعدادات")).toBe("/settings");
    expect(routeOf("الإعدادات")).toBe("/settings");
  });

  it("runs the home actions and the add-expense page", () => {
    expect(routeOf("مزامنة الآن")).toBe("/?action=sync");
    expect(routeOf("مزامنة")).toBe("/?action=sync");
    expect(routeOf("أضف حساب")).toBe("/?action=add-account");
    expect(routeOf("أضف مصروف")).toBe("/reports?add=expense");
  });

  it("prefers the longest phrase", () => {
    expect(routeOf("مصروف جديد")).toBe("/reports?add=expense");
    expect(routeOf("خطة اليوم")).toBe("/tools#today");
    expect(routeOf("دفعة سريعة")).toBe("/tools#pay");
  });

  it("does not match a word inside another word", () => {
    expect(routeOf("المندوبين")).toBe("/representatives");
    expect(routeOf("المندوب")).toBe("/representatives");
    expect(routeOf("زبائنه")).toBeNull();
  });

  it("says unknown when nothing matches, and for empty text", () => {
    expect(matchVoiceCommand("ما الفلوس عندي")).toEqual({ kind: "unknown", text: "ما الفلوس عندي" });
    expect(matchVoiceCommand("   ").kind).toBe("unknown");
    expect(matchVoiceCommand("").kind).toBe("unknown");
  });

  it("every target is an in-app route", () => {
    for (const target of VOICE_TARGETS) {
      expect(target.route.startsWith("/")).toBe(true);
      expect(/[\s\\]/.test(target.route)).toBe(false);
    }
  });
});

describe("foldArabic", () => {
  it("folds letters and punctuation", () => {
    expect(foldArabic("  الإعدادات،  المَخزن! ")).toBe("الاعدادات المخزن");
    expect(foldArabic("مدرسة")).toBe("مدرسه");
  });
});
