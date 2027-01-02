package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * ⛔ The operations «كلاص» read on a bank's page before, beside what the page shows now (his Jan 1 2027 ask: with Orange «الزبون ممكن يرسل لك أموال ولكن
 * يستعيدها، فتختفي العملية من عندك بدون أي رسالة»). One kept = {b: base, r: number, v, u, w: way, o: «yyyy-MM-ddTHH:mm:ss», a: its ms, n: who, s: last
 * seen, p: read from a picture, g: since when it is gone, x: he answered, l: the record it was written as, k: {record: amount} it was found to be}. Pure Java, JUnit-tested; VanishedMoney keeps them.
 */
final class StatementPast {

    private StatementPast() {}

    private static final long MINUTE = 60_000L;
    private static final long DAY = 24 * 60 * MINUTE;
    private static final int KEEP_DAYS = 30;
    private static final int MOST = 400;

    static final class Lost {
        /** Seen before, and the bank has them no more. */
        final List<JSONObject> gone = new ArrayList<>();
        /** Not on the page, but it looks filtered, or another account's: he says. */
        final List<JSONObject> unsure = new ArrayList<>();

        List<JSONObject> all() {
            List<JSONObject> out = new ArrayList<>(gone);
            out.addAll(unsure);
            return out;
        }
    }

    /** What should be on this page and is not. Those already known to be gone are not told twice. */
    static Lost lost(JSONArray past, StatementRead.Page page) {
        Lost out = new Lost();
        List<StatementRead.Op> free = new ArrayList<>();
        Set<Integer> ways = new HashSet<>();
        for (StatementRead.Op op : page.ops) {
            if (op.fee) continue;
            free.add(op);
            ways.add(op.way);
        }
        List<JSONObject> expected = expected(past, page);
        List<JSONObject> absent = absent(expected, free, page.picture);
        // those read together before: one page of one account
        Map<Long, int[]> groups = new HashMap<>();
        for (JSONObject e : expected) groups.computeIfAbsent(e.optLong("s"), k -> new int[2])[0]++;
        for (JSONObject e : absent) groups.get(e.optLong("s"))[1]++;
        boolean some = absent.size() < expected.size();
        for (JSONObject e : absent) {
            int[] g = groups.get(e.optLong("s"));
            int w = e.optInt("w");
            boolean filtered = g[1] >= 3 && g[1] * 2 > g[0];
            boolean another = g[1] == g[0] && some;
            boolean oneWay = w != 0 && !ways.contains(w) && !ways.contains(0) && (w < 0 || g[1] > 1);
            (filtered || another || oneWay ? out.unsure : out.gone).add(e);
        }
        return out;
    }

    /** Those whose time is inside what was read. */
    private static List<JSONObject> expected(JSONArray past, StatementRead.Page page) {
        List<JSONObject> out = new ArrayList<>();
        // the last minute read may go on under the edge of the screen
        long oldest = StatementRead.oldest(page) / MINUTE;
        for (int i = 0; i < past.length(); i++) {
            JSONObject e = past.optJSONObject(i);
            if (e == null || e.has("g") || e.optLong("a") / MINUTE <= oldest) continue;
            String day = e.optString("o");
            if (day.length() < 10) continue;
            day = day.substring(0, 10);
            if ((page.from != null && day.compareTo(page.from) < 0) || (page.until != null && day.compareTo(page.until) > 0)) continue;
            out.add(e);
        }
        return out;
    }

    /** Takes from `free` what was found. */
    private static List<JSONObject> absent(List<JSONObject> expected, List<StatementRead.Op> free, boolean picture) {
        List<JSONObject> left = new ArrayList<>();
        for (JSONObject e : expected) if (take(e, free, op -> e.optString("b").equals(op.base)) == null) left.add(e);
        List<JSONObject> out = new ArrayList<>();
        for (JSONObject e : left) if (take(e, free, op -> alike(e, op, picture)) == null) out.add(e);
        return out;
    }

    private interface Fits {
        boolean it(StatementRead.Op op);
    }

    private static StatementRead.Op take(JSONObject e, List<StatementRead.Op> free, Fits fits) {
        for (int i = 0; i < free.size(); i++) if (fits.it(free.get(i))) return free.remove(i);
        return null;
    }

    /** The same one, written a little otherwise: a figure read wrong in a picture never makes an operation vanish. */
    private static boolean alike(JSONObject e, StatementRead.Op op, boolean picture) {
        if (op.way != 0 && e.optInt("w") != 0 && op.way != e.optInt("w")) return false;
        boolean money = Math.abs(op.amount - e.optDouble("v")) < 0.01;
        long far = Math.abs(op.at - e.optLong("a"));
        if (money && far <= 2 * MINUTE) return true;
        if (!picture && !e.optBoolean("p")) return false;
        return far <= MINUTE || (money && op.on.substring(0, 10).equals(e.optString("o").substring(0, 10)));
    }

    /** The second reading: those of `lost` that this screen shows go into the page. */
    static void found(List<JSONObject> lost, StatementRead.Page screen, StatementRead.Page page) {
        Set<String> have = new HashSet<>();
        for (StatementRead.Op op : page.ops) have.add(op.ref);
        List<StatementRead.Op> free = new ArrayList<>();
        for (StatementRead.Op op : screen.ops) if (!op.fee && !have.contains(op.ref)) free.add(op);
        for (StatementRead.Op op : new ArrayList<>(free)) {
            List<StatementRead.Op> one = new ArrayList<>();
            one.add(op);
            for (JSONObject e : new ArrayList<>(lost)) {
                if (!one.isEmpty() && absent(java.util.Collections.singletonList(e), one, page.picture).isEmpty()) {
                    lost.remove(e);
                    page.ops.add(op);
                }
            }
        }
    }

    /** What is kept after this reading: the page's operations, with those gone marked (`gone`: of `past`). One that came back is no more gone. */
    static JSONArray remember(JSONArray past, StatementRead.Page page, List<JSONObject> gone, long now) throws JSONException {
        List<StatementRead.Op> free = new ArrayList<>();
        for (StatementRead.Op op : page.ops) if (!op.fee) free.add(op);
        List<JSONObject> all = new ArrayList<>();
        for (int i = 0; i < past.length(); i++) if (past.optJSONObject(i) != null) all.add(past.getJSONObject(i));
        Map<JSONObject, StatementRead.Op> here = new IdentityHashMap<>();
        for (int round = 0; round < 2; round++) {
            for (JSONObject e : all) {
                if (here.containsKey(e)) continue;
                final boolean exact = round == 0;
                StatementRead.Op op = take(e, free, o -> exact ? e.optString("b").equals(o.base) : alike(e, o, page.picture));
                if (op != null) here.put(e, op);
            }
        }
        for (JSONObject e : here.keySet()) {
            e.put("s", now);
            e.remove("g");
            e.remove("x");
            e.remove("l");
            // read from the page itself now: the picture's figures go
            if (e.optBoolean("p") && !page.picture) fill(e, here.get(e), page, now);
        }
        for (JSONObject e : gone) e.put("g", now);
        for (StatementRead.Op op : free) all.add(fill(new JSONObject(), op, page, now));
        List<JSONObject> kept = new ArrayList<>();
        for (JSONObject e : all) if (open(e) || e.optLong("a") > now - KEEP_DAYS * DAY) kept.add(e);
        kept.sort((a, b) -> open(a) != open(b) ? (open(a) ? -1 : 1) : Long.compare(b.optLong("a"), a.optLong("a")));
        JSONArray out = new JSONArray();
        for (JSONObject e : kept.subList(0, Math.min(MOST, kept.size()))) out.put(e);
        return out;
    }

    private static JSONObject fill(JSONObject e, StatementRead.Op op, StatementRead.Page page, long now) throws JSONException {
        e.put("b", op.base).put("r", op.ref).put("v", op.amount).put("u", page.unit).put("w", op.way).put("o", op.on).put("a", op.at).put("s", now);
        e.remove("n");
        e.remove("p");
        if (op.who != null) e.put("n", op.who);
        if (page.picture) e.put("p", true);
        return e;
    }

    /** Gone, and he has not answered. */
    static boolean open(JSONObject e) {
        return e.has("g") && !e.optBoolean("x");
    }

    /** The records of his books that these were written as. */
    static Map<JSONObject, JSONObject> records(List<JSONObject> gone, StatementRead.Page page, JSONObject row, StatementCheck.Known known, long now, JSONArray past) {
        Map<JSONObject, JSONObject> out = new IdentityHashMap<>();
        if (row == null || !row.has("books") || gone.isEmpty()) return out;
        // with the page's own: a record of an operation that is there is not taken for one that is not
        StatementRead.Page both = new StatementRead.Page();
        both.bank = page.bank;
        both.unit = page.unit;
        both.ops.addAll(page.ops);
        Map<StatementRead.Op, JSONObject> of = new IdentityHashMap<>();
        for (JSONObject e : gone) {
            StatementRead.Op op = new StatementRead.Op();
            op.base = e.optString("b");
            op.ref = e.optString("r");
            op.amount = e.optDouble("v");
            op.way = e.optInt("w");
            op.on = e.optString("o");
            op.at = e.optLong("a");
            op.who = e.has("n") ? e.optString("n") : null;
            both.ops.add(op);
            of.put(op, e);
        }
        StatementCheck.Result r = StatementCheck.compare(both, row, known, new HashSet<>(), true, now, past);
        for (Map.Entry<StatementRead.Op, JSONObject> m : r.records.entrySet()) if (of.containsKey(m.getKey())) out.put(of.get(m.getKey()), m.getValue());
        return out;
    }

    /** Keeps with each operation the records it was found to be, so the next comparison starts from there. True = something new. */
    static boolean pair(JSONArray past, StatementCheck.Result r) throws JSONException {
        Map<String, JSONObject> by = new HashMap<>();
        for (Map.Entry<StatementRead.Op, List<JSONObject>> p : r.pairs.entrySet()) {
            JSONObject k = new JSONObject();
            for (JSONObject m : p.getValue()) if (!m.optString("i").isEmpty()) k.put(m.optString("i"), m.optDouble("v"));
            if (k.length() == p.getValue().size()) by.put(p.getKey().ref, k);
        }
        boolean news = false;
        for (int i = 0; i < past.length(); i++) {
            JSONObject e = past.optJSONObject(i);
            JSONObject k = e == null || e.has("g") ? null : by.get(e.optString("r"));
            if (k == null || k.toString().equals(String.valueOf(e.optJSONObject("k")))) continue;
            e.put("k", k);
            news = true;
        }
        return news;
    }

    // ---- 🧾 the receipts he checked ----

    /** A sender in a country beside prints his own hour. */
    private static final long ZONE = 190 * MINUTE;
    /** A new one may not be on the page yet. */
    private static final long FRESH = 10 * MINUTE;

    /** Receipts of this bank that «كلاص» checked (to one of his numbers, or to nobody known), of the time the page shows, and that are not on it. */
    static List<ReceiptRead.Receipt> unseen(StatementRead.Page page, List<ReceiptRead.Receipt> receipts, List<String> mine, Set<String> skip, long now) {
        List<ReceiptRead.Receipt> out = new ArrayList<>();
        long oldest = StatementRead.oldest(page);
        List<StatementRead.Op> free = new ArrayList<>();
        Set<String> refs = new HashSet<>();
        for (StatementRead.Op op : page.ops) {
            if (op.fee) continue;
            free.add(op);
            refs.add(ReceiptRead.key(op.ref));
        }
        List<ReceiptRead.Receipt> left = new ArrayList<>();
        Set<String> had = new HashSet<>();
        for (ReceiptRead.Receipt r : receipts) {
            String key = ReceiptRead.key(r.ref);
            if (!page.bank.equals(r.bank) || !had.add(key) || skip.contains(key)) continue;
            if (refs.contains(key)) {
                free.removeIf(op -> ReceiptRead.key(op.ref).equals(key));
                continue;
            }
            String on = r.on != null && r.on.length() > 10 ? r.on : ReceiptRead.stamp(r.ref);
            if (on == null || (r.to != null && !ReceiptRead.isMine(r.to, mine))) continue;
            long at = ReceiptRead.millis(on);
            if (at <= oldest + ZONE || at > now - FRESH) continue;
            if (page.until != null && on.substring(0, 10).compareTo(page.until) > 0) continue;
            left.add(r);
        }
        for (ReceiptRead.Receipt r : left) {
            long at = ReceiptRead.millis(r.on != null && r.on.length() > 10 ? r.on : ReceiptRead.stamp(r.ref));
            StatementRead.Op best = null;
            for (StatementRead.Op op : free) {
                long far = Math.abs(op.at - at);
                if (far <= ZONE && (!(r.amount > 0) || Math.abs(op.amount - r.amount) < 0.01) && (best == null || far < Math.abs(best.at - at))) best = op;
            }
            if (best == null) out.add(r);
            else free.remove(best);
        }
        return out;
    }
}
