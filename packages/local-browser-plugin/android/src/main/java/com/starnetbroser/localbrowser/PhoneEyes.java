package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 📱 The screen of ANY app as «كلاص» gets it (his Dec 30 2026 «الهاتف كله أولًا»): its words in order, and every button and box with a number, so
 * the model can say «press 12». And his rules, kept here and not in the model's words:
 * - out of its sight, always: a card's number and its code, a bank's PIN, the login codes (the devices' passwords are allowed: his choice);
 * - it asks him before deleting, sending or calling, and buying ({@link #asks});
 * - money inside a bank's app: he presses it himself ({@link #never}).
 * Pure: the accessibility service builds the {@link Node}s (PhoneHands), so the rules are tested without a phone.
 */
final class PhoneEyes {
    static final String DELETE = "delete";
    static final String SEND = "send";
    static final String BUY = "buy";
    static final String UNKNOWN = "unknown";

    /** One thing on the screen. */
    static final class Node {
        String text = "";
        String desc = "";
        String hint = "";
        /** The app's own name for it («com.whatsapp:id/send» → «send»): an icon has often no other. */
        String id = "";
        boolean press;
        boolean edit;
        boolean check;
        boolean on;
        boolean scroll;
        /** Android itself says it is a password box. */
        boolean secret;
        boolean off;
        /** Its place on the screen, in pixels. */
        int left;
        int top;
        int right;
        int bottom;
        final List<Node> kids = new ArrayList<>();
        /** The live node of the phone. */
        Object real;
        /** What it was called when it was read: a list that moved puts another row in its place. */
        String name = "";
    }

    /** The screen at one moment. */
    static final class Seen {
        final List<String> lines = new ArrayList<>();
        /** Number n is at n - 1. */
        final List<Node> nodes = new ArrayList<>();
        String app = "";
        /** Something was kept out of its sight. */
        boolean hid;

        Node get(int n) {
            return n >= 1 && n <= nodes.size() ? nodes.get(n - 1) : null;
        }
    }

    private static final int LONG_NAME = 220;
    private static final int MANY_WORDS = 14;

    private PhoneEyes() {}

    // ---------------------------------------------------------------- the lines

    static Seen look(List<Node> windows, String app) {
        Seen seen = new Seen();
        seen.app = app == null ? "" : app;
        List<String> raw = new ArrayList<>();
        for (Node w : windows) walk(w, seen, raw, "");
        hide(raw, seen);
        return seen;
    }

    private static void walk(Node n, Seen seen, List<String> out, String indent) {
        if (n.edit) {
            out.add(indent + number(n, seen) + box(n, seen));
            return;
        }
        if (n.press || n.check) {
            List<String> words = new ArrayList<>();
            gather(n, words, true);
            boolean whole = words.size() > MANY_WORDS;
            String name = name(n, words);
            n.name = name;
            out.add(indent + number(n, seen) + (n.check ? (n.on ? "☑" : "☐") : "زر") + " «" + (name.isEmpty() ? "بلا اسم" : name) + "»" + (n.on && !n.check ? " ✓" : "") + (n.off ? " (غير متاح الآن)" : ""));
            // the whole page is one button (a wrapper): what is in it is listed as usual
            for (Node k : n.kids) inside(k, seen, out, indent + "  ", whole);
            return;
        }
        if (n.scroll) out.add(indent + number(n, seen) + "قائمة تتحرك");
        String words = own(n);
        if (!words.isEmpty()) out.add(indent + words);
        for (Node k : n.kids) walk(k, seen, out, indent);
    }

    /** Under a button: only the other buttons and boxes - its words are its name already. */
    private static void inside(Node n, Seen seen, List<String> out, String indent, boolean all) {
        if (all || n.press || n.check || n.edit) {
            walk(n, seen, out, indent);
            return;
        }
        for (Node k : n.kids) inside(k, seen, out, indent, false);
    }

    private static String number(Node n, Seen seen) {
        seen.nodes.add(n);
        if (n.name.isEmpty()) n.name = nameOf(n);
        return "[" + seen.nodes.size() + "] ";
    }

    private static String box(Node n, Seen seen) {
        String name = boxName(n);
        n.name = name;
        if (locked(n, seen.app)) {
            seen.hid = true;
            return "خانة سرية «" + name + "» - يملؤها هو";
        }
        String value = n.secret ? (n.text.isEmpty() ? "" : "•••") : clean(n.text);
        return (n.secret ? "خانة كلمة سر «" : "خانة «") + name + "» = «" + cut(value, 400) + "»" + (n.off ? " (غير متاح الآن)" : "");
    }

    private static String boxName(Node n) {
        String name = first(clean(n.desc), clean(n.hint));
        return cut(name.isEmpty() ? n.id.replace('_', ' ') : name, 80);
    }

    private static String own(Node n) {
        String t = clean(n.text);
        return t.isEmpty() ? clean(n.desc) : t;
    }

    private static void gather(Node n, List<String> words, boolean top) {
        if (!top && (n.press || n.edit || n.check)) return;
        String w = own(n);
        if (!w.isEmpty() && (words.isEmpty() || !words.get(words.size() - 1).equals(w))) words.add(w);
        for (Node k : n.kids) gather(k, words, false);
    }

    private static String name(Node n, List<String> words) {
        StringBuilder b = new StringBuilder();
        for (String w : words) {
            if (b.length() > 0) b.append(" · ");
            b.append(w);
            if (b.length() > LONG_NAME) break;
        }
        // (an icon: what the app itself calls it says more than nothing)
        String icon = b.length() == 0 && !n.id.isEmpty() ? "أيقونة " + n.id.replace('_', ' ') : b.toString();
        return cut(icon, LONG_NAME);
    }

    static String nameOf(Node n) {
        if (n.edit) return boxName(n);
        List<String> words = new ArrayList<>();
        gather(n, words, true);
        return name(n, words);
    }

    private static String first(String a, String b) {
        return a.isEmpty() ? b : a;
    }

    static String clean(String s) {
        return s == null ? "" : s.replaceAll("[\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\u061C\\uFEFF]", "").replaceAll("\\s+", " ").trim();
    }

    private static String cut(String s, int most) {
        return s.length() > most ? s.substring(0, most) + "…" : s;
    }

    // ---------------------------------------------------------------- 🔒 what stays out of its sight

    private static final int CI = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final Pattern KEYS = Pattern.compile("sk-ant-[\\w-]+|\\b\\d{8,10}:[\\w-]{30,}|\\beyJ[\\w-]{15,}\\.[\\w-]{8,}\\.[\\w-]{8,}");
    private static final Pattern LONG_DIGITS = Pattern.compile("(?<!\\d)\\d(?:[ -]?\\d){12,18}(?!\\d)");
    /** A login code, whatever stands beside it. */
    private static final Pattern CODE_SURE = Pattern.compile("تحقق|لمره واحده|موقت|لا تشارك|رمز (?:ال)?دخول|رمز (?:ال)?امان|الرقم السري|رقم سري|verif|v[ée]rif|one.?time|\\botp\\b|\\bpin\\b|security code|login code|sign.?in code|do(?:n't| not) share|ne partagez|\\bcv[vc]2?\\b", CI);
    private static final Pattern CODE_MAYBE = Pattern.compile("(?<![\\u0621-\\u064A])(?:ال|و|ب)?(?:رمز|كود)(?:ك|كم|ه)?(?![\\u0621-\\u064A])|\\bcode\\b", CI);
    /** «كود الواي فاي»، «كود الإيميل»: his own words for the devices' passwords - allowed. */
    private static final Pattern CODE_OURS = Pattern.compile("واي ?فاي|wi-?fi|ايميل|e-?mail|بريد|كلمه|password|passe|جهاز|starlink|ستارلينك", CI);
    private static final Pattern CODE_DIGITS = Pattern.compile("(?<![\\d.,/:])(?:\\d{3}[ -]\\d{3,4}|\\d{3,8})(?![\\d/:]|[.,]\\d)");
    private static final Pattern ONLY_CODE = Pattern.compile("(?:\\d[ -]?){3,8}");
    private static final Pattern CARD_PAGE = Pattern.compile("\\bcv[vc]2?\\b|card number|num[ée]ro de carte|رقم البطاقه|valid thru|expir", CI);
    private static final Pattern LOCKED_BOX = Pattern.compile("\\bcv[vc]2?\\b|card.?number|num[ée]ro de carte|رقم البطاقه|رمز (?:ال)?امان|security code|\\bpin\\b|\\botp\\b|one.?time|رمز (?:ال)?تحقق|رمز (?:ال)?دخول|الرقم السري|verif\\w* code|code de v[ée]rif", CI);

    /** The letters written one way, so a rule needs one word. */
    static String fold(String s) {
        return clean(s).replaceAll("[\\u064B-\\u0652\\u0640]", "").replaceAll("[أإآ]", "ا").replace('ى', 'ي').replace('ة', 'ه').toLowerCase(Locale.ROOT);
    }

    /** A box it neither reads nor fills. */
    static boolean locked(Node n, String app) {
        String all = fold(n.desc + " " + n.hint) + " " + n.id.replace('_', ' ').toLowerCase(Locale.ROOT);
        return LOCKED_BOX.matcher(all).find() || (isBank(app) && n.secret);
    }

    private static void hide(List<String> raw, Seen seen) {
        boolean card = false;
        for (String line : raw) if (CARD_PAGE.matcher(fold(line)).find()) card = true;
        boolean bank = isBank(seen.app);
        // the word says «code», the digits come alone after it
        int near = 0;
        for (String line : raw) {
            String safe = safe(line);
            String bare = bare(line);
            boolean alone = ONLY_CODE.matcher(bare).matches();
            boolean digits = alone && bare.replaceAll("\\D", "").length() <= 8;
            if (digits && (near > 0 || (card && bank))) safe = line.replace(bare, "•••");
            near = codeWords(line) ? 2 : near - 1;
            if (!safe.equals(line)) seen.hid = true;
            seen.lines.add(safe);
        }
    }

    /** The words of a line without its number and marks. */
    private static String bare(String line) {
        Matcher m = Pattern.compile("«([^»]*)»").matcher(line);
        return clean(m.find() ? m.group(1) : line.replaceFirst("^\\s*\\[\\d+\\]\\s*", ""));
    }

    private static boolean codeWords(String line) {
        String f = fold(line);
        return CODE_SURE.matcher(f).find() || (CODE_MAYBE.matcher(f).find() && !CODE_OURS.matcher(f).find());
    }

    /** One line without what never leaves the phone. */
    static String safe(String line) {
        String s = KEYS.matcher(line).replaceAll("•••");
        Matcher m = LONG_DIGITS.matcher(s);
        StringBuffer b = new StringBuffer();
        while (m.find()) m.appendReplacement(b, isCard(m.group()) ? "••••" : Matcher.quoteReplacement(m.group()));
        m.appendTail(b);
        s = b.toString();
        if (!codeWords(s)) return s;
        // the line's own number stays
        Matcher head = Pattern.compile("^\\s*\\[\\d+\\]\\s*").matcher(s);
        int from = head.find() ? head.end() : 0;
        return s.substring(0, from) + CODE_DIGITS.matcher(s.substring(from)).replaceAll("•••");
    }

    /** A bank card's number checks itself (Luhn); an operation's or an account's number rarely does. */
    static boolean isCard(String text) {
        String d = text.replaceAll("\\D", "");
        if (d.length() < 13 || d.length() > 19 || d.charAt(0) < '2' || d.charAt(0) > '6') return false;
        int sum = 0;
        for (int i = 0; i < d.length(); i++) {
            int x = d.charAt(d.length() - 1 - i) - '0';
            if (i % 2 == 1) x = x * 2 > 9 ? x * 2 - 9 : x * 2;
            sum += x;
        }
        return sum % 10 == 0;
    }

    /** May a picture of this screen leave the phone? (nothing can be hidden inside a picture) */
    static boolean secretIn(List<String> lines) {
        Seen seen = new Seen();
        hide(lines, seen);
        return seen.hid;
    }

    // ---------------------------------------------------------------- ✋ what he answers for

    static boolean isBank(String app) {
        String a = app == null ? "" : app.toLowerCase(Locale.ROOT);
        return BankNotice.appKey(a, "") != null || !CardCode.appOf(a).isEmpty() || a.contains("wallet") || a.contains("paypal") || a.contains("bank");
    }

    static boolean isChat(String app) {
        String a = app == null ? "" : app.toLowerCase(Locale.ROOT);
        for (String c : new String[] { "whatsapp", "telegram", "messenger", "facebook.orca", "instagram", "messaging", "android.mms", "signal", "viber", ".imo", "gm", "mail" }) if (a.contains(c)) return true;
        return false;
    }

    private static Pattern words(String arabic, String latin) {
        return Pattern.compile("(?<![\\u0621-\\u064A])(?:ال|و|ل|ب)?(?:" + arabic + ")(?![\\u0621-\\u064A])|\\b(?:" + latin + ")\\b", CI);
    }

    private static final Pattern DELETES = words(
            "حذف|احذف|مسح|امسح|ازاله|ازل|افراغ|تفريغ|تصفير|فصل|استرجاع|استعاده|ايقاف|اوقف|حظر|احظر|مغادره|(?:ال)?الغاء (?:ال)?(?:تثبيت|اشتراك|خدمه|ربط|تفعيل)|تسجيل (?:ال)?خروج|اعاده (?:ال)?ضبط",
            "eliminar|borrar|cancelar|delete|remove|erase|uninstall|clear|reset|block|log ?out|sign ?out|leave|deactivate|pause|cancel (?:subscription|service|plan|order)|supprimer|effacer|d[ée]sinstaller|bloquer|d[ée]connexion|quitter|r[ée]silier");
    private static final Pattern SENDS = words(
            "ارسال|ارسل|راسل|نشر|انشر|مشاركه|شارك|اعاده (?:ال)?توجيه|اتصال|اتصل|مكالمه",
            "send|post|publish|share|forward|call|reply|respond|envoyer|publier|partager|appeler|répondre|enviar|responder|llamar");
    private static final Pattern BUYS = words(
            "دفع|ادفع|شراء|اشتر|اشتري|اشترك|تحويل|سحب|تاكيد|جدد|تجديد|اعتماد",
            "pagar|comprar|confirmar|aceptar|soumettre|pay|pay now|buy|purchase|subscribe|checkout|place order|order now|confirm|submit|approve|withdraw|transfer|renew|payer|acheter|confirmer|valider|commander");
    private static final Pattern GOES_ON = words("موافق|نعم|متابعه|تم", "ok|okay|yes|oui|continue|continuer|done|accept|d'accord");

    /** What this press would do that he must allow first: {@link #DELETE}, {@link #SEND}, {@link #BUY}, {@link #UNKNOWN}; null = it may press by itself. */
    static String asks(Node n, Seen seen) {
        if (n.edit) return null;
        String name = nameOf(n);
        // a long one is a row (a conversation, a message): opening it does nothing yet
        String label = fold(name).length() <= 42 ? fold(name) : "";
        String icon = n.id.replace('_', ' ').toLowerCase(Locale.ROOT);
        // «جهة اتصال» is a contact, not a call
        String all = label.replaceAll("جه(?:ه|ات) (?:ال)?اتصال", "") + " " + icon;
        if (name.contains("🗑") || DELETES.matcher(all).find() && !all.matches(".*clear (?:query|search|text).*|.*search clear.*")) return DELETE;
        if (SENDS.matcher(all).find()) return SEND;
        if (BUYS.matcher(all).find()) return BUY;
        if (GOES_ON.matcher(label).find()) {
            // «موافق» of a small question: what the question is about decides
            StringBuilder page = new StringBuilder();
            for (String l : seen.lines) page.append(fold(l)).append('\n');
            if (page.length() < 1500 && DELETES.matcher(page).find()) return DELETE;
            if (page.length() < 6000 && BUYS.matcher(page).find()) return BUY;
        }
        boolean nameless = name.isEmpty() || (own(n).isEmpty() && n.id.isEmpty() && n.kids.isEmpty());
        return nameless && (isChat(seen.app) || isBank(seen.app)) ? UNKNOWN : null;
    }

    private static final Pattern SENDS_WORDS = words("ارسال|ارسل|رد|اضافه رد", "send|submit|reply|respond|post|envoyer|soumettre|répondre|enviar|responder");
    private static final Pattern SENDS_ELSE = words("مشاركه|شارك|نشر|اعاده (?:ال)?توجيه|اتصال|اتصل|مكالمه|دفع|طلب", "share|forward|call|pay|order|payment|purchase|voice|location|money");

    /** 💬 The conversation's own «send»: the one press an approved reply gives it ({@link ReplyRules}). Never a call, a share or an order. */
    static boolean sendsReply(Node n, Seen seen) {
        if (n.edit || isBank(seen.app)) return false;
        String all = fold(nameOf(n)) + " " + n.id.replace('_', ' ').toLowerCase(Locale.ROOT);
        return all.length() <= 60 && SENDS_WORDS.matcher(all).find() && !SENDS_ELSE.matcher(all).find() && !DELETES.matcher(all).find();
    }

    /** What it never presses, even asked: said to it as is. Null = allowed. */
    static String never(Node n, Seen seen) {
        if (n.edit) return locked(n, seen.app) ? "هذه الخانة سرية، يملؤها هو بيده." : null;
        if (!isBank(seen.app)) return null;
        String name = fold(nameOf(n));
        if (name.matches("\\d")) return "الرقم السري للبنك يكتبه هو بيده.";
        String kind = asks(n, seen);
        return BUY.equals(kind) || SEND.equals(kind) ? "المال في تطبيق البنك يؤكده هو بيده. قل له ماذا بقي." : null;
    }

    /** The question on his screen before the press. */
    static String question(String kind, Node n, Seen seen, String appLabel) {
        String name = cut(nameOf(n), 60);
        if (name.isEmpty()) name = "زر بلا اسم";
        String where = appLabel == null || appLabel.isEmpty() ? "" : " في " + appLabel;
        String does = DELETE.equals(kind) ? "🗑️ حذف أو إيقاف" : SEND.equals(kind) ? "📤 إرسال أو اتصال" : BUY.equals(kind) ? "💳 تأكيد أو دفع" : "❔ لا أعرف ما يفعله";
        StringBuilder q = new StringBuilder(does + where + "\nأضغط «\u2068" + name + "\u2069»؟");
        String written = SEND.equals(kind) ? written(seen) : "";
        if (!written.isEmpty()) q.append("\n\nالنص:\n\u2068").append(cut(written, 700)).append("\u2069");
        return q.toString();
    }

    /** What is written in the boxes of the page: a message about to go. */
    private static String written(Seen seen) {
        StringBuilder b = new StringBuilder();
        for (Node n : seen.nodes) {
            if (!n.edit || n.secret || locked(n, seen.app) || clean(n.text).isEmpty()) continue;
            if (b.length() > 0) b.append('\n');
            b.append(clean(n.text));
        }
        return b.toString();
    }
}
