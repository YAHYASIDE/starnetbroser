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
    public void theNotification() {
        List<MoneyLineRules.Row> rows = Arrays.asList(row("a", 100, "100", "أوقية", "+20"), row("b", 5, "5", "$", null));
        assertEquals("🏦 a \u2066100\u2069 · 🏦 b \u20665\u2069 $", MoneyLineRules.shortText(rows));
        assertEquals("🏦 a: \u2066100\u2069 أوقية (\u2066+20\u2069 لم تؤكدها)\n🏦 b: \u20665\u2069 $", MoneyLineRules.longText(rows));
    }
}
