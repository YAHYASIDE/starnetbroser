package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 👤 Whose receipt is it? (his Jan 1 2027 ask: «يمكن أن الإيصال أخذته من محادثة زبون… إن رأى فيها رقم الزبون أو اسمه أو أحد إيميلاته يحاول أن يجلبه
 * تلقائيًا»). It compares what is around the receipt with his customers; the answer is only a choice made ready, and he still presses. Pure.
 */
final class WhoIsIt {

    private static final int MOST = 3;
    private static final int SURE = 80;

    static final class Clues {
        /** The name or the number over the conversation. */
        String title = "";
        /** What is written in it. */
        List<String> lines = new ArrayList<>();
        /** What stands over an opened picture (the sender, and when); null = no picture is open. */
        List<String> over;
        /** The other side's number printed on the receipt. */
        String number;
        /** His own numbers: never a customer's. */
        Collection<String> mine = new ArrayList<>();
        /** Who he recorded from this conversation before. */
        String before;
        /** The phones of the contact the conversation is named after (PhoneContacts). */
        List<String> phones = new ArrayList<>();
    }

    static final class Guess {
        /** Its entry in the list (DeviceIndex): the customer, or a device that has none. */
        final JSONObject who;
        final String why;
        final int score;
        /** Ready chosen; else only shown first. */
        boolean sure;

        Guess(JSONObject who, String why, int score) {
            this.who = who;
            this.why = why;
            this.score = score;
        }

        String id() {
            return who.optString("id");
        }

        String name() {
            return who.optString("n");
        }
    }

    private WhoIsIt() {}

    /** The best first. */
    static List<Guess> guess(JSONArray index, Clues c) {
        Map<String, JSONObject> people = new LinkedHashMap<>();
        Map<String, Set<String>> byPhone = new HashMap<>();
        Map<String, Set<String>> byKey = new HashMap<>();
        Map<String, Set<String>> byName = new HashMap<>();
        Map<Integer, String> byCode = new HashMap<>();
        for (int i = 0; i < index.length(); i++) {
            JSONObject d = index.optJSONObject(i);
            if (d == null || d.optInt("x") == 1) continue;
            String id = owner(d);
            if (id.equals(d.optString("id"))) people.put(id, d);
            if (d.optInt("q") > 0) byCode.put(d.optInt("q"), id);
            put(byPhone, d.optJSONArray("p"), id);
            put(byKey, d.optJSONArray("k"), id);
            String name = name(d.optString("n"));
            if (name.length() > 2) byName.computeIfAbsent(name, k -> new HashSet<>()).add(id);
        }
        Set<String> mine = new HashSet<>();
        for (String m : c.mine) mine.add(last8(m));

        Map<String, Integer> score = new HashMap<>();
        Map<String, String> why = new HashMap<>();
        // «SL-KIT 57»: one number for one customer, nothing is surer
        int code = code(c.title);
        if (byCode.containsKey(code)) add(score, why, Collections.singleton(byCode.get(code)), 130, "رقمه SL-KIT " + two(code));
        if (c.before != null) add(score, why, Collections.singleton(c.before), 100, "سجّلت له من هذه المحادثة من قبل");
        phone(c.title, byPhone, mine, score, why, 95, "رقم المحادثة");
        for (String p : c.phones) phone(p, byPhone, mine, score, why, 95, "رقمه في جهات الاتصال");
        phone(c.number, byPhone, mine, score, why, 90, "رقمه في الإيصال");
        String title = name(c.title);
        if (title.length() > 2) {
            Set<String> same = byName.get(title);
            if (same != null) add(score, why, same, 85, "اسم المحادثة");
            else add(score, why, like(title, byName), 50, "اسم يشبه اسم المحادثة");
        }
        for (ScreenRead.Item item : ScreenRead.pick(c.lines)) {
            String key = ScreenRead.key(item);
            if (ScreenRead.PHONE.equals(item.kind)) {
                if (!mine.contains(key)) add(score, why, byPhone.get(key), 65, "رقمه في المحادثة");
            } else if (ScreenRead.MAIL.equals(item.kind)) add(score, why, byKey.get(key), 80, "إيميله في المحادثة");
            else if (ScreenRead.KIT.equals(item.kind) || ScreenRead.SERIAL.equals(item.kind)) add(score, why, byKey.get(key), 80, "جهازه في المحادثة");
        }
        // a picture opened alone carries its sender's name at the top; a group, over each message
        Set<String> seen = new HashSet<>();
        for (String line : c.lines) {
            String n = line == null || line.length() > 40 ? "" : name(line);
            int said = line == null || line.length() > 40 ? 0 : code(line);
            if (said != code && byCode.containsKey(said) && seen.add("#" + said)) add(score, why, Collections.singleton(byCode.get(said)), 70, "رقمه في المحادثة");
            if (n.length() > 3 && !n.equals(title) && seen.add(n)) add(score, why, byName.get(n), 60, "اسمه في المحادثة");
        }

        List<Guess> out = new ArrayList<>();
        for (Map.Entry<String, Integer> e : score.entrySet()) if (people.containsKey(e.getKey())) out.add(new Guess(people.get(e.getKey()), why.get(e.getKey()), e.getValue()));
        out.sort((a, b) -> a.score != b.score ? Integer.compare(b.score, a.score) : a.name().compareTo(b.name()));
        if (out.size() > MOST) out.subList(MOST, out.size()).clear();
        // two that fit almost as well: he chooses
        if (!out.isEmpty()) out.get(0).sure = out.get(0).score >= SURE && (out.size() == 1 || out.get(0).score - out.get(1).score >= 10);
        return out;
    }

    /** The customer an entry belongs to; a device with none is itself. */
    static String owner(JSONObject d) {
        return d.optString("g").isEmpty() ? d.optString("id") : d.optString("g");
    }

    private static void put(Map<String, Set<String>> into, JSONArray keys, String id) {
        for (int i = 0; keys != null && i < keys.length(); i++) if (!keys.optString(i).isEmpty()) into.computeIfAbsent(keys.optString(i), k -> new HashSet<>()).add(id);
    }

    private static void phone(String text, Map<String, Set<String>> byPhone, Set<String> mine, Map<String, Integer> score, Map<String, String> why, int worth, String words) {
        String key = text == null ? "" : ScreenRead.latin(text);
        // a name with a number beside it is a name
        if (key.replaceAll("[\\d\\s+()-]", "").length() > 0) return;
        key = last8(key);
        if (key.length() == 8 && !mine.contains(key)) add(score, why, byPhone.get(key), worth, words);
    }

    private static String last8(String text) {
        String d = text.replaceAll("\\D", "");
        return d.length() > 8 ? d.substring(d.length() - 8) : d;
    }

    /** One clue that fits two or three is worth less; more than that says nothing. Each further clue for the same one adds a little. */
    private static void add(Map<String, Integer> score, Map<String, String> why, Set<String> who, int worth, String words) {
        if (who == null || who.isEmpty() || who.size() > MOST) return;
        int w = who.size() == 1 ? worth : worth - 25;
        for (String id : who) {
            Integer had = score.get(id);
            if (had == null || w > had) why.put(id, words);
            score.put(id, had == null ? w : Math.max(had, w) + 5);
        }
    }

    private static final Set<String> NOT_NAMES = new HashSet<>(java.util.Arrays.asList("ستارلينك", "ستار", "نت", "starlink", "star", "net", "زبون", "client", "الزبون"));

    /** «SL-KIT 57» with any sign or space between (as lib/clientNumbers.ts): a longer number is a phone or a real KIT. */
    private static final Pattern CODE = Pattern.compile("(?<![a-z0-9])sl[\\s._\u2013-]*kit(?![a-z])(?:[\\s._#:\u2013-]*([0-9]{1,5})(?![0-9a-z]))?", Pattern.CASE_INSENSITIVE);

    /** The customer's number in a name, or 0. */
    static int code(String text) {
        Matcher m = CODE.matcher(text == null ? "" : ScreenRead.latin(text));
        while (m.find()) if (m.group(1) != null) return Integer.parseInt(m.group(1));
        return 0;
    }

    /** The name without it, as he wrote it. */
    static String bare(String text) {
        return CODE.matcher(text == null ? "" : ScreenRead.latin(text)).replaceAll(" ").replaceAll("\\s+", " ").replaceAll("^[\\s._:,\u2013-]+|[\\s._:,\u2013-]+$", "");
    }

    static String two(int code) {
        return code < 10 ? "0" + code : String.valueOf(code);
    }

    /** As it is compared: the letters alike, no signs, no «SL-KIT 57», and none of the words he adds to every customer. */
    static String name(String text) {
        StringBuilder out = new StringBuilder();
        for (String word : MoneyLineRules.plainWords(bare(text)).replaceAll("[^\\p{L}\\p{Nd}]+", " ").trim().split(" ")) if (!word.isEmpty() && !NOT_NAMES.contains(word)) out.append(out.length() == 0 ? "" : " ").append(word);
        return out.toString();
    }

    /** All the words of one are in the other. */
    private static Set<String> like(String title, Map<String, Set<String>> byName) {
        List<String> his = java.util.Arrays.asList(title.split(" "));
        Set<String> out = new HashSet<>();
        for (Map.Entry<String, Set<String>> e : byName.entrySet()) {
            List<String> words = java.util.Arrays.asList(e.getKey().split(" "));
            if (words.containsAll(his) || his.containsAll(words)) out.addAll(e.getValue());
        }
        return out;
    }
}
