package com.starnetbroser.localbrowser;

/**
 * 🎓 The words of «علّمني خطوات» (LessonController): what each step tells him, in Arabic. Pure (no android.*), so it is
 * unit-tested; the step's own words (a Starlink button's English text) are quoted as they are.
 */
final class LessonText {

    private LessonText() {}

    /** ✍️ What can go in a box each time he runs the lesson (his Jan 1 2027 «ماذا هناك تضع»): key → its Arabic name. The values come from the
     * account he opened (LessonController.setAccount); «fixed» = the same words always (kept on the step); «hand» = he writes it. */
    static final String[][] PUTS = {
        { "first", "الاسم الأول" }, { "last", "اسم العائلة" }, { "name", "الاسم الكامل" }, { "phone", "رقم الهاتف" },
        { "kit", "KIT" }, { "email", "الإيميل" }, { "password", "كلمة السر المحفوظة" }, { "fixed", "📝 نص ثابت" }, { "hand", "✋ أكتبه بيدي" },
    };

    static String putName(String put) {
        for (String[] p : PUTS) if (p[0].equals(put)) return p[1];
        return "";
    }

    /** The choices for this box, the likely one first. A password box takes only the saved password or his hand; the others never a password. */
    static java.util.List<String> puts(String field, String label) {
        java.util.List<String> out = new java.util.ArrayList<>();
        String guess = guess(field, label);
        // a card and a code are never kept, not even as «fixed words»
        if ("card".equals(field) || "code".equals(field)) return java.util.Collections.singletonList("hand");
        if (!guess.isEmpty()) out.add(guess);
        boolean secret = "password".equals(field);
        for (String[] p : PUTS) {
            if (out.contains(p[0]) || secret != "password".equals(p[0]) && !"hand".equals(p[0])) continue;
            out.add(p[0]);
        }
        return out;
    }

    /** What a box most likely wants, from its name; "" = not clear, ask him. A card or a code is always his. */
    static String guess(String field, String label) {
        if ("card".equals(field) || "code".equals(field)) return "hand";
        if ("email".equals(field) || "phone".equals(field) || "password".equals(field)) return field;
        String l = label == null ? "" : label.toLowerCase(java.util.Locale.ROOT);
        if (l.matches(".*(\\bkit\\b|starlink id|serial|identifier|معرّ?ف|التسلسلي).*")) return "kit";
        if (l.matches(".*(first|given|الاسم الأول|الاسم الاول).*")) return "first";
        if (l.matches(".*(last|family|surname|العائلة|اللقب).*")) return "last";
        if (l.matches(".*(full name|الاسم الكامل).*") || l.matches("(your )?name[ *]*|الاسم[ *]*")) return "name";
        return "";
    }

    /** A list whose choice differs from one customer to the next (the country): his each time unless he says «always». */
    static boolean changes(String listLabel) {
        return listLabel != null && listLabel.toLowerCase(java.util.Locale.ROOT).matches(".*(country|region|nationality|الدولة|البلد|الجنسية).*");
    }

    /** ❓ before he types: «ماذا أضع هنا كل مرة؟» */
    static String askPut(String label) {
        return "📍 خانة " + quote(label) + "\n❓ ماذا أضع هنا كل مرة؟";
    }

    static String wrote(String put, String label) {
        return "✍️ كتبتُ " + quote(putName(put).replaceAll("^[^\\p{L}]+", "")) + " في " + quote(label) + ". هكذا كل مرة.";
    }

    /** A number as long as a card's is never kept in a lesson. */
    static boolean mayKeep(String text) {
        return text.replaceAll("[^0-9\u0660-\u0669]", "").length() < 12;
    }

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

    /** ❓ «كلاص»'s question after step n. */
    static String askLine(int n, String instruction) {
        return "📍 الخطوة " + n + ": " + instruction + "\n❓ لماذا فعلنا هذا؟";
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

    /** The recording bar: «🔴 أتعلّم - 3 خطوات». */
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

    /** The page a lesson begins on, to open it again; null when its address names one account (long numbers) or is not a page. */
    static String startUrl(String url) {
        if (url == null || !AllowedUrl.isAllowed(url)) return null;
        String bare = url.replaceAll("[?#].*$", "");
        return bare.matches(".*[0-9]{4,}.*") ? null : bare;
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
