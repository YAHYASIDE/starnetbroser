package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class AlertCryptoTest {

    private static final String KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
    // sealed by the app's own code (WebCrypto AES-GCM, as lib/deviceSyncCrypto.ts sealText)
    private static final String IV = "AQIDBAUGBwgJCgsM";
    private static final String DATA = "AVBrz5xyh3vIIBwY6DeoyttHIdfudT7kDEt+d+bvkJHB/G+erRrK9m2VCrZVbk9fGAGM5OqW1QEUkDAZn4L0BlCwGGU=";

    @Test
    public void opensWhatTheAppSealed() {
        assertEquals("{\"note\":\"الطبق لا يتصل\",\"level\":\"urgent\"}", AlertCrypto.open(IV, DATA, KEY));
    }

    @Test
    public void aWrongKeyOrDamagedDataOpensNothing() {
        assertNull(AlertCrypto.open(IV, DATA, KEY.replace('0', '1')));
        assertNull(AlertCrypto.open(IV, "AAAA" + DATA.substring(4), KEY));
        assertNull(AlertCrypto.open(IV, DATA, "short"));
        assertNull(AlertCrypto.open(IV, "not base64 !", KEY));
    }

    @Test
    public void theNotificationSaysHowUrgentAndFromWhom() {
        assertEquals("🔴 مستعجل - 🚩 تحذير من المندوب الحسين\n📡 DEMO 1\n📝 لا يتصل", AlertCrypto.repFlagText("urgent", " الحسين ", "DEMO 1", "لا يتصل"));
        assertEquals("🟡 🚩 تنبيه من المسؤول 2\n📡 DEMO 1\n📝 بطيء", AlertCrypto.teamFlagText(null, "المسؤول 2", "DEMO 1", "بطيء"));
        assertTrue(AlertCrypto.teamFlagText("normal", "", "x", "y").contains("تنبيه من مسؤول"));
    }

    @Test
    public void chatNotificationsAsTheAppSaysThem() {
        assertEquals("💬 الحسين: السلام", AlertCrypto.chatText(" الحسين ", " السلام ", false, false, null));
        assertEquals("💬 المسؤول 2: 📷 صورة", AlertCrypto.chatText("المسؤول 2", "", true, false, null));
        assertEquals("💬 المسؤول 2: 🎤 رسالة صوتية", AlertCrypto.chatText("المسؤول 2", "", false, true, null));
        assertEquals("💬 رسالة: 📡 DEMO 1", AlertCrypto.chatText(null, null, false, false, "DEMO 1"));
        assertEquals("💬 YAHYA: 📞 مكالمة صوتية", AlertCrypto.chatText("YAHYA", "📞 مكالمة صوتية", false, false, null));
        assertEquals("001700000000000", AlertCrypto.atKey(1700000000000L));
    }

    @Test
    public void onlyWhatCameAfterTheAppLooked() {
        assertTrue(AlertCrypto.isNewSince(10_000, 8_000));
        assertTrue(AlertCrypto.isNewSince(10_000, 12_000)); // a few seconds of clock slack
        assertFalse(AlertCrypto.isNewSince(10_000, 20_000));
        assertTrue(AlertCrypto.isNewSince(0, 20_000));
    }

    @Test
    public void theLookGapIsThreeMinutesAndNeverUnderOneOrOverTen() {
        assertEquals(180_000L, AlertCrypto.everyMs(0));
        assertEquals(120_000L, AlertCrypto.everyMs(120_000));
        assertEquals(60_000L, AlertCrypto.everyMs(5_000));
        assertEquals(600_000L, AlertCrypto.everyMs(3_600_000));
    }

    @Test
    public void aQueryCostsAtLeastOneRead() {
        assertEquals(1, AlertCrypto.readsOf(0));
        assertEquals(7, AlertCrypto.readsOf(7));
        assertEquals("20261211", AlertCrypto.dayKey(1_797_000_000_000L, java.util.TimeZone.getTimeZone("UTC")));
    }

    @Test
    public void whatItSealsItOpens() {
        String key = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
        for (String text : new String[] { "", "a", "{\"code\":\"482913\",\"what\":\"تأكيد الدفع\"}" }) {
            String[] sealed = AlertCrypto.seal(text, key);
            assertEquals(text, AlertCrypto.open(sealed[0], sealed[1], key));
            assertEquals(null, AlertCrypto.open(sealed[0], sealed[1], key.replace("00", "01")));
            assertFalse(sealed[0].equals(AlertCrypto.seal(text, key)[0]));
        }
        for (int n = 0; n < 5; n++) {
            byte[] some = java.util.Arrays.copyOf(new byte[] { -1, 0, 127, -128 , 7 }, n);
            assertEquals(java.util.Base64.getEncoder().encodeToString(some), AlertCrypto.toBase64(some));
        }
        assertEquals(null, AlertCrypto.seal("a", "00"));
    }
}
