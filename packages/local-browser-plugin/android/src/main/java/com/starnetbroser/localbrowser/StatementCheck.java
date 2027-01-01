package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 🏦 The bank's statement beside his books (his Dec 31 2026 ask: «يتأكد إن كانت هناك عملية ناقصة، وإن كان نقص صغير فدائمًا يكون من ضريبة العمليات»):
 * what the bank has and STAR NET has not, what STAR NET has and the bank has not, the bank's fees, and the two balances. It writes nothing. Pure
 * Java, JUnit-tested.
 */
final class StatementCheck {

    private StatementCheck() {}

    /** Is this number already recorded (the team's list of receipts, or written here a moment ago)? */
    interface Known {
        boolean used(String ref);
    }

    static final class Result {
        StatementRead.Page page;
        /** On the bank's page, not in the books: newest first. */
        final List<StatementRead.Op> missing = new ArrayList<>();
        /** The same, and he said to leave them. */
        final List<StatementRead.Op> left = new ArrayList<>();
        /** The same, but before he last corrected this place's balance: it is inside that correction. */
        final List<StatementRead.Op> settled = new ArrayList<>();
        /** In the books, not on the page. */
        final List<JSONObject> extra = new ArrayList<>();
        /** The bank's fees that no record holds yet. */
        final List<StatementRead.Op> fees = new ArrayList<>();
        /** The record each operation was written as. */
        final java.util.Map<StatementRead.Op, JSONObject> records = new java.util.IdentityHashMap<>();
        int matched;
        /** In the place's unit (أوقية, فرانك): the fees; both balances and what is left between them after `missing` and `fees` - NaN when not known. */
        double feeSum;
        double bank = Double.NaN;
        double books = Double.NaN;
        double rest = Double.NaN;
        String unit = "";

        private void record(StatementRead.Op op, Move m) {
            m.used = true;
            records.put(op, m.json);
        }
    }

    /** Less than this between the balances is the small fees of older days (100 MRU), so it can go with them. */
    static final double SMALL = 1000;

    private static final long MINUTE = 60_000L;
    private static final long DAY = 24 * 60 * MINUTE;

    private static final class Move {
        JSONObject json;
        double v;
        boolean in;
        long day;
        long at;
        String ref;
        boolean used;
    }

    /** `row`: the place ({unit, books: {v, from, moves: [{v, in, d, t, l, r, c, f}]}}). `skip`: what he said to leave. `waits`: he wrote on this place, and the app has not kept it yet. */
    static Result compare(StatementRead.Page page, JSONObject row, Known known, Set<String> skip, boolean waits, long now) {
        Result out = new Result();
        out.page = page;
        out.unit = row.optString("unit");
        JSONObject books = row.optJSONObject("books");
        List<Move> moves = new ArrayList<>();
        Set<String> paid = new HashSet<>();
        long fixed = 0;
        String since = books == null ? "" : books.optString("from");
        JSONArray all = books == null ? null : books.optJSONArray("moves");
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject m = all.optJSONObject(i);
            if (m == null) continue;
            JSONArray f = m.optJSONArray("f");
            for (int k = 0; f != null && k < f.length(); k++) paid.add(f.optString(k));
            if (m.optBoolean("c")) {
                fixed = Math.max(fixed, m.optLong("t"));
                continue;
            }
            if (f != null) continue;
            Move x = new Move();
            x.json = m;
            x.v = m.optDouble("v");
            x.in = m.optBoolean("in");
            x.day = noon(m.optString("d"));
            x.at = m.optLong("t");
            x.ref = m.has("r") ? ReceiptRead.key(m.optString("r")) : "";
            moves.add(x);
        }

        List<StatementRead.Op> open = new ArrayList<>();
        long first = day(now, -DAYS);
        for (StatementRead.Op op : page.ops) {
            if (op.at < first) continue;
            if (!op.fee) open.add(op);
            else if (op.at > fixed && !before(op, since) && !paid.contains(op.ref) && !known.used(op.ref) && !skip.contains(op.ref)) out.fees.add(op);
        }
        Set<StatementRead.Op> found = Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        // 1. by its number
        for (StatementRead.Op op : open) for (Move m : moves) if (!m.used && m.ref.equals(ReceiptRead.key(op.ref)) && found.add(op)) out.record(op, m);
        for (StatementRead.Op op : open) {
            if (found.contains(op) || !known.used(op.ref)) continue;
            found.add(op);
            Move m = nearest(op, moves, amount(op, page, out.unit));
            if (m != null) out.record(op, m);
        }
        // 2. by its amount: the nearest in time first
        List<Object[]> pairs = new ArrayList<>();
        for (StatementRead.Op op : open) {
            if (found.contains(op)) continue;
            double v = amount(op, page, out.unit);
            double its = 0;
            for (StatementRead.Op f : page.ops) if (f.fee && f.ref.startsWith(op.ref + "F")) its += amount(f, page, out.unit);
            for (Move m : moves) {
                if (fits(op, m, v)) pairs.add(new Object[] {far(op, m), op, m, false});
                // he may have written it with its fee
                else if (its > 0 && fits(op, m, v + its)) pairs.add(new Object[] {far(op, m) + 1, op, m, true});
            }
        }
        pairs.sort((a, b) -> Long.compare((Long) a[0], (Long) b[0]));
        for (Object[] p : pairs) {
            StatementRead.Op op = (StatementRead.Op) p[1];
            Move m = (Move) p[2];
            if (m.used || !found.add(op)) continue;
            out.record(op, m);
            if ((Boolean) p[3]) out.fees.removeIf(f -> f.ref.startsWith(op.ref + "F"));
        }
        // 3. one transfer written on several devices, or several written as one
        for (StatementRead.Op op : open) {
            if (found.contains(op)) continue;
            List<Move> parts = parts(op, moves, amount(op, page, out.unit));
            if (parts == null) continue;
            found.add(op);
            for (Move m : parts) out.record(op, m);
        }
        for (Move m : moves) {
            if (m.used) continue;
            List<StatementRead.Op> parts = together(m, open, found, page, out.unit);
            if (parts == null) continue;
            for (StatementRead.Op op : parts) out.record(op, m);
            found.addAll(parts);
        }

        for (StatementRead.Op op : open) {
            if (found.contains(op)) out.matched++;
            else if (op.at <= fixed || before(op, since)) out.settled.add(op);
            else (skip.contains(op.ref) ? out.left : out.missing).add(op);
        }
        java.util.Comparator<StatementRead.Op> newest = (a, b) -> Long.compare(b.at, a.at);
        out.missing.sort(newest);
        out.settled.sort(newest);
        long[] days = covered(page, now);
        // a line the phone did not see in a picture would make a right record look strange
        for (Move m : moves) if (!page.picture && !m.used && m.day >= days[0] && m.day <= days[1]) out.extra.add(m.json);

        boolean sure = true;
        double coming = 0;
        for (StatementRead.Op op : out.missing) {
            sure &= op.way != 0;
            coming += op.way * amount(op, page, out.unit);
        }
        for (StatementRead.Op op : out.left) {
            sure &= op.way != 0;
            coming += op.way * amount(op, page, out.unit);
        }
        for (StatementRead.Op op : out.fees) out.feeSum += amount(op, page, out.unit);
        out.feeSum = cents(out.feeSum);
        if (!Double.isNaN(page.balance) && books != null && books.has("v") && !waits) {
            out.bank = MoneyLineRules.receiptAmount(page.balance, page.unit, out.unit);
            out.books = books.optDouble("v");
            if (sure) out.rest = cents(out.bank - out.books - coming + out.feeSum);
        }
        return out;
    }

    /** The bank has a little less than the books, and nothing else explains it. */
    static boolean smallGap(Result r) {
        return !r.page.picture && r.missing.isEmpty() && r.extra.isEmpty() && r.rest < -0.5 && r.rest >= -SMALL;
    }

    /** The books come with their last six days (lib/bankBooks.ts); a line older than this is not looked at. */
    static final int DAYS = 5;

    /** How far back a page is read: to yesterday, or to the day before his last check, so each operation is looked for again after it was first seen. */
    static long until(long now, long checked) {
        long yesterday = day(now, -1);
        return checked <= 0 ? yesterday : Math.max(day(now, -DAYS), Math.min(yesterday, day(checked, -1)));
    }

    // ---- 🌙 the reminder ----

    /** Midnight of today, or of so many days from it. */
    static long day(long now, int days) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        c.add(Calendar.DAY_OF_MONTH, days);
        return c.getTimeInMillis();
    }

    /** The next time the clock says this hour. */
    static long nextAt(long now, int hour) {
        for (int d = 0; ; d++) {
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(day(now, d));
            c.set(Calendar.HOUR_OF_DAY, hour);
            if (c.getTimeInMillis() > now) return c.getTimeInMillis();
        }
    }

    /** `check` = {hour, banks: [{bank, name}]}, `checked` = {bank: ms}. Null = all are checked today, or it is off. */
    static String reminder(JSONObject check, JSONObject checked, long now) {
        JSONArray banks = check == null || check.optInt("hour", -1) < 0 ? null : check.optJSONArray("banks");
        List<String> names = new ArrayList<>();
        for (int i = 0; banks != null && i < banks.length(); i++) {
            JSONObject b = banks.optJSONObject(i);
            if (b != null && checked.optLong(b.optString("bank")) < day(now, 0)) names.add(b.optString("name"));
        }
        if (names.isEmpty()) return null;
        return "🏦 لم تفحص اليوم كشف: " + String.join("، ", names) + "\nافتح كشف الحساب في البنك، ثم اضغط زر «كلاص» مطولًا.";
    }

    static double amount(StatementRead.Op op, StatementRead.Page page, String unit) {
        return MoneyLineRules.receiptAmount(op.amount, page.unit, unit);
    }

    /** For the windows that check and record a receipt. */
    static ReceiptRead.Receipt receipt(StatementRead.Op op, StatementRead.Page page) {
        ReceiptRead.Receipt r = new ReceiptRead.Receipt();
        r.bank = page.bank;
        r.ref = op.ref;
        r.amount = op.amount;
        r.unit = page.unit;
        r.on = op.on;
        r.in = op.way > 0;
        r.credit = op.credit;
        if (r.in) r.from = op.who;
        else r.to = op.who;
        return r;
    }

    private static boolean before(StatementRead.Op op, String since) {
        return !since.isEmpty() && op.on.substring(0, 10).compareTo(since) < 0;
    }

    private static double cents(double v) {
        return Math.round(v * 100) / 100d;
    }

    private static long noon(String day) {
        return day.length() < 10 ? 0 : ReceiptRead.millis(day.substring(0, 10) + "T12:00:00");
    }

    /** The same way, written on its day or up to two days later; not one that says another number. */
    private static boolean near(StatementRead.Op op, Move m) {
        if (m.used || (op.way != 0 && op.way > 0 != m.in)) return false;
        // a Masrvi receipt with no number says nothing against the bank's own
        if (!m.ref.isEmpty() && m.ref.length() > 10 && !MasrviRead.marked(m.ref) && (m.ref.startsWith("ST") == op.ref.startsWith("ST"))) return false;
        long later = Math.round((m.day - noon(op.on)) / (double) DAY);
        return (later >= 0 && later <= 2) || (m.at > 0 && Math.abs(m.at - op.at) <= 60 * MINUTE);
    }

    private static boolean fits(StatementRead.Op op, Move m, double v) {
        return Math.abs(m.v - v) < 0.5 && near(op, m);
    }

    private static long far(StatementRead.Op op, Move m) {
        return m.at > 0 ? Math.abs(m.at - op.at) : Math.abs(m.day - op.at) + DAY;
    }

    private static Move nearest(StatementRead.Op op, List<Move> moves, double v) {
        Move best = null;
        for (Move m : moves) if (fits(op, m, v) && (best == null || far(op, m) < far(op, best))) best = m;
        return best;
    }

    /** Two or three records written one after the other that make this amount. */
    private static List<Move> parts(StatementRead.Op op, List<Move> moves, double v) {
        List<Move> some = new ArrayList<>();
        for (Move m : moves) if (m.v < v && m.at > 0 && near(op, m)) some.add(m);
        for (int a = 0; a < some.size(); a++) {
            for (int b = a + 1; b < some.size(); b++) {
                if (Math.abs(some.get(a).at - some.get(b).at) > 10 * MINUTE) continue;
                double two = some.get(a).v + some.get(b).v;
                if (Math.abs(two - v) < 0.5) return java.util.Arrays.asList(some.get(a), some.get(b));
                for (int c = b + 1; c < some.size(); c++) if (Math.abs(two + some.get(c).v - v) < 0.5 && Math.abs(some.get(a).at - some.get(c).at) <= 10 * MINUTE) return java.util.Arrays.asList(some.get(a), some.get(b), some.get(c));
            }
        }
        return null;
    }

    /** Two transfers of the same person written as one. */
    private static List<StatementRead.Op> together(Move m, List<StatementRead.Op> open, Set<StatementRead.Op> found, StatementRead.Page page, String unit) {
        for (int a = 0; a < open.size(); a++) {
            for (int b = a + 1; b < open.size(); b++) {
                StatementRead.Op x = open.get(a), y = open.get(b);
                if (found.contains(x) || found.contains(y) || x.who == null || !x.who.equals(y.who) || !near(x, m) || !near(y, m)) continue;
                if (Math.abs(amount(x, page, unit) + amount(y, page, unit) - m.v) < 0.5) return java.util.Arrays.asList(x, y);
            }
        }
        return null;
    }

    /** The whole days the page shows: noon of the first and of the last. */
    static long[] covered(StatementRead.Page page, long now) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        c.set(Calendar.HOUR_OF_DAY, 12);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        long today = c.getTimeInMillis();
        long oldest = StatementRead.oldest(page);
        String first = null;
        for (StatementRead.Op op : page.ops) if (op.at == oldest) first = op.on.substring(0, 10);
        // the oldest day may go on under the last line read
        long from = noon(first) + DAY;
        if (page.end && page.from != null) from = Math.min(from, noon(page.from));
        long to = page.until == null ? today : Math.min(today, noon(page.until));
        return new long[] {from, to};
    }
}
