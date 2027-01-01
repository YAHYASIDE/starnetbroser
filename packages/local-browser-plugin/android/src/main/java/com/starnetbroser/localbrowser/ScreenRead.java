package com.starnetbroser.localbrowser;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 👁 What «كلاص» takes from the words on the screen (his Dec 30 2026 ask: «يأخذ الإيميل الذي فيها أو الكود أو أي اسم ورقم هاتف، لا يأخذ الكلام في
 * المحادثة»): emails, KIT and serial numbers, phone numbers, codes, and a person's name standing beside one of them. Sentences, times, dates and
 * amounts are left out. Pure: it only gets lines of text.
 */
final class ScreenRead {

    static final String MAIL = "mail";
    static final String KIT = "kit";
    static final String SERIAL = "sn";
    static final String PHONE = "phone";
    static final String NAME = "name";
    static final String CODE = "code";
    /** More than this is not a quick look any more. */
    static final int MOST = 14;
    /** A name counts when one of the others is this many lines away or less. */
    private static final int NEAR = 3;

    static final class Item {
        final String kind;
        final String text;

        Item(String kind, String text) {
            this.kind = kind;
            this.text = text;
        }

        @Override
        public String toString() {
            return kind + ":" + text;
        }
    }

    private static final Pattern MAILS = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}");
    private static final Pattern KITS = Pattern.compile("(?i)(?<![A-Z0-9])KIT[-\\s]?(?=[A-Z0-9]*\\d{3})[A-Z0-9]{6,20}(?![A-Z0-9])");
    private static final Pattern ACCOUNTS = Pattern.compile("(?<![A-Z0-9])ACC-\\d[\\d-]{6,}\\d");
    private static final Pattern SERIALS = Pattern.compile("(?<![A-Za-z0-9_@#$!*&-])(?=(?:[A-Z-]*\\d){3})(?=[0-9-]*[A-Z])[A-Z0-9][A-Z0-9-]{8,22}[A-Z0-9](?![A-Za-z0-9_@#$!*&-])");
    /** Not numbers to copy: links, dates, times, grouped or decimal amounts. */
    private static final Pattern NOISE = Pattern.compile("https?://\\S+|\\d{1,4}[/-]\\d{1,2}[/-]\\d{1,4}(?!\\d)|\\d{1,2}\\.\\d{1,2}\\.\\d{4}|\\d{1,2}:\\d{2}(?::\\d{2})?|\\d{1,3}(?:[,٬]\\d{3})+(?:[.٫]\\d+)?|\\d+[.,٫]\\d+");
    private static final Pattern PHONES = Pattern.compile("(?<![\\dA-Za-z])(?:\\+|00)?\\d(?:[ \\-]?\\d){7,14}(?![\\dA-Za-z])");
    private static final Pattern CODES = Pattern.compile("(?<![\\dA-Za-z])\\d{4,8}(?![\\dA-Za-z])");
    private static final Pattern CODE_WORD = Pattern.compile("(?i)رمز|كود|الكود|كلمة السر|كلمة المرور|\\b(?:code|otp|pin|password)\\b");
    private static final Pattern CARD_END = Pattern.compile("(?i)[*•·●∙]{2,}\\s*$|(?:card number|card|ending in|بطاقة)\\s*:?\\s*$");
    private static final Pattern MIXED = Pattern.compile("(?=.*\\d)(?=.*[A-Za-z])[A-Za-z0-9@#$!*._-]{6,24}");
    private static final Pattern LABEL = Pattern.compile("(?i)^(?:الاسم(?: الكامل)?|اسم الزبون|اسم العميل|full name|name|nom)\\s*[:：=-]\\s*(.+)$");
    private static final Pattern WORDS = Pattern.compile("\\p{L}[\\p{L}\\p{M}'’.-]*(?: \\p{L}[\\p{L}\\p{M}'’.-]*){0,3}");

    /** Words no person is called by: a line holding one of them is talk or a button, not a name. */
    private static final Set<String> TALK = new HashSet<>(Arrays.asList((
        "نعم لا هل ما ماذا كيف اين متى لماذا كم من في الى على عن مع هذا هذه هاذا هاذه ذلك تلك هو هي هم انا انت انتم نحن لي لك له لها غير معروف مجهول الزبون زبون العميل المندوب الجهاز جهاز "
        + "الاجهزة حساب الحساب رقم الرقم رقمه ايميل الايميل البريد كلمة رمز كود الكود شكرا شكر عفوا تم تمام طيب حسنا اوكي اوك مرحبا اهلا السلام سلام عليكم وعليكم صباح مساء الخير النور شاء بارك الحمد جزاك "
        + "اخي يا اريد تريد نريد ابغى احتاج ممكن ارجو ارسل ارسلت ارسال اعطني اعطيني عندي عندك كان يكون سوف قد كل بعض ثم او لو اذا لكن ولكن فقط ايضا الان اليوم غدا امس قبل بعد يوم شهر سنة ساعة دقيقة منذ "
        + "رسالة مراسلة نفسك رسائل اكتب صورة فيديو صوت صوتية ملف مستند ملصق مكالمة اتصال متصل نشط يكتب الان بحث اضافة اضف حذف تعديل حفظ الغاء موافق متابعة التالي السابق رجوع اغلاق فتح نسخ لصق مشاركة ارسال اعدادات الاعدادات "
        + "الرئيسية المزيد الكل القائمة الدردشات المحادثات التحديثات المجتمعات المكالمات تجديد شحن دفع دفعة مبلغ المبلغ الرصيد رصيد اوقية فرنك دولار باقة الباقة اشتراك الاشتراك ستارلينك لنضيفهم لنضيفه مقروءة "
        + "yes no ok okay hi hello hey thanks thank you please good morning evening night the a an is are was were be to of for in on at and or not my your his her our we i it this that with from can could will would what when where "
        + "who how why name email mail phone number code password account device kit serial client customer new add delete edit save cancel done next back close open copy paste share send search settings home more menu all "
        + "message messages type voice video call calls audio photo image camera document sticker gif chat chats updates communities status online typing today yesterday seen last read unread reply forward forwarded edited encrypted "
        + "business starlink star net whatsapp telegram gmail google facebook instagram messenger youtube chrome inbox order orders pay payment total price view download upload sign log login logout support help update "
        + "monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december").split(" ")));

    static {
        List<String> folded = new ArrayList<>();
        for (String word : TALK) folded.add(fold(word));
        TALK.addAll(folded);
    }

    private ScreenRead() {}

    /** The lines of the screen from top to bottom → what is worth copying, the newest (lowest) first, each once. */
    static List<Item> pick(List<String> screen) {
        List<String> lines = new ArrayList<>();
        for (String text : screen) {
            if (text == null) continue;
            for (String line : latin(text).split("[\\n\\r]+")) {
                String clean = line.trim().replaceAll("[\\s\\u00A0]+", " ");
                if (!clean.isEmpty() && clean.length() <= 2000) lines.add(clean);
            }
        }
        Map<String, Integer> times = new HashMap<>();
        for (String line : lines) times.merge(line, 1, Integer::sum);

        List<List<Item>> found = new ArrayList<>();
        List<String> names = new ArrayList<>();
        // a clock between two messages does not make them far apart
        List<Integer> place = new ArrayList<>();
        int at = 0;
        String before = "";
        for (String line : lines) {
            List<Item> here = new ArrayList<>();
            String rest = numbers(line, here);
            // «Card number ****» and its last four in a piece of their own are no code (his Dec 31 2026 screenshot)
            if (line.matches("\\d{4}") && CARD_END.matcher(before).find()) here.clear();
            before = line;
            found.add(here);
            Matcher label = LABEL.matcher(line);
            String name = null;
            if (label.matches()) {
                String said = label.group(1).trim();
                if (WORDS.matcher(said).matches() && said.length() <= 40) here.add(new Item(NAME, said));
            } else if (here.isEmpty() && times.get(line) < 2 && isName(line)) name = line;
            names.add(name);
            boolean nothing = here.isEmpty() && rest.replaceAll("[^\\p{L}]", "").length() < 3;
            place.add(nothing ? at : at++);
        }
        for (int i = 0; i < names.size(); i++) {
            String name = names.get(i);
            if (name == null) continue;
            int near = name.indexOf(' ') < 0 ? 1 : NEAR;
            for (int j = 0; j < found.size(); j++) {
                if (Math.abs(place.get(i) - place.get(j)) > near || !anchors(found.get(j))) continue;
                found.get(i).add(new Item(NAME, name));
                break;
            }
        }

        List<Item> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = found.size() - 1; i >= 0; i--) {
            for (Item item : found.get(i)) {
                if (out.size() < MOST && seen.add(key(item))) out.add(item);
            }
        }
        return out;
    }

    /** Everything that is not a name, taken out of one line; returns what is left of it. */
    private static String numbers(String line, List<Item> into) {
        String rest = take(line, MAILS, MAIL, into);
        rest = take(rest, KITS, KIT, into);
        rest = take(rest, ACCOUNTS, SERIAL, into);
        rest = NOISE.matcher(rest).replaceAll(" ").trim();
        rest = take(rest, SERIALS, SERIAL, into);
        boolean alone = into.isEmpty() && rest.equals(line);
        Matcher phones = PHONES.matcher(rest);
        StringBuffer left = new StringBuffer();
        while (phones.find()) {
            String number = phone(phones.group());
            if (number == null) {
                phones.appendReplacement(left, Matcher.quoteReplacement(phones.group()));
                continue;
            }
            into.add(new Item(PHONE, number));
            phones.appendReplacement(left, " ");
        }
        phones.appendTail(left);
        rest = left.toString().trim();
        if (alone && MIXED.matcher(rest).matches() || alone && CODES.matcher(rest).matches()) {
            into.add(new Item(CODE, rest));
            return "";
        }
        if (CODE_WORD.matcher(line).find()) rest = take(rest, CODES, CODE, into);
        return rest;
    }

    private static String take(String line, Pattern what, String kind, List<Item> into) {
        Matcher m = what.matcher(line);
        StringBuffer left = new StringBuffer();
        while (m.find()) {
            String text = m.group();
            if (KIT.equals(kind)) text = text.toUpperCase(Locale.ROOT).replaceAll("[-\\s]", "");
            into.add(new Item(kind, text));
            m.appendReplacement(left, " ");
        }
        m.appendTail(left);
        return left.toString().trim();
    }

    /** A number people are called on, or null: 8 digits as here (and Mali), or one with its country. */
    static String phone(String text) {
        String digits = text.replaceAll("\\D", "");
        if (text.startsWith("+") || text.startsWith("00")) {
            if (text.startsWith("00")) digits = digits.substring(2);
            return digits.length() >= 9 && digits.length() <= 15 && digits.charAt(0) != '0' ? "+" + digits : null;
        }
        if (digits.length() == 8 && digits.charAt(0) >= '2') return digits;
        if (digits.length() == 11 && (digits.startsWith("222") || digits.startsWith("223"))) return "+" + digits;
        if (digits.length() == 12 && digits.startsWith("221")) return "+" + digits;
        return null;
    }

    private static boolean anchors(List<Item> items) {
        for (Item i : items) if (!NAME.equals(i.kind) && !CODE.equals(i.kind)) return true;
        return false;
    }

    static boolean isName(String line) {
        if (line.length() < 4 || line.length() > 40 || !WORDS.matcher(line).matches()) return false;
        String[] words = line.split(" ");
        boolean latin = line.charAt(0) < 0x250;
        // one word alone is only believed when it is written as a name
        if (words.length == 1 && (!latin || !Character.isUpperCase(line.charAt(0)) || line.equals(line.toUpperCase(Locale.ROOT)))) return false;
        for (String word : words) if (TALK.contains(fold(word)) || fold(word).endsWith("kit")) return false;
        return true;
    }

    private static String fold(String word) {
        return word.toLowerCase(Locale.ROOT).replaceAll("[\\p{M}.'’-]", "").replaceAll("[أإآ]", "ا").replace('ى', 'ي').replace('ة', 'ه');
    }

    /** ٠١٢ → 012, without the invisible direction marks some apps put around numbers. */
    static String latin(String text) {
        StringBuilder out = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= '٠' && c <= '٩') out.append((char) ('0' + c - '٠'));
            else if (c == '\u200B' || c == '\u200E' || c == '\u200F' || c == '\u061C' || c >= '\u202A' && c <= '\u202E' || c >= '\u2066' && c <= '\u2069' || c == '\uFEFF') continue;
            else if (c == '\u2011' || c == '\u2013') out.append('-');
            else out.append(c);
        }
        return out.toString();
    }

    /** What a thing is found by in the devices' list (lib/screenIndex.ts builds the same). */
    static String key(Item item) {
        switch (item.kind) {
            case MAIL:
                // one Gmail box is the same with or without dots and «+word»
                String mail = item.text.toLowerCase(Locale.ROOT);
                String host = mail.substring(mail.indexOf('@') + 1);
                if (!host.equals("gmail.com") && !host.equals("googlemail.com")) return mail;
                return mail.substring(0, mail.indexOf('@')).replaceAll("\\+.*$", "").replace(".", "") + "@gmail.com";
            case KIT:
                return item.text.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "").replaceFirst("^KIT", "");
            case PHONE:
                String d = item.text.replaceAll("\\D", "");
                return d.length() > 8 ? d.substring(d.length() - 8) : d;
            case NAME:
                return "n:" + item.text.toLowerCase(Locale.ROOT);
            default:
                return item.text.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
        }
    }

    /** «copy all»: in the order they were written. */
    static String all(List<Item> items) {
        StringBuilder all = new StringBuilder();
        for (int i = items.size() - 1; i >= 0; i--) all.append(items.get(i).text).append(i > 0 ? "\n" : "");
        return all.toString();
    }

    /** The same words as the device's card (lib/date.ts daysRemainingLabel). */
    static String daysLabel(long days) {
        if (days == 0) return "منتهٍ";
        if (days == -1) return "منتهٍ منذ يوم";
        if (days < 0) return "منتهٍ منذ " + -days + " يومًا";
        if (days == 1) return "ينتهي الليلة";
        if (days == 2) return "يوم واحد متبقٍ";
        return (days - 1) + " يومًا متبقٍ";
    }
}
