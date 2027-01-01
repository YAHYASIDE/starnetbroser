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
 *
 * All the shapes Bankily's money comes in are read (his Dec 31 2026 pictures): the French and the Arabic «transfer done» window (its letters are not read,
 * only its figures: the unit may stand before the amount or alone in a row, the date is year first and its time may be a row lower), a transfer to a bank
 * account, the bank's SMS (the number cut over two rows), and the two lists «Notifications» and «Comptes», where every operation is one receipt.
 *
 * Sedad (his pictures of the same day): «TR» and 11 digits, the amount written 4.320,00. Its number has no date inside, but it grows with the time -
 * ReceiptDesk compares it with the ones already checked. Its «ENVOI» notification has no number at all.
 * The same reading in the app: lib/bankilyPage.ts.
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
        final int x, y, w, h;

        Box(String text, int x, int y, int h) {
            this(text, x, y, 0, h);
        }

        Box(String text, int x, int y, int w, int h) {
            this.text = text;
            this.x = x;
            this.y = y;
            this.w = w;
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
        String from;
        /** A page's owner got this money (a notification that names only the sender). */
        boolean in;
        /** It pays for phone credit: no transfer. */
        boolean credit;
        /** Masrvi (MasrviRead): the receiver's name, when no number is printed, and every letter around it. */
        String name;
        String letters;
        /** What left = what arrived + the fees; `odd` = it does not add up. */
        boolean adds, odd;
        /** How the amount is known when it, or the whole, was not read; `sure` = the other figures prove it. */
        String figured;
        boolean sure;
        /** The operations of a list page («Notifications», «Comptes»), top first. */
        final List<Receipt> ops = new ArrayList<>();
    }

    static final class Verdict {
        /** Printed so many days before today (1 = yesterday), when that is all there is to say against it; else 0. */
        int old;
        String level = PLAIN;
        final List<String> why = new ArrayList<>();
    }

    /** One line of a photo with its corners: top left, top right, bottom left - in the direction its letters are read. */
    static final class Quad {
        final String text;
        final double x0, y0, x1, y1, x3, y3;

        Quad(String text, double x0, double y0, double x1, double y1, double x3, double y3) {
            this.text = text;
            this.x0 = x0;
            this.y0 = y0;
            this.x1 = x1;
            this.y1 = y1;
            this.x3 = x3;
            this.y3 = y3;
        }

        double angle() {
            return Math.atan2(y1 - y0, x1 - x0);
        }

        /** Quarter turns: 0 upright, 1 = the page lies on its right side. */
        int turn() {
            return (int) (Math.round(angle() / (Math.PI / 2)) & 3);
        }
    }

    /** How the receipt lies in the picture: a photo of another phone comes on its side. The line with the transaction number decides, else the most letters. */
    static int turnOf(List<Quad> lines) {
        double[] weight = new double[4];
        for (Quad q : lines) weight[q.turn()] += Math.hypot(q.x1 - q.x0, q.y1 - q.y0) * (q.text.matches(".*\\d{12,}.*") ? 100 : 1);
        int best = 0;
        for (int t = 1; t < 4; t++) if (weight[t] > weight[best]) best = t;
        return best;
    }

    /** The lines as if the page stood straight. */
    static List<Box> straight(List<Quad> lines) {
        int turn = turnOf(lines);
        double dx = 0, dy = 0;
        for (Quad q : lines) {
            if (q.turn() != turn) continue;
            dx += q.x1 - q.x0;
            dy += q.y1 - q.y0;
        }
        double a = dx == 0 && dy == 0 ? 0 : Math.atan2(dy, dx);
        double cos = Math.cos(a), sin = Math.sin(a);
        List<Box> out = new ArrayList<>();
        for (Quad q : lines) {
            // on a page lying on its side, what stands upright is the app around the picture
            if (turn != 0 && q.turn() != turn) continue;
            double h = Math.max(1, Math.hypot(q.x3 - q.x0, q.y3 - q.y0));
            double midX = (q.x0 + q.x1) / 2 + (q.x3 - q.x0) / 2, midY = (q.y0 + q.y1) / 2 + (q.y3 - q.y0) / 2;
            double w = Math.hypot(q.x1 - q.x0, q.y1 - q.y0);
            out.add(new Box(q.text, (int) Math.round(midX * cos + midY * sin - w / 2), (int) Math.round(midY * cos - midX * sin - h / 2), (int) Math.round(w), (int) Math.round(h)));
        }
        return out;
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
    private static final Pattern SENDER = re("(?<![a-z])(?:exp[ée]diteur|[ée]metteur)");
    /** The bank's SMS: «ID :» and nothing else. */
    private static final Pattern ID = re("(?<![a-z0-9])[il1|]d\\s*:");
    /** The rows of «Comptes». */
    private static final Pattern CAME = re("(?<![a-z])cr\\s+\\d");
    private static final Pattern BOOKED = re("(?<![a-z])bkl\\s*[-–—]|(?<![a-z])[dc]r\\s+\\d");
    private static final Pattern CREDIT = re("recharge");
    private static final Pattern DATE_WORD = re("(?<![a-z])date(?![a-z])");
    private static final Pattern AMOUNT_WORD = re("montant|amount");
    private static final Pattern TOTAL_WORD = re("(?<![a-z])total(?![a-z])");
    private static final Pattern NOT_AMOUNT = re("solde|balance|frais|taxe");
    private static final String UNIT = "(F\\s?CFA|CFA|XOF|MR[UÙÚÜO]|UM)";
    private static final Pattern UNIT_FIRST = re("(?<![a-z])" + UNIT + "\\s*:?\\s*(\\d{1,3}(?:[ .,\\u00a0\\u202f]\\d{3})+|\\d+)(?:[.,](\\d{1,2}))?(?!\\d)(?![:/\\-]\\d)");
    private static final Pattern UNIT_ALONE = re("(?<![a-z])" + UNIT + "(?![a-z])");
    /** A figure standing by itself: no part of a word, a date or an hour. */
    private static final Pattern PLAIN_FIGURE = re("(?<![\\da-z])(?<!\\d[.,:/\\-])(\\d{1,3}(?:[ .,\\u00a0\\u202f]\\d{3})+|\\d{1,7})(?:[.,](\\d{1,2}))?(?![\\da-z])(?![.:/\\-]\\d)");
    /** Who the money goes to: a phone of the country, or a bank account. */
    private static final Pattern PARTY = Pattern.compile("(?<!\\d)(?<!\\d[.,:/\\-])(?:\\d{20,30}|(?:\\+?222)?[2-4]\\d{7})(?!\\d)");
    private static final Pattern RUN = Pattern.compile("(?<!\\d)\\d{12,30}(?!\\d)");
    static final int SEDAD_DIGITS = 11;
    private static final Pattern SEDAD_REF = re("(?<![a-z0-9])TR\\s?([\\dOoIl|]{9,14})(?![a-z0-9])");
    private static final Pattern SEDAD_SHAPE = Pattern.compile("TR\\d{" + SEDAD_DIGITS + "}");
    /** 4.320,00 and 200.0, the unit's Arabic word not read. */
    private static final Pattern SEDAD_AMOUNT = Pattern.compile("(?<![\\d.,:/])(\\d{1,3}(?:[.,]\\d{3})+|\\d{1,7})[.,](\\d{2}|0)(?![\\d.,:/])");
    private static final Pattern SPEED = re("[km]?b?/s");
    /** (a set never starts with «:» here: Android's engine may take it for a named class and refuse the whole - androidRegex.test.ts) */
    private static final Pattern TIME = Pattern.compile("(?<![\\d:])(\\d{1,2}):(\\d{2})(?:[.:](\\d{2}))?(?![\\d:])");
    private static final Pattern AMOUNT = re("(?<![\\d.,])(?<!\\d[:/\\-])(\\d{1,3}(?:[ .,\\u00a0\\u202f]\\d{3})+|\\d+)(?:[.,](\\d{1,2}))?\\s*(F\\s?CFA|CFA|XOF|MR[UÙÚÜO]|UM)(?![a-z])");
    private static final Pattern DAY = re("(?<![\\d:])(\\d{1,2})[/.\\- ](\\d{1,2})[/.\\- ](20\\d{2}|\\d{2})(?!\\d)(?:[^\\d]{1,6}(\\d{1,2})[h:](\\d{2})(?:[.:](\\d{2}))?)?");
    private static final Pattern DAY_ISO = re("(?<!\\d)(20\\d{2})[/.\\-](\\d{1,2})[/.\\-](\\d{1,2})(?!\\d)(?:[^\\d]{1,6}(\\d{1,2})[h:](\\d{2})(?:[.:](\\d{2}))?)?");
    private static final Pattern DIGITS = Pattern.compile("^[\\s:.\\-]*([\\dOoIl|][\\dOoIl|\\s]*)");
    private static final Pattern ONLY_DIGITS = Pattern.compile("^[\\dOoIl|\\s]+$");
    private static final Pattern LONG = Pattern.compile("(?<!\\d)\\d[\\d ]{10,30}\\d(?!\\d)");
    private static final Pattern TOKEN = re("[a-z0-9][a-z0-9.\\-_/]{4,}[a-z0-9]");

    private static final String[][] BANKS = {
        // first: its notification of a transfer to Bankily names both
        { "(?<![a-z])sedad(?![a-z])", "sedad" }, { "bankily", "bankily" }, { "masr[iv]{1,2}", "masrvi" }, { "amanty", "amanty" }, { "orange\\s*money|max\\s*it(?![a-z])", "orange" },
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
        List<Receipt> ops = operations(rows, now);
        if (ops.size() == 1) return ops.get(0);
        if (ops.size() > 1) {
            Receipt out = new Receipt();
            out.bank = "bankily";
            out.many = true;
            out.ref = ops.get(0).ref;
            out.ops.addAll(ops);
            return out;
        }
        return one(rows, now);
    }

    private static Receipt one(List<String> rows, long now) {
        Receipt out = new Receipt();
        StringBuilder all = new StringBuilder();
        for (String r : rows) all.append(r).append('\n');
        for (String[] b : BANKS) {
            if (re(b[0]).matcher(all).find()) {
                out.bank = b[1];
                break;
            }
        }
        out.to = labelled(rows, RECEIVER);
        out.from = labelled(rows, SENDER);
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
        for (int i = 0; refs.isEmpty() && ("sedad".equals(out.bank) || "other".equals(out.bank)) && i < rows.size(); i++) {
            Matcher m = SEDAD_REF.matcher(rows.get(i));
            if (!m.find()) continue;
            refs.add("TR" + digits(m.group(1)));
            out.bank = "sedad";
        }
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
        boolean masrvi = refs.isEmpty() && "masrvi".equals(out.bank);
        if (refs.isEmpty() && (masrvi || "other".equals(out.bank)) && MasrviRead.page(rows, out)) {
            out.on = date(rows, now, null);
            return out;
        }
        if (masrvi) {
            int top = MasrviRead.window(rows, out);
            // WhatsApp's own date stands over the window
            out.on = date(rows.subList(top, rows.size()), now, null);
            if (out.on == null) out.on = date(rows, now, null);
            if (out.ref != null) return out;
        }
        if (refs.isEmpty()) {
            // no label was read (an Arabic page): the only long number, or the one that is a Bankily number by itself
            Set<String> longs = new LinkedHashSet<>();
            for (int i = 0; i < rows.size(); i++) {
                for (String n : longs(rows, i)) if (!n.equals(out.to)) longs.add(n);
            }
            for (String n : longs) if (dated(n, now)) refs.add(n);
            if (!refs.isEmpty() && "other".equals(out.bank)) out.bank = "bankily";
            if (refs.isEmpty() && longs.size() == 1) refs.addAll(longs);
        }
        out.many = refs.size() > 1;
        out.ref = refs.isEmpty() ? null : refs.iterator().next();
        // the figures of an Arabic page have no words beside them: what they are is known from their shape and their place
        boolean bankily = "bankily".equals(out.bank) && dated(out.ref, now);
        boolean sedad = "sedad".equals(out.bank);
        if ((bankily || sedad) && out.to == null) out.to = party(rows, out);
        amount(rows, out, bankily || sedad);
        out.on = date(rows, now, stamp(out.ref));
        return out;
    }

    private static boolean dated(String ref, long now) {
        String stamp = stamp(ref);
        return stamp != null && Math.abs(daysFrom(stamp, now)) < 800;
    }

    /** The long numbers of a row. One in two groups is one number, and so is one cut at the end of its row (the SMS: 15 digits, then 4). */
    private static List<String> longs(List<String> rows, int i) {
        List<String> out = new ArrayList<>();
        String r = rows.get(i);
        Matcher m = RUN.matcher(r);
        while (m.find()) {
            String n = m.group();
            String more = row(rows, i + 1);
            boolean cut = n.length() < BANKILY_DIGITS && ONLY_DIGITS.matcher(more).matches() && n.length() + digits(more).length() == BANKILY_DIGITS && stamp(n + digits(more)) != null;
            out.add(cut ? n + digits(more) : n);
        }
        if (out.isEmpty() || (out.size() == 1 && out.get(0).length() < BANKILY_DIGITS)) {
            m = LONG.matcher(r);
            while (m.find()) {
                String n = digits(m.group());
                if (n.length() < 12 || n.length() > 30 || PARTY.matcher(m.group()).find()) continue;
                if (out.isEmpty()) out.add(n);
                else if (stamp(n) != null) out.set(0, n);
            }
        }
        if (out.isEmpty()) {
            m = ID.matcher(r);
            if (m.find()) {
                String n = after(rows, i, m.end());
                if (stamp(n) != null) out.add(n);
            }
        }
        return out;
    }

    // ---- the lists ----

    /** «Notifications» and «Comptes»: each operation ends with its number. Empty = the page is no list. */
    private static List<Receipt> operations(List<String> rows, long now) {
        boolean booked = false, trs = false, told = false;
        for (String r : rows) {
            booked |= BOOKED.matcher(r).find();
            trs |= TRS.matcher(r).find();
            told |= RECEIVER.matcher(r).find() || SENDER.matcher(r).find();
        }
        List<Receipt> out = new ArrayList<>();
        // the French window has the same words, but one number with its label
        if (!booked && (trs || !told)) return out;
        int from = 0;
        for (int i = 0; i < rows.size(); i++) {
            String ref = null;
            Matcher m = TRS.matcher(rows.get(i));
            if (m.find()) ref = after(rows, i, m.end());
            if (ref == null || ref.length() < 10) {
                ref = null;
                for (String n : longs(rows, i)) if (dated(n, now)) ref = n;
            }
            if (ref == null) continue;
            Receipt op = operation(rows.subList(from, i), ref, booked, now);
            from = i + 1;
            if (op == null) continue;
            int same = -1;
            for (int k = 0; k < out.size(); k++) if (out.get(k).ref.equals(ref)) same = k;
            if (same < 0) out.add(op);
            // its fees and its taxes carry the same number: the transfer is the one with the amount
            else if (out.get(same).amount == 0 && op.amount > 0) out.set(same, op);
        }
        // one number beside «Bénéficiaire» may be another bank's paper
        return out.size() == 1 && !booked && out.get(0).amount == 0 ? new ArrayList<>() : out;
    }

    private static Receipt operation(List<String> above, String ref, boolean booked, long now) {
        int first = -1;
        for (int i = 0; i < above.size(); i++) if ((booked ? BOOKED : AMOUNT_WORD).matcher(above.get(i)).find()) first = i;
        if (first < 0) return null;
        // a notification's day stands over its amount
        List<String> rows = above.subList(booked || first == 0 ? first : first - 1, above.size());
        Receipt out = new Receipt();
        out.bank = "bankily";
        out.ref = ref;
        if (booked) {
            List<String> who = new ArrayList<>();
            for (String r : rows.subList(1, rows.size())) who.addAll(parties(r));
            out.credit = CREDIT.matcher(rows.get(0)).find();
            if (who.size() > 1) {
                out.from = who.get(0);
                out.to = who.get(1);
            } else if (who.size() == 1) out.from = who.get(0);
            // the account page says itself which way it went
            out.in = CAME.matcher(rows.get(0)).find();
        } else {
            out.to = labelled(rows, RECEIVER);
            out.from = labelled(rows, SENDER);
            out.in = out.to == null && out.from != null;
        }
        amount(rows, out, false);
        out.on = date(rows, now, stamp(ref));
        return out;
    }

    private static List<String> parties(String row) {
        List<String> out = new ArrayList<>();
        Matcher m = PARTY.matcher(row);
        while (m.find()) out.add(digits(m.group()));
        return out;
    }

    /** The receiver without a word beside it: a bank account, the phone next to the amount, or the only phone on the page. */
    private static String party(List<String> rows, Receipt r) {
        Set<String> all = new LinkedHashSet<>();
        String near = null;
        for (int i = 0; i < rows.size(); i++) {
            for (String n : parties(rows.get(i))) {
                if (n.equals(r.ref) || n.equals(r.from)) continue;
                if (n.length() >= 20) return n;
                all.add(n);
                if (near == null && (UNIT_ALONE.matcher(rows.get(i)).find() || UNIT_ALONE.matcher(row(rows, i + 1)).find() || UNIT_ALONE.matcher(row(rows, i - 1)).find())) near = n;
            }
        }
        return near != null ? near : all.size() == 1 ? all.iterator().next() : null;
    }

    private static String token(String s) {
        Matcher m = TOKEN.matcher(s);
        while (m.find()) if (m.group().matches(".*\\d.*") && !DAY.matcher(m.group()).matches()) return m.group().toUpperCase(Locale.ROOT);
        return null;
    }

    /** The number of the one a label names: on its row, or on the row under it (a long name goes on there). */
    private static String labelled(List<String> rows, Pattern label) {
        for (int i = 0; i < rows.size(); i++) {
            Matcher m = label.matcher(rows.get(i));
            if (!m.find()) continue;
            for (String s : new String[] { rows.get(i).substring(m.end()), row(rows, i + 1) }) {
                Matcher n = Pattern.compile("\\+?(\\d[\\d ]{6,}\\d)").matcher(s);
                if (n.find() && digits(n.group(1)).length() >= 8) return digits(n.group(1));
            }
        }
        return null;
    }

    private static double value(String whole, String cents) {
        return Double.parseDouble(whole.replaceAll("\\D", "") + (cents == null ? "" : "." + cents));
    }

    /** A phone or an account written before the unit is no amount. */
    private static boolean tooLong(String whole) {
        return whole.matches("\\d{8,}");
    }

    private static final class Best {
        int score = -1;
        final Receipt out;

        Best(Receipt out) {
            this.out = out;
        }

        void take(double v, String unit, int score) {
            if (v <= 0 || score <= this.score) return;
            this.score = score;
            out.amount = v;
            out.unit = unit.toUpperCase(Locale.ROOT).matches("F\\s?CFA|CFA|XOF") ? "CFA" : "MRU";
        }
    }

    /** `shapes`: a Bankily page whose words are not read - the unit may stand before the amount, or in another row. */
    private static void amount(List<String> rows, Receipt out, boolean shapes) {
        Best best = new Best(out);
        for (int i = 0; i < rows.size(); i++) {
            String near = rows.get(i) + "\n" + (AMOUNT.matcher(row(rows, i - 1)).find() ? "" : row(rows, i - 1));
            boolean said = AMOUNT_WORD.matcher(near).find();
            if (!said && NOT_AMOUNT.matcher(near).find()) continue;
            boolean beside = shapes && out.to != null && (parties(rows.get(i)).contains(out.to) || parties(row(rows, i - 1)).contains(out.to));
            int score = said ? 100 : TOTAL_WORD.matcher(near).find() ? 40 : beside ? 30 : 10;
            String rest = rows.get(i);
            Matcher m = AMOUNT.matcher(rows.get(i));
            while (m.find()) {
                if (tooLong(m.group(1))) continue;
                best.take(value(m.group(1), m.group(2)), m.group(3), score);
                rest = rest.replace(m.group(), " ");
            }
            m = UNIT_FIRST.matcher(rest);
            while (m.find()) {
                if (tooLong(m.group(2))) continue;
                best.take(value(m.group(2), m.group(3)), m.group(1), score);
                rest = rest.replace(m.group(), " ");
            }
            m = UNIT_ALONE.matcher(rest);
            if (!shapes || !m.find()) continue;
            Matcher figure = null;
            for (String s : new String[] { rest, row(rows, i - 1), row(rows, i + 1) }) if (figure == null) figure = figure(s);
            if (figure != null) best.take(value(figure.group(1), figure.group(2)), m.group(1), score - 1);
        }
        if (shapes && best.score < 0 && "sedad".equals(out.bank)) {
            for (String r : rows) {
                Matcher m = SPEED.matcher(r).find() ? null : SEDAD_AMOUNT.matcher(r);
                while (m != null && m.find()) best.take(value(m.group(1), m.group(2)), "MRU", m.group(2).length() == 2 ? 20 : 15);
            }
            return;
        }
        if (!shapes || best.score >= 0 || out.to == null) return;
        // the unit was not read at all: the only figure beside the receiver
        for (int i = 0; i < rows.size(); i++) {
            if (!parties(rows.get(i)).contains(out.to)) continue;
            Matcher figure = figure(rows.get(i));
            if (figure == null) figure = figure(row(rows, i + 1));
            if (figure != null) best.take(value(figure.group(1), figure.group(2)), "MRU", 1);
        }
    }

    /** The only figure of a row that can be an amount; two = nothing is guessed. */
    private static Matcher figure(String row) {
        String s = PARTY.matcher(row).replaceAll(" | ");
        s = RUN.matcher(s).replaceAll(" | ");
        s = DAY.matcher(DAY_ISO.matcher(TIME.matcher(s).replaceAll(" | ")).replaceAll(" | ")).replaceAll(" | ");
        if (AMOUNT.matcher(s).find()) return null;
        Matcher m = PLAIN_FIGURE.matcher(s);
        if (!m.find()) return null;
        int at = m.start();
        if (m.find()) return null;
        return m.find(at) ? m : null;
    }

    // ---- the date ----

    /** The row that says «date» first; else the first one with a time (a chat's own dates have none). `stamp`: the moment inside the number. */
    private static String date(List<String> rows, long now, String stamp) {
        String timed = null;
        String any = null;
        for (int i = 0; i < rows.size(); i++) {
            String got = dateIn(rows, i, now, stamp);
            boolean said = DATE_WORD.matcher(rows.get(i)).find();
            if (said && got == null) got = dateIn(rows, i + 1, now, stamp);
            if (got == null) continue;
            if (said) return got;
            if (timed == null && got.length() > 10) timed = got;
            if (any == null) any = got;
        }
        return timed != null ? timed : any;
    }

    private static String dateIn(List<String> rows, int i, long now, String stamp) {
        String row = row(rows, i);
        String got = dayIn(row, now, stamp);
        if (got == null || got.length() > 10) return got;
        // the time stands before the day (an Arabic row), or a row lower
        Matcher t = TIME.matcher(row);
        boolean found = t.find();
        if (!found) {
            t = TIME.matcher(row(rows, i + 1));
            // with its seconds only: the hour of a chat has none
            found = t.find() && t.group(3) != null;
        }
        if (!found) return got;
        String timed = day(number(got.substring(0, 4)), number(got.substring(5, 7)), number(got.substring(8, 10)), t.group(1), t.group(2), t.group(3));
        return timed == null ? got : timed;
    }

    private static String dayIn(String row, long now, String stamp) {
        Matcher m = DAY_ISO.matcher(row);
        while (m.find()) {
            String got = day(number(m.group(1)), number(m.group(2)), number(m.group(3)), m.group(4), m.group(5), m.group(6));
            if (got != null) return got;
        }
        m = DAY.matcher(row);
        while (m.find()) {
            int a = number(m.group(1)), b = number(m.group(2)), c = number(m.group(3));
            boolean whole = c >= 100;
            String dayFirst = day(whole ? c : 2000 + c, b, a, m.group(4), m.group(5), m.group(6));
            // «26-12-23»: the Arabic window writes the year first, the lists write it last - the one the number says, else the one nearest to now
            String yearFirst = whole ? null : day(2000 + a, b, c, m.group(4), m.group(5), m.group(6));
            if (dayFirst == null && yearFirst == null) continue;
            if (dayFirst == null || yearFirst == null) return dayFirst == null ? yearFirst : dayFirst;
            if (stamp != null && dayFirst.startsWith(stamp.substring(0, 10))) return dayFirst;
            if (stamp != null && yearFirst.startsWith(stamp.substring(0, 10))) return yearFirst;
            return Math.abs(daysFrom(yearFirst, now)) < Math.abs(daysFrom(dayFirst, now)) ? yearFirst : dayFirst;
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

    /** An operation's number as the app keeps it (lib/paymentRefs.ts normalizeRef). */
    static String key(String ref) {
        return ref == null ? "" : ref.replaceAll("[\\s\\-_.#/\\\\]+", "").toUpperCase(Locale.ROOT);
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
            if ("sedad".equals(r.bank)) v.why.add("إشعار سداد لا يحمل رقم عملية، فلا أعرف هل استُعمل من قبل. اطلب صورة الإيصال التي فيها رقم يبدأ بـ " + ltr("TR"));
            if (r.to != null && !mine.isEmpty() && !isMine(r.to, mine)) v.why.add("المستلم " + ltr(r.to) + " ليس من أرقامك");
            return v;
        }
        if ("bankily".equals(r.bank)) bankily(r, v);
        else if ("sedad".equals(r.bank)) {
            int n = r.ref.replaceAll("\\D", "").length();
            if (r.ref.startsWith("TR") && n == SEDAD_DIGITS) v.why.add("رقم سداد لا يحمل التاريخ، فلا يكشف التزوير وحده. فحصت هل جاء من قبل");
            else worse(v, WARN, "رقم سداد يكون " + ltr("TR") + " وبعده " + SEDAD_DIGITS + " رقمًا، وهذا " + n + ". كبّر الصورة وأعد الفحص");
        } else if (MasrviRead.marked(r.ref)) {
            if (r.odd) worse(v, WARN, "المبلغ والرسوم لا تساوي المجموع المكتوب. كبّر الصورة وأعد الفحص");
            else if (r.figured != null && r.sure) v.why.add(r.figured);
            else if (r.figured != null) worse(v, WARN, r.figured);
            else v.why.add("المبلغ والرسوم تساوي المجموع");
            v.why.add("هذا الشكل من مصرفي بلا رقم عملية" + (r.on == null ? "، ولا أقرأ تاريخه. انظر التاريخ في الصورة بنفسك" : "") + ". فحصت هل جاء نفس المبلغ من قبل");
        } else {
            String bank = bankLabel(r.bank);
            v.why.add("التزوير لا أعرفه إلا في بنكيلي." + (bank.isEmpty() ? "" : " هذا " + bank + ".") + " فحصت هل جاء من قبل فقط");
        }
        if (r.on != null) {
            double days = daysFrom(r.on, now);
            if (days > 1.1) worse(v, "bankily".equals(r.bank) ? FAKE : WARN, "تاريخه في المستقبل: " + shortDay(r.on));
        }
        if (r.credit) worse(v, WARN, "ليست تحويلًا: شحن رصيد هاتف");
        else if (r.from != null && isMine(r.from, mine) && !isMine(r.to, mine)) worse(v, WARN, "هذا المال خرج من رقمك" + (r.to == null ? "" : " إلى " + ltr(r.to)));
        else if (r.to != null && !mine.isEmpty() && !isMine(r.to, mine)) worse(v, WARN, r.to.length() >= 20 ? "المال لحساب بنكي ليس من حساباتك المسجلة " + ltr(r.to) : "المستلم " + ltr(r.to) + " ليس من أرقامك");
        else if (r.in) v.why.add("استلمها صاحب هذه الصفحة. تأكد أنها صفحتك أنت");
        int old = r.on == null ? 0 : daysAgo(r.on, now);
        if (old > 0) {
            if (!WARN.equals(v.level) && !FAKE.equals(v.level)) v.old = old;
            worse(v, WARN, "تاريخه " + shortDay(r.on) + "، " + (old == 1 ? "أي أمس" : "أي قبل " + days(old)) + ". تأكد أنه لم يُحسب من قبل");
        }
        return v;
    }

    static String days(int n) {
        return n == 2 ? "يومين" : ltr(String.valueOf(n)) + (n <= 10 ? " أيام" : " يومًا");
    }

    /** His Dec 31 2026 «إيصال يوم 30 واليوم 31 يعطي تنبيهًا». One made just before midnight is still of today. */
    static int daysAgo(String on, long now) {
        if (on.length() > 10 && now - millis(on) < 2 * 60 * MINUTE) return 0;
        java.util.Calendar noon = java.util.Calendar.getInstance();
        noon.setTimeInMillis(now);
        noon.set(java.util.Calendar.HOUR_OF_DAY, 12);
        noon.set(java.util.Calendar.MINUTE, 0);
        noon.set(java.util.Calendar.SECOND, 0);
        return Math.max(0, (int) Math.round((noon.getTimeInMillis() - millis(on.substring(0, 10) + "T12:00:00")) / 86_400_000d));
    }

    /** A phone with its country code ends with his number; a bank's 23 digits hold his account number between the branch and the key. */
    static boolean isMine(String n, List<String> mine) {
        if (n == null) return false;
        for (String his : mine) {
            if (his.length() < 8) continue;
            if (n.endsWith(his) || his.endsWith(n)) return true;
            if (n.length() == 23 && his.length() <= 11 && n.substring(10, 21).contains(his)) return true;
            if (his.length() == 23 && n.length() <= 11 && n.length() >= 8 && his.substring(10, 21).contains(n)) return true;
        }
        return false;
    }

    /** Sedad's numbers grow with the time: a smaller one cannot be hours later than a bigger one. Null = no quarrel, or nothing to compare. */
    static String outOfOrder(String ref, String on, String otherRef, String otherOn) {
        if (ref == null || otherRef == null || on == null || otherOn == null || on.length() <= 10 || otherOn.length() <= 10 || ref.equals(otherRef)) return null;
        // (asked for thousands of receipts in a row)
        if (!ref.startsWith("TR") || !otherRef.startsWith("TR") || !SEDAD_SHAPE.matcher(ref).matches() || !SEDAD_SHAPE.matcher(otherRef).matches()) return null;
        long apart = millis(on) - millis(otherOn);
        boolean bigger = ref.compareTo(otherRef) > 0;
        // a sender in a country beside prints his own hour
        if (Math.abs(apart) <= ZONE_MS || bigger == apart > 0) return null;
        return "أرقام سداد تكبر مع الوقت. رقم هذا " + (bigger ? "أكبر" : "أصغر") + " من إيصال يوم " + shortDay(otherOn) + " مع أن تاريخه " + (apart > 0 ? "بعده" : "قبله") + ". أحدهما غير صحيح";
    }

    static void worse(Verdict v, String level, String why) {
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
