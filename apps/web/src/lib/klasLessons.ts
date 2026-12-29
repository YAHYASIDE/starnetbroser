/**
 * 📚 «كلاص» and his lessons (taught in a device's Starlink browser, LessonController.java): it reads every step with his
 * answer to «ما هذا الزر؟ ولماذا ضغطته؟», and can look at a step's small picture (his Dec 29 2026 «يرى الخطوات»). The
 * lessons run in the device's browser (⋮ «📚 دروسي»); typed values and pictures of secret pages were never saved.
 */

import type { LessonRecord } from "@starnet/local-browser-plugin";
import type { AssistantTool } from "./claudeClient";

const KIND: Record<string, string> = { tap: "ضغط", type: "كتب في", choose: "اختار من" };

/** One lesson as numbered lines for the model. */
export function lessonText(lesson: LessonRecord): string {
  const lines = lesson.steps.map((s, i) => {
    const what = `${KIND[s.kind] ?? s.kind} «${(s.label ?? "").trim() || "…"}»${s.option ? ` ← «${s.option}»` : ""}${s.field ? ` (${s.field})` : ""}`;
    return `${i + 1}. ${what}${s.money ? " 💳" : ""}${s.why ? ` - قال: «${s.why}»` : ""}${s.image ? " 📷" : ""}${s.page ? ` [${s.page}]` : ""}`;
  });
  return [`📚 «${lesson.name}» (id ${lesson.id}, ${lesson.steps.length} خطوة)`, ...lines].join("\n");
}

export function findLesson(lessons: LessonRecord[], query: string): LessonRecord | undefined {
  const q = query.trim();
  return lessons.find((l) => l.id === q) ?? lessons.find((l) => l.name === q) ?? lessons.find((l) => q && l.name.includes(q));
}

export function klasLessonTools(load: () => Promise<LessonRecord[]>, picture: (id: string, image: string) => Promise<string | null>): AssistantTool[] {
  return [
    {
      name: "read_lessons",
      description:
        "His lessons: steps he showed in a device's Starlink browser (how to create an account, a subscription…), each with what he said the button is for. No lesson name → the list; a name → its steps. 📷 = the step has a picture (look_at_step). They run from the device's browser: ⋮ «📚 دروسي».",
      schema: { type: "object", properties: { lesson: { type: "string" } } },
      run: async (input) => {
        const lessons = await load();
        if (lessons.length === 0) return "لا دروس بعد (أو التطبيق ليس على الهاتف). يعلّمها من متصفح الجهاز: ⋮ ← «🎓 علّمني خطوات».";
        const name = typeof input.lesson === "string" ? input.lesson : "";
        if (!name) return lessons.map((l) => `- ${l.name} (id ${l.id}, ${l.steps.length} خطوة)`).join("\n");
        const lesson = findLesson(lessons, name);
        return lesson ? lessonText(lesson) : `لا درس باسم «${name}».`;
      },
    },
    {
      name: "look_at_step",
      description: "Shows you the picture of one step of a lesson (what the Starlink page looked like when he pressed it). lesson = its name or id, step = its number.",
      schema: { type: "object", properties: { lesson: { type: "string" }, step: { type: "number" } }, required: ["lesson", "step"] },
      run: async (input) => {
        const lesson = findLesson(await load(), typeof input.lesson === "string" ? input.lesson : "");
        const n = Number(input.step);
        const step = lesson?.steps[n - 1];
        if (!lesson || !step) return "لا هذه الخطوة.";
        if (!step.image) return "لا صورة لهذه الخطوة (صفحة فيها كلمة سر أو بطاقة لا تُصوَّر).";
        const data = await picture(lesson.id, step.image);
        return data ? { caption: `الخطوة ${n} من «${lesson.name}»`, jpegBase64: data } : "تعذّر فتح الصورة.";
      },
    },
  ];
}
