package com.starnetbroser.localbrowser;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🔑 The codes of his KAST and RedotPay cards (his Dec 31 2026 ask: «كل ما جاء رمز… يعرضه لي على شكل إشعار وفيه زر نسخ»): a payment to confirm, a sign-in,
 * a card to unfreeze. From the mail (Gmail API's JSON) or from a notification. RedotPay's own mail ends in redotpay.com (its help centre); a payment's code
 * comes from the card company's «no-reply» (his Dec 31 2026 screenshot: apata.io, «One Time Passcode», «Please confirm your payment of … to … using the code …»),
 * which names neither card. Pure, JUnit-tested; a code is never stored or logged.
 */
final class CardCode {

    private CardCode() {}

    /** On the screen, then in «كلاص» (his choices). */
    static final long SHOW_MS = 30_000L;
    static final long KEEP_MS = 5 * 60_000L;

    static final class Found {
        final String code;
        /** «KAST», «RedotPay», «Rizon», or «البطاقة» when the mail names neither. */
        final String card;
        /** What it is for, only when the words around it say so. */
        final String what;
        /** When it was found here (the phone's clock). */
        final long at;
        /** When it was sent (the phone's clock): what was asked for later is not this one. */
        final long sent;
        /** The code of a purchase (a shop's page asks for it) - never a sign-in to the card's app. */
        final boolean payment;

        Found(String code, String card, String what, long at) {
            this(code, card, what, at, at, false);
        }

        Found(String code, String card, String what, long at, long sent, boolean payment) {
            this.code = code;
            this.card = card;
            this.what = what;
            this.at = at;
            this.sent = sent;
            this.payment = payment;
        }

        Found sentAt(long when) {
            return new Found(code, card, what, at, when, payment);
        }

        /** Only the newest of a kind still works: the shop's codes, and each card's own. */
        static final String[] KINDS = { "pay", "kast", "redot", "rizon", "card" };

        String kind() {
            String own = own();
            return payment ? "pay" : own.isEmpty() ? "card" : own;
        }

        /** The app this card belongs to (appOf), "" = not said. */
        String own() {
            return card.equals("KAST") ? "kast" : card.equals("RedotPay") ? "redot" : card.equals("Rizon") ? "rizon" : "";
        }
    }

    private static final int CI = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final Pattern CONFIRM = Pattern.compile("confirm\\s+(?:the\\s+following|your)\\s+payment|verify\\s+(?:this\\s+|your\\s+)?transaction", CI);
    private static final Pattern KAST = Pattern.compile("(?<![a-z])kast(?![a-z])", CI);
    private static final Pattern REDOT = Pattern.compile("redot ?pay", CI);
    /** Not Verizon, not Horizon. */
    private static final Pattern RIZON = Pattern.compile("(?<![a-z])rizon(?![a-z])", CI);
    private static final Pattern RIZON_DOMAIN = Pattern.compile("(?:^|[.-])(?:get|my|use|try|join|go)?rizon", CI);

    /** A mail that only says it carries a code: opened, and kept only when its words are about a payment. */
    private static final Pattern ONE_TIME = Pattern.compile("one[- ]?time\\s+(?:pass\\s?code|password|code|pin)", CI);

    private static String domainOf(String from) {
        if (from == null) return "";
        String address = from.substring(from.lastIndexOf('<') + 1).replace(">", "").trim().toLowerCase(Locale.ROOT);
        return address.substring(address.lastIndexOf('@') + 1);
    }

    /** The company that checks the cards' purchases. */
    private static boolean isChecker(String from) {
        return domainOf(from).matches("(?:.+\\.)?apata\\.(?:io|com)");
    }

    private static final Pattern RIZON_APP = Pattern.compile("(?:^|\\.)rizon");

    /** «kast» / «redot» / «rizon» for that card's app, else "". */
    static String appOf(String app) {
        String a = app == null ? "" : app.toLowerCase(Locale.ROOT);
        return a.contains("redotpay") ? "redot" : a.contains("kast") ? "kast" : RIZON_APP.matcher(a).find() ? "rizon" : "";
    }

    /** The card this sender is («From:» header), or null. The address decides, not the name beside it. */
    static String cardOf(String from) {
        String domain = domainOf(from);
        if (domain.equals("redotpay.com") || domain.endsWith(".redotpay.com")) return "RedotPay";
        if (RIZON_DOMAIN.matcher(domain).find()) return "Rizon";
        return domain.contains("kast") ? "KAST" : null;
    }

    /** …or a mail that names Rizon in its sender or its subject: such wallets send their codes through another company (his Jan 2027 ask, its mail not seen yet). */
    private static String cardOf(String from, String subject) {
        String card = cardOf(from);
        return card != null || !RIZON.matcher(from.replaceAll("<[^>]*>|\\S+@\\S+", " ") + "\n" + subject).find() ? card : "Rizon";
    }

    /** From the headers and the first words alone: only such a mail is opened. */
    static boolean worthReading(String metadataJson) {
        try {
            JSONObject message = new JSONObject(metadataJson);
            String from = header(message, "from");
            String words = header(message, "subject") + "\n" + message.optString("snippet", "");
            return cardOf(from, header(message, "subject")) != null || isChecker(from) || CONFIRM.matcher(words).find() || ONE_TIME.matcher(words).find();
        } catch (JSONException e) {
            return false;
        }
    }

    /** The code in one mail (format=full), or null. */
    static Found inMail(String messageJson, long now) {
        try {
            JSONObject message = new JSONObject(messageJson);
            String subject = header(message, "subject");
            StringBuilder body = new StringBuilder();
            JSONObject payload = message.optJSONObject("payload");
            if (payload != null) GmailCodes.appendBody(payload, body);
            body.append('\n').append(message.optString("snippet", ""));
            String from = header(message, "from");
            String card = cardOf(from, subject);
            boolean payment = card == null;
            if (payment) {
                if (!isChecker(from) && !CONFIRM.matcher(subject + "\n" + body).find()) return null;
                card = named(subject + "\n" + body);
            }
            return find(subject, body.toString(), card, now, payment);
        } catch (JSONException e) {
            return null;
        }
    }

    /** The same from a notification: the card's own app, a mail or a message whose sender is the card. `chat`: WhatsApp and the like, where only the
     * sender's name counts (a customer may write any words). */
    static Found inNotice(String pkg, boolean chat, String title, String text, long now) {
        String t = title == null ? "" : title;
        String body = text == null ? "" : text;
        String app = pkg == null ? "" : pkg.toLowerCase(Locale.ROOT);
        String card = app.contains("redotpay") ? "RedotPay" : app.contains("kast") ? "KAST" : appOf(app).equals("rizon") ? "Rizon"
            : REDOT.matcher(t).find() ? "RedotPay" : KAST.matcher(t).find() ? "KAST" : RIZON.matcher(t).find() ? "Rizon" : null;
        boolean payment = card == null;
        if (payment) {
            if (chat || !CONFIRM.matcher(t + "\n" + body).find()) return null;
            card = named(t + "\n" + body);
        }
        return find(t, body, card, now, payment);
    }

    private static String named(String all) {
        return REDOT.matcher(all).find() ? "RedotPay" : KAST.matcher(all).find() ? "KAST" : RIZON.matcher(all).find() ? "Rizon" : "البطاقة";
    }

    private static String header(JSONObject message, String name) throws JSONException {
        JSONObject payload = message.optJSONObject("payload");
        JSONArray headers = payload == null ? null : payload.optJSONArray("headers");
        for (int i = 0; headers != null && i < headers.length(); i++) {
            JSONObject h = headers.getJSONObject(i);
            if (name.equalsIgnoreCase(h.optString("name"))) return h.optString("value");
        }
        return "";
    }

    // ---- the code among the words ----

    /** 482913 · 482 913 · each digit in a box of its own. */
    private static final Pattern NUMBER = Pattern.compile("(?<![\\p{L}\\d.,/:$€£#+*•-])(?:\\d(?:\\s{1,60}\\d){5}|\\d{3}[ -]\\d{3}|\\d{4,8})(?![\\p{L}\\d/:%*•]|[.,-]\\d)");
    private static final Pattern WORD = Pattern.compile(
        "(?<!promo |referral |invite |invitation |discount |coupon |qr |zip |postal |country |error )\\b(?:code|passcode|otp|pin)\\b|(?<!\\p{L})(?:ال|و|ب)?(?:رمز|كود)(?:ك|كم)?(?!\\p{L})", CI);
    private static final Pattern IS_YOUR_CODE = Pattern.compile("^\\s*(?:is|هو)\\s+\\D{0,50}(?:code|passcode|otp|رمز|كود)", CI);
    private static final Pattern NOT_A_CODE = Pattern.compile("(?:ending(?: in| with)?|last (?:4|four)(?: digits)?|تنتهي بـ?|آخر 4(?: أرقام)?|card|البطاقة|usdt?|usdc|eur|amount|المبلغ|[$€£©])\\W{0,6}$", CI);
    private static final Pattern MONEY_AFTER = Pattern.compile("^\\s?(?:usdt?|usdc|eur|[$€£]|دولار)", CI);

    private static Found find(String subject, String body, String card, long now, boolean payment) {
        String text = plain(subject + "\n" + body);
        if (!WORD.matcher(text).find()) return null;
        Matcher m = NUMBER.matcher(text);
        String best = null;
        int most = 0;
        int from = 0;
        int to = 0;
        int last = 0;
        while (m.find()) {
            String digits = m.group().replaceAll("\\D", "");
            String before = text.substring(Math.max(last, m.start() - 90), m.start());
            String after = text.substring(m.end(), Math.min(text.length(), m.end() + 80));
            last = m.end();
            boolean year = digits.length() == 4 && digits.compareTo("1900") >= 0 && digits.compareTo("2100") <= 0;
            if (year || NOT_A_CODE.matcher(before).find() || MONEY_AFTER.matcher(after).find()) continue;
            boolean said = WORD.matcher(before).find() || IS_YOUR_CODE.matcher(after).find();
            boolean alone = before.matches("(?s)(?:.*\\n)?[ \\t]*") && after.matches("(?s)[ \\t]*(?:\\n.*)?");
            int points = (said ? 4 : 0) + (alone ? 4 : 0) + (digits.length() == 6 ? 3 : 0);
            // a number that no word calls a code and that does not stand alone is something else
            if ((said || (alone && digits.length() == 6)) && points > most) {
                most = points;
                best = digits;
                from = m.start();
                to = m.end();
            }
        }
        if (best == null) return null;
        String near = plain(subject) + "\n" + text.substring(Math.max(0, from - 200), from) + " " + text.substring(to, Math.min(text.length(), to + 60));
        String what = what(near);
        // RedotPay (and Rizon, as far as is known) mails its purchases' codes itself; KAST's own codes are never a purchase's
        return new Found(best, card, what, now, now, payment || (!card.equals("KAST") && what.startsWith("تأكيد")));
    }

    private static final Pattern PAYMENT_TO = Pattern.compile("payment of\\s+((?:[A-Z]{3}\\s?)?[€$£]?\\s?\\d[\\d.,]*(?:\\s?[A-Z]{3})?)\\s+to\\s+([^\\n]{2,40}?)\\s+(?:using|with|by)\\b", CI);
    private static final Pattern PAYMENT = Pattern.compile("payment|transaction|purchase|3-?d.?secure|دفع|شراء", CI);
    private static final Pattern FREEZE = Pattern.compile("freez|تجميد", CI);
    private static final Pattern OUT = Pattern.compile("withdraw|transfer|سحب|تحويل", CI);
    private static final Pattern SIGN_IN = Pattern.compile("log.?in|sign.?in|دخول", CI);

    private static String what(String near) {
        Matcher p = PAYMENT_TO.matcher(near);
        if (p.find()) return "تأكيد دفع \u2066" + p.group(1).trim() + "\u2069 إلى \u2066" + p.group(2).trim() + "\u2069";
        if (FREEZE.matcher(near).find()) return "فك تجميد البطاقة";
        if (OUT.matcher(near).find()) return "سحب أو تحويل";
        if (PAYMENT.matcher(near).find()) return "تأكيد الدفع";
        if (SIGN_IN.matcher(near).find()) return "تسجيل الدخول";
        return "رمز التحقق";
    }

    private static String plain(String s) {
        StringBuilder out = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= '٠' && c <= '٩') out.append((char) ('0' + c - '٠'));
            else if (c >= '۰' && c <= '۹') out.append((char) ('0' + c - '۰'));
            else if (c == '\u00a0' || c == '\r') out.append(' ');
            else if (c != '\u200b' && c != '\u200c' && c != '\u200d' && c != '\u200e' && c != '\u200f' && c != '\u2060' && c != '\ufeff' && c != '\u034f' && c != '\u00ad') out.append(c);
        }
        return out.toString();
    }
}
