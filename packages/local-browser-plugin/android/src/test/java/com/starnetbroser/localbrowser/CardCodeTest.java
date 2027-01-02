package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

// Made-up mails and codes, in the shapes card companies use.
public class CardCodeTest {

    private static String mail(String from, String subject, String snippet, String mime, String body) {
        try {
            String data = java.util.Base64.getUrlEncoder().encodeToString(body.getBytes("UTF-8"));
            JSONArray headers = new JSONArray().put(new JSONObject().put("name", "From").put("value", from)).put(new JSONObject().put("name", "Subject").put("value", subject));
            return new JSONObject().put("internalDate", "5000").put("snippet", snippet)
                .put("payload", new JSONObject().put("headers", headers).put("mimeType", mime).put("body", new JSONObject().put("data", data))).toString();
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static CardCode.Found read(String from, String subject, String body) {
        return CardCode.inMail(mail(from, subject, "", "text/plain", body), 7);
    }

    private static final String KAST = "KAST <no-reply@kast.example>";
    private static final String REDOT = "RedotPay <no-reply@redotpay.com>";

    private static void is(String code, String card, String what, CardCode.Found f) {
        assertNotNull(f);
        assertEquals(code + "|" + card + "|" + what, f.code + "|" + f.card + "|" + f.what);
        assertEquals(7, f.at);
    }

    @Test
    public void everyCodeOfTheTwoCards() {
        is("482913", "KAST", "رمز التحقق", read(KAST, "Your KAST verification code", "Hi,\n\n482913\n\nThis code expires in 10 minutes."));
        is("482913", "KAST", "رمز التحقق", read(KAST, "482913 is your KAST verification code", "Never share it. © 2026 KAST"));
        is("482913", "KAST", "فك تجميد البطاقة", read(KAST, "Unfreeze your card", "Use this code to unfreeze your card ending in 7932: 482913"));
        is("482913", "KAST", "تسجيل الدخول", read(KAST, "رمز تسجيل الدخول", "رمزك هو ٤٨٢٩١٣ صالح لمدة 10 دقائق"));
        is("073215", "RedotPay", "تأكيد الدفع", read(REDOT, "Transaction verification", "Card 5321 is paying 25.00 USD at DEMO SHOP.\nVerification code: 073215\nValid for 5 minutes. Ref 99887766"));
        is("073215", "RedotPay", "سحب أو تحويل", read(REDOT, "[RedotPay] Withdrawal", "Your verification code is 073 215. Amount 1200 USDT"));
        is("4821", "RedotPay", "رمز التحقق", read(REDOT, "RedotPay", "Your code: 4821"));
    }

    @Test
    public void theCardCompanysNoReply() {
        String body = "Please confirm your payment of €0.00 to STARLINK INTERNET using the following code: 123456";
        is("123456", "البطاقة", "تأكيد دفع \u2066€0.00\u2069 إلى \u2066STARLINK INTERNET\u2069", read("no-reply@processor.example", "STARLINK INTERNET", body));
        is("123456", "KAST", "تأكيد دفع \u2066$12.50\u2069 إلى \u2066DEMO SHOP\u2069", read("no-reply@processor.example", "DEMO SHOP", body.replace("€0.00", "$12.50").replace("STARLINK INTERNET", "DEMO SHOP") + "\nKAST card"));
    }

    @Test
    public void digitsInBoxesAndHiddenCharacters() {
        StringBuilder html = new StringBuilder("<html><style>.a{color:#123456}</style><p>Your verification code</p><table><tr>");
        for (char c : "482913".toCharArray()) html.append("\n      <td style=\"width:40\">").append(c).append("</td>");
        html.append("</tr></table><p>Card ending in 7932</p></html>");
        is("482913", "RedotPay", "رمز التحقق", CardCode.inMail(mail(REDOT, "RedotPay", "", "text/html", html.toString()), 7));
        is("482913", "RedotPay", "رمز التحقق", read(REDOT, "RedotPay", "Your code:\u200b \u200e482913\u200c"));
        is("482913", "RedotPay", "رمز التحقق", CardCode.inMail(mail(REDOT, "RedotPay", "Your code is 482913", "image/png", ""), 7));
    }

    @Test
    public void mailWithoutACode() {
        assertNull(read(KAST, "Your payment was declined", "Amount: $43.45, card ending in 7932 at STARLINK INTERNET 482913"));
        assertNull(read(KAST, "You received dollars", "You received $1250 from DEMO on 2026-12-31 14:30"));
        assertNull(read(REDOT, "Happy new year 2027", "Use promo code 202700 and win 100000 points"));
        assertNull(read(REDOT, "Your PIN was changed", "Card ending in 7932. If it was not you call +85212345678"));
        assertNull(read(REDOT, "Security code", "The security code of your card 5321 was viewed at 2026."));
        assertNull(CardCode.inMail("not json", 7));
    }

    @Test
    public void onlyTheirMailIsOpened() {
        assertTrue(CardCode.worthReading(mail(KAST, "x", "", "text/plain", "")));
        assertTrue(CardCode.worthReading(mail("no-reply@processor.example", "DEMO SHOP", "Please confirm the following payment", "text/plain", "")));
        assertFalse(CardCode.worthReading(mail("Starlink <no-reply@starlink.com>", "Your code", "Your verification code is 111111", "text/plain", "")));
        // the address decides, not the name written beside it
        assertFalse(CardCode.worthReading(mail("RedotPay <hello@redotpay-support.com>", "Code", "code 111111", "text/plain", "")));
        assertNull(read("RedotPay <hello@redotpay.vip>", "Your code", "Your code: 111111"));
        assertNull(read("Starlink <no-reply@starlink.com>", "Your code", "Your code: 111111"));
        assertEquals("RedotPay", CardCode.cardOf("<a@mail.redotpay.com>"));
        assertFalse(CardCode.worthReading("no"));
    }

    @Test
    public void fromANotification() {
        is("482913", "KAST", "رمز التحقق", CardCode.inNotice("com.google.android.gm", false, "KAST", "Your KAST verification code\n482913", 7));
        is("482913", "RedotPay", "رمز التحقق", CardCode.inNotice("com.redotpay", false, "Security", "Your code is 482913", 7));
        is("482913", "RedotPay", "رمز التحقق", CardCode.inNotice("com.whatsapp", true, "RedotPay", "482913 is your verification code.", 7));
        is("123456", "البطاقة", "تأكيد دفع \u2066€0.00\u2069 إلى \u2066STARLINK INTERNET\u2069", CardCode.inNotice("com.google.android.gm", false, "no-reply",
            "STARLINK INTERNET Please confirm your payment of €0.00 to STARLINK INTERNET using the following code: 123456", 7));
        assertNull(CardCode.inNotice("com.whatsapp", true, "Demo", "confirm your payment KAST code 482913", 7));
        assertNull(CardCode.inNotice("com.google.android.gm", false, "Demo", "Your code is 482913", 7));
        assertNull(CardCode.inNotice("com.kast.app", false, "تم رفض البطاقة", "تم رفض دفعتك البالغة USD 43.45 إلى STARLINK INTERNET باستخدام البطاقة 7932.", 7));
        assertNull(CardCode.inNotice(null, false, null, null, 7));
    }

    /** His Dec 31 2026 screenshot: «One Time Passcode» of the company that checks the purchases. */
    @Test
    public void theOneTimePasscodeMail() {
        String from = "Apata <no-reply@apata.io>";
        String html = "<html><body><img alt=\"apata\"><p>Please confirm\n      your payment of USD\n 0.00 to STARLINK\n INTERNET using the code\n      <b>123456</b></p><a href=\"https://www.apata.com\">www.apata.com</a></body></html>";
        String mail = mail(from, "One Time Passcode", "", "text/html", html);
        assertTrue(CardCode.worthReading(mail));
        CardCode.Found f = CardCode.inMail(mail, 7);
        is("123456", "البطاقة", "تأكيد دفع \u2066USD 0.00\u2069 إلى \u2066STARLINK INTERNET\u2069", f);
        assertTrue(f.payment);
        assertEquals("pay", f.kind());
        // the same words from a sender never seen before
        assertTrue(CardCode.worthReading(mail("no-reply@other.example", "One Time Passcode", "", "text/plain", "")));
        assertNotNull(CardCode.inMail(mail("no-reply@other.example", "One Time Passcode", "", "text/html", html), 7));
        // a one-time code of anything else is opened and left alone
        assertNull(read("no-reply@other.example", "One Time Passcode", "Your one time passcode is 123456"));
        assertNull(read("Apata <no-reply@apata.io.example.com>", "One Time Passcode", "Your code is 123456"));
    }

    @Test
    public void aPurchasesCodeIsNotTheCardsOwn() {
        assertFalse(read(KAST, "Your KAST verification code", "482913 is your code").payment);
        assertEquals("kast", read(KAST, "Your KAST verification code", "482913 is your code").kind());
        assertTrue(read(REDOT, "Transaction verification", "Verification code: 073215 for your purchase").payment);
        assertFalse(read(REDOT, "Login", "Your login code: 073215").payment);
        assertEquals(3, read(REDOT, "Login", "Your login code: 073215").sentAt(3).sent);
    }

    /** «هناك أيضًا رموز تأتي من Rizon»: its real mail was not seen, so its name is enough too. */
    @Test
    public void rizonsCodes() {
        String said = "Your verification code is 482913. It expires in 10 minutes.";
        is("482913", "Rizon", "رمز التحقق", read("Rizon <no-reply@rizon.app>", "Verification code", said));
        is("482913", "Rizon", "رمز التحقق", read("no-reply@mail.getrizon.example", "Code", said));
        is("482913", "Rizon", "تسجيل الدخول", read("Rizon <no-reply@wallet-codes.example>", "482913 is your login code", "Enter it in the app"));
        is("482913", "Rizon", "تسجيل الدخول", read("<no-reply@wallet-codes.example>", "Your login code for Rizon", "482913"));
        assertEquals("rizon", read("Rizon <no-reply@rizon.app>", "Code", said).kind());
        assertTrue(read("Rizon <no-reply@rizon.app>", "Confirm your purchase", "Purchase code: 482913").payment);
        assertTrue(CardCode.worthReading(mail("Rizon <a@wallet-codes.example>", "x", "", "text/plain", "")));
        is("482913", "Rizon", "رمز التحقق", CardCode.inNotice("com.rizon.app", false, "Security", said, 7));
        is("482913", "Rizon", "رمز التحقق", CardCode.inNotice("com.google.android.gm", false, "Rizon", said, 7));
        for (String other : new String[] { "Verizon <no-reply@verizon.com>", "Horizon <a@horizon.example>", "Demo <a@my.verizon.com>" }) assertNull(read(other, "Your code", said));
        assertNull(CardCode.inNotice("com.verizon.app", false, "Security", said, 7));
        assertEquals("", CardCode.appOf("com.verizon.messaging"));
        assertEquals("rizon", CardCode.appOf("com.rizon.app"));
    }
}
