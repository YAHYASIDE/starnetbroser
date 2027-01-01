package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 📝 How a recipe's taught tap is found again on the page (his Jan 1 2027 report «علمته درسًا ولم يستطع تقليده»): by its words first, whole before
 * part, then by the app's own name for it, and by its place only when it never had words. And what is never taught: the secret number he types.
 * Pure: the accessibility service builds the {@link PhoneEyes.Node}s (PhoneHands.build).
 */
final class RecipeEyes {
    private static final int DIGIT_KEYS = 9;
    private static final Pattern DIGIT_KEY = Pattern.compile("[0-9٠-٩](?: ?[a-z+]{1,4})?");
    private static final Pattern ERASE_KEY = Pattern.compile("delete|backspace|erase|clear|حذف|مسح|رجوع");
    private static final Pattern ASKS_SECRET = Pattern.compile(
            "\\b(?:enter|type)\\b.{0,24}\\b(?:pin|passcode|password)\\b|(?:ادخل|اكتب|ادخال).{0,24}(?:السري|المرور|الدخول|pin)");

    private RecipeEyes() {}

    private static final class Spot {
        final PhoneEyes.Node node;
        /** What takes the press: itself or what it is in; null = nothing says it is a button. */
        final PhoneEyes.Node press;

        Spot(PhoneEyes.Node node, PhoneEyes.Node press) {
            this.node = node;
            this.press = press;
        }
    }

    private static void gather(PhoneEyes.Node n, PhoneEyes.Node press, List<Spot> into) {
        PhoneEyes.Node mine = n.press || n.check ? n : press;
        into.add(new Spot(n, mine));
        for (PhoneEyes.Node k : n.kids) gather(k, mine, into);
    }

    /** Words only: «·», emoji and points say nothing. */
    static String tidy(String s) {
        String folded = PhoneEyes.fold(s);
        String words = folded.replaceAll("[^\\p{L}\\p{N}]+", " ").trim();
        return words.isEmpty() ? folded : words;
    }

    /** Without its numbers: a balance or a clock in a button changes every time. */
    private static String letters(String s) {
        return PhoneEyes.fold(s).replaceAll("[^\\p{L}]+", " ").trim();
    }

    /** The taught thing on this page (x, y in pixels, below 0 = not known), or null. */
    static PhoneEyes.Node find(PhoneEyes.Node page, String text, String desc, String id, double x, double y) {
        List<Spot> spots = new ArrayList<>();
        gather(page, null, spots);
        List<String> wanted = new ArrayList<>();
        for (String w : new String[] { tidy(text), tidy(desc) }) if (!w.isEmpty() && !wanted.contains(w)) wanted.add(w);
        for (String w : wanted) {
            PhoneEyes.Node hit = nearest(named(spots, w, false), x, y);
            if (hit != null) return hit;
        }
        for (String w : new String[] { letters(text), letters(desc) }) {
            PhoneEyes.Node hit = w.length() < 3 ? null : nearest(named(spots, w, true), x, y);
            if (hit != null) return hit;
        }
        if (!id.isEmpty()) {
            Set<PhoneEyes.Node> same = new HashSet<>();
            for (Spot s : spots) if (s.node == s.press && id.equals(s.node.id)) same.add(s.node);
            if (same.size() == 1 || (wanted.isEmpty() && !same.isEmpty())) return nearest(new ArrayList<>(same), x, y);
        }
        for (String w : wanted) {
            if (w.length() < 4) continue;
            List<PhoneEyes.Node> part = new ArrayList<>();
            for (Spot s : spots) if (s.node == s.press && (" " + tidy(PhoneEyes.nameOf(s.node)) + " ").contains(" " + w + " ")) part.add(s.node);
            // two that hold the same words: which one is a guess
            if (part.size() == 1) return part.get(0);
        }
        return wanted.isEmpty() ? at(spots, page, x, y) : null;
    }

    private static List<PhoneEyes.Node> named(List<Spot> spots, String wanted, boolean lettersOnly) {
        List<PhoneEyes.Node> buttons = new ArrayList<>();
        List<PhoneEyes.Node> words = new ArrayList<>();
        for (Spot s : spots) {
            PhoneEyes.Node n = s.node;
            boolean own = same(n.text, wanted, lettersOnly) || same(n.desc, wanted, lettersOnly);
            if (n == s.press && (own || same(PhoneEyes.nameOf(n), wanted, lettersOnly))) buttons.add(n);
            else if (own && !n.edit) words.add(s.press != null ? s.press : n);
        }
        return buttons.isEmpty() ? words : buttons;
    }

    private static boolean same(String s, String wanted, boolean lettersOnly) {
        return s != null && !s.isEmpty() && (lettersOnly ? letters(s) : tidy(s)).equals(wanted);
    }

    private static PhoneEyes.Node nearest(List<PhoneEyes.Node> list, double x, double y) {
        PhoneEyes.Node best = null;
        double least = 0;
        for (PhoneEyes.Node n : list) {
            double far = x < 0 || y < 0 ? 0 : Math.hypot((n.left + n.right) / 2.0 - x, (n.top + n.bottom) / 2.0 - y);
            if (best == null || far < least) {
                best = n;
                least = far;
            }
        }
        return best;
    }

    /** The smallest button under the point; the page itself as one button is none. */
    private static PhoneEyes.Node at(List<Spot> spots, PhoneEyes.Node page, double x, double y) {
        PhoneEyes.Node best = null;
        for (Spot s : spots) {
            PhoneEyes.Node n = s.node;
            if (n != s.press || x < n.left || x > n.right || y < n.top || y > n.bottom || area(n) * 2 > area(page)) continue;
            if (best == null || area(n) <= area(best)) best = n;
        }
        return best;
    }

    private static long area(PhoneEyes.Node n) {
        return Math.max(0L, n.right - n.left) * Math.max(0L, n.bottom - n.top);
    }

    /** What stands on the page, without its numbers: the same twice = it has stopped moving. */
    static String signature(PhoneEyes.Node page) {
        StringBuilder b = new StringBuilder();
        List<Spot> spots = new ArrayList<>();
        gather(page, null, spots);
        for (Spot s : spots) b.append(letters(s.node.text)).append('|').append(letters(s.node.desc)).append(s.node.press ? "#" : "").append('\n');
        return b.toString();
    }

    // ---- 🔒 his secret number ----

    /** Keys 0-9 drawn by the app itself. */
    static boolean keypad(PhoneEyes.Node page) {
        List<Spot> spots = new ArrayList<>();
        gather(page, null, spots);
        Set<Character> digits = new HashSet<>();
        for (Spot s : spots) {
            String w = tidy(s.node.text.isEmpty() ? s.node.desc : s.node.text);
            if (DIGIT_KEY.matcher(w).matches()) digits.add(w.charAt(0));
        }
        return digits.size() >= DIGIT_KEYS;
    }

    /** The page asks for his secret number or a password. */
    static boolean secret(PhoneEyes.Node page) {
        if (keypad(page)) return true;
        List<Spot> spots = new ArrayList<>();
        gather(page, null, spots);
        for (Spot s : spots) {
            if (s.node.edit && s.node.secret) return true;
            if (ASKS_SECRET.matcher(PhoneEyes.fold(s.node.text + " " + s.node.desc)).find()) return true;
        }
        return false;
    }

    static boolean digitKey(String label) {
        return DIGIT_KEY.matcher(tidy(label)).matches();
    }

    /** This tap is part of his secret number: kept as «اكتبه بيدك», never as what he pressed. `after` = such a tap came a moment ago. */
    static boolean byHand(PhoneEyes.Node page, String label, boolean bank, boolean after) {
        boolean asks = after || (page != null && secret(page));
        if (digitKey(label)) return bank || asks;
        String w = tidy(label);
        return asks && (w.isEmpty() || ERASE_KEY.matcher(w).matches());
    }

    // ---- what he is told ----

    /** The buttons of the page, without any number of his. */
    static String buttons(PhoneEyes.Node page) {
        List<Spot> spots = new ArrayList<>();
        gather(page, null, spots);
        List<String> names = new ArrayList<>();
        for (Spot s : spots) {
            if (s.node != s.press) continue;
            String name = PhoneEyes.nameOf(s.node).replaceAll("\\p{Nd}", "•");
            if (name.length() > 26) name = name.substring(0, 26) + "…";
            if (!name.isEmpty() && !names.contains(name)) names.add(name);
            if (names.size() == 8) break;
        }
        StringBuilder b = new StringBuilder();
        for (String n : names) b.append(b.length() == 0 ? "" : " ").append("«\u2068").append(n).append("\u2069»");
        return b.toString();
    }
}
