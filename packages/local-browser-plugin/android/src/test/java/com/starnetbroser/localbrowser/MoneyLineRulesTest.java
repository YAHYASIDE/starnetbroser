package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.junit.Test;

public class MoneyLineRulesTest {

    private static MoneyLineRules.Row row(String id, double value, String text, String unit, String open) {
        return new MoneyLineRules.Row(id, "🏦 " + id, value, text, unit, open);
    }

    @Test
    public void aCustomersNumberIsAsked() {
        for (String q : new String[] {"57", " 57", "\u0665\u0667", "SL-KIT 57", "kit57", "#57", "057"}) assertEquals(q, 57, MoneyLineRules.codeAsked(q));
        for (String q : new String[] {"33000001", "محمد", "57 محمد", "", "KITP00000123"}) assertEquals(q, 0, MoneyLineRules.codeAsked(q));
    }

    @Test
    public void onlyWhatMoved() {
        List<MoneyLineRules.Row> before = Arrays.asList(row("a", 100, "100", "أوقية", ""), row("b", 5, "5", "$", ""));
        Map<String, Double> moved = MoneyLineRules.moved(before, Arrays.asList(row("a", 80, "80", "أوقية", ""), row("b", 5, "5", "$", ""), row("c", 9, "9", "$", "")));
        assertEquals(1, moved.size());
        assertEquals(-20, moved.get("a"), 0.001);
        assertTrue(MoneyLineRules.moved(Collections.emptyList(), before).isEmpty());
    }

    @Test
    public void movedInWords() {
        assertEquals("▲ 4,500", MoneyLineRules.movedText(4500));
        assertEquals("▼ 12.5", MoneyLineRules.movedText(-12.5));
        assertEquals("▲ 100", MoneyLineRules.movedText(100));
    }

    @Test
    public void whatHeTypes() {
        assertEquals(36000, MoneyLineRules.number("36,000"), 0);
        assertEquals(12.5, MoneyLineRules.number("١٢٫٥"), 0);
        assertTrue(Double.isNaN(MoneyLineRules.number("")));
        assertTrue(Double.isNaN(MoneyLineRules.number("0")));
        assertTrue(Double.isNaN(MoneyLineRules.number("1.2.3")));
    }

    @Test
    public void theDollarsPrice() {
        assertEquals("", MoneyLineRules.usdtRate(43000, Double.NaN, 428));
        assertEquals("\u200F\u20661 USDT\u2069 = \u2066430\u2069 أوقية · متوسطك \u2066428.5\u2069", MoneyLineRules.usdtRate(43000, 100, 428.5));
        assertEquals("\u200F\u20661 USDT\u2069 = \u2066430\u2069 أوقية", MoneyLineRules.usdtRate(43000, 100, Double.NaN));
    }

    @Test
    public void anIconStaysOnTheScreen() {
        assertEquals(900, MoneyLineRules.spot(1f, 1000, 100));
        assertEquals(0, MoneyLineRules.spot(-3f, 1000, 100));
        assertEquals(450, MoneyLineRules.spot(MoneyLineRules.kept(450, 1000, 100), 1000, 100));
        assertEquals(0, MoneyLineRules.spot(1f, 50, 100));
    }

    @Test
    public void oneColumnWhileItFits() {
        assertEquals(9, MoneyLineRules.perColumn(9, 30, 700));
        assertEquals(5, MoneyLineRules.perColumn(9, 45, 300));
        assertEquals(1, MoneyLineRules.perColumn(3, 400, 300));
        assertEquals(1, MoneyLineRules.perColumn(1, 0, 0));
    }

    @Test
    public void aCustomerByAnyPartOfHim() {
        String plain = MoneyLineRules.plainWords("جهاز أحمد 1 demo1@example.com 90011 90000001 👤 فاطمة الزهراء · \u2066+222 90000001\u2069");
        for (String q : new String[] {"احمد", "فاطمه الزهراء", "الزهراء جهاز", "DEMO1", "٩٠٠٠٠٠٠١", "+222 9000 0001", "90011"}) assertTrue(q, MoneyLineRules.matches(q, plain));
        for (String q : new String[] {"", "ا", "زيد", "احمد زيد", "90000002"}) assertTrue(q, !MoneyLineRules.matches(q, plain));
    }

    @Test
    public void whatCameForSeveralPayments() {
        org.junit.Assert.assertArrayEquals(new double[] {69.76, 30.23}, MoneyLineRules.shares(new double[] {30000, 13000}, 99.99), 0.0001);
        org.junit.Assert.assertArrayEquals(new double[] {3.33, 3.33, 3.34}, MoneyLineRules.shares(new double[] {1, 1, 1}, 10), 0.0001);
        org.junit.Assert.assertArrayEquals(new double[] {100}, MoneyLineRules.shares(new double[] {43000}, 100), 0.0001);
    }

    @Test
    public void aReceiptInTheUnitOfItsPlace() {
        assertEquals(28000, MoneyLineRules.receiptAmount(2800, "MRU", "أوقية"), 0);
        assertEquals(12345, MoneyLineRules.receiptAmount(1234.5, "MRU", "أوقية"), 0);
        assertEquals(67500, MoneyLineRules.receiptAmount(67500, "CFA", "فرانك"), 0);
        assertEquals(13500, MoneyLineRules.receiptAmount(67500, "CFA", "سيفا"), 0);
        // not known: he writes it himself
        assertEquals(0, MoneyLineRules.receiptAmount(2800, "MRU", "$"), 0);
        assertEquals(0, MoneyLineRules.receiptAmount(2800, null, "أوقية"), 0);
        assertEquals(0, MoneyLineRules.receiptAmount(0, "MRU", "أوقية"), 0);
    }

    @Test
    public void theNotification() {
        List<MoneyLineRules.Row> rows = Arrays.asList(row("a", 100, "100", "أوقية", "+20"), row("b", 5, "5", "$", null));
        assertEquals("🏦 a \u2066100\u2069 · 🏦 b \u20665\u2069 $", MoneyLineRules.shortText(rows));
        assertEquals("🏦 a: \u2066100\u2069 أوقية (\u2066+20\u2069 لم تؤكدها)\n🏦 b: \u20665\u2069 $", MoneyLineRules.longText(rows));
    }
}
