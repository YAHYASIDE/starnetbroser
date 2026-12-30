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
        String n = String.format(Locale.US, "%,.2f", Math.abs(by));
        if (n.contains(".")) n = n.replaceAll("0+$", "").replaceAll("\\.$", "");
        return (by > 0 ? "▲ " : "▼ ") + n;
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
