package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * ➕ «إنشاء حساب» over a conversation (his Jan 2 2027 ask: «يأخذ الاسم الموجود ورقم الهاتف والإيميل والكيت… وإذا لم ير المعلومات الكافية أن يسألني»): the new
 * account's name, phone, email and KIT among the words on the screen. The lowest KIT is the one meant, and what stands nearest the end with it; whatever is
 * not there stays null, and the form asks for it. Pure.
 */
final class NewAccountRead {

    static final class Found {
        String name;
        String phone;
        String mail;
        String kit;
        /** The KIT was read from a picture: he looks at it once more. */
        boolean fromPhoto;
        /** More than one KIT was on the screen. */
        boolean many;
        /** The only number written there is his own. */
        boolean ownPhone;

        boolean isEmpty() {
            return name == null && phone == null && mail == null && kit == null;
        }
    }

    /** «KIT: 4M…» and «kit 4M…» are one word. */
    private static final Pattern KIT_WORD = Pattern.compile("(?i)(?<![A-Z0-9])KIT\\s*[:：.#=-]*\\s*(?=(?:[A-Z]*\\d){3}[A-Z0-9]*)");
    private static final Pattern MAKE = Pattern.compile("(?:^|\\s)و?(?:انشاء|انشي|انشئ|انشا|نشي|ننشي|اعمل|سوي|افتح|سجل|اضف|ضيف|اضافة|create|new)\\s+(?:لي\\s+|له\\s+)?(?:حساب|account)(?:\\s+(?:ستارلينك|ستار لينك|starlink))?(?:\\s+(?:جديد|جديدا|new))?(?:\\s|$)");

    private NewAccountRead() {}

    /** What he wrote in «كلاص» is this and nothing more («افتح ستار نت وأنشئ حساب جديد»). */
    static boolean asked(String words) {
        String w = ScreenRead.latin(words).toLowerCase(java.util.Locale.ROOT).replaceAll("[\\p{M}]", "").replaceAll("[أإآ]", "ا").replaceAll("[^\\p{L}\\p{Nd}]+", " ").trim();
        if (w.isEmpty() || w.split(" ").length > 7) return false;
        Matcher m = MAKE.matcher(w);
        if (!m.find()) return false;
        // «افتح حساب محمد» is another thing: only «إنشاء» says it without «جديد»
        return m.group().contains("جديد") || m.group().contains("new") || m.group().contains("create") || m.group().contains("نشا") || m.group().contains("نشي") || m.group().contains("نشئ");
    }

    /** `title`: what stands over the conversation - a contact or a rep, not the account. `mine`: his own numbers. */
    static Found read(List<String> screen, String title, Collection<String> mine) {
        List<String> lines = new ArrayList<>();
        String over = plain(title);
        for (String text : screen) {
            if (text == null) continue;
            for (String line : ScreenRead.latin(text).split("[\\n\\r]+")) {
                String l = plain(line);
                if (!l.isEmpty() && (over.isEmpty() || !l.equals(over))) lines.add(KIT_WORD.matcher(l).replaceAll("KIT"));
            }
        }
        Found found = new Found();
        // the last KIT, and where the one before it stands: what is over that one is another device's
        int from = 0;
        String kit = null;
        for (int i = lines.size() - 1; i >= 0; i--) {
            String here = last(lines.subList(i, i + 1), ScreenRead.KIT);
            if (here == null) continue;
            if (kit == null) kit = here;
            else if (!here.equals(kit)) {
                from = i + 1;
                found.many = true;
                break;
            }
        }
        List<String> about = lines.subList(from, lines.size());
        found.kit = kit;
        List<ScreenRead.Item> items = ScreenRead.pick(about);
        for (ScreenRead.Item item : items) {
            if (ScreenRead.MAIL.equals(item.kind) && found.mail == null) found.mail = item.text;
            else if (ScreenRead.NAME.equals(item.kind) && found.name == null) found.name = item.text;
            else if (ScreenRead.SERIAL.equals(item.kind) && found.kit == null && !item.text.startsWith("ACC-")) found.kit = item.text;
            else if (ScreenRead.PHONE.equals(item.kind) && found.phone == null && !isMine(item, mine)) found.phone = item.text;
        }
        // his own number, only when it was sent alone: one inside a sentence says where to pay
        for (int i = about.size() - 1; found.phone == null && i >= 0; i--) {
            List<ScreenRead.Item> one = ScreenRead.pick(about.subList(i, i + 1));
            if (one.size() != 1 || !ScreenRead.PHONE.equals(one.get(0).kind) || !about.get(i).matches("[\\d\\s+()-]+")) continue;
            found.phone = one.get(0).text;
            found.ownPhone = true;
        }
        return found;
    }

    /** From the picture only its KIT: the rest of a picture is anybody's. */
    static void photo(Found found, List<String> lines) {
        if (found.kit != null || lines == null) return;
        found.kit = read(lines, "", new ArrayList<>()).kit;
        if (found.kit != null && !found.kit.startsWith("KIT")) found.kit = null;
        found.fromPhoto = found.kit != null;
    }

    private static boolean isMine(ScreenRead.Item phone, Collection<String> mine) {
        String key = ScreenRead.key(phone);
        for (String m : mine) if (key.equals(ScreenRead.key(new ScreenRead.Item(ScreenRead.PHONE, m)))) return true;
        return false;
    }

    private static String last(List<String> lines, String kind) {
        for (ScreenRead.Item item : ScreenRead.pick(lines)) if (kind.equals(item.kind)) return item.text;
        return null;
    }

    private static String plain(String text) {
        return text == null ? "" : ScreenRead.latin(text).trim().replaceAll("[\\s\\u00A0]+", " ");
    }
}
