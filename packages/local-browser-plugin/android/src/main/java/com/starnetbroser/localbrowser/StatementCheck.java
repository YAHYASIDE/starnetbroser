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
        /** All the records of each (a transfer written in parts has several): what is remembered of this comparison. */
        final java.util.Map<StatementRead.Op, List<JSONObject>> pairs = new java.util.IdentityHashMap<>();
        int matched;
        /** In the place's unit (أوقية, فرانك): the fees; both balances and what is left between them after `missing` and `fees` - NaN when not known. */
        double feeSum;
        double bank = Double.NaN;
        double books = Double.NaN;
        double rest = Double.NaN;
        String unit = "";
        /** «لماذا ليس نفس هذا؟»: recorded after the last correction of the balance, though the bank had it before: it is counted twice. */
        final List<JSONObject> twice = new ArrayList<>();
        /** What the gap is made of, each signed, together exactly `bank - books`: not recorded (in and out), the fees, in the books alone, counted twice, and what is left. */
        double coming;
        double alone;
        double doubled;
        /** Those the bank showed before and shows no more: told in red, not in `extra`. */
        double gone;
        double older = Double.NaN;
        /** Of `extra`: those that make the gap by themselves. */
        final Set<JSONObject> cause = Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        /** What may have happened with each of `extra`, in his words. */
        final java.util.Map<JSONObject, String> why = new java.util.IdentityHashMap<>();

        private void record(StatementRead.Op op, Move m) {
            m.used = true;
            records.put(op, m.json);
            pairs.computeIfAbsent(op, k -> new ArrayList<>()).add(m.json);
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
        String id;
        boolean used;
    }

    static Result compare(StatementRead.Page page, JSONObject row, Known known, Set<String> skip, boolean waits, long now) {
        return compare(page, row, known, skip, waits, now, new JSONArray());
    }

    /**
     * `row`: the place ({unit, books: {v, from, moves: [{v, in, d, t, l, r, c, f, i}]}}). `skip`: what he said to leave. `waits`: he wrote on this place, and the
     * app has not kept it yet. `past`: what was seen of this bank before (StatementPast), each with the records it was found to be: they are never looked for
     * again, nor taken for another operation (his Jan 1 2027 ask: «أن يحفظ كل تلك العمليات السابقة وأن لا يتلخبط عليه فيها»).
     */
    static Result compare(StatementRead.Page page, JSONObject row, Known known, Set<String> skip, boolean waits, long now, JSONArray past) {
        Result out = new Result();
        out.page = page;
        out.unit = row.optString("unit");
        JSONObject books = row.optJSONObject("books");
        List<Move> moves = new ArrayList<>();
        Set<String> paid = new HashSet<>();
        // he corrected the balance: written then, from a page of the bank read a little before
        long fixed = 0;
        long wrote = 0;
        String since = books == null ? "" : books.optString("from");
        JSONArray all = books == null ? null : books.optJSONArray("moves");
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject m = all.optJSONObject(i);
            if (m == null) continue;
            JSONArray f = m.optJSONArray("f");
            for (int k = 0; f != null && k < f.length(); k++) paid.add(f.optString(k));
            if (m.optBoolean("c")) {
                wrote = Math.max(wrote, m.optLong("t"));
                fixed = Math.max(fixed, m.optLong("s", m.optLong("t")));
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
            x.id = m.optString("i");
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
        // what was settled in an earlier comparison stays so
        remembered(out, page, past, open, moves, found);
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
        for (Move m : moves) if (!page.picture && !m.used && m.day >= days[0] && m.day <= days[1] && (m.at <= 0 || m.at > wrote)) out.extra.add(m.json);
        Set<JSONObject> again = Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        for (StatementRead.Op op : open) {
            JSONObject m = out.records.get(op);
            if (m != null && fixed > 0 && op.at <= fixed && m.optLong("t") > wrote && again.add(m)) out.twice.add(m);
        }
        for (JSONObject m : out.extra) hint(out, m, moves, open);

        boolean sure = true;
        for (StatementRead.Op op : out.missing) {
            sure &= op.way != 0;
            out.coming = cents(out.coming + op.way * amount(op, page, out.unit));
        }
        for (StatementRead.Op op : out.left) {
            sure &= op.way != 0;
            out.coming = cents(out.coming + op.way * amount(op, page, out.unit));
        }
        for (StatementRead.Op op : out.fees) out.feeSum += amount(op, page, out.unit);
        out.feeSum = cents(out.feeSum);
        if (!Double.isNaN(page.balance) && books != null && books.has("v") && !waits) {
            double bank = MoneyLineRules.receiptAmount(page.balance, page.unit, out.unit);
            // another unit than the place's: nothing to compare
            if (bank > 0 || page.balance == 0) {
                out.bank = bank;
                out.books = books.optDouble("v");
            }
            if (sure && !Double.isNaN(out.bank)) out.rest = cents(out.bank - out.books - out.coming + out.feeSum);
        }
        weigh(out);
        return out;
    }

    private static void remembered(Result out, StatementRead.Page page, JSONArray past, List<StatementRead.Op> open, List<Move> moves, Set<StatementRead.Op> found) {
        java.util.Map<String, Move> by = new java.util.HashMap<>();
        for (Move m : moves) if (!m.id.isEmpty() && !m.used) by.put(m.id, m);
        java.util.Map<String, StatementRead.Op> here = new java.util.HashMap<>();
        for (StatementRead.Op op : open) here.put(op.ref, op);
        long oldest = StatementRead.oldest(page) / MINUTE;
        for (int i = 0; i < past.length(); i++) {
            JSONObject e = past.optJSONObject(i);
            List<Move> its = e == null ? null : its(e, by);
            if (its == null) continue;
            StatementRead.Op op = here.get(e.optString("r"));
            // the page does not go back to it: its record is not another's, nor one the bank has not
            if (op == null && !e.has("g") && e.optLong("a") / MINUTE <= oldest) for (Move m : its) m.used = true;
            if (op != null && found.add(op)) for (Move m : its) out.record(op, m);
        }
    }

    /** The records this one was found to be, all there and as they were; null = one was deleted or changed, so it is looked for again. */
    private static List<Move> its(JSONObject e, java.util.Map<String, Move> by) {
        JSONObject k = e.optJSONObject("k");
        if (k == null || k.length() == 0) return null;
        List<Move> out = new ArrayList<>();
        for (java.util.Iterator<String> ids = k.keys(); ids.hasNext(); ) {
            String id = ids.next();
            Move m = by.get(id);
            if (m == null || Math.abs(m.v - k.optDouble(id)) >= 0.5 || (e.optInt("w") != 0 && e.optInt("w") > 0 != m.in)) return null;
            out.add(m);
        }
        return out;
    }

    private static double signed(JSONObject m) {
        return m.optBoolean("in") ? m.optDouble("v") : -m.optDouble("v");
    }

    /** ⛔ These vanished from the bank: they are told in red, and not again as «in STAR NET alone». */
    static void vanished(Result r, java.util.Collection<JSONObject> which) {
        for (JSONObject m : which) if (r.extra.remove(m)) r.gone = cents(r.gone - signed(m));
        weigh(r);
    }

    private static void weigh(Result r) {
        r.alone = 0;
        r.doubled = 0;
        for (JSONObject m : r.extra) r.alone = cents(r.alone - signed(m));
        for (JSONObject m : r.twice) r.doubled = cents(r.doubled - signed(m));
        r.cause.clear();
        r.older = Double.NaN;
        if (Double.isNaN(r.rest)) return;
        r.older = cents(r.rest - r.alone - r.doubled - r.gone);
        // the least of them that makes it: one, two, or all
        double gap = r.rest - r.doubled - r.gone;
        if (Math.abs(gap) < 0.5) return;
        for (JSONObject m : r.extra) {
            if (Math.abs(gap + signed(m)) > CLOSE) continue;
            r.cause.add(m);
            return;
        }
        for (int a = 0; a < r.extra.size(); a++) {
            for (int b = a + 1; b < r.extra.size(); b++) {
                if (Math.abs(gap + signed(r.extra.get(a)) + signed(r.extra.get(b))) > CLOSE) continue;
                r.cause.add(r.extra.get(a));
                r.cause.add(r.extra.get(b));
                return;
            }
        }
        if (!r.extra.isEmpty() && Math.abs(r.older) < SMALL && Math.abs(r.older) * 10 < Math.abs(gap)) r.cause.addAll(r.extra);
    }

    /** Two amounts this near are the same one (2 MRU: a fee). */
    private static final double CLOSE = 20;

    /** Written twice, or the bank has the same amount at another time. */
    private static void hint(Result r, JSONObject m, List<Move> moves, List<StatementRead.Op> open) {
        for (Move other : moves) {
            if (other.json == m || other.in != m.optBoolean("in") || Math.abs(other.v - m.optDouble("v")) >= 0.5) continue;
            if (!other.json.optString("l").equals(m.optString("l")) || Math.abs(other.at - m.optLong("t")) > 2 * DAY) continue;
            r.why.put(m, "سجّلتَ مثلها مرتين لنفس الاسم. ربما واحدة زائدة.");
            return;
        }
        for (StatementRead.Op op : open) {
            if (r.records.containsKey(op) || (op.way != 0 && op.way > 0 != m.optBoolean("in")) || Math.abs(amount(op, r.page, r.unit) - m.optDouble("v")) >= 0.5) continue;
            r.why.put(m, "في البنك نفس المبلغ يوم " + shown(op.on) + ". ربما هي.");
            return;
        }
    }

    private static String shown(String on) {
        return "\u2066" + on.substring(8, 10) + "/" + on.substring(5, 7) + (on.length() > 10 ? " " + on.substring(11, 16) : "") + "\u2069";
    }

    /** `past`: what «كلاص» saw on a bank's page before (StatementPast), `row` its place: the same amount there, with no record of its own, may be this one. */
    static void elsewhere(Result r, String bank, JSONArray past, JSONObject row) {
        JSONObject books = row == null ? null : row.optJSONObject("books");
        JSONArray kept = books == null ? null : books.optJSONArray("moves");
        boolean same = bank.equals(r.page.bank);
        long first = StatementRead.oldest(r.page);
        for (JSONObject m : r.extra) {
            if (r.why.containsKey(m)) continue;
            JSONObject best = null;
            for (int i = 0; i < past.length(); i++) {
                JSONObject e = past.optJSONObject(i);
                if (e == null || e.has("g") || e.optString("o").length() < 10 || (e.optInt("w") != 0 && e.optInt("w") > 0 != m.optBoolean("in"))) continue;
                if (Math.abs(MoneyLineRules.receiptAmount(e.optDouble("v"), e.optString("u"), r.unit) - m.optDouble("v")) >= 0.5) continue;
                // on the same bank only what is older than this page: what is on it was compared already
                if (same && e.optLong("a") >= first) continue;
                long days = Math.round((noon(m.optString("d")) - noon(e.optString("o"))) / (double) DAY);
                if (days < 0 || days > 10) continue;
                boolean has = false;
                for (int k = 0; kept != null && k < kept.length(); k++) {
                    JSONObject x = kept.optJSONObject(k);
                    has |= x != null && x != m && x.optBoolean("in") == m.optBoolean("in") && Math.abs(x.optDouble("v") - m.optDouble("v")) < 0.5 && Math.abs(noon(x.optString("d")) - noon(e.optString("o"))) <= 2 * DAY && !(same && x.optLong("t") == m.optLong("t"));
                }
                if (!has && (best == null || e.optLong("a") > best.optLong("a"))) best = e;
            }
            if (best == null) continue;
            String at = shown(best.optString("o"));
            r.why.put(m, same ? "نفس المبلغ كان في البنك يوم " + at + "، قبل هذه الصفحة. إن كان هو، فقد دخل في الرصيد من قبل وحُسب مرتين." : "نفس المبلغ في " + ReceiptRead.bankLabel(bank) + " يوم " + at + "، ولم يُسجَّل هناك. ربما جاء إلى ذلك الحساب.");
        }
    }

    /** The bank has a little less than the books, and nothing else explains it. */
    static boolean smallGap(Result r) {
        return !r.page.picture && r.missing.isEmpty() && r.extra.isEmpty() && r.twice.isEmpty() && r.gone == 0 && r.rest < -0.5 && r.rest >= -SMALL;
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
        if (!m.ref.isEmpty() && against(m.ref, ReceiptRead.key(op.ref))) return false;
        long later = Math.round((m.day - noon(op.on)) / (double) DAY);
        return (later >= (wired(op) ? -WIRE_DAYS : 0) && later <= 2) || (m.at > 0 && Math.abs(m.at - op.at) <= 60 * MINUTE);
    }

    /** A transfer between two banks reaches the account some days after its receipt. */
    private static final int WIRE_DAYS = 3;

    /** بنكيلي «Virement»: its number on the statement («100 - …») is not the one on the receipt, whichever bank made it. */
    private static boolean wired(StatementRead.Op op) {
        return !op.ref.startsWith("ST") && ReceiptRead.stamp(op.ref) == null;
    }

    /** Two numbers of the same kind that are not the same: two operations. Of two kinds (a receipt's and a «Virement»'s), they say nothing. */
    private static boolean against(String a, String b) {
        if (MasrviRead.marked(a) || a.equals(b)) return false;
        boolean made = a.startsWith("ST");
        if (made || b.startsWith("ST")) return made && b.startsWith("ST");
        boolean own = ReceiptRead.stamp(a) != null;
        if (own != (ReceiptRead.stamp(b) != null)) return false;
        return own || (a.length() == b.length() && a.length() > 3 && a.startsWith(b.substring(0, 3)));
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
