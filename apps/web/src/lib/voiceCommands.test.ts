import { describe, expect, it } from "vitest";
import { describeVoiceCommand, foldArabic, matchVoiceCommand, VOICE_PROBLEMS, VOICE_TARGETS, voiceProblem } from "./voiceCommands";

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

describe("the preview before a command runs (phase 1)", () => {
  it("says a page opens, and nothing more", () => {
    const command = matchVoiceCommand("افتح الزبائن");
    expect(command).toEqual({ kind: "open", route: "/clients", label: "الزبائن", effect: "page" });
    expect(describeVoiceCommand(command)).toBe("سأفتح صفحة «الزبائن».");
  });

  it("forms open empty and save nothing by themselves", () => {
    for (const text of ["أضف مصروف", "دفعة سريعة", "أضف حساب"]) {
      const command = matchVoiceCommand(text);
      expect(command.kind === "open" && command.effect).toBe("form");
      expect(describeVoiceCommand(command)).toContain("لن يُحفظ أي شيء");
    }
  });

  it("the sync and recipes sheets only open, he picks the next step", () => {
    for (const text of ["مزامنة الآن", "الوصفات"]) {
      const command = matchVoiceCommand(text);
      expect(command.kind === "open" && command.effect).toBe("sheet");
      expect(describeVoiceCommand(command)).toContain("لن يبدأ شيء وحده");
    }
  });

  it("an unknown command is shown back with examples", () => {
    expect(describeVoiceCommand(matchVoiceCommand("ادفع للحسين 5000"))).toContain("ما فهمت «ادفع للحسين 5000»");
    expect(describeVoiceCommand(matchVoiceCommand(""))).toBe("لم يصلني أمر.");
  });

  it("no target pays, sends or deletes: only pages, empty forms and home sheets", () => {
    for (const target of VOICE_TARGETS) {
      expect(["page", "form", "sheet", "show"]).toContain(target.effect ?? "page");
      expect(/(pay|send|delete|remove)=/.test(target.route)).toBe(false);
    }
  });
});

describe("voiceProblem", () => {
  it("says plainly that no sound leaves the phone when there is no on-device recognizer", () => {
    expect(voiceProblem("offline-unavailable")).toContain("لا نرسل صوتك");
    expect(voiceProblem("language-unavailable")).toContain("لا نرسل صوتك");
  });

  it("falls back to the generic message for an unknown code", () => {
    expect(voiceProblem("weird")).toBe(VOICE_PROBLEMS.failed);
    expect(voiceProblem(undefined)).toBe(VOICE_PROBLEMS.failed);
  });
});

describe("phase 2 targets (codes, today's report)", () => {
  it("«آخر كود» and «تقرير اليوم» show inside the assistant, nothing leaves the phone", () => {
    const codes = matchVoiceCommand("آخر كود");
    expect(codes).toMatchObject({ kind: "open", effect: "show", view: "codes" });
    expect(describeVoiceCommand(codes)).toContain("لا يُرسل شيء");
    expect(matchVoiceCommand("تقرير اليوم")).toMatchObject({ kind: "open", effect: "show", view: "report" });
    expect(routeOf("التقارير")).toBe("/reports");
  });

  it("every route is unique (a learned phrase points at exactly one place)", () => {
    const routes = VOICE_TARGETS.map((target) => target.route);
    expect(new Set(routes).size).toBe(routes.length);
  });
});
