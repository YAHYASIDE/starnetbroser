package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.List;

/**
 * 🔑 The pace of a sign-in run and the words it is told in (his Dec 26 2026 answers): 3 devices to try, then 25 at a time with 20 minutes of
 * rest; Starlink's «429» = a longer rest, then the same device again; a screen the app does not know = the next device, 3 in a row = stop;
 * a human check = stop at once. Pure, unit-tested.
 */
final class SignInRunPlan {

    static final int BATCH = 25;
    static final long REST_MS = 20 * 60_000;
    /** A little over SyncPacing.COOLDOWN_MS. */
    static final long LIMITED_REST_MS = 21 * 60_000;
    static final long OFFLINE_REST_MS = 5 * 60_000;
    static final int STRANGE_IN_A_ROW = 3;
    static final int RESTS_IN_A_ROW = 4;

    static final String STOP_HUMAN = "human";
    static final String STOP_STRANGE = "strange";
    static final String STOP_LIMITED = "limited";
    static final String STOP_OFFLINE = "offline";
    static final String STOP_MAIL = "mail";
    static final String STOP_BATTERY = "battery";
    static final String STOP_USER = "user";

    /** A device that ended. */
    static final class Item {
        final String id;
        final String name;
        final String outcome;
        final String seen;

        Item(String id, String name, String outcome, String seen) {
            this.id = id;
            this.name = name;
            this.outcome = outcome;
            this.seen = seen == null ? "" : seen;
        }
    }

    /** What to do after a device: again = the same device once more after `restMs`; stop = the run ends (why). */
    static final class Next {
        final boolean again;
        final long restMs;
        final String stop;

        Next(boolean again, long restMs, String stop) {
            this.again = again;
            this.restMs = restMs;
            this.stop = stop;
        }
    }

    private int strange;
    private int rests;
    private int inBatch;

    static boolean isGood(String outcome) {
        return SignInStep.OK.equals(outcome) || SignInStep.ALREADY.equals(outcome);
    }

    Next after(String outcome) {
        switch (outcome) {
            case SignInStep.RATE_LIMITED:
                return ++rests > RESTS_IN_A_ROW ? new Next(false, 0, STOP_LIMITED) : new Next(true, LIMITED_REST_MS, null);
            case SignInStep.OFFLINE:
                return ++rests > RESTS_IN_A_ROW ? new Next(false, 0, STOP_OFFLINE) : new Next(true, OFFLINE_REST_MS, null);
            case SignInStep.HUMAN:
                return new Next(false, 0, STOP_HUMAN);
            case SignInStep.MAIL:
                return new Next(false, 0, STOP_MAIL);
            default:
                break;
        }
        rests = 0;
        strange = SignInStep.UNKNOWN.equals(outcome) || SignInStep.STUCK.equals(outcome) ? strange + 1 : 0;
        if (strange >= STRANGE_IN_A_ROW) return new Next(false, 0, STOP_STRANGE);
        if (++inBatch >= BATCH) {
            inBatch = 0;
            return new Next(false, REST_MS, null);
        }
        return new Next(false, 0, null);
    }

    static String outcomeText(String outcome) {
        switch (outcome) {
            case SignInStep.WRONG_PASSWORD: return "كلمة السر المحفوظة غير صحيحة";
            case SignInStep.NO_CODE: return "لم يصل رمز Starlink إلى «بريد الرموز»";
            case SignInStep.CODE_REFUSED: return "لم تقبل Starlink الرمز";
            case SignInStep.MAIL: return "تعذّرت قراءة «بريد الرموز»";
            case SignInStep.HUMAN: return "طلبت Starlink إثبات أنك إنسان";
            case SignInStep.UNKNOWN: return "شاشة لا يعرفها التطبيق";
            case SignInStep.STUCK: return "الصفحة لم تتقدم بعد الضغط";
            case SignInStep.OFFLINE: return "لم تفتح الصفحة (الإنترنت)";
            case SignInStep.RATE_LIMITED: return "طلبت Starlink الإبطاء (429)";
            default: return "لم يكتمل";
        }
    }

    static String stopText(String stop) {
        if (stop == null) return "";
        switch (stop) {
            case STOP_HUMAN: return "🛑 توقفت: طلبت Starlink إثبات أنك إنسان. افتح هذا الجهاز بنفسك وأكمل، ثم ابدأ من جديد بعد ساعات.";
            case STOP_STRANGE: return "🛑 توقفت: 3 أجهزة متتالية عند شاشة لا أعرفها. افتح أحدها وأرسل لقطة.";
            case STOP_LIMITED: return "🛑 توقفت: Starlink ما زالت تطلب الإبطاء (429). أعد بعد ساعات.";
            case STOP_OFFLINE: return "🛑 توقفت: لا إنترنت.";
            case STOP_MAIL: return "🛑 توقفت: تعذّرت قراءة «بريد الرموز». أعد ربطه من الإعدادات.";
            case STOP_BATTERY: return "🛑 توقفت: البطارية ضعيفة. ضع الهاتف على الشاحن وابدأ من جديد.";
            case STOP_USER: return "⏹ أوقفتها أنت.";
            default: return "";
        }
    }

    private static final int NAMES = 15;
    static final int REPORT_MAX = 3300;

    private static String names(List<String> all) {
        List<String> shown = all.subList(0, Math.min(NAMES, all.size()));
        String text = String.join("، ", shown);
        return all.size() > NAMES ? text + " و" + (all.size() - NAMES) + " غيرها" : text;
    }

    /** «نجح X، فشل Y ولماذا» - for the bot and the notification. `left` = devices it did not reach, `extra` = the app's own lines
     * (devices without a password, by name). */
    static String report(boolean trial, List<Item> items, int left, String stop, String extra) {
        List<String> good = new ArrayList<>();
        int already = 0;
        java.util.LinkedHashMap<String, List<String>> bad = new java.util.LinkedHashMap<>();
        int failed = 0;
        for (Item item : items) {
            if (isGood(item.outcome)) {
                good.add(item.name);
                if (SignInStep.ALREADY.equals(item.outcome)) already++;
                continue;
            }
            failed++;
            String screen = SignInStep.UNKNOWN.equals(item.outcome) && !item.seen.isEmpty() ? " (ظهر: " + item.seen + ")" : "";
            String why = outcomeText(item.outcome) + screen;
            if (!bad.containsKey(why)) bad.put(why, new ArrayList<>());
            bad.get(why).add(item.name);
        }
        StringBuilder out = new StringBuilder("🔑 الدخول التلقائي").append(trial ? " (تجربة)" : "").append(stop == null ? " - انتهى" : "");
        out.append("\n✅ نجح ").append(good.size());
        if (already > 0) out.append(" (منها ").append(already).append(" كان مسجّلًا)");
        if (!good.isEmpty() && good.size() <= NAMES) out.append(": ").append(names(good));
        out.append("\n❌ فشل ").append(failed);
        for (java.util.Map.Entry<String, List<String>> e : bad.entrySet()) {
            out.append("\n• ").append(e.getKey()).append(" (").append(e.getValue().size()).append("): ").append(names(e.getValue()));
        }
        if (left > 0) out.append("\n⏸️ لم يصلها الدور: ").append(left);
        if (stop != null) out.append("\n").append(stopText(stop));
        if (extra != null && !extra.trim().isEmpty()) out.append("\n").append(extra.trim());
        String text = out.toString();
        return text.length() > REPORT_MAX ? text.substring(0, REPORT_MAX) + "…" : text;
    }
}
