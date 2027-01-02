package com.starnetbroser.localbrowser;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🔶 A withdrawal from Binance, seen by the phone (his Dec 31 2026 ask, with its screen «جاري معالجة السحب · 45 USDT»): from that one screen, or from
 * Binance's own notification that it is done. It only says how much and when; MoneyLineService asks him, and nothing is written without his
 * «موافق». The page of an old withdrawal, or any other page of Binance, says nothing here. Pure Java, JUnit-tested; what was read is not kept.
 */
final class BinanceWatch {

    private BinanceWatch() {}

    static final class Withdrawal {
        double amount;
        /** When it was seen (ms). */
        long at;
        /** «الوقت المقدّر للانتهاء» on its screen (ms), or 0: two of the same amount are told apart by it. */
        long ends;
        /** The notification's id, or "". */
        String notice = "";
    }

    private static final long MINUTE = 60_000L;
    private static final long HOUR = 60 * MINUTE;

    /** What the screen is called right after he asks for it - never the page of a finished one. */
    private static final String[] GOING = {"معالجه السحب", "معالجه عمليه السحب", "withdrawal processing", "processing withdrawal", "retrait en cours"};
    private static final String[] WITHDRAW = {"withdraw", "سحب", "retrait"};
    private static final String[] DONE = {"success", "completed", "بنجاح", "ناجح", "اكتمل", "مكتمل", "effectue", "effectué", "reussi", "réussi"};
    private static final String[] FAILED = {"fail", "reject", "cancelled", "canceled", "فشل", "رفض", "الغاء", "الغي", "echou", "échou", "annul"};

    private static final String NUMBER = "([0-9][0-9,]*(?:\\.[0-9]+)?)";
    /** «45 USDT», and the way Arabic pages put it: «USDT 45». His dollars are USDT or USDC. */
    private static final Pattern AFTER = Pattern.compile(NUMBER + " *(?:usdt|usdc)");
    private static final Pattern BEFORE = Pattern.compile("(?:usdt|usdc) *" + NUMBER);
    private static final Pattern TIME = Pattern.compile("([0-9]{4})[/-]([0-9]{2})[/-]([0-9]{2}) +([0-9]{2}:[0-9]{2}:[0-9]{2})");

    static boolean isBinance(CharSequence packageName) {
        return packageName != null && packageName.toString().toLowerCase(Locale.ROOT).contains("binance");
    }

    /** The words of Binance's screen → the withdrawal it is working on, or null. */
    static Withdrawal screen(Iterable<String> words, long now) {
        StringBuilder all = new StringBuilder();
        if (words != null) for (String w : words) all.append(w).append(' ');
        String page = flat(all.toString());
        if (!any(page, GOING)) return null;
        Withdrawal w = amount(page);
        if (w == null) return null;
        w.at = now;
        Matcher t = TIME.matcher(page);
        if (t.find()) w.ends = ReceiptRead.millis(t.group(1) + "-" + t.group(2) + "-" + t.group(3) + "T" + t.group(4));
        // an old one still open on the screen
        return w.ends > 0 && now - w.ends > HOUR ? null : w;
    }

    /** Binance's notification that the money left («USDT Withdrawal Successful»), or null. */
    static Withdrawal notice(String title, String text, String id, long at) {
        String all = flat(title + " " + text);
        if (!any(all, WITHDRAW) || !any(all, DONE) || any(all, FAILED) || all.contains("deposit") || all.contains("ايداع")) return null;
        Withdrawal w = amount(all);
        if (w == null) return null;
        w.at = at;
        w.notice = id == null ? "" : id;
        return w;
    }

    private static String flat(String s) {
        return MoneyLineRules.plainWords(s.replace('\n', ' ').replace('\u00A0', ' ')).replaceAll(" +", " ");
    }

    private static boolean any(String page, String[] words) {
        for (String w : words) if (page.contains(w)) return true;
        return false;
    }

    /** The one amount written there; two different ones (a list, a fee) are not guessed between. */
    private static Withdrawal amount(String page) {
        double found = -1;
        for (Pattern shape : new Pattern[] {AFTER, BEFORE}) {
            Matcher m = shape.matcher(page);
            while (m.find()) {
                double v;
                try {
                    v = Double.parseDouble(m.group(1).replace(",", ""));
                } catch (NumberFormatException e) {
                    return null;
                }
                if (found >= 0 && Math.abs(found - v) > 0.0001) return null;
                found = v;
            }
            if (found >= 0) break;
        }
        if (!(found > 0.01) || found > 1e7) return null;
        Withdrawal w = new Withdrawal();
        w.amount = Math.round(found * 100) / 100d;
        return w;
    }

    // ---- never asked twice about the same one ----

    private static final long KEEP_MS = 48 * HOUR;

    /**
     * `seen` = [{v, at, ends, n}] of the last two days. The same screen again, or the notification of one already seen on the screen → false. New
     * → true. Both are noted in it.
     */
    static boolean isNew(JSONArray seen, Withdrawal w) throws JSONException {
        for (int i = seen.length() - 1; i >= 0; i--) if (w.at - seen.getJSONObject(i).optLong("at") > KEEP_MS) seen.remove(i);
        for (int i = seen.length() - 1; i >= 0; i--) {
            JSONObject s = seen.getJSONObject(i);
            double less = s.optDouble("v") - w.amount;
            long since = w.at - s.optLong("at");
            boolean told = !s.optString("n").isEmpty();
            if (!w.notice.isEmpty()) {
                if (w.notice.equals(s.optString("n"))) return false;
                // the notification may count without Binance's fee
                if (!told && less > -0.011 && less < 2.011 && since > -10 * MINUTE && since < 6 * HOUR) {
                    s.put("n", w.notice);
                    return false;
                }
            } else {
                boolean same = Math.abs(less) < 0.001 || (told && s.optLong("ends") == 0 && less > -2.011 && less < 0.011);
                boolean when = s.optLong("ends") > 0 && w.ends > 0 ? Math.abs(s.optLong("ends") - w.ends) <= 3 * MINUTE : since < 10 * MINUTE;
                if (same && when) return false;
            }
        }
        seen.put(new JSONObject().put("v", w.amount).put("at", w.at).put("ends", w.ends).put("n", w.notice));
        return true;
    }
}
