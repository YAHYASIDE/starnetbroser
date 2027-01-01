package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

/** 🏛️ Masrvi's two receipts, as the phone's reader gives them (invented people, numbers and amounts). */
public class MasrviReadTest {

    private static final long NOW = at(2027, 1, 1, 13, 20);
    private static final List<String> MINE = Collections.singletonList("22000001");

    private static long at(int y, int mo, int d, int h, int mi) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(y, mo - 1, d, h, mi);
        return c.getTimeInMillis();
    }

    private static ReceiptRead.Receipt read(String... rows) {
        return ReceiptRead.parse(Arrays.asList(rows), NOW);
    }

    @Test
    public void thePageWithoutANumber() {
        ReceiptRead.Receipt r = read("67  VOLTE  13:20", "SL-KIT", "1:17.Y/1/1", "01 00 00 22 222+  ay MRU 5,00", "MRU 5.000,00  pgw MRU 6,25  -5.012,50 MRU", "ay MRU 1,25");
        assertEquals("masrvi", r.bank);
        assertEquals(5000, r.amount, 0);
        assertEquals("MRU", r.unit);
        assertEquals("22222000001", r.to);
        assertTrue(ReceiptRead.isMine(r.to, MINE));
        assertTrue(r.adds);
        assertEquals("MV500000T501250R0001", r.ref);
        ReceiptRead.Verdict v = ReceiptRead.judge(r, MINE, NOW);
        assertEquals(ReceiptRead.PLAIN, v.level);
        assertTrue(v.why.toString().contains("بلا رقم عملية"));
        // the same page in another language of the phone: the groups the right way, every figure a row of its own
        ReceiptRead.Receipt l = read("+222 22 00 00 01", "MRU 5.000,00", "MRU 5,00", "MRU 6,25", "MRU 1,25", "-5.012,50 MRU");
        assertEquals(5000, l.amount, 0);
        assertEquals(r.ref, l.ref);
        // no fees at all
        assertEquals(700, read("+222 22 00 00 01  MRU 700,00", "-700,00 MRU").amount, 0);
    }

    @Test
    public void aChangedAmountDoesNotAddUp() {
        ReceiptRead.Receipt r = read("01 00 00 22 222+  MRU 5,00", "MRU 9.000,00  MRU 6,25  -9.512,50 MRU", "MRU 1,25");
        assertEquals(9000, r.amount, 0);
        assertEquals(ReceiptRead.WARN, ReceiptRead.judge(r, MINE, NOW).level);
        // and money sent to another
        assertEquals(ReceiptRead.WARN, ReceiptRead.judge(read("02 00 00 33 222+  MRU 5,00", "MRU 5.000,00  -5.005,00 MRU"), MINE, NOW).level);
    }

    /** His Jan 1 2027 picture: the reader missed what arrived, and a fee was shown as the payment. */
    @Test
    public void aFeeIsNeverThePayment() {
        String ref = "MV640000T641540R0001", to = "01 00 00 22 222+  MRU 6,40";
        // all read · the amount with letters, spaces · the amount missed · its row cut
        for (String amount : new String[] { "MRU 6.400,00", "MRU 6.4OO,00", "MRU 6.400, 00", "MRU 6.400,OO", "MRU", "6.400,0", "MRU 400,00" }) {
            ReceiptRead.Receipt r = read(to, amount, "pgw MRU 7,50  -6.415,40 MRU", "MRU 1,50");
            assertEquals(amount, 6400, r.amount, 0);
            assertEquals(amount, ref, r.ref);
            assertEquals(amount, ReceiptRead.PLAIN, ReceiptRead.judge(r, MINE, NOW).level);
        }
        // the tax line missed: the whole without what was read is no round sum, and nothing says how much it is
        ReceiptRead.Receipt none = read("01 00 00 22 222+", "MRU 7,50  -6.415,40 MRU", "MRU 1,50");
        assertEquals(0, none.amount, 0);
        assertEquals(ReceiptRead.WARN, ReceiptRead.judge(none, MINE, NOW).level);
        // a fee missed too: from the tax, and he is told to look
        ReceiptRead.Receipt tax = read(to, "MRU 7,50  -6.415,40 MRU");
        assertEquals(6400, tax.amount, 0);
        assertEquals(ReceiptRead.WARN, ReceiptRead.judge(tax, MINE, NOW).level);
        // the minus, or the whole, was not read
        assertEquals(6400, read(to, "MRU 7,50  6.415,40 MRU", "MRU 1,50").amount, 0);
        assertEquals(ref, read(to, "MRU 6.400,00  MRU 7,50", "MRU 1,50").ref);
        // figures that are no such page
        assertNull(read("+222 22 00 00 01", "MRU 6.400,00", "MRU 20,00").ref);
    }

    @Test
    public void theWindowWithAName() {
        ReceiptRead.Receipt r = read("MD HK", "10:05 ,2025/10/14", "Jlg> Jl Jug", "MRU 3000.00 Jlwl", "pguu JoLiw JLozVl", "Demo Personne JI (MRU 3005.00", "gzyoJI) Masrvi S", "14/10/2025 &L (160000123", ".09:20:31", "+222", "OK");
        assertEquals("masrvi", r.bank);
        assertEquals("160000123", r.ref);
        assertEquals(3000, r.amount, 0);
        assertEquals("2025-10-14T09:20:31", r.on);
        assertEquals("Demo Personne", r.name);
        assertNull(r.to);
        assertTrue(MasrviRead.isMine(r, Collections.singletonList("DEMO PERSONNE")));
        assertFalse(MasrviRead.isMine(r, Arrays.asList("Demo Autre", "x")));
    }

    @Test
    public void otherPagesAreNotIts() {
        // a chat that speaks of money, and another bank's page
        assertNull(read("+222 22 00 00 01", "2000 MRU", "3000 MRU").ref);
        assertEquals("other", read("+222 22 00 00 01", "MRU 2000,00", "MRU 3000,00").bank);
        assertEquals("orange", read("Orange Money", "+222 22 00 00 01  MRU 5,00", "MRU 100,00  -105,00 MRU").bank);
    }

    @Test
    public void whenThePictureWasSent() {
        assertEquals("2701011215", MasrviRead.sent(Arrays.asList("زبون تجريبي", "اليوم، 12:15"), NOW));
        assertEquals("2612311905", MasrviRead.sent(Arrays.asList("Demo", "أمس، 7:05 م"), NOW));
        assertEquals("2510141005", MasrviRead.sent(Arrays.asList("Demo", "2025/10/14، 10:05"), NOW));
        assertEquals("2510140047", MasrviRead.sent(Arrays.asList("Demo", "14/10/2025, 12:47 AM"), NOW));
        assertEquals("2701011215", MasrviRead.sent(Arrays.asList("Demo", "اليوم، ١٢:١٥"), NOW));
        assertNull(MasrviRead.sent(Arrays.asList("Demo", "الآن", "12:15"), NOW));
        assertEquals("MV1T2R3D2701011215", MasrviRead.dated("MV1T2R3", Arrays.asList("اليوم، 12:15"), NOW));
        assertEquals("MV1T2R3D270101X132000", MasrviRead.dated("MV1T2R3", null, NOW));
    }

    @Test
    public void theSameAmountNotLongAgo() {
        String a = "MV500000T501250R0001D2701011215";
        assertTrue(MasrviRead.alike(a, null, 5000, "MV500000T501250R0001D2612301000", null, 5000));
        // it has a number, and its day is printed
        assertTrue(MasrviRead.alike(a, null, 5000, "160000123", "2026-12-31T10:00:00", 5000));
        // last month's renewal, another amount, itself, two with numbers
        assertFalse(MasrviRead.alike(a, null, 5000, "MV500000T501250R0001D2612011000", null, 5000));
        assertFalse(MasrviRead.alike(a, null, 5000, "MV400000T401250R0001D2612301000", null, 4000));
        assertFalse(MasrviRead.alike(a, null, 5000, a, null, 5000));
        assertFalse(MasrviRead.alike("160000123", null, 5000, "160000124", null, 5000));
        assertNotEquals(MasrviRead.dated("MV1T2R3", null, NOW), MasrviRead.dated("MV1T2R3", null, NOW + 1000));
    }
}
