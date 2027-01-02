package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class CardPickListTest {

    private static final long DAY = CardPickList.DAY_MS;
    private static final long NOW = 20_000 * DAY + 10 * 60 * 60 * 1000;

    private static CardPickList.Row row(int index, long usedAt, int devices) {
        return new CardPickList.Row(index, usedAt, devices, false);
    }

    private static List<Integer> ids(List<CardPickList.Row> rows) {
        List<Integer> out = new ArrayList<>();
        for (CardPickList.Row r : rows) out.add(r.index);
        return out;
    }

    @Test
    public void lastUsedOnTopRestFolded() {
        CardPickList.Split s = CardPickList.split(Arrays.asList(
            row(0, 0, 90), row(1, NOW - 40 * DAY, 0), row(2, NOW - DAY, 0), row(3, NOW - 1000, 0),
            row(4, NOW - 3 * DAY, 1), row(5, NOW - 2 * DAY, 1), row(6, 0, 5)), NOW);
        assertEquals(Arrays.asList(3, 2, 5, 4), ids(s.top));
        assertEquals(Arrays.asList(1, 0, 6), ids(s.rest));
    }

    @Test
    public void neverMoreThanFiveOnTop() {
        List<CardPickList.Row> rows = new ArrayList<>();
        for (int i = 0; i < 14; i++) rows.add(row(i, NOW - i * 1000L - 1, 0));
        CardPickList.Split s = CardPickList.split(rows, NOW);
        assertEquals(Arrays.asList(0, 1, 2, 3, 4), ids(s.top));
        assertEquals(9, s.rest.size());
    }

    @Test
    public void beforeAnyUseTheCardsWithMostDevices() {
        CardPickList.Split s = CardPickList.split(Arrays.asList(row(0, 0, 0), row(1, 0, 2), row(2, 0, 30), row(3, 0, 0), row(4, 0, 7)), NOW);
        assertEquals(Arrays.asList(2, 4, 1), ids(s.top));
        assertEquals(Arrays.asList(0, 3), ids(s.rest));
    }

    @Test
    public void expiredLastAndAShortListIsNotFolded() {
        CardPickList.Row old = new CardPickList.Row(0, NOW - 1, 50, true);
        CardPickList.Split shortList = CardPickList.split(Arrays.asList(old, row(1, 0, 0), row(2, 0, 0)), NOW);
        assertEquals(Arrays.asList(1, 2, 0), ids(shortList.top));
        assertTrue(shortList.rest.isEmpty());
        CardPickList.Split longList = CardPickList.split(Arrays.asList(old, row(1, 0, 0), row(2, 0, 0), row(3, 0, 0), row(4, 0, 0)), NOW);
        assertEquals(Arrays.asList(1, 2, 3), ids(longList.top));
        assertEquals(Arrays.asList(4, 0), ids(longList.rest));
        List<CardPickList.Row> allOld = new ArrayList<>();
        for (int i = 0; i < 6; i++) allOld.add(new CardPickList.Row(i, 0, 0, true));
        assertEquals(6, CardPickList.split(allOld, NOW).top.size());
    }

    @Test
    public void expiry() {
        assertFalse(CardPickList.isExpired("12", "26", 2026, 12));
        assertTrue(CardPickList.isExpired("11", "26", 2026, 12));
        assertTrue(CardPickList.isExpired("12", "25", 2026, 1));
        assertFalse(CardPickList.isExpired("01", "27", 2026, 12));
        assertFalse(CardPickList.isExpired("", "", 2026, 12));
        assertFalse(CardPickList.isExpired(null, null, 2026, 12));
    }

    @Test
    public void texts() {
        assertEquals("4111 1111 1111 1111", CardPickList.grouped("4111111111111111"));
        assertNull(CardPickList.usedText(0, NOW, 0));
        assertEquals("آخر استخدام: اليوم", CardPickList.usedText(NOW - 1000, NOW, 0));
        assertEquals("آخر استخدام: أمس", CardPickList.usedText(NOW - 11 * 60 * 60 * 1000, NOW, 0));
        assertEquals("آخر استخدام: قبل يومين", CardPickList.usedText(NOW - 2 * DAY, NOW, 0));
        assertEquals("آخر استخدام: قبل 5 أيام", CardPickList.usedText(NOW - 5 * DAY, NOW, 0));
        assertEquals("آخر استخدام: قبل 40 يومًا", CardPickList.usedText(NOW - 40 * DAY, NOW, 0));
        assertNull(CardPickList.devicesText(0));
        assertEquals("على جهاز واحد", CardPickList.devicesText(1));
        assertEquals("على جهازين", CardPickList.devicesText(2));
        assertEquals("على 7 أجهزة", CardPickList.devicesText(7));
        assertEquals("على 12 جهازًا", CardPickList.devicesText(12));
        assertEquals("على 100 جهاز", CardPickList.devicesText(100));
    }
}
