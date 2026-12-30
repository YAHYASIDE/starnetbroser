package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class PhoneEyesTest {
    private static final String WA = "com.whatsapp";
    private static final String STARLINK = "com.starlink.mobile";

    private static PhoneEyes.Node words(String text) {
        PhoneEyes.Node n = new PhoneEyes.Node();
        n.text = text;
        return n;
    }

    private static PhoneEyes.Node button(String desc, String id, PhoneEyes.Node... kids) {
        PhoneEyes.Node n = new PhoneEyes.Node();
        n.press = true;
        n.desc = desc;
        n.id = id;
        n.kids.addAll(Arrays.asList(kids));
        return n;
    }

    private static PhoneEyes.Node box(String hint, String text) {
        PhoneEyes.Node n = new PhoneEyes.Node();
        n.edit = true;
        n.hint = hint;
        n.text = text;
        return n;
    }

    private static PhoneEyes.Seen page(String app, PhoneEyes.Node... kids) {
        PhoneEyes.Node root = new PhoneEyes.Node();
        root.kids.addAll(Arrays.asList(kids));
        return PhoneEyes.look(Collections.singletonList(root), app);
    }

    private static String all(PhoneEyes.Seen s) {
        return String.join("\n", s.lines);
    }

    @Test
    public void aChatReadsInOrderWithNumbers() {
        PhoneEyes.Node list = new PhoneEyes.Node();
        list.scroll = true;
        list.kids.add(words("أريد جهازًا جديدًا، رقمي 22000001"));
        PhoneEyes.Seen s = page(WA, button("", "back"), button("", "", words("زبون تجريبي"), words("متصل الآن")), list, box("مراسلة", ""), button("إرسال", "send"));
        assertEquals("[1] زر «أيقونة back»\n[2] زر «زبون تجريبي · متصل الآن»\n[3] قائمة تتحرك\nأريد جهازًا جديدًا، رقمي 22000001\n[4] خانة «مراسلة» = «»\n[5] زر «إرسال»", all(s));
        assertFalse(s.hid);
        assertEquals("إرسال", s.get(5).name);
        assertNull(s.get(6));
        assertNull(s.get(0));
    }

    @Test
    public void aButtonInsideARowHasItsOwnNumber() {
        PhoneEyes.Seen s = page("com.demo", button("", "", words("جهاز 1"), button("تعديل", "")));
        assertEquals("[1] زر «جهاز 1»\n  [2] زر «تعديل»", all(s));
    }

    @Test
    public void aPageThatIsOneButtonStillShowsItsWords() {
        PhoneEyes.Node[] many = new PhoneEyes.Node[20];
        for (int i = 0; i < many.length; i++) many[i] = words("سطر " + i);
        assertTrue(all(page("com.demo", button("", "", many))).contains("\n  سطر 19"));
    }

    @Test
    public void codesCardsAndKeysNeverLeave() {
        assertEquals("رمز التحقق •••", PhoneEyes.safe("رمز التحقق 482913"));
        assertEquals("Your Starlink verification code is •••.", PhoneEyes.safe("Your Starlink verification code is 482913."));
        assertEquals("•••-كود واتساب: لا تشارك هذا الكود", PhoneEyes.safe("482-913-كود واتساب: لا تشارك هذا الكود"));
        assertEquals("بطاقتي ••••", PhoneEyes.safe("بطاقتي 4111 1111 1111 1111"));
        assertEquals("CVV •••", PhoneEyes.safe("CVV 123"));
        assertEquals("•••", PhoneEyes.safe("sk-ant-demo-000_111"));
        // the code alone on the next line, and as a button to copy
        PhoneEyes.Seen s = page("com.google.android.apps.messaging", words("رمزك هو"), words("482913"), button("482 913", ""));
        assertEquals("رمزك هو\n•••\n[1] زر «•••»", all(s));
        s = page("com.google.android.apps.messaging", words("رمز الدخول"), words("482913"), words("صالح 5 دقائق"));
        assertEquals("رمز الدخول\n•••\nصالح 5 دقائق", all(s));
        assertTrue(s.hid);
    }

    @Test
    public void hisWorkStaysReadable() {
        for (String line : new String[] { "كود الواي فاي DemoPass-1", "كلمة السر 12345678", "دفعة 5000 أوقية", "22000001", "KIT00DEMO001", "رقم العملية 10000000000000001", "كود الإيميل 12345678" }) assertEquals(line, PhoneEyes.safe(line));
        assertFalse(PhoneEyes.secretIn(Arrays.asList("زبون تجريبي", "22000001", "5000")));
    }

    @Test
    public void aCardPageOfABankHidesEveryGroup() {
        PhoneEyes.Seen s = page("com.kastfinance.app", words("Card number"), words("4111"), words("1111"), words("1111"), words("1111"), words("CVV"), words("123"), words("Balance 52.10"));
        assertEquals("Card number\n•••\n•••\n•••\n•••\nCVV\n•••\nBalance 52.10", all(s));
    }

    @Test
    public void passwordBoxes() {
        PhoneEyes.Node pass = box("Password", "••••••");
        pass.secret = true;
        PhoneEyes.Seen s = page(STARLINK, pass, box("Card number", "4111"), box("رمز التحقق", "482913"));
        assertEquals("[1] خانة كلمة سر «Password» = «•••»\n[2] خانة سرية «Card number» - يملؤها هو\n[3] خانة سرية «رمز التحقق» - يملؤها هو", all(s));
        assertNull(PhoneEyes.never(s.get(1), s)); // a device's password: it may write it
        assertNotNull(PhoneEyes.never(s.get(2), s));
        assertNotNull(PhoneEyes.never(s.get(3), s));
        s = page("com.demo.bankily", pass);
        assertNotNull(PhoneEyes.never(s.get(1), s));
    }

    private static String asks(String app, PhoneEyes.Node n) {
        PhoneEyes.Seen s = page(app, n);
        return PhoneEyes.asks(s.get(1), s);
    }

    @Test
    public void itAsksBeforeDeletingSendingBuying() {
        assertEquals(PhoneEyes.SEND, asks(WA, button("إرسال", "send")));
        assertEquals(PhoneEyes.SEND, asks(WA, button("", "send")));
        assertEquals(PhoneEyes.SEND, asks(WA, button("مكالمة صوتية", "")));
        assertEquals(PhoneEyes.SEND, asks(WA, button("Send", "")));
        assertEquals(PhoneEyes.DELETE, asks(WA, button("حذف المحادثة", "")));
        assertEquals(PhoneEyes.DELETE, asks("com.android.settings", button("إلغاء التثبيت", "")));
        assertEquals(PhoneEyes.DELETE, asks(STARLINK, button("Cancel service", "")));
        assertEquals(PhoneEyes.BUY, asks(STARLINK, button("Place order", "")));
        assertEquals(PhoneEyes.BUY, asks(STARLINK, button("تأكيد", "")));
        assertEquals(PhoneEyes.UNKNOWN, asks(WA, button("", "")));
        // opening things is free
        for (String name : new String[] { "المحادثات", "حفظ", "إضافة", "جهة اتصال جديدة", "Settings", "Search", "Billing", "Recalled", "إلغاء" }) assertNull(name, asks(WA, button(name, "")));
        assertNull(asks(WA, button("", "", words("زبون تجريبي"), words("أرسل لي الحساب من فضلك يا أخي متى ينتهي الاشتراك"))));
        assertNull(asks("com.demo", button("", "")));
    }

    @Test
    public void okOfAQuestionIsWhatTheQuestionSays() {
        PhoneEyes.Seen s = page("com.demo", words("حذف هذا الزبون؟"), button("موافق", ""), button("لا", ""));
        assertEquals(PhoneEyes.DELETE, PhoneEyes.asks(s.get(1), s));
        assertNull(PhoneEyes.asks(s.get(2), s));
        s = page("com.demo", words("تم الحفظ"), button("موافق", ""));
        assertNull(PhoneEyes.asks(s.get(1), s));
    }

    @Test
    public void aBanksMoneyIsHisHand() {
        PhoneEyes.Seen s = page("com.demo.bankily", button("تحويل", ""), button("5", ""), button("العمليات", ""));
        assertNotNull(PhoneEyes.never(s.get(1), s));
        assertNotNull(PhoneEyes.never(s.get(2), s));
        assertNull(PhoneEyes.never(s.get(3), s));
    }

    @Test
    public void theQuestionShowsWhatWillGo() {
        PhoneEyes.Seen s = page(WA, box("مراسلة", "اشتراكك ينتهي غدًا"), button("إرسال", "send"));
        String q = PhoneEyes.question(PhoneEyes.SEND, s.get(2), s, "واتساب");
        assertTrue(q, q.contains("في واتساب") && q.contains("إرسال") && q.contains("اشتراكك ينتهي غدًا"));
    }
}
