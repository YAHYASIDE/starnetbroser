package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import org.json.JSONArray;
import org.junit.Test;

public class BinanceWatchTest {

    private static final long NOW = ReceiptRead.millis("2026-12-31T11:34:00");

    private static BinanceWatch.Withdrawal screen(long now, String... words) {
        return BinanceWatch.screen(Arrays.asList(words), now);
    }

    @Test
    public void hisScreen() {
        BinanceWatch.Withdrawal w = screen(NOW, "جاري مُعالجة السحب", "45 USDT", "الوقت المُقدّر للانتهاء:", "2026/12/31 11:36:41", "ستتلقى بريداً إلكترونياً بمُجرّد الانتهاء من السحب.عرض السجل للحصول على آخر التحديثات.", "سجل العرض");
        assertEquals(45, w.amount, 0);
        assertEquals(ReceiptRead.millis("2026-12-31T11:36:41"), w.ends);
        assertEquals(1250.5, screen(NOW, "جاري معالجة السحب", "\u2066USDT\u2069", "\u20661,250.50\u2069").amount, 0);
        assertEquals(45, screen(NOW, "Withdrawal Processing", "45", "USDT", "Estimated completion time: 2026-12-31 11:36:41").amount, 0);
    }

    @Test
    public void otherPagesSayNothing() {
        assertNull(screen(NOW, "سحب", "الحد الأدنى 10 USDT", "المتاح 405.21 USDT", "سحب"));
        assertNull(screen(NOW, "تفاصيل السحب", "45 USDT", "مكتمل", "2026-12-20 10:00:00"));
        assertNull(screen(NOW, "USDT", "المحفظة", "405.21"));
        assertNull(screen(NOW, "جاري معالجة السحب"));
        assertNull("two amounts", screen(NOW, "Withdrawal Processing", "45 USDT", "20 USDT"));
        assertNull("yesterday's", screen(NOW, "جاري معالجة السحب", "45 USDT", "2026/12/30 11:36:41"));
        assertNull(BinanceWatch.screen(null, NOW));
        assertTrue(BinanceWatch.isBinance("com.binance.dev"));
        assertFalse(BinanceWatch.isBinance("com.whatsapp"));
        assertFalse(BinanceWatch.isBinance(null));
    }

    @Test
    public void itsNotification() {
        BinanceWatch.Withdrawal w = BinanceWatch.notice("USDT Withdrawal Successful", "You have successfully withdrawn 44.99 USDT at 2026-12-31 11:36:30 (UTC). If you do not recognize this activity, please contact us.", "n1", NOW);
        assertEquals(44.99, w.amount, 0);
        assertNotNull(BinanceWatch.notice("تم السحب بنجاح", "لقد سحبت 45 USDT بنجاح", "n2", NOW));
        assertNull(BinanceWatch.notice("USDT Deposit Successful", "You have successfully deposited 10 USDT. Withdraw any time.", "n3", NOW));
        assertNull(BinanceWatch.notice("USDT Withdrawal Failed", "Your withdrawal of 45 USDT was not completed", "n4", NOW));
        assertNull(BinanceWatch.notice("BTC up 5%", "BTC passed 65000 USDT", "n5", NOW));
    }

    @Test
    public void eachOneIsAskedAboutOnce() throws Exception {
        JSONArray seen = new JSONArray();
        String[] page = {"جاري معالجة السحب", "45 USDT", "2026/12/31 11:36:41"};
        assertTrue(BinanceWatch.isNew(seen, screen(NOW, page)));
        assertFalse(BinanceWatch.isNew(seen, screen(NOW + 5_000, page)));
        assertFalse(BinanceWatch.isNew(seen, screen(NOW + 20 * 60_000L, page)));
        // its notification, without the fee; then the same one read again
        assertFalse(BinanceWatch.isNew(seen, BinanceWatch.notice("USDT Withdrawal Successful", "withdrawn 44.99 USDT", "n1", NOW + 180_000L)));
        assertFalse(BinanceWatch.isNew(seen, BinanceWatch.notice("USDT Withdrawal Successful", "withdrawn 44.99 USDT", "n1", NOW + 180_000L)));
        // a second real one of the same amount
        assertTrue(BinanceWatch.isNew(seen, screen(NOW + 30 * 60_000L, "جاري معالجة السحب", "45 USDT", "2026/12/31 12:06:41")));
        assertFalse(BinanceWatch.isNew(seen, BinanceWatch.notice("USDT Withdrawal Successful", "withdrawn 45 USDT", "n2", NOW + 33 * 60_000L)));
        // one never seen on the screen
        assertTrue(BinanceWatch.isNew(seen, BinanceWatch.notice("USDT Withdrawal Successful", "withdrawn 45 USDT", "n3", NOW + 60 * 60_000L)));
        // days later the list is empty again
        assertTrue(BinanceWatch.isNew(seen, screen(NOW + 4 * 86_400_000L, "جاري معالجة السحب", "45 USDT")));
        assertEquals(1, seen.length());
    }
}
