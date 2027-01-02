package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 📌 The words of «خط الرصيد» that need no Android (his Dec 30 2026 ask). The numbers come ready from the app (lib/moneyLine.ts); here only
 * what changed since the numbers shown before. Pure - JUnit: MoneyLineRulesTest.
 */
final class MoneyLineRules {

    private MoneyLineRules() {}

    static final class Row {
        final String id;
        final String name;
        final double value;
        final String text;
        final String unit;
        /** What the bank said and he has not confirmed («+4,500»), or "". */
        final String open;

        Row(String id, String name, double value, String text, String unit, String open) {
            this.id = id;
            this.name = name;
            this.value = value;
            this.text = text;
            this.unit = unit;
            this.open = open == null ? "" : open;
        }
    }

    /** id → how much it moved (+ / −); a place shown for the first time has not moved. */
    static Map<String, Double> moved(List<Row> before, List<Row> now) {
        Map<String, Double> old = new HashMap<>();
        for (Row r : before) old.put(r.id, r.value);
        Map<String, Double> out = new HashMap<>();
        for (Row r : now) {
            Double was = old.get(r.id);
            if (was != null && Math.abs(r.value - was) >= 0.005) out.put(r.id, r.value - was);
        }
        return out;
    }

    /** «▲ 4,500» / «▼ 12.5» */
    static String movedText(double by) {
        return (by > 0 ? "▲ " : "▼ ") + plain(Math.abs(by));
    }

    /** How many of the block's pieces go under each other before a second column starts. */
    static int perColumn(int pieces, int each, int room) {
        if (each <= 0 || pieces <= 1) return Math.max(1, pieces);
        int fit = Math.max(1, room / each);
        if (fit >= pieces) return pieces;
        int columns = (pieces + fit - 1) / fit;
        return (pieces + columns - 1) / columns;
    }

    /** Words as they are compared: the letters he may write either way are one (homeInsights.ts normalizeSearchText). */
    static String plainWords(String text) {
        StringBuilder out = new StringBuilder();
        for (char c : (text == null ? "" : text).toLowerCase(Locale.ROOT).toCharArray()) {
            if ((c >= '\u064B' && c <= '\u0652') || c == '\u0640' || (c >= '\u2066' && c <= '\u2069') || c == '\u200E' || c == '\u200F') continue;
            if (c == 'أ' || c == 'إ' || c == 'آ' || c == 'ٱ') out.append('ا');
            else if (c == 'ى') out.append('ي');
            else if (c == 'ة') out.append('ه');
            else if (c >= '\u0660' && c <= '\u0669') out.append((char) ('0' + c - '\u0660'));
            else out.append(c);
        }
        return out.toString().trim();
    }

    /** «57», «SL-KIT 57», «kit 57», «#57»: a customer's number is asked for; 0 = no. */
    static int codeAsked(String query) {
        String q = plainWords(query).replaceAll("^(?:(?:sl)?[\\s._-]*kit[\\s._#:-]*|#\\s*)", "");
        return q.matches("[0-9]{1,5}") ? Integer.parseInt(q) : 0;
    }

    /** Every word he wrote is somewhere in it («plainWords» of it). */
    static boolean matches(String query, String plain) {
        String q = plainWords(query);
        if (q.length() < 2) return false;
        String digits = q.replaceAll("[\\s+-]", "");
        if (digits.length() >= 4 && digits.matches("[0-9]+")) {
            // a phone number, with or without 222: its last 8 digits are kept
            return plain.contains(digits.length() > 8 ? digits.substring(digits.length() - 8) : digits);
        }
        for (String word : q.split("\\s+")) if (!plain.contains(word)) return false;
        return true;
    }

    /** What he typed, Arabic digits too; NaN when it is not a number. */
    static double number(String typed) {
        StringBuilder out = new StringBuilder();
        for (char c : (typed == null ? "" : typed).toCharArray()) {
            if (c >= '\u0660' && c <= '\u0669') out.append((char) ('0' + c - '\u0660'));
            else if (c == '\u066B') out.append('.');
            else if (c != ',' && c != '\u066C' && c != ' ') out.append(c);
        }
        try {
            double v = Double.parseDouble(out.toString());
            return v > 0 && v < 1e12 ? v : Double.NaN;
        } catch (NumberFormatException e) {
            return Double.NaN;
        }
    }

    /** A receipt's amount in the unit of the place it goes to: the banks print the new ouguiya, the app counts in the old one (100 MRU = 1,000 أوقية); 5 فرانك = 1 سيفا. 0 = not known. */
    static double receiptAmount(double printed, String unit, String placeUnit) {
        if (!(printed > 0)) return 0;
        if ("MRU".equals(unit)) return "أوقية".equals(placeUnit) ? Math.round(printed * 1000) / 100d : 0;
        if ("CFA".equals(unit)) return "فرانك".equals(placeUnit) ? printed : "سيفا".equals(placeUnit) ? Math.round(printed * 20) / 100d : 0;
        return 0;
    }

    /** «1,234.5» */
    static String plain(double v) {
        String n = String.format(Locale.US, "%,.2f", v);
        return n.contains(".") ? n.replaceAll("0+$", "").replaceAll("\\.$", "") : n;
    }

    /** «1 USDT = 431.5 أوقية · متوسطك 428»; "" until both are written. */
    static String usdtRate(double paid, double received, double average) {
        if (!(paid > 0) || !(received > 0)) return "";
        return "\u200F" + ltr("1 USDT") + " = " + ltr(plain(paid / received)) + " أوقية" + (average > 0 ? " · متوسطك " + ltr(plain(average)) : "");
    }

    /** What came in return for several payments, by the share of each (lib/moneyLineOps.ts `shareReceived`): the parts always add up to it. */
    static double[] shares(double[] paid, double received) {
        double total = 0;
        for (double v : paid) total += v;
        double[] out = new double[paid.length];
        double left = received;
        for (int i = 0; i < paid.length; i++) {
            out[i] = Math.round((i == paid.length - 1 ? left : received * paid[i] / total) * 100) / 100.0;
            left -= out[i];
        }
        return out;
    }

    /** A kept position (0..1 of the free room) → pixels, always whole on the screen. */
    static int spot(float kept, int screen, int size) {
        int room = Math.max(0, screen - size);
        return Math.max(0, Math.min(room, Math.round(kept * room)));
    }

    static float kept(int at, int screen, int size) {
        int room = Math.max(1, screen - size);
        return Math.max(0f, Math.min(1f, at / (float) room));
    }

    private static String ltr(String text) {
        return "\u2066" + text + "\u2069";
    }

    /** The one line seen without opening the notification: «🏦 بنكيلي 125,000 · 💳 بطاقة KAST 48.2 $». */
    static String shortText(List<Row> rows) {
        List<String> parts = new ArrayList<>();
        for (Row r : rows) parts.add(r.name + " " + ltr(r.text) + ("$".equals(r.unit) ? " $" : ""));
        return String.join(" · ", parts);
    }

    /** Opened: one place on each line, with what waits for his confirmation. */
    static String longText(List<Row> rows) {
        List<String> parts = new ArrayList<>();
        for (Row r : rows) parts.add(r.name + ": " + ltr(r.text) + " " + r.unit + (r.open.isEmpty() ? "" : " (" + ltr(r.open) + " لم تؤكدها)"));
        return String.join("\n", parts);
    }
}
