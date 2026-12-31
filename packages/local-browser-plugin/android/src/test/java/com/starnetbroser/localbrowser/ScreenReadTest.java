package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

/** 👁 What «كلاص» copies from a screen: the data, never the talk. */
public class ScreenReadTest {

    private static String pick(String... lines) {
        List<ScreenRead.Item> items = ScreenRead.pick(Arrays.asList(lines));
        return items.toString();
    }

    @Test
    public void aChatWithACustomersDetails() {
        assertEquals("[mail:demo.user@example.com, name:Demo Personne, phone:22000001, kit:KIT000DEMO123, mail:other@example.com, mail:first@example.com]",
            pick("زبون تجريبي", "متصل الآن", "first@example.com\nالزبون غير معروف لنضيفهم", "17:01", "other@example.com\nالزبون غير معروف لنضيفهم", "17:02",
                "KIT000DEMO123", "17:05", "22000001", "17:05", "Demo Personne", "17:05", "demo.user@example.com", "17:06", "Type a message"));
    }

    @Test
    public void onlyTheDataOutOfASentence() {
        assertEquals("[phone:33000001]", pick("السلام عليكم، اتصل بي على 33000001 غدًا الساعة 10:30"));
        assertEquals("[]", pick("دفعت 36,000 أوقية يوم 2026-12-30", "المبلغ 1500.50", "شكرا اخي", "نعم تمام"));
        assertEquals("[]", pick("https://example.com/a/22000001/b"));
        assertEquals("[]", pick("20261230123456789012"));
    }

    @Test
    public void phones() {
        assertEquals("[phone:+22222000001]", pick("+222 22 00 00 01"));
        assertEquals("[phone:22000001]", pick("‎٢٢٠٠٠٠٠١"));
        assertEquals("+22370000001", ScreenRead.phone("0022370000001"));
        assertNull(ScreenRead.phone("12345678"));
        // the same number with and without its country is one
        assertEquals("[phone:22000001]", pick("+222 22000001", "22000001"));
    }

    @Test
    public void codesAndSerials() {
        assertEquals("[code:482913]", pick("482913"));
        assertEquals("[code:4829]", pick("رمز التحقق هو 4829 لا تشاركه"));
        assertEquals("[code:DemoPass-1]", pick("DemoPass-1"));
        assertEquals("[]", pick("عندي 4829 رسالة"));
        assertEquals("[sn:4PBA0000DEMO]", pick("SN: 4PBA0000DEMO"));
        assertEquals("[sn:ACC-0000001-00001-1]", pick("Account ACC-0000001-00001-1"));
        assertEquals("[kit:KIT00DEMO001]", pick("kit 00demo001"));
    }

    @Test
    public void aPasswordWithASignIsOneCodeNotASerial() {
        assertEquals("[code:A0011223344#]", pick("A0011223344#"));
        assertEquals("[code:A0011223344#, mail:demo.user@example.com]", pick("demo.user@example.com", "17:17", "A0011223344#", "17:17"));
        assertEquals("[sn:4PBA0000DEMO]", pick("4PBA0000DEMO"));
    }

    @Test
    public void oneGmailBoxAndASlipOfALetter() {
        assertEquals("demouser1@gmail.com", ScreenRead.key(new ScreenRead.Item(ScreenRead.MAIL, "Demo.User1+x@Gmail.com")));
        assertEquals("demo.user1@example.com", ScreenRead.key(new ScreenRead.Item(ScreenRead.MAIL, "Demo.User1@example.com")));
        assertEquals(0, DeviceIndex.distance("demouser1", "demouser1", 2));
        assertEquals(1, DeviceIndex.distance("demouser1", "demouser", 2));
        assertEquals(2, DeviceIndex.distance("demouser1", "demouesr1", 2));
        assertTrue(DeviceIndex.distance("demouser1", "otherbox9", 2) > 2);
    }

    @Test
    public void namesOnlyBesideTheData() {
        assertEquals("[]", pick("Demo Personne", "كيف حالك"));
        assertEquals("[phone:22000001, name:محمد عبد الله]", pick("محمد عبد الله", "22000001"));
        assertEquals("[name:احمد]", pick("الاسم: احمد"));
        assertEquals("[phone:22000001]", pick("Voice call", "22000001", "Forwarded", "شكرا جزيلا", "الحمد لله"));
        assertEquals("[phone:22000001, name:Demo]", pick("Demo", "22000001"));
        assertFalse(ScreenRead.isName("الزبون غير معروف لنضيفهم"));
        assertFalse(ScreenRead.isName("إلى المندوب"));
        assertTrue(ScreenRead.isName("سيدي محمد ولد أحمد"));
    }

    @Test
    public void copyAllAndKeys() {
        List<ScreenRead.Item> items = ScreenRead.pick(Arrays.asList("KIT00DEMO001", "22000001"));
        assertEquals("KIT00DEMO001\n22000001", ScreenRead.all(items));
        assertEquals("00DEMO001", ScreenRead.key(items.get(1)));
        assertEquals("22000001", ScreenRead.key(new ScreenRead.Item(ScreenRead.PHONE, "+22222000001")));
        assertEquals("ينتهي الليلة", ScreenRead.daysLabel(1));
        assertEquals("5 يومًا متبقٍ", ScreenRead.daysLabel(6));
        assertEquals("منتهٍ منذ 3 يومًا", ScreenRead.daysLabel(-3));
    }

    @Test
    public void aCardsLastFourAreNoCode() {
        assertEquals("[]", pick("Card number", "**** **** ****", "0001"));
        assertEquals("[]", pick("Card ending in", "0001"));
        assertEquals("[code:4821]", pick("كيف حالك", "4821"));
        assertEquals("[code:482913]", pick("Card", "482913"));
    }
}
