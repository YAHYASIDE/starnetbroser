package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 🏦 The statement page of a bank's own app (his Dec 31 2026 screenshots): بنكيلي «Comptes», سداد «سجل المعاملات», أورانج «Dernières transactions».
 * Each screen of the list becomes its operations; `join` puts the screens of one scrolled list together without counting any twice. What is not
 * understood is left out, never guessed. Pure Java, JUnit-tested; StatementCheck compares it with his books.
 */
final class StatementRead {

    private StatementRead() {}

    static final class Op {
        /** The bank's number for it; where the bank shows none (سداد، أورانج), one made of its day, minute, way and amount. */
        String ref;
        double amount;
        /** +1 came in, −1 went out, 0 = not read. */
        int way;
        /** «yyyy-MM-ddTHH:mm:ss», and the same in ms. */
        String on;
        long at;
        /** The other side: a number or a name, or null. */
        String who;
        /** Phone credit. */
        boolean credit;
        /** The bank's own fee or tax, not an operation of his. */
        boolean fee;

        /** What makes it the same operation on another screen. */
        String base;
    }

    static final class Page {
        String bank;
        /** "MRU" or "CFA". */
        String unit;
        final List<Op> ops = new ArrayList<>();
        /** The balance written on the page, or NaN. */
        double balance = Double.NaN;
        /** The days chosen on the page («yyyy-MM-dd»), or null. */
        String from;
        String until;
        /** Read from the screen's picture: a figure may be wrong. */
        boolean picture;
        /** The list was read to its end (it did not stop at an older day). */
        boolean end;
        /** What was missing of the operations seen before was looked for a second time (StatementPast). */
        boolean twice;
        /** The bank's first page was looked at for the balance (سداد and أورانج do not write it over the list). */
        boolean sought;
    }

    private static final int CI = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final String NUMBER = "(\\d{1,3}(?:[ .,]\\d{3})+|\\d+)(?:[.,](\\d{1,2}))?(?!\\d)";
    private static final String SIGN = "[+\\-\u2212\u2013\u2014]";
    private static final Pattern BOOKED = Pattern.compile("(?<![a-z])([dc])r *:? *" + NUMBER, CI);
    private static final Pattern FRANCS = Pattern.compile("(?:(" + SIGN + ") *)?(?<!\\d)" + NUMBER + " *(?:f *)?cfa(?![a-z])", CI);
    private static final Pattern SEDAD = Pattern.compile("(?:(" + SIGN + ") *)?(?<![\\d.,])(\\d{1,3}(?:\\.\\d{3})+|\\d+),(\\d{2})(?!\\d)(?: *(" + SIGN + "))?");
    private static final Pattern ONLY_SIGN = Pattern.compile("^ *(" + SIGN + ") *$");
    private static final Pattern SOLDE = Pattern.compile("(?<![a-z])solde(?![a-z])", CI);
    private static final Pattern NEW_OUGUIYA = Pattern.compile("(?<!\\d)" + NUMBER + " *mru(?![a-z])", CI);
    private static final Pattern TRS = Pattern.compile("(?<![a-z])trs *[il1|]d *:? *([\\d \\-]*)", CI);
    /** «Cr» and its amount, when the app writes them as two texts. */
    private static final Pattern ONLY_WAY = Pattern.compile("^ *[dc]r *:? *$", CI);
    private static final Pattern ONLY_MONEY = Pattern.compile("^ *" + NUMBER + " *mru *$", CI);
    private static final Pattern PARTY = Pattern.compile("(?<!\\d)(?:\\d{20,30}|\\d{8,13})(?!\\d)");
    private static final Pattern FEE = Pattern.compile("frais|taxe|commission|رسوم|ضريب|عمول", CI);
    private static final Pattern CREDIT = Pattern.compile("recharge|cr[ée]dit t[ée]l|رصيد +(?:ال)?هاتف", CI);
    private static final Pattern FAILED = Pattern.compile("[ée]chou|[ée]chec|annul[ée]|rejet|فشل|ملغ|مرفوض", CI);
    private static final Pattern FROM = Pattern.compile("(?<![a-zà-ÿ])de +(.+)$", CI);
    private static final Pattern TO = Pattern.compile("(?<![a-zà-ÿ])(?:à|vers) +(.+)$", CI);

    private static final String TIME = "(\\d{1,2})[:h](\\d{2})(?::(\\d{2}))?(?!\\d)";
    private static final String DAY = "(?<!\\d)(\\d{1,2})[/.\\-](\\d{1,2})[/.\\-](20\\d{2}|\\d{2})(?!\\d)";
    private static final String DAY_WORD = "(?<!\\d)(\\d{1,2}) +([a-zà-ÿ]{3,9})\\.? +(20\\d{2})(?!\\d)";
    private static final Pattern DAY_TIME = Pattern.compile(DAY + " *,? +" + TIME);
    private static final Pattern TIME_DAY = Pattern.compile("(?<![\\d:])" + TIME + " +" + DAY);
    private static final Pattern WORD_TIME = Pattern.compile(DAY_WORD + " *,? *(?:à|a|at)? +" + TIME, CI);
    private static final Pattern DAY_ALONE = Pattern.compile(DAY);
    private static final Pattern WORD_ALONE = Pattern.compile(DAY_WORD, CI);
    private static final Pattern IS_TIME = Pattern.compile("^ *\\d{1,2}[:h]\\d{2}(?::\\d{2})? *$");

    /** The names of the months, by how they start (French, English). */
    private static final String[][] MONTHS = {{"jan"}, {"fév", "fev", "feb"}, {"mar"}, {"avr", "apr"}, {"mai", "may"}, {"juin", "jun"}, {"juil", "jul"}, {"aoû", "aou", "aug"}, {"sep"}, {"oct"}, {"nov"}, {"déc", "dec"}};

    /** `words`: the texts of the screen, top first. `hint`: the bank of the app in front when its name is known, or null. Null = no statement here. */
    static Page parse(List<String> words, String hint) {
        List<String> nodes = new ArrayList<>();
        for (String w : words) {
            String s = clean(w);
            if (!s.trim().isEmpty()) nodes.add(s);
        }
        String all = String.join("\n", nodes);
        Page page = new Page();
        // «Notifications» and one receipt have the same lines, and are not his account's page
        boolean account = all.contains("BKL-") || SOLDE.matcher(all).find();
        if (hint != null) page.bank = hint;
        else if (TRS.matcher(all).find() && (BOOKED.matcher(all).find() || all.contains("BKL-"))) page.bank = "bankily";
        else if (FRANCS.matcher(all).find() && WORD_TIME.matcher(all).find()) page.bank = "orange";
        else if (all.contains("سجل المعاملات") && SEDAD.matcher(all).find()) page.bank = "sedad";
        if ("bankily".equals(page.bank)) bankily(page, ways(lines(nodes, null)));
        else if ("orange".equals(page.bank)) others(page, lines(nodes, FRANCS), FRANCS);
        else if ("sedad".equals(page.bank)) others(page, lines(nodes, SEDAD), SEDAD);
        else return null;
        if ("bankily".equals(page.bank) && !account) return null;
        page.unit = "orange".equals(page.bank) ? "CFA" : "MRU";
        // one line of money with its time may be the page of a single operation
        boolean list = page.ops.size() > 1 || "bankily".equals(page.bank) || all.contains("حسب التاريخ") || all.toLowerCase(Locale.ROOT).contains("transactions");
        if (page.ops.isEmpty() || !list) return null;
        Map<String, Integer> seen = new HashMap<>();
        for (Op op : page.ops) number(op, page.bank, seen);
        return page;
    }

    // ---- 💰 the bank's first page: سداد and أورانج write the balance there only (his Jan 1 2027 ask) ----

    private static final Pattern BALANCE = Pattern.compile("^(?:ال)?رصيد(?:ك| الحالي| المتاح)?(?: *:)?(?= |$)");
    private static final Pattern SEDAD_TILE = Pattern.compile("^(?:دفع|تحويل|سحب|تسديد الفواتير)$");
    private static final Pattern ORANGE_TILE = Pattern.compile("^(?:historiques?|acheter du.*|sarali|autres services)$", CI);
    private static final Pattern HISTORY = Pattern.compile("^historiques?$", CI);
    private static final Pattern ONLY_NUMBER = Pattern.compile("^" + NUMBER + "$");

    static boolean elsewhere(String bank) {
        return "sedad".equals(bank) || "orange".equals(bank);
    }

    /** The balance on the first page of سداد or أورانج, or NaN: another page, or he hid it there. */
    static double total(List<String> words, String bank) {
        List<String> lines = new ArrayList<>();
        for (String w : words) for (String l : clean(w).split("\n")) if (!l.trim().isEmpty()) lines.add(l.trim());
        return "orange".equals(bank) ? francs(lines) : "sedad".equals(bank) ? ouguiyas(lines) : Double.NaN;
    }

    private static double ouguiyas(List<String> lines) {
        boolean home = false;
        boolean bank = false;
        boolean dated = false;
        for (String l : lines) {
            home |= SEDAD_TILE.matcher(l).find();
            bank |= l.toUpperCase(Locale.ROOT).contains("SEDAD");
            dated |= moment(l) != null;
        }
        for (int i = 0; home && i < lines.size(); i++) {
            if (!BALANCE.matcher(lines.get(i)).find()) continue;
            for (int k = i; k < Math.min(lines.size(), i + 4); k++) {
                Matcher m = SEDAD.matcher(lines.get(k));
                if (m.find()) return m.group(1) != null || m.group(4) != null ? Double.NaN : value(m.group(2), m.group(3));
            }
            return Double.NaN;
        }
        // a picture has no Arabic words: the only money on a page with the bank's name
        if (!bank || dated) return Double.NaN;
        double one = Double.NaN;
        for (String l : lines) {
            Matcher m = SEDAD.matcher(l);
            while (m.find()) {
                if (!Double.isNaN(one) || m.group(1) != null || m.group(4) != null) return Double.NaN;
                one = value(m.group(2), m.group(3));
            }
        }
        return one;
    }

    private static double francs(List<String> lines) {
        boolean home = false;
        for (String l : lines) home |= ORANGE_TILE.matcher(l).find();
        for (int i = 0; home && i < lines.size() && !HISTORY.matcher(lines.get(i)).find(); i++) {
            String l = lines.get(i);
            // never joined with the end of his phone number, which stands over it
            if (i + 1 < lines.size() && ONLY_NUMBER.matcher(l).find() && lines.get(i + 1).matches("(?i)(?:f *)?cfa")) l += " CFA";
            Matcher m = FRANCS.matcher(l);
            if (m.find() && m.group(1) == null) return value(m.group(2), m.group(3));
        }
        return Double.NaN;
    }

    /** The name itself, or the name and what a screen reader adds to it («…, tab 1 of 5»). */
    static boolean is(CharSequence words, String name) {
        String s = words == null ? "" : words.toString().replaceAll("[\\s\\u00a0]+", " ").trim();
        return s.equalsIgnoreCase(name) || (s.length() > name.length() && s.length() < name.length() + 40 && s.regionMatches(true, 0, name, 0, name.length()) && s.substring(name.length()).matches("(?i) ?[,،(].*| (?:tab|onglet|علامة).*"));
    }

    /** Adds the operations of the next screen that were not on the ones before. Returns how many. */
    static int join(Page all, Page next) {
        if (Double.isNaN(all.balance)) all.balance = next.balance;
        Map<String, Integer> have = new HashMap<>();
        for (Op op : all.ops) have.merge(op.base, 1, Integer::sum);
        Map<String, Integer> here = new HashMap<>();
        int added = 0;
        for (Op op : next.ops) {
            // two of the same minute and amount are two only when one screen shows both
            if (here.merge(op.base, 1, Integer::sum) <= have.getOrDefault(op.base, 0)) continue;
            all.ops.add(op);
            added++;
        }
        return added;
    }

    static long oldest(Page page) {
        long at = Long.MAX_VALUE;
        for (Op op : page.ops) at = Math.min(at, op.at);
        return at;
    }

    private static void number(Op op, String bank, Map<String, Integer> seen) {
        long cents = Math.round(op.amount * 100);
        if (op.ref != null) {
            // its fees and taxes carry the operation's number
            op.base = op.fee ? op.ref + "F" + cents : op.ref;
            op.ref = op.base;
            return;
        }
        op.base = "ST" + bank.toUpperCase(Locale.ROOT) + op.on.replaceAll("[^0-9]", "").substring(0, 12) + (op.fee ? "F" : op.way > 0 ? "I" : op.way < 0 ? "O" : "X") + cents;
        int n = seen.merge(op.base, 1, Integer::sum);
        op.ref = n > 1 ? op.base + "N" + n : op.base;
    }

    // ---- بنكيلي: every operation ends with its «Trs id» ----

    private static void bankily(Page page, List<String> lines) {
        int from = 0;
        boolean first = true;
        for (int i = 0; i < lines.size(); i++) {
            Matcher t = TRS.matcher(lines.get(i));
            if (!t.find()) continue;
            String ref = digits(t.group(1));
            if (ref.isEmpty() && i + 1 < lines.size() && lines.get(i + 1).matches("[\\d \\-]{8,}")) ref = digits(lines.get(i + 1));
            List<String> block = lines.subList(from, i);
            if (first) {
                head(page, block);
                first = false;
            }
            from = i + 1;
            int at = -1;
            Matcher money = null;
            for (int k = 0; k < block.size(); k++) {
                Matcher m = BOOKED.matcher(block.get(k));
                if (m.find()) {
                    at = k;
                    money = m;
                }
            }
            if (money == null || ref.length() < 6) continue;
            Op op = new Op();
            op.ref = ref;
            op.way = "c".equalsIgnoreCase(money.group(1)) ? 1 : -1;
            op.amount = value(money.group(2), money.group(3));
            String title = String.join(" ", block.subList(Math.max(0, at - 1), Math.min(block.size(), at + 2)));
            op.fee = FEE.matcher(title).find();
            op.credit = CREDIT.matcher(title).find();
            List<String> who = new ArrayList<>();
            for (int k = at; k < block.size(); k++) {
                Matcher p = PARTY.matcher(block.get(k));
                while (p.find()) who.add(p.group());
                if (op.on == null) op.on = moment(block.get(k));
            }
            if (who.size() > 1) op.who = who.get(op.way > 0 ? 0 : 1);
            keep(page, op);
        }
    }

    /** «Cr» | «4 800 MRU» → «Cr 4 800 MRU»: the amount is the next text, or just before it. */
    private static List<String> ways(List<String> lines) {
        List<String> out = new ArrayList<>(lines);
        for (int i = 0; i < out.size(); i++) {
            if (!ONLY_WAY.matcher(out.get(i)).find()) continue;
            for (int step : new int[] { 1, -1, 2, -2 }) {
                int k = i + step;
                if (k < 0 || k >= out.size() || !ONLY_MONEY.matcher(out.get(k)).find()) continue;
                out.set(i, out.get(i).trim() + " " + out.get(k).trim());
                out.remove(k);
                if (k < i) i--;
                break;
            }
        }
        return out;
    }

    /** What stands over the list: the balance, and the days it was opened for. */
    private static void head(Page page, List<String> block) {
        for (int i = 0; i < block.size(); i++) {
            if (BOOKED.matcher(block.get(i)).find()) return;
            if (Double.isNaN(page.balance) && SOLDE.matcher(block.get(i)).find()) {
                Matcher m = NEW_OUGUIYA.matcher(block.get(i) + (i + 1 < block.size() ? " " + block.get(i + 1) : ""));
                if (m.find()) page.balance = value(m.group(1), m.group(2));
            }
            days(page, block.get(i));
        }
    }

    private static void days(Page page, String line) {
        if (moment(line) != null) return;
        for (String day : daysIn(line)) {
            if (page.from == null || day.compareTo(page.from) < 0) page.from = day;
            if (page.until == null || day.compareTo(page.until) > 0) page.until = day;
        }
    }

    // ---- سداد and أورانج: every operation ends with its day and time ----

    private static void others(Page page, List<String> lines, Pattern money) {
        int from = 0;
        for (int i = 0; i < lines.size(); i++) {
            String on = moment(lines.get(i));
            if (on == null) {
                if (page.ops.isEmpty() && money == SEDAD) days(page, lines.get(i));
                continue;
            }
            List<String> block = lines.subList(from, i + 1);
            from = i + 1;
            Matcher found = null;
            int at = -1;
            for (int k = 0; k < block.size(); k++) {
                Matcher m = money.matcher(block.get(k));
                while (m.find()) {
                    found = m;
                    at = k;
                    if (money == FRANCS) break;
                }
                if (found != null && at == k) {
                    found = money.matcher(block.get(k));
                    found.find();
                }
            }
            // its amount went off the screen: the screen before had it whole
            if (found == null) continue;
            Op op = new Op();
            op.on = on;
            op.amount = value(found.group(2), found.group(3));
            String sign = found.group(1) != null ? found.group(1) : money == SEDAD ? found.group(4) : null;
            String title = "";
            for (int k = Math.max(0, at - 3); k < block.size(); k++) {
                Matcher s = ONLY_SIGN.matcher(block.get(k));
                if (sign == null && s.find()) sign = s.group(1);
                String words = money.matcher(block.get(k)).replaceAll(" ").trim();
                if (words.replaceAll("أوقية|اوقية", "").matches("(?s).*\\p{L}.*") && moment(words) == null) title = words;
            }
            if (FAILED.matcher(String.join(" ", block)).find()) continue;
            op.way = sign == null ? (money == FRANCS ? 1 : 0) : "+".equals(sign) ? 1 : -1;
            op.fee = FEE.matcher(title).find();
            op.credit = CREDIT.matcher(title).find();
            if (money == FRANCS) {
                Matcher to = TO.matcher(title);
                Matcher by = FROM.matcher(title);
                // the small minus may be lost in a picture: the words say it too
                if (to.find()) {
                    op.way = -1;
                    op.who = to.group(1).trim();
                } else if (by.find()) op.who = by.group(1).trim();
            }
            if (op.fee && op.way == 0) op.way = -1;
            keep(page, op);
        }
    }

    private static void keep(Page page, Op op) {
        if (op.on == null || !(op.amount > 0)) return;
        op.at = ReceiptRead.millis(op.on);
        page.ops.add(op);
    }

    // ---- pieces ----

    /** One text for each line; a text that holds a whole operation (its amount after its time) is put in the order of the others: the time last. */
    private static List<String> lines(List<String> nodes, Pattern money) {
        List<String> out = new ArrayList<>();
        for (String node : nodes) {
            List<String> its = new ArrayList<>();
            for (String l : node.split("\n")) if (!l.trim().isEmpty()) its.add(l.trim());
            int when = -1;
            int times = 0;
            for (int i = 0; i < its.size(); i++) {
                if (moment(its.get(i)) == null) continue;
                when = i;
                times++;
            }
            if (money != null && times == 1 && its.size() > 1 && money.matcher(node).find()) its.add(its.remove(when));
            // بنكيلي: its number is the last of an operation
            int id = -1;
            int ids = 0;
            for (int i = 0; i < its.size(); i++) {
                if (!TRS.matcher(its.get(i)).find()) continue;
                id = i;
                ids++;
            }
            if (money == null && ids == 1 && id < its.size() - 1) {
                // written column by column: its name, then the amount and the time, then the rest
                List<String> right = new ArrayList<>(its.subList(id + 1, its.size()));
                its.subList(id + 1, its.size()).clear();
                its.addAll(Math.min(1, id), right);
            }
            for (String l : its) {
                // the day in one text and the time in the next
                int before = out.size() - 1;
                if (IS_TIME.matcher(l).matches() && before >= 0 && !daysIn(out.get(before)).isEmpty() && moment(out.get(before)) == null) out.set(before, out.get(before) + " " + l.trim());
                else out.add(l);
            }
        }
        return out;
    }

    private static String clean(String s) {
        if (s == null) return "";
        StringBuilder out = new StringBuilder(s.length());
        for (char c : BankNotice.clean(s).toCharArray()) {
            if (c >= '\u0660' && c <= '\u0669') out.append((char) (c - '\u0660' + '0'));
            else if (c == '\u00a0' || c == '\u202f' || c == '\u2009' || c == '\t' || c == '\r') out.append(' ');
            else if (c != '\u0640' && (c < '\u064b' || c > '\u0652')) out.append(c);
        }
        return out.toString().replaceAll(" +", " ");
    }

    private static String digits(String s) {
        return s == null ? "" : s.replaceAll("[^0-9]", "");
    }

    private static double value(String whole, String cents) {
        double v = Double.parseDouble(digits(whole).isEmpty() ? "0" : digits(whole));
        return cents == null ? v : v + Integer.parseInt(cents) / (cents.length() == 1 ? 10d : 100d);
    }

    /** The day with its time in a line, or null. */
    static String moment(String line) {
        Matcher m = DAY_TIME.matcher(line);
        if (m.find()) return moment(day(m.group(3), number(m.group(2)), m.group(1)), m.group(4), m.group(5), m.group(6));
        m = WORD_TIME.matcher(line);
        if (m.find()) return moment(day(m.group(3), month(m.group(2)), m.group(1)), m.group(4), m.group(5), m.group(6));
        m = TIME_DAY.matcher(line);
        if (m.find()) return moment(day(m.group(6), number(m.group(5)), m.group(4)), m.group(1), m.group(2), m.group(3));
        return null;
    }

    private static String moment(String day, String h, String mi, String s) {
        if (day == null || number(h) > 23 || number(mi) > 59) return null;
        return day + String.format(Locale.US, "T%02d:%02d:%02d", number(h), number(mi), s == null ? 0 : Math.min(59, number(s)));
    }

    private static List<String> daysIn(String line) {
        List<String> out = new ArrayList<>();
        Matcher m = DAY_ALONE.matcher(line);
        while (m.find()) add(out, day(m.group(3), number(m.group(2)), m.group(1)));
        m = WORD_ALONE.matcher(line);
        while (m.find()) add(out, day(m.group(3), month(m.group(2)), m.group(1)));
        return out;
    }

    private static void add(List<String> out, String day) {
        if (day != null) out.add(day);
    }

    private static int number(String s) {
        return Integer.parseInt(s);
    }

    private static int month(String word) {
        String w = word.toLowerCase(Locale.ROOT);
        for (int i = 0; i < MONTHS.length; i++) for (String start : MONTHS[i]) if (w.startsWith(start)) return i + 1;
        return 0;
    }

    private static String day(String year, int month, String day) {
        int y = number(year);
        int d = number(day);
        return month < 1 || month > 12 || d < 1 || d > 31 ? null : String.format(Locale.US, "%04d-%02d-%02d", y < 100 ? 2000 + y : y, month, d);
    }
}
