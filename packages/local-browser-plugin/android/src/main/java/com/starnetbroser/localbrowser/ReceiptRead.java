package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 🧾 What a bank receipt on the screen says, and whether its own number agrees with it (his Dec 30 2026 ask). A Bankily transaction number has 19 digits:
 * two for its kind, then the day (yymmdd) and the time (hhmmss) it was made, then five more. A forger changes the printed date and forgets the one in
 * the number - so the two are compared. Other banks are only read: their numbers are not known. The same rule in the app: lib/bankilyRef.ts.
 */
final class ReceiptRead {

    static final int BANKILY_DIGITS = 19;
    static final String OK = "ok";
    static final String WARN = "warn";
    static final String FAKE = "fake";
    /** Read, but nothing to compare it with (another bank, or no date on the page). */
    static final String PLAIN = "plain";
    static final String UNREAD = "unread";

    private ReceiptRead() {}

    /** One line of the picture, where it is. */
    static final class Box {
        final String text;
        final int x, y, h;

        Box(String text, int x, int y, int h) {
            this.text = text;
            this.x = x;
            this.y = y;
            this.h = h;
        }
    }

    static final class Receipt {
        String bank = "other";
        String ref;
        /** More than one receipt is on the screen. */
        boolean many;
        double amount;
        String unit = "";
        /** «yyyy-mm-dd», with «Thh:mm:ss» when its time was read; null = not read. */
        String on;
        String to;
    }

    static final class Verdict {
        String level = PLAIN;
        final List<String> why = new ArrayList<>();
    }

    /** The page's rows as they are seen: a label and its value on one line are read by the phone as two far pieces. */
    static List<String> rows(List<Box> boxes) {
        List<Box> all = new ArrayList<>(boxes);
        Collections.sort(all, (a, b) -> Integer.compare(a.y * 2 + a.h, b.y * 2 + b.h));
        List<List<Box>> rows = new ArrayList<>();
        for (Box b : all) {
            List<Box> row = rows.isEmpty() ? null : rows.get(rows.size() - 1);
            Box head = row == null ? null : row.get(0);
            if (head != null && Math.abs((b.y * 2 + b.h) - (head.y * 2 + head.h)) < Math.min(b.h, head.h) * 1.2) row.add(b);
            else {
                row = new ArrayList<>();
                row.add(b);
                rows.add(row);
            }
        }
        List<String> out = new ArrayList<>();
        for (List<Box> row : rows) {
            Collections.sort(row, (a, b) -> Integer.compare(a.x, b.x));
            StringBuilder s = new StringBuilder();
            for (Box b : row) s.append(s.length() == 0 ? "" : "  ").append(b.text);
            out.add(s.toString());
        }
        return out;
    }

    private static Pattern re(String p) {
        return Pattern.compile(p, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    }

    /** The reader takes «I» for «l» or «1» now and then. */
    private static final Pattern TRS = re("(?<![a-z0-9])(?:trs\\s*[il1|]d|[il1|]d\\s*(?:de\\s*)?trs)(?![a-z])");
    private static final Pattern TRANSACTION = re("(?<![a-z0-9])(?:[il1|]d\\s*(?:de\\s*)?(?:la\\s*)?transaction|transaction\\s*[il1|]d|n[°o]\\s*(?:de\\s*)?(?:la\\s*)?transaction|txn\\s*[il1|]d)(?![a-z])");
    private static final Pattern REFERENCE = re("(?<![a-z0-9])(?:r[ée]f[ée]rence|r[ée]f)(?![a-z])");
    private static final Pattern RECEIVER = re("(?<![a-z])(?:receveur|b[ée]n[ée]ficiaire|destinataire)");
    private static final Pattern DATE_WORD = re("(?<![a-z])date(?![a-z])");
    private static final Pattern AMOUNT_WORD = re("montant|amount");
    private static final Pattern TOTAL_WORD = re("(?<![a-z])total(?![a-z])");
    private static final Pattern NOT_AMOUNT = re("solde|balance|frais");
    private static final Pattern AMOUNT = re("(?<![\\d.,])(\\d{1,3}(?:[ .,\\u00a0\\u202f]\\d{3})+|\\d+)(?:[.,](\\d{1,2}))?\\s*(F\\s?CFA|CFA|XOF|MRU|MRO|UM)(?![a-z])");
    private static final Pattern DAY = re("(?<!\\d)(\\d{1,2})[/.\\- ](\\d{1,2})[/.\\- ](20\\d{2}|\\d{2})(?!\\d)(?:[^\\d]{1,6}(\\d{1,2})[:h](\\d{2})(?:[:.](\\d{2}))?)?");
    private static final Pattern DAY_ISO = re("(?<!\\d)(20\\d{2})[/.\\-](\\d{1,2})[/.\\-](\\d{1,2})(?!\\d)(?:[^\\d]{1,6}(\\d{1,2})[:h](\\d{2})(?:[:.](\\d{2}))?)?");
    private static final Pattern DIGITS = Pattern.compile("^[\\s:.\\-]*([\\dOoIl|][\\dOoIl|\\s]*)");
    private static final Pattern ONLY_DIGITS = Pattern.compile("^[\\dOoIl|\\s]+$");
    private static final Pattern LONG = Pattern.compile("(?<!\\d)\\d[\\d ]{10,30}\\d(?!\\d)");
    private static final Pattern TOKEN = re("[a-z0-9][a-z0-9.\\-_/]{4,}[a-z0-9]");

    private static final String[][] BANKS = {
        { "bankily", "bankily" }, { "masr[iv]{1,2}", "masrvi" }, { "(?<![a-z])sedad(?![a-z])", "sedad" }, { "amanty", "amanty" }, { "orange\\s*money|max\\s*it(?![a-z])", "orange" },
        { "my\\s*nita|(?<![a-z])nita(?![a-z])", "nita" }, { "(?<![a-z])wave(?![a-z])", "wave" }, { "moov\\s*money", "moov" }, { "(?<![a-z])click(?![a-z])", "click" },
    };

    static String bankLabel(String bank) {
        switch (bank) {
            case "bankily": return "بنكيلي";
            case "masrvi": return "مصرفي";
            case "sedad": return "سداد";
            case "amanty": return "أمانتي";
            case "orange": return "أورانج موني";
            case "nita": return "نيتا";
            case "wave": return "ويف";
            case "moov": return "موف موني";
            case "click": return "كليك";
            default: return "";
        }
    }

    private static String latin(String s) {
        StringBuilder out = new StringBuilder();
        for (char c : s.toCharArray()) {
            if (c >= '\u0660' && c <= '\u0669') out.append((char) ('0' + c - '\u0660'));
            else if (c >= '\u06F0' && c <= '\u06F9') out.append((char) ('0' + c - '\u06F0'));
            else out.append(c);
        }
        return out.toString().trim();
    }

    /** Inside a number the letters that look like digits are digits. */
    private static String digits(String s) {
        return s.replaceAll("[Oo]", "0").replaceAll("[Il|]", "1").replaceAll("\\D", "");
    }

    private static String row(List<String> rows, int i) {
        return i >= 0 && i < rows.size() ? rows.get(i) : "";
    }

    /** The number after a label: on its row (Bankily prints it in two groups), or on the row under it; a cut one goes on in the next row. */
    private static String after(List<String> rows, int i, int end) {
        Matcher m = DIGITS.matcher(rows.get(i).substring(end));
        String got = m.find() ? digits(m.group(1)) : "";
        int next = i + 1;
        if (got.isEmpty() && ONLY_DIGITS.matcher(row(rows, next)).matches()) got = digits(row(rows, next++));
        String more = row(rows, next);
        if (got.length() >= 6 && got.length() < BANKILY_DIGITS && ONLY_DIGITS.matcher(more).matches() && got.length() + digits(more).length() <= BANKILY_DIGITS) got += digits(more);
        return got;
    }

    static Receipt parse(List<String> page, long now) {
        List<String> rows = new ArrayList<>();
        for (String r : page) if (r != null && !r.trim().isEmpty()) rows.add(latin(r));
        Receipt out = new Receipt();
        StringBuilder all = new StringBuilder();
        for (String r : rows) all.append(r).append('\n');
        for (String[] b : BANKS) {
            if (re(b[0]).matcher(all).find()) {
                out.bank = b[1];
                break;
            }
        }
        out.to = receiver(rows);
        Set<String> refs = new LinkedHashSet<>();
        boolean trs = false;
        for (int i = 0; i < rows.size(); i++) {
            Matcher m = TRS.matcher(rows.get(i));
            if (!m.find()) continue;
            trs = true;
            String n = after(rows, i, m.end());
            if (n.length() >= 10) refs.add(n);
        }
        if (trs) out.bank = "bankily";
        for (int i = 0; refs.isEmpty() && i < rows.size(); i++) {
            Matcher m = TRANSACTION.matcher(rows.get(i));
            boolean said = m.find();
            if (!said) {
                m = REFERENCE.matcher(rows.get(i));
                said = m.find();
            }
            if (!said) continue;
            String n = after(rows, i, m.end());
            if (n.length() >= 10) refs.add(n);
            else {
                String t = token(rows.get(i).substring(m.end()));
                if (t == null) t = token(row(rows, i + 1));
                if (t != null) refs.add(t);
            }
        }
        if (refs.isEmpty()) {
            // no label was read (an Arabic page): the only long number, or the one that is a Bankily number by itself
            Set<String> longs = new LinkedHashSet<>();
            for (String r : rows) {
                Matcher m = LONG.matcher(r);
                while (m.find()) {
                    String n = digits(m.group());
                    if (n.length() >= 12 && n.length() <= 30 && !n.equals(out.to)) longs.add(n);
                }
            }
            for (String n : longs) if (stamp(n) != null && Math.abs(daysFrom(stamp(n), now)) < 800) refs.add(n);
            if (!refs.isEmpty() && "other".equals(out.bank)) out.bank = "bankily";
            if (refs.isEmpty() && longs.size() == 1) refs.addAll(longs);
        }
        out.many = refs.size() > 1;
        out.ref = refs.isEmpty() ? null : refs.iterator().next();
        amount(rows, out);
        out.on = date(rows, now);
        return out;
    }

    private static String token(String s) {
        Matcher m = TOKEN.matcher(s);
        while (m.find()) if (m.group().matches(".*\\d.*") && !DAY.matcher(m.group()).matches()) return m.group().toUpperCase(Locale.ROOT);
        return null;
    }

    private static String receiver(List<String> rows) {
        for (int i = 0; i < rows.size(); i++) {
            Matcher m = RECEIVER.matcher(rows.get(i));
            if (!m.find()) continue;
            for (String s : new String[] { rows.get(i).substring(m.end()), row(rows, i + 1) }) {
                Matcher n = Pattern.compile("\\+?(\\d[\\d ]{6,}\\d)").matcher(s);
                if (n.find() && digits(n.group(1)).length() >= 8) return digits(n.group(1));
            }
        }
        return null;
    }

    private static void amount(List<String> rows, Receipt out) {
        int best = -1;
        for (int i = 0; i < rows.size(); i++) {
            Matcher m = AMOUNT.matcher(rows.get(i));
            while (m.find()) {
                double v = Double.parseDouble(m.group(1).replaceAll("\\D", "") + (m.group(2) == null ? "" : "." + m.group(2)));
                String near = rows.get(i) + "\n" + (AMOUNT.matcher(row(rows, i - 1)).find() ? "" : row(rows, i - 1));
                int score = AMOUNT_WORD.matcher(near).find() ? 100 : NOT_AMOUNT.matcher(near).find() ? 0 : TOTAL_WORD.matcher(near).find() ? 40 : 10;
                if (v <= 0 || score <= best) continue;
                best = score;
                out.amount = v;
                out.unit = m.group(3).toUpperCase(Locale.ROOT).matches("F\\s?CFA|CFA|XOF") ? "CFA" : "MRU";
            }
        }
    }

    // ---- the date ----

    /** The row that says «date» first; else the first one with a time (a chat's own dates have none). */
    private static String date(List<String> rows, long now) {
        String timed = null;
        String any = null;
        for (int i = 0; i < rows.size(); i++) {
            String got = dateIn(rows.get(i), now);
            boolean said = DATE_WORD.matcher(rows.get(i)).find();
            if (said && got == null) got = dateIn(row(rows, i + 1), now);
            if (got == null) continue;
            if (said) return got;
            if (timed == null && got.length() > 10) timed = got;
            if (any == null) any = got;
        }
        return timed != null ? timed : any;
    }

    private static String dateIn(String row, long now) {
        Matcher m = DAY_ISO.matcher(row);
        while (m.find()) {
            String got = day(number(m.group(1)), number(m.group(2)), number(m.group(3)), m.group(4), m.group(5), m.group(6));
            if (got != null) return got;
        }
        int year = calendar(now).get(Calendar.YEAR);
        m = DAY.matcher(row);
        while (m.find()) {
            int a = number(m.group(1)), b = number(m.group(2)), c = number(m.group(3));
            if (c < 100) c += 2000;
            // «26-12-30» is the year first: no receipt is years ahead
            boolean yearFirst = c > year && 2000 + a <= year;
            String got = yearFirst ? day(2000 + a, b, c - 2000, m.group(4), m.group(5), m.group(6)) : day(c, b, a, m.group(4), m.group(5), m.group(6));
            if (got != null) return got;
        }
        return null;
    }

    private static int number(String s) {
        return Integer.parseInt(s);
    }

    private static String day(int y, int mo, int d, String h, String mi, String s) {
        if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
        String date = String.format(Locale.US, "%04d-%02d-%02d", y, mo, d);
        if (h == null || number(h) > 23 || number(mi) > 59) return date;
        return date + String.format(Locale.US, "T%02d:%02d:%02d", number(h), number(mi), s == null || number(s) > 59 ? 0 : number(s));
    }

    private static Calendar calendar(long at) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(at);
        return c;
    }

    /** ms of a «yyyy-mm-ddThh:mm:ss» (the middle of the day without a time). */
    static long millis(String on) {
        Calendar c = Calendar.getInstance();
        c.clear();
        boolean timed = on.length() > 10;
        c.set(number(on.substring(0, 4)), number(on.substring(5, 7)) - 1, number(on.substring(8, 10)), timed ? number(on.substring(11, 13)) : 12, timed ? number(on.substring(14, 16)) : 0, timed ? number(on.substring(17, 19)) : 0);
        return c.getTimeInMillis();
    }

    private static double daysFrom(String on, long now) {
        return (millis(on) - now) / 86_400_000d;
    }

    /** The day and time inside a Bankily number; null = it has none (not 19 digits, or no such moment). */
    static String stamp(String ref) {
        if (ref == null || !ref.matches("\\d{" + BANKILY_DIGITS + "}")) return null;
        String on = day(2000 + number(ref.substring(2, 4)), number(ref.substring(4, 6)), number(ref.substring(6, 8)), ref.substring(8, 10), ref.substring(10, 12), ref.substring(12, 14));
        return on == null || on.length() == 10 ? null : on;
    }

    // ---- the verdict ----

    private static final long MINUTE = 60_000L;
    /** The receipt is printed some seconds after its number is made. */
    private static final long SAME_MS = 10 * MINUTE;
    /** A sender in a country beside prints his own hour. */
    private static final long ZONE_MS = 190 * MINUTE;

    private static String ltr(String s) {
        return "\u2066" + s + "\u2069";
    }

    /** «26-12-30», as he reads it in the number. */
    static String shortDay(String on) {
        return ltr(on.substring(2, 10));
    }

    /** `mine`: his numbers the money comes to (digits). */
    static Verdict judge(Receipt r, List<String> mine, long now) {
        Verdict v = new Verdict();
        if (r.ref == null) {
            v.level = UNREAD;
            return v;
        }
        if ("bankily".equals(r.bank)) bankily(r, v);
        else {
            String bank = bankLabel(r.bank);
            v.why.add("التزوير لا أعرفه إلا في بنكيلي." + (bank.isEmpty() ? "" : " هذا " + bank + ".") + " فحصت هل جاء من قبل فقط");
        }
        if (r.on != null) {
            double days = daysFrom(r.on, now);
            if (days > 1.1) worse(v, "bankily".equals(r.bank) ? FAKE : WARN, "تاريخه في المستقبل: " + shortDay(r.on));
            else if (days < -2) worse(v, WARN, "تاريخه قديم: " + shortDay(r.on));
        }
        if (r.to != null && !mine.isEmpty()) {
            boolean his = false;
            boolean longOne = false;
            for (String n : mine) {
                his |= r.to.endsWith(n) || n.endsWith(r.to);
                longOne |= n.length() > 12;
            }
            // a bank's long account number says nothing when his own is not written in the app
            if (!his && (r.to.length() <= 12 || longOne)) worse(v, WARN, "المستلم " + ltr(r.to) + " ليس من أرقامك");
        }
        return v;
    }

    private static void worse(Verdict v, String level, String why) {
        if (!FAKE.equals(v.level)) v.level = level;
        v.why.add(why);
    }

    private static void bankily(Receipt r, Verdict v) {
        if (!r.ref.matches("\\d{" + BANKILY_DIGITS + "}")) {
            // one digit the phone did not read moves all the others: a wrong length alone accuses nobody
            v.level = WARN;
            v.why.add("رقم العملية " + r.ref.length() + " خانة، وأرقام بنكيلي " + BANKILY_DIGITS + ". كبّر الصورة وأعد الفحص");
            return;
        }
        String inside = ltr(r.ref.substring(2, 4) + "-" + r.ref.substring(4, 6) + "-" + r.ref.substring(6, 8));
        if (r.on == null) {
            v.why.add("لم أقرأ تاريخ الإيصال. الرقم يقول إن العملية كانت يوم " + inside);
            return;
        }
        String stamp = stamp(r.ref);
        String says = "الرقم يقول " + inside + "، والإيصال يقول " + shortDay(r.on);
        if (stamp == null) {
            boolean sameDay = r.ref.substring(2, 8).equals(r.on.substring(2, 10).replace("-", ""));
            v.level = sameDay ? WARN : FAKE;
            v.why.add(sameDay ? "الوقت داخل رقم العملية غير ممكن" : says);
            return;
        }
        boolean sameDay = stamp.substring(0, 10).equals(r.on.substring(0, 10));
        if (r.on.length() == 10) {
            v.level = sameDay ? OK : FAKE;
            v.why.add(sameDay ? "التاريخ داخل الرقم هو تاريخ الإيصال " + inside : says);
            return;
        }
        long apart = Math.abs(millis(stamp) - millis(r.on));
        if (apart <= SAME_MS) {
            v.level = OK;
            v.why.add("التاريخ والساعة داخل الرقم مطابقان للإيصال " + inside);
        } else if (sameDay || apart <= ZONE_MS) {
            v.level = WARN;
            v.why.add("ساعة العملية لا تطابق: الرقم يقول " + ltr(stamp.substring(11, 16)) + " والإيصال يقول " + ltr(r.on.substring(11, 16)));
        } else {
            v.level = FAKE;
            v.why.add(says);
        }
    }
}
