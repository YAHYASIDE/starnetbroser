package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 🏛️ Masrvi's two receipts (his Jan 1 2027 pictures).
 *
 * The page «تفاصيل التحويل» prints no transaction number, and its date in digits the phone's reader does not know. Its figures are known by what they add up
 * to: what left the sender (with a minus) = what arrived + the taxes and the fees. On an Arabic page the receiver's phone comes out with its groups
 * backwards («01 00 00 22 222+»). A figure the reader missed is worked out from the others (settle). It gets a mark of its own («MV…») from the amounts, the phone and the minute the picture was sent.
 *
 * The window «تحويل إلى حساب» prints the amount, the whole with its fees, the receiver's NAME only, and a reference of nine digits.
 *
 * The same reading in the app: lib/masrviPage.ts.
 */
final class MasrviRead {

    static final String MARK = "MV";

    private MasrviRead() {}

    private static Pattern re(String p) {
        return Pattern.compile(p, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    }

    private static final Pattern UNIT = re("(?<![a-z])MR[UÙÚÜO](?![a-z])");
    /** Always with its two decimals: 5.000,00 · 3000.00 · -5.012,50. */
    private static final Pattern MONEY = Pattern.compile("(?<![\\d.,:/])([-–—−]?)\\s?(\\d{1,3}(?:[ .,\\u00a0\\u202f]\\d{3})+|\\d{1,7})[.,](\\d{2})(?![\\d:/])(?![.,]\\d)");
    private static final Pattern PHONE = Pattern.compile("(?<!\\d)\\+?\\s?222((?:\\s?\\d{2}){4})(?!\\s?\\d)");
    private static final Pattern PHONE_BACK = Pattern.compile("(?<!\\d)(?<!\\d\\s)((?:\\d{2}\\s?){4})\\s?222\\s?\\+?(?!\\s?\\d)");
    private static final Pattern REFERENCE = Pattern.compile("(?<![\\d.,:/+])\\d{9,11}(?![\\d:/])(?![.,]\\d)");
    /** «Demo Personne» or «DEMO PERSONNE»: Arabic letters come out as capitals anywhere («JLozVl»). */
    private static final Pattern NAME = Pattern.compile("(?<![A-Za-z])(?:[A-Z][a-z]{2,}(?:\\s+[A-Z][a-z]{2,}){1,3}|[A-Z]{3,}(?:\\s+[A-Z]{3,}){1,3})(?![A-Za-z])");
    private static final Pattern NOT_NAME = re("masr[iv]|bankily|sedad|mru|transf");

    static boolean marked(String ref) {
        return ref != null && ref.startsWith(MARK);
    }

    private static final class Money {
        final long cents;
        final boolean minus;
        final int row;

        Money(long cents, boolean minus, int row) {
            this.cents = cents;
            this.minus = minus;
            this.row = row;
        }
    }

    private static final Pattern ROUND = Pattern.compile("(?<=[\\d.,])[oO]{1,3}(?![A-Za-z])");
    private static final Pattern LOOSE = Pattern.compile("(?<=\\d)\\s?([.,])\\s?(?=\\d{2,3}(?!\\d))");

    /** «8.1OO, 00» → «8.100,00»: as the reader writes a zero, and the space it puts after a comma. */
    private static String figures(String row) {
        StringBuilder out = new StringBuilder(row);
        Matcher m = ROUND.matcher(row);
        while (m.find()) for (int i = m.start(); i < m.end(); i++) out.setCharAt(i, '0');
        return LOOSE.matcher(out).replaceAll("$1");
    }

    private static List<Money> money(List<String> rows) {
        List<Money> out = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            if (!UNIT.matcher(rows.get(i)).find()) continue;
            Matcher m = MONEY.matcher(figures(rows.get(i)));
            while (m.find()) {
                long cents = Long.parseLong(m.group(2).replaceAll("\\D", "") + m.group(3));
                if (cents > 0) out.add(new Money(cents, !m.group(1).isEmpty(), i));
            }
        }
        return out;
    }

    /** «222» and the eight digits, whichever way its groups came out; null = none. */
    static String phone(List<String> rows) {
        for (String r : rows) {
            Matcher m = PHONE.matcher(r);
            if (m.find()) return checked(m.group(1).replaceAll("\\D", ""));
            m = PHONE_BACK.matcher(r);
            if (!m.find()) continue;
            String back = m.group(1).replaceAll("\\D", "");
            return checked(back.substring(6) + back.substring(4, 6) + back.substring(2, 4) + back.substring(0, 2));
        }
        return null;
    }

    private static String checked(String eight) {
        return eight.matches("[2-4]\\d{7}") ? "222" + eight : null;
    }

    /** The page without a number. True = it is one, and `out` is filled. */
    static boolean page(List<String> rows, ReceiptRead.Receipt out) {
        String to = phone(rows);
        List<Money> all = money(rows);
        if (to == null || all.size() < 2) return false;
        long[] found = settle(all);
        if (found == null) return false;
        out.bank = "masrvi";
        out.to = to;
        out.amount = found[0] / 100d;
        out.unit = "MRU";
        out.adds = found[2] == ADDS || found[2] == WORKED_OUT;
        out.odd = found[2] == ODD;
        out.figured = found[2] == WORKED_OUT ? "لم أقرأ المبلغ نفسه، فحسبته من المجموع ناقص الضرائب والرسوم" : found[2] == FROM_TAX ? "لم أقرأ المبلغ نفسه، فحسبته من سطر الضريبة. قارنه بالصورة" : found[2] == NO_WHOLE ? "لم أقرأ المجموع. المبلغ يوافق سطر الضريبة" : found[2] == UNREAD ? "لم أقرأ المبلغ، وما قرأته ضرائب ورسوم. كبّر الصورة وأعد الفحص" : null;
        out.sure = found[2] == WORKED_OUT || found[2] == NO_WHOLE;
        out.ref = MARK + found[0] + "T" + found[1] + "R" + to.substring(to.length() - 4);
        return true;
    }

    private static final int ADDS = 0, ODD = 1, WORKED_OUT = 2, FROM_TAX = 3, NO_WHOLE = 4, UNREAD = 5;
    /** The first tax is one in a thousand of what arrived: 5.000,00 → 5,00. */
    private static final long TAX = 1000;

    /**
     * What arrived, what left (cents), and how it is known; null = not its page. The reader may miss a figure: a fee is never taken for the money
     * (his Jan 1 2027 picture: the amount was missed, and the 9 MRU of fees were shown as the payment).
     */
    private static long[] settle(List<Money> all) {
        Money whole = all.get(0);
        for (Money m : all) if (m.cents > whole.cents || (m.cents == whole.cents && m.minus)) whole = m;
        List<Long> rest = new ArrayList<>();
        long sum = 0, sent = 0;
        for (Money m : all) {
            if (m == whole) continue;
            rest.add(m.cents);
            sum += m.cents;
            sent = Math.max(sent, m.cents);
        }
        if (sum == whole.cents && (whole.minus || sum > sent)) return new long[] { sent, whole.cents, ADDS };
        if (sent * 2 >= whole.cents) return whole.minus ? new long[] { sent, whole.cents, ODD } : null;
        // what arrived was not read: the whole without the fees, when the tax line says the same
        for (long tax : rest) {
            long amount = tax * TAX;
            if (amount < whole.cents && amount * 2 > whole.cents && makes(rest, rest.indexOf(tax), whole.cents - amount - tax)) return new long[] { amount, whole.cents, WORKED_OUT };
        }
        if (!whole.minus) {
            if (rest.contains(whole.cents / TAX) && whole.cents % TAX == 0) return new long[] { whole.cents, whole.cents + sum, NO_WHOLE };
            return null;
        }
        long left = whole.cents - sum;
        if (left % 100 == 0 && left * 2 > whole.cents && rest.size() >= 3) return new long[] { left, whole.cents, WORKED_OUT };
        for (long tax : rest) {
            long fees = whole.cents - tax * TAX - tax;
            if (fees >= 0 && fees * 20 <= whole.cents) return new long[] { tax * TAX, whole.cents, FROM_TAX };
        }
        return new long[] { 0, whole.cents, UNREAD };
    }

    /** Some of `of`, without the one at `but`, make `sum` together. */
    private static boolean makes(List<Long> of, int but, long sum) {
        int n = Math.min(of.size(), 10);
        for (int set = 0; set < 1 << n; set++) {
            if (but < n && (set >> but & 1) == 1) continue;
            long got = 0;
            for (int i = 0; i < n; i++) if ((set >> i & 1) == 1) got += of.get(i);
            if (got == sum) return true;
        }
        return false;
    }

    /** The window with a reference. The bank's name is printed in it. Gives the row its words start at. */
    static int window(List<String> rows, ReceiptRead.Receipt out) {
        List<Money> all = money(rows);
        int last = -1;
        for (int i = 0; i < rows.size(); i++) {
            Matcher m = REFERENCE.matcher(rows.get(i));
            while (m.find()) {
                if (m.group().length() == 11 && m.group().startsWith("222")) continue;
                if (out.ref != null && !out.ref.equals(m.group())) out.many = true;
                if (out.ref == null) out.ref = m.group();
                last = i;
            }
        }
        if (all.isEmpty()) return 0;
        long sent = all.get(0).cents;
        // the other one is the whole, with the fees
        for (Money m : all) if (m.cents < sent && m.cents * 10 > sent * 9) sent = m.cents;
        out.amount = sent / 100d;
        out.unit = "MRU";
        int top = all.get(0).row;
        if (out.to != null) return top;
        StringBuilder letters = new StringBuilder();
        for (int i = top; i < rows.size() && i <= Math.max(last, top + 3); i++) {
            letters.append(letters(rows.get(i))).append('|');
            Matcher m = NAME.matcher(rows.get(i));
            while (out.name == null && m.find()) if (!NOT_NAME.matcher(m.group()).find()) out.name = m.group().replaceAll("\\s+", " ");
        }
        out.letters = letters.toString();
        return top;
    }

    /** As the reader confuses them: I, l and 1 are one letter, O and 0 too. */
    static String letters(String s) {
        return s.toLowerCase(Locale.ROOT).replaceAll("[i1|]", "l").replace('0', 'o').replaceAll("[^a-z]", "");
    }

    /** Is one of his names the receiver? */
    static boolean isMine(ReceiptRead.Receipt r, List<String> names) {
        if (r.letters == null) return false;
        for (String n : names) {
            String his = letters(n);
            if (his.length() >= 6 && r.letters.contains(his)) return true;
        }
        return false;
    }

    // ---- when it was sent ----

    private static final Pattern CLOCK = Pattern.compile("(?<![\\d:])(\\d{1,2}):(\\d{2})(?![\\d:])\\s*([^\\s\\d]{1,4})?");
    private static final Pattern DATE = Pattern.compile("(?<!\\d)(\\d{1,4})[/.\\-](\\d{1,2})[/.\\-](\\d{1,4})(?!\\d)");

    /** «270101» and «1215» of the line under the sender's name over an opened WhatsApp picture («اليوم، 12:15»); null = it does not say. */
    static String sent(List<String> lines, long now) {
        for (int i = 0; i < lines.size() && i < 8; i++) {
            String s = digits(lines.get(i));
            if (s.length() > 40) continue;
            Matcher t = CLOCK.matcher(s);
            if (!t.find()) continue;
            int h = Integer.parseInt(t.group(1)), mi = Integer.parseInt(t.group(2));
            String half = t.group(3) == null ? "" : t.group(3).toLowerCase(Locale.ROOT);
            if (h <= 12 && (half.startsWith("م") || half.startsWith("p"))) h = h % 12 + 12;
            else if (h <= 12 && (half.startsWith("ص") || half.startsWith("a"))) h = h % 12;
            if (h > 23 || mi > 59) continue;
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(now);
            Matcher d = DATE.matcher(s);
            String low = s.toLowerCase(Locale.ROOT);
            if (d.find()) {
                int a = Integer.parseInt(d.group(1)), b = Integer.parseInt(d.group(2)), e = Integer.parseInt(d.group(3));
                boolean yearFirst = d.group(1).length() == 4;
                int day = yearFirst ? e : a, year = yearFirst ? a : e;
                if (day > 31 || b > 12 || day < 1 || b < 1) continue;
                c.set(year < 100 ? 2000 + year : year, b - 1, day);
            } else if (low.contains("أمس") || low.contains("امس") || low.contains("yesterday") || low.contains("hier")) c.add(Calendar.DAY_OF_MONTH, -1);
            else if (!low.contains("اليوم") && !low.contains("today") && !low.contains("aujourd")) continue;
            return String.format(Locale.US, "%02d%02d%02d%02d%02d", c.get(Calendar.YEAR) % 100, c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH), h, mi);
        }
        return null;
    }

    private static String digits(String s) {
        StringBuilder out = new StringBuilder();
        for (char c : s.toCharArray()) out.append(c >= '٠' && c <= '٩' ? (char) ('0' + c - '٠') : c >= '۰' && c <= '۹' ? (char) ('0' + c - '۰') : c);
        return out.toString();
    }

    /** Its mark with the minute it was sent; not known = the second of this check, so it is never taken for another one's. */
    static String dated(String ref, List<String> lines, long now) {
        String sent = lines == null ? null : sent(lines, now);
        if (sent != null) return ref + "D" + sent;
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        return ref + String.format(Locale.US, "D%02d%02d%02dX%02d%02d%02d", c.get(Calendar.YEAR) % 100, c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH), c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE), c.get(Calendar.SECOND));
    }

    /** A customer who renews pays the same every month. */
    private static final int NEAR_DAYS = 25;

    private static String day(String ref, String on) {
        if (marked(ref)) {
            int d = ref.lastIndexOf('D');
            return d > 0 && ref.length() >= d + 7 ? "20" + ref.substring(d + 1, d + 3) + "-" + ref.substring(d + 3, d + 5) + "-" + ref.substring(d + 5, d + 7) : null;
        }
        return on == null || on.length() < 10 ? null : on.substring(0, 10);
    }

    /** Two Masrvi receipts of one amount, not long apart, of which one has no number: they may be one. */
    static boolean alike(String ref, String on, double amount, String otherRef, String otherOn, double otherAmount) {
        if ((!marked(ref) && !marked(otherRef)) || ref.equals(otherRef) || amount <= 0 || Math.abs(amount - otherAmount) >= 0.01) return false;
        String a = day(ref, on), b = day(otherRef, otherOn);
        return a == null || b == null || Math.abs(ReceiptRead.millis(a) - ReceiptRead.millis(b)) <= NEAR_DAYS * 86_400_000L;
    }
}
