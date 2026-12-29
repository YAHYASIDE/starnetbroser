import { describe, expect, it } from "vitest";
import type { LessonRecord } from "@starnet/local-browser-plugin";
import { findLesson, klasLessonTools, lessonText } from "./klasLessons";

// A fake lesson.
const lesson: LessonRecord = {
  id: "l1",
  name: "إنشاء حساب",
  createdAt: 1,
  steps: [
    { kind: "tap", label: "Sign up", why: "ليفتح صفحة التسجيل", image: "step-1.jpg", page: "/signup" },
    { kind: "type", label: "Password", field: "password" },
    { kind: "tap", label: "Place order", money: true, why: "يدفع الاشتراك" },
  ],
};

describe("«كلاص» reads his lessons and looks at their steps", () => {
  it("each step with what he said it is for", () => {
    const text = lessonText(lesson);
    expect(text).toContain("1. ضغط «Sign up» - قال: «ليفتح صفحة التسجيل» 📷 [/signup]");
    expect(text).toContain("2. كتب في «Password» (password)");
    expect(text).toContain("3. ضغط «Place order» 💳 - قال: «يدفع الاشتراك»");
    expect(findLesson([lesson], "حساب")).toBe(lesson);
  });

  it("look_at_step hands the model the picture; none for a step without one", async () => {
    const [, look] = klasLessonTools(async () => [lesson], async (id, image) => (id === "l1" && image === "step-1.jpg" ? "QUJD" : null));
    expect(await look!.run({ lesson: "إنشاء حساب", step: 1 })).toEqual({ caption: "الخطوة 1 من «إنشاء حساب»", jpegBase64: "QUJD" });
    expect(await look!.run({ lesson: "إنشاء حساب", step: 2 })).toContain("لا صورة");
  });

  it("no lessons: says where to teach them", async () => {
    const [read] = klasLessonTools(async () => [], async () => null);
    expect(await read!.run({})).toContain("علّمني خطوات");
  });
});
