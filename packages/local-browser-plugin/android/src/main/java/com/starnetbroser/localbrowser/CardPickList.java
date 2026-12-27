package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 💳 The order of «أضف البطاقة لهذا الجهاز» (his Dec 26 2026 ask: the last used cards on top, the rarely used ones
 * folded) and its small texts. Pure Java (no android.*), JUnit-tested.
 */
final class CardPickList {

    private CardPickList() {}

    static final long DAY_MS = 24L * 60 * 60 * 1000;
    /** Used from this phone within this long = a card he uses. */
    static final long RECENT_MS = 30 * DAY_MS;
    static final int MAX_TOP = 5;
    /** On top even before he used any from this phone: the cards with the most devices. */
    static final int MIN_TOP = 3;
    /** A short list is never folded. */
    static final int NO_FOLD = 4;

    static final class Row {
        /** Its place in the app's own list. */
        final int index;
        /** When it was last used from this phone; 0 = never. */
        final long usedAt;
        final int devices;
        final boolean expired;

        Row(int index, long usedAt, int devices, boolean expired) {
            this.index = index;
            this.usedAt = usedAt;
            this.devices = devices;
            this.expired = expired;
        }
    }

    static final class Split {
        final List<Row> top = new ArrayList<>();
        /** Under «بطاقات أخرى». */
        final List<Row> rest = new ArrayList<>();
    }

    /** Last used first, then the most devices, then the app's order; an expired card is always last. */
    static Split split(List<Row> rows, long now) {
        List<Row> all = new ArrayList<>(rows);
        Collections.sort(all, (a, b) -> {
            if (a.expired != b.expired) return a.expired ? 1 : -1;
            if (a.usedAt != b.usedAt) return Long.compare(b.usedAt, a.usedAt);
            if (a.devices != b.devices) return Integer.compare(b.devices, a.devices);
            return Integer.compare(a.index, b.index);
        });
        Split out = new Split();
        for (Row r : all) {
            boolean recent = r.usedAt > 0 && now - r.usedAt <= RECENT_MS;
            boolean top = all.size() <= NO_FOLD || (!r.expired && (out.top.size() < MIN_TOP || (recent && out.top.size() < MAX_TOP)));
            (top ? out.top : out.rest).add(r);
        }
        // every card expired: nothing to put forward, so nothing is hidden either
        if (out.top.isEmpty()) {
            out.top.addAll(out.rest);
            out.rest.clear();
        }
        return out;
    }

    /** Good until the end of its month. Unknown text is never called expired. */
    static boolean isExpired(String expMonth, String expYear, int year, int month) {
        try {
            int m = Integer.parseInt(expMonth.trim());
            int y = 2000 + Integer.parseInt(expYear.trim());
            return y < year || (y == year && m < month);
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** «4111 1111 1111 1111» */
    static String grouped(String number) {
        return number.replaceAll("\\D", "").replaceAll("(.{4})(?=.)", "$1 ");
    }

    /** «آخر استخدام: أمس»; null when never used from this phone. `zoneMs` = the phone's offset from UTC. */
    static String usedText(long usedAt, long now, long zoneMs) {
        if (usedAt <= 0) return null;
        long days = Math.floorDiv(now + zoneMs, DAY_MS) - Math.floorDiv(usedAt + zoneMs, DAY_MS);
        if (days <= 0) return "آخر استخدام: اليوم";
        if (days == 1) return "آخر استخدام: أمس";
        if (days == 2) return "آخر استخدام: قبل يومين";
        return "آخر استخدام: قبل " + days + (days % 100 >= 3 && days % 100 <= 10 ? " أيام" : " يومًا");
    }

    /** «على 12 جهازًا»; null for none. */
    static String devicesText(int n) {
        if (n <= 0) return null;
        if (n == 1) return "على جهاز واحد";
        if (n == 2) return "على جهازين";
        int r = n % 100;
        return "على " + n + (r >= 3 && r <= 10 ? " أجهزة" : r >= 11 ? " جهازًا" : " جهاز");
    }
}
