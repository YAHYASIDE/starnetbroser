package com.starnetbroser.localbrowser;

/**
 * 🎓 The words of «علّمني خطوات» (LessonController): what each step tells him, in Arabic. Pure (no android.*), so it is
 * unit-tested; the step's own words (a Starlink button's English text) are quoted as they are.
 */
final class LessonText {

    private LessonText() {}

    /** What to do in one step: «اضغط «Next»»، «اكتب في «Email address»»، «اختر «Mauritania» من «Country»». */
    static String instruction(String kind, String label, String option, String field) {
        String what = quote(label);
        if ("type".equals(kind)) {
            if ("password".equals(field)) return "اكتب كلمة السر في " + what + " (بنفسك)";
            if ("card".equals(field)) return "اكتب بيانات البطاقة في " + what + " (بنفسك)";
            if ("code".equals(field)) return "اكتب الرمز في " + what + " (بنفسك)";
            if ("email".equals(field)) return "اكتب البريد في " + what;
            if ("phone".equals(field)) return "اكتب الهاتف في " + what;
            return "اكتب في " + what;
        }
        if ("choose".equals(kind)) return "اختر " + quote(option) + " من " + what;
        return "اضغط " + what;
    }

    /** «🧭 الخطوة 3 من 8: …» */
    static String guideLine(int index, int total, String instruction) {
        return "🧭 الخطوة " + (index + 1) + " من " + total + ": " + instruction;
    }

    /** The recording bar: «🔴 أتعلّم - 3 خطوات». */
    /** ❓ «كلاص»'s question after step n. */
    static String askLine(int n, String instruction) {
        return "📍 الخطوة " + n + ": " + instruction + "\n❓ ما هذا الزر؟ ولماذا ضغطته؟";
    }

    /** His answer, one line, at most 300 letters; "" when nothing was said. */
    static String answer(String typed) {
        if (typed == null) return "";
        String t = typed.replaceAll("\\s+", " ").trim();
        return t.length() > 300 ? t.substring(0, 300) : t;
    }

    static String understood(String why) {
        return "✅ فهمت: «" + why + "»";
    }

    static String recordingLine(int steps) {
        return "🔴 أتعلّم خطواتك - " + count(steps);
    }

    /** «5 خطوات», «خطوة واحدة», «خطوتان». */
    static String count(int steps) {
        if (steps == 0) return "لا خطوات بعد";
        if (steps == 1) return "خطوة واحدة";
        if (steps == 2) return "خطوتان";
        if (steps <= 10) return steps + " خطوات";
        return steps + " خطوة";
    }

    /** A name he typed, kept short and on one line; empty → a default from the date. */
    static String lessonName(String typed, String fallback) {
        String name = typed == null ? "" : typed.replaceAll("\\s+", " ").trim();
        if (name.length() > 60) name = name.substring(0, 60).trim();
        return name.isEmpty() ? fallback : name;
    }

    /** Only letters, digits, «-» and «_» in a lesson's folder name (it comes from our own id, but never trust a path). */
    static boolean safeId(String id) {
        return id != null && !id.isEmpty() && id.length() <= 40 && id.matches("[A-Za-z0-9_-]+");
    }

    private static String quote(String text) {
        String t = text == null ? "" : text.trim();
        return "«" + (t.isEmpty() ? "…" : t) + "»";
    }
}
