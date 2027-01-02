package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** The pages of the three banks, with made-up people, numbers and amounts. */
public class StatementReadTest {

    private static final String A = "0426123023475312345";
    private static final String B = "0526123018201154321";
    private static final List<String> BANKILY = Arrays.asList(
        "Comptes", "Solde", "9 000.50 MRU", "De", "29-12-2026", "À", "31-12-2026",
        "BKL-Tranfsert Argent Client", "Dr 1 000 MRU", "22000001", "33000009", "30-12-26 23:47:53", "Trs id: " + A,
        "BKL-Taxes sur Opération", "Dr 1.50 MRU", "22000001", "30-12-26 23:47:53", "Trs id: " + A,
        "BKL-Frais sur Opération", "Dr 10 MRU", "22000001", "30-12-26 23:47:53", "Trs id: " + A,
        "BKL-Tranfsert Argent Client", "Cr 500 MRU", "44000009", "22000001", "30-12-26 18:20:11", "loyer", "Trs id: " + B);
    private static final long NOW = ReceiptRead.millis("2026-12-31T12:00:00");

    private static String text(StatementRead.Page p) {
        StringBuilder out = new StringBuilder();
        for (StatementRead.Op o : p.ops) out.append(o.way > 0 ? "+" : o.way < 0 ? "-" : "?").append(o.amount).append(o.fee ? " fee" : "").append(o.credit ? " credit" : "").append(o.who == null ? "" : " " + o.who).append(" ").append(o.on).append("|");
        return out.toString();
    }

    @Test
    public void bankily() throws Exception {
        StatementRead.Page p = StatementRead.parse(BANKILY, null);
        assertEquals("bankily", p.bank);
        assertEquals("-1000.0 33000009 2026-12-30T23:47:53|-1.5 fee 2026-12-30T23:47:53|-10.0 fee 2026-12-30T23:47:53|+500.0 44000009 2026-12-30T18:20:11|", text(p));
        assertEquals(9000.5, p.balance, 0.001);
        assertEquals("2026-12-29", p.from);
        assertEquals("2026-12-31", p.until);
        assertEquals(A, p.ops.get(0).ref);
        assertEquals(A + "F150", p.ops.get(1).ref);
    }

    /** His Jan 1 2027 page: «Cr» and the amount are two texts, a transfer from a bank account, and a line of his words. */
    @Test
    public void bankilyInPieces() throws Exception {
        List<String> page = Arrays.asList("Comptes", "BP", "Banque Populaire de Mauritanie", "00099000000000000000001", "Solde", "71 200.25 MRU", "De", "À", "31 Dec 2026", "01 Jan 2027",
            "BKL-Tranfsert Argent Client", "Cr", "1 250 MRU", "44000009 22000001", "01-01-27 09:11:12", "Trs id: " + A,
            "Virement Recu From 00099...", "3 100 MRU", "Cr", "00099000000000000000002", "01-01-27 00:14:15", "00099000000000000000001", "Trs id: 100 - 1234500000",
            "640 MRU", "BKL-Tranfsert Argent Client", "Dr", "22000001 33000009", "31-12-26 21:16:17", "FT via msisdn", "Trs id: " + B);
        String want = "+1250.0 44000009 2027-01-01T09:11:12|+3100.0 00099000000000000000002 2027-01-01T00:14:15|-640.0 33000009 2026-12-31T21:16:17|";
        StatementRead.Page p = StatementRead.parse(page, "bankily");
        assertEquals(want, text(p));
        assertEquals(71200.25, p.balance, 0.001);
        assertEquals("2026-12-31", p.from);
        assertEquals("1001234500000", p.ops.get(1).ref);
        assertEquals(want, text(StatementRead.parse(page, null)));
        // one text for a whole operation, its left side first
        assertEquals("+1250.0 44000009 2027-01-01T09:11:12|", text(StatementRead.parse(Arrays.asList("Solde", "BKL-Tranfsert Argent Client\n44000009 22000001\nTrs id: " + A + "\nCr\n1 250 MRU\n01-01-27 09:11:12"), null)));
    }

    @Test
    public void theBankInFront() {
        assertEquals("bankily", BankNotice.bankInFront("mr.bpm.digitalbanking.consumer", ""));
        assertEquals("bankily", BankNotice.bankInFront("mr.demo.app", "Bankily"));
        assertEquals("bankily", BankNotice.bankInFront("mr.demo.app", "\u200fبنكيلي"));
        assertEquals("sedad", BankNotice.bankInFront("com.demo.sedad", "x"));
        assertNull(BankNotice.bankInFront("com.demo.gallery", "Gallery"));
        assertNull(BankNotice.bankInFront("com.whatsapp", "Bankily"));
        assertNull(BankNotice.bankInFront("com.binance.dev", "Binance"));
    }

    @Test
    public void sedadHasNoNumbers() throws Exception {
        List<String> page = Arrays.asList("سجل المعاملات", "حسب التاريخ", "من", "29-12-2026", "إلى", "31-12-2026", "رصيد الهاتف", "200,00 - أوقية", "30-12-2026 18:25", "إرسال", "4.000,00 + أوقية", "30-12-2026 17:05", "إرسال", "٤٠٠,٠٠ - أوقية", "30-12-2026 17:05");
        StatementRead.Page p = StatementRead.parse(page, null);
        assertEquals("sedad", p.bank);
        assertEquals("-200.0 credit 2026-12-30T18:25:00|+4000.0 2026-12-30T17:05:00|-400.0 2026-12-30T17:05:00|", text(p));
        assertEquals("STSEDAD202612301825O20000", p.ops.get(0).ref);
        assertEquals("2026-12-29", p.from);
        // the sign in a text of its own, and the whole operation in one text
        assertEquals("-200.0 2026-12-30T18:25:00|+50.0 2026-12-30T17:00:00|", text(StatementRead.parse(Arrays.asList("إرسال", "200,00", "-", "أوقية", "30-12-2026 18:25", "إرسال\n30-12-2026 17:00\n50,00 + أوقية"), "sedad")));
    }

    @Test
    public void theBalanceOnTheFirstPage() {
        List<String> sedad = Arrays.asList("الرصيد", "1.240,50", "أوقية", "Demo Personne", "22000001", "دفع", "تحويل", "سحب", "الرئيسية", "سجل المعاملات");
        assertEquals(1240.50, StatementRead.total(sedad, "sedad"), 0.001);
        assertEquals(0, StatementRead.total(Arrays.asList("الرصيد\n0,00 أوقية", "تحويل"), "sedad"), 0.001);
        // a picture has no Arabic words
        assertEquals(240.50, StatementRead.total(Arrays.asList("SEDAD BANK", "240,50", "22000001 Demo Personne"), "sedad"), 0.001);
        // hidden there; another page; the list itself
        assertTrue(Double.isNaN(StatementRead.total(Arrays.asList("الرصيد", "****", "أوقية", "Demo", "دفع", "تحويل"), "sedad")));
        assertTrue(Double.isNaN(StatementRead.total(Arrays.asList("الرصيد", "240,50"), "sedad")));
        assertTrue(Double.isNaN(StatementRead.total(Arrays.asList("SEDAD BANK", "إرسال", "01-01-2027 10:43", "500,00 +"), "sedad")));
        List<String> orange = Arrays.asList("Avancé", "70 ** ** 01", "415\u202f200", "CFA", "Mes dernières\ntransactions", "Acheter du\ncrédit", "Historiques", "Voir plus", "Transfert national De Demo", "+ 90 000 CFA", "Aujourd'hui");
        assertEquals(415200, StatementRead.total(orange, "orange"), 0.001);
        assertEquals(2415200, StatementRead.total(Arrays.asList("2 415 200 CFA", "Sarali"), "orange"), 0.001);
        // hidden: the last operation is not the balance
        assertTrue(Double.isNaN(StatementRead.total(Arrays.asList("70 ** ** 01", "•••• CFA", "Sarali", "Historiques", "90 000 CFA"), "orange")));
        assertTrue(Double.isNaN(StatementRead.total(Arrays.asList("Dernières transactions", "Hier", "85 000 CFA", "30 décembre 2026 à 10:45"), "orange")));
        assertTrue(Double.isNaN(StatementRead.total(sedad, "bankily")));
        assertTrue(Double.isNaN(StatementRead.total(sedad, null)));
        // the first page is not a statement
        assertNull(StatementRead.parse(sedad, "sedad"));
        assertNull(StatementRead.parse(orange, "orange"));
    }

    @Test
    public void onlyTheNameOfAPageIsPressed() {
        for (String w : new String[] {"الرئيسية", " الرئيسية ", "الرئيسية, tab, 1 of 5", "الرئيسية علامة التبويب 1 من 5"}) assertTrue(w, StatementRead.is(w, "الرئيسية"));
        assertTrue(StatementRead.is("Mes dernières\ntransactions", "Mes dernières transactions"));
        for (String w : new String[] {null, "", "الرئيسية تحويل", "تحويل", "إلى الرئيسية"}) assertFalse(String.valueOf(w), StatementRead.is(w, "الرئيسية"));
    }

    @Test
    public void orangeByDays() throws Exception {
        List<String> page = Arrays.asList("Dernières transactions", "Hier", "Transfert national De 70000001", "85 000 CFA", "30 décembre 2026 à 10:45", "Voir détails", "Transfert national à Demo Personne", "- 100 000 CFA", "30 décembre 2026 à 09:12", "Voir détails", "Dépôt", "5 000 CFA", "29 décembre 2026 à 08:00", "Voir détails");
        StatementRead.Page p = StatementRead.parse(page, null);
        assertEquals("orange", p.bank);
        assertEquals("CFA", p.unit);
        assertEquals("+85000.0 70000001 2026-12-30T10:45:00|-100000.0 Demo Personne 2026-12-30T09:12:00|+5000.0 2026-12-29T08:00:00|", text(p));
        // the small minus was not read: the words say it went out
        assertEquals(-1, StatementRead.parse(Arrays.asList("Dernières transactions", "Transfert national à Demo", "100 000 CFA", "30 décembre 2026 à 09:12"), null).ops.get(0).way);
    }

    @Test
    public void otherPagesAreNoStatement() throws Exception {
        assertNull(StatementRead.parse(Arrays.asList("وصلني 85 000 CFA شكرا", "17:05"), null));
        assertNull(StatementRead.parse(Arrays.asList("Trs id: " + A), null));
        assertNull(StatementRead.parse(Collections.emptyList(), "sedad"));
        // the page of one transfer
        assertNull(StatementRead.parse(Arrays.asList("Transfert national à Demo", "100 000 CFA", "30 décembre 2026 à 09:12"), null));
    }

    @Test
    public void theScreensOfOneListAreJoined() throws Exception {
        List<String> one = Arrays.asList("سجل المعاملات", "إرسال", "10,00 - أوقية", "30-12-2026 18:25", "إرسال", "20,00 - أوقية", "30-12-2026 18:20");
        // its first operation lost its amount over the edge
        List<String> two = Arrays.asList("سجل المعاملات", "30-12-2026 18:25", "إرسال", "20,00 - أوقية", "30-12-2026 18:20", "إرسال", "20,00 - أوقية", "30-12-2026 18:20", "إرسال", "5,00 + أوقية", "29-12-2026 09:00");
        StatementRead.Page all = StatementRead.parse(one, null);
        assertEquals(2, StatementRead.join(all, StatementRead.parse(two, null)));
        assertEquals(0, StatementRead.join(all, StatementRead.parse(two, null)));
        assertEquals(4, all.ops.size());
        assertEquals(4, refs(all).size());
        assertEquals(ReceiptRead.millis("2026-12-29T09:00:00"), StatementRead.oldest(all));
    }

    private static Set<String> refs(StatementRead.Page p) {
        Set<String> out = new HashSet<>();
        for (StatementRead.Op o : p.ops) out.add(o.ref);
        return out;
    }

    // ---- beside his books (their unit is أوقية, ten times the printed one) ----

    private static JSONObject move(double v, boolean in, String day, String at) throws Exception {
        return new JSONObject().put("v", v).put("in", in).put("d", day).put("t", ReceiptRead.millis(at)).put("l", "تجربة");
    }

    private static JSONObject row(double balance, JSONObject... moves) throws Exception {
        return new JSONObject().put("unit", "أوقية").put("books", new JSONObject().put("v", balance).put("from", "2026-01-01").put("moves", new JSONArray(Arrays.asList(moves))));
    }

    private static StatementCheck.Result check(JSONObject row, String... used) throws Exception {
        return StatementCheck.compare(StatementRead.parse(BANKILY, null), row, Arrays.asList(used)::contains, Collections.emptySet(), false, NOW);
    }

    @Test
    public void whatIsMissingAndTheFees() throws Exception {
        StatementCheck.Result r = check(row(85_120, move(10_000, false, "2026-12-30", "2026-12-30T23:50:00"), move(700, true, "2026-12-31", "2026-12-31T09:00:00")));
        assertEquals(1, r.matched);
        assertEquals(1, r.missing.size());
        assertEquals(B, r.missing.get(0).ref);
        assertEquals(115, r.feeSum, 0.001);
        assertEquals(1, r.extra.size());
        assertEquals(700, r.extra.get(0).getDouble("v"), 0);
        assertEquals(90_005, r.bank, 0.001);
        assertEquals(0, r.rest, 0.001);
    }

    @Test
    public void allIsThere() throws Exception {
        // one by its number though he wrote another amount's day; the fees were paid before
        StatementCheck.Result r = check(row(90_005, move(10_000, false, "2026-12-30", "2026-12-30T23:50:00"), move(5_000, true, "2026-12-31", "2026-12-31T09:00:00"), move(115, false, "2026-12-31", "2026-12-31T00:10:00").put("f", new JSONArray(Arrays.asList(A + "F150", A + "F1000")))));
        assertTrue(r.missing.isEmpty() && r.fees.isEmpty() && r.extra.isEmpty());
        assertEquals(2, r.matched);
        assertEquals(0, r.rest, 0.001);
        assertEquals(1, check(row(0), B).missing.size());
    }

    @Test
    public void writtenInPartsOrWithItsFee() throws Exception {
        assertEquals(1, check(row(0, move(4_000, false, "2026-12-30", "2026-12-30T23:50:00"), move(6_000, false, "2026-12-30", "2026-12-30T23:51:00"))).missing.size());
        StatementCheck.Result fee = check(row(0, move(10_115, false, "2026-12-30", "2026-12-30T23:50:00")));
        assertEquals(1, fee.missing.size());
        assertEquals(0, fee.feeSum, 0);
    }

    @Test
    public void notTheOtherWayNorAnotherDay() throws Exception {
        assertEquals(2, check(row(0, move(10_000, true, "2026-12-30", "2026-12-30T23:50:00"), move(5_000, true, "2026-12-26", "2026-12-26T09:00:00"))).missing.size());
        // another receipt's number is on the record
        assertEquals(2, check(row(0, move(5_000, true, "2026-12-30", "2026-12-30T19:00:00").put("r", "0526123018201199999"))).missing.size());
    }

    // ---- a transfer between two banks, and what was settled before (his Jan 1 2027 «كلاص ينسى العمليات») ----

    private static final String WIRE = "100 - 1234500000";

    private static List<String> wire(String way, String mru, String on, String id) {
        return Arrays.asList("Virement Recu From 00099...", way + " " + mru + " MRU", "00099000000000000000002", on, "00099000000000000000001", "Trs id: " + id);
    }

    private static List<String> transfer(String mru, String on, String id) {
        return Arrays.asList("BKL-Tranfsert Argent Client", "Cr " + mru + " MRU", "44000009", "22000001", on, "Trs id: " + id);
    }

    @SafeVarargs
    private static StatementRead.Page page(List<String>... ops) {
        List<String> words = new java.util.ArrayList<>(Arrays.asList("Comptes", "Solde", "9 000 MRU"));
        for (List<String> op : ops) words.addAll(op);
        return StatementRead.parse(words, "bankily");
    }

    private static StatementCheck.Result check(StatementRead.Page p, JSONObject row, JSONArray past) throws Exception {
        return StatementCheck.compare(p, row, x -> false, Collections.emptySet(), false, NOW, past);
    }

    @Test
    public void aTransferBetweenBanksHasAnotherNumberOnItsReceipt() throws Exception {
        // recorded from the receipts: one printed by بنكيلي, one by the sender's bank two days before
        JSONObject out = move(30_000, false, "2026-12-31", "2026-12-31T10:20:00").put("r", "0526123110154412345");
        JSONObject in = move(50_000, true, "2026-12-29", "2026-12-29T10:20:00").put("r", "FT2636300001");
        StatementRead.Page p = page(wire("Dr", "3 000", "31-12-26 10:12:00", "100 - 1234500001"), wire("Cr", "5 000", "31-12-26 09:02:00", WIRE));
        StatementCheck.Result r = check(p, row(0, out, in), new JSONArray());
        assertTrue(r.missing.isEmpty() && r.extra.isEmpty());
        assertEquals(2, r.matched);
        // another «Virement»'s number, or the other way: not it
        assertEquals(2, check(p, row(0, new JSONObject(in.toString()).put("r", "1001234599999"), new JSONObject(out.toString()).put("in", true)), new JSONArray()).missing.size());
        // بنكيلي's own transfers keep their number
        assertEquals(1, check(page(transfer("5 000", "31-12-26 09:02:00", "0126123109020012345")), row(0, new JSONObject(in.toString()).put("d", "2026-12-31").put("r", "0126123109020099999")), new JSONArray()).missing.size());
    }

    @Test
    public void whatWasSettledStaysSo() throws Exception {
        String one = "0126123109000012345", two = "0226123110300012345";
        JSONObject first = move(4_000, true, "2026-12-31", "2026-12-31T10:28:00").put("i", "device-payment|p1");
        StatementRead.Page p = page(transfer("400", "31-12-26 09:00:00", one));
        JSONArray past = StatementPast.remember(new JSONArray(), p, Collections.emptyList(), NOW);
        assertTrue(StatementPast.pair(past, check(p, row(0, first), past)));
        assertFalse(StatementPast.pair(past, check(p, row(0, first), past)));
        // another of the same amount comes, nearer to the record's time: it is the one not recorded
        p = page(transfer("400", "31-12-26 10:30:00", two), transfer("400", "31-12-26 09:00:00", one));
        assertEquals(one, check(p, row(0, first), new JSONArray()).missing.get(0).ref);
        past = StatementPast.remember(past, p, Collections.emptyList(), NOW);
        StatementCheck.Result r = check(p, row(0, first), past);
        assertEquals(1, r.missing.size());
        assertEquals(two, r.missing.get(0).ref);
        // the page does not go back to it: its record is neither the new one's nor told as not in the bank
        r = check(page(transfer("400", "31-12-26 10:30:00", two)), row(0, first), past);
        assertEquals(1, r.missing.size());
        assertTrue(r.extra.isEmpty());
        // he deleted the record, or changed its amount: it is looked for again
        assertEquals(2, check(p, row(0), past).missing.size());
        assertEquals(2, check(p, row(0, new JSONObject(first.toString()).put("v", 9_000)), past).missing.size());
    }

    @Test
    public void settledInPartsToo() throws Exception {
        JSONObject a = move(4_000, false, "2026-12-30", "2026-12-30T23:50:00").put("i", "a"), b = move(6_000, false, "2026-12-30", "2026-12-30T23:51:00").put("i", "b");
        StatementRead.Page p = StatementRead.parse(BANKILY, null);
        JSONArray past = StatementPast.remember(new JSONArray(), p, Collections.emptyList(), NOW);
        StatementPast.pair(past, check(p, row(0, a, b), past));
        StatementCheck.Result r = check(p, row(0, a, b), past);
        assertEquals(1, r.missing.size());
        assertEquals(2, r.pairs.values().iterator().next().size());
        assertEquals(2, check(p, row(0, a), past).missing.size());
    }

    @Test
    public void aCorrectionHoldsWhatCameBefore() throws Exception {
        StatementCheck.Result r = check(row(0, move(0, true, "2026-12-30", "2026-12-30T20:00:00").put("c", true)));
        assertEquals(1, r.missing.size());
        assertEquals(1, r.settled.size());
        assertEquals(B, r.settled.get(0).ref);
        assertEquals(2, r.fees.size());
    }

    /** «لماذا الذي مسجل عندي ليس نفس هذا الذي هنا؟» */
    private static double sum(StatementCheck.Result r) {
        return r.coming - r.feeSum + r.alone + r.doubled + r.gone + r.older;
    }

    @Test
    public void whyTheTwoAreNotTheSame() throws Exception {
        JSONObject a = move(10_000, false, "2026-12-30", "2026-12-30T23:50:00"), b = move(5_000, true, "2026-12-30", "2026-12-30T19:00:00");
        JSONObject x = move(21_000, true, "2026-12-31", "2026-12-31T09:00:00"), y = move(84_000, true, "2026-12-31", "2026-12-31T09:10:00"), z = move(130_000, true, "2026-12-31", "2026-12-31T09:20:00").put("l", "غيرها");
        // all three together make it, and the few left are a small gap
        StatementCheck.Result r = check(row(90_120 - 6 + 235_000, a, b, x, y, z));
        assertEquals(3, r.extra.size());
        assertEquals(3, r.cause.size());
        assertEquals(-235_000, r.alone, 0.001);
        assertEquals(6, r.older, 0.001);
        assertEquals(r.bank - r.books, sum(r), 0.001);
        // one alone makes it; the others are not blamed
        r = check(row(90_120 + 84_000, a, b, x, y, z));
        assertEquals(1, r.cause.size());
        assertTrue(r.cause.contains(y));
        assertEquals(r.bank - r.books, sum(r), 0.001);
        // none of it is here
        r = check(row(500_000, a, b));
        assertTrue(r.cause.isEmpty());
        assertEquals(90_120 - 500_000, r.older, 0.001);
        // those gone from the bank are told elsewhere
        r = check(row(90_120 + 21_000, a, b, x));
        StatementCheck.vanished(r, Arrays.asList(x));
        assertTrue(r.extra.isEmpty() && r.cause.isEmpty());
        assertEquals(-21_000, r.gone, 0.001);
        assertEquals(0, r.older, 0.001);
    }

    @Test
    public void countedTwiceAfterACorrection() throws Exception {
        // the balance was made the bank's at 20:10 from a page read at 20:00; the payment of before was written after it
        JSONObject fix = move(300, true, "2026-12-30", "2026-12-30T20:10:00").put("c", true).put("s", ReceiptRead.millis("2026-12-30T20:00:00"));
        JSONObject late = move(5_000, true, "2026-12-30", "2026-12-30T20:30:00"), old = move(700, true, "2026-12-31", "2026-12-30T20:05:00");
        StatementCheck.Result r = check(row(95_120, fix, late, old, move(10_000, false, "2026-12-30", "2026-12-30T23:50:00")));
        assertEquals(1, r.twice.size());
        assertEquals(-5_000, r.doubled, 0.001);
        // written before the correction: it is inside it, and explains nothing now
        assertTrue(r.extra.isEmpty());
        assertEquals(0, r.older, 0.001);
    }

    @Test
    public void theSameAmountSomewhereElse() throws Exception {
        JSONObject x = move(21_000, true, "2026-12-31", "2026-12-31T09:00:00"), y = move(7_000, true, "2026-12-31", "2026-12-31T09:10:00"), y2 = move(7_000, true, "2026-12-31", "2026-12-31T09:12:00");
        StatementCheck.Result r = check(row(0, x, y, y2));
        assertTrue(r.why.get(y).contains("مرتين"));
        assertNull(r.why.get(x));
        JSONObject seen = new JSONObject().put("v", 2_100).put("u", "MRU").put("w", 1).put("o", "2026-12-28T14:20").put("a", ReceiptRead.millis("2026-12-28T14:20:00"));
        JSONArray past = new JSONArray(Arrays.asList(seen));
        // it has its own record there
        StatementCheck.elsewhere(r, "sedad", past, row(0, move(21_000, true, "2026-12-28", "2026-12-28T15:00:00")));
        assertNull(r.why.get(x));
        StatementCheck.elsewhere(r, "sedad", past, row(0));
        assertTrue(r.why.get(x), r.why.get(x).contains("سداد"));
        r = check(row(0, x));
        StatementCheck.elsewhere(r, "bankily", past, row(0, x));
        assertTrue(r.why.get(x), r.why.get(x).contains("قبل هذه الصفحة"));
        // the other way, or given back: no
        r = check(row(0, x));
        StatementCheck.elsewhere(r, "sedad", new JSONArray(Arrays.asList(new JSONObject(seen.toString()).put("w", -1), new JSONObject(seen.toString()).put("g", 1))), row(0));
        assertNull(r.why.get(x));
    }

    @Test
    public void whatHeSaidToLeave() throws Exception {
        StatementCheck.Result r = StatementCheck.compare(StatementRead.parse(BANKILY, null), row(0), x -> false, new HashSet<>(Arrays.asList(A)), true, NOW);
        assertEquals(1, r.missing.size());
        assertTrue(Double.isNaN(r.rest));
        assertFalse(StatementCheck.smallGap(r));
    }

    @Test
    public void aSmallGapIsOlderFees() throws Exception {
        StatementCheck.Result r = check(row(90_205 + 0, move(10_000, false, "2026-12-30", "2026-12-30T23:50:00"), move(5_000, true, "2026-12-30", "2026-12-30T19:00:00")));
        assertEquals(-85, r.rest, 0.001);
        assertTrue(StatementCheck.smallGap(r));
    }

    @Test
    public void theReceiptOfAnOperation() throws Exception {
        StatementRead.Page p = StatementRead.parse(BANKILY, null);
        ReceiptRead.Receipt r = StatementCheck.receipt(p.ops.get(3), p);
        assertEquals(B, r.ref);
        assertTrue(r.in);
        assertEquals("44000009", r.from);
        assertEquals("bankily", r.bank);
        assertEquals("MRU", r.unit);
    }

    @Test
    public void theNotificationsPageIsNoStatement() throws Exception {
        assertNull(StatementRead.parse(Arrays.asList("Notifications", "Dr 1 000 MRU", "22000001", "33000009", "30-12-26 23:47:53", "Trs id: " + A, "Cr 500 MRU", "44000009", "22000001", "30-12-26 18:20:11", "Trs id: " + B), "bankily"));
    }

    @Test
    public void whatHeLeftCanComeBackAndIsInTheGap() throws Exception {
        StatementCheck.Result r = StatementCheck.compare(StatementRead.parse(BANKILY, null), row(95_120), x -> false, new HashSet<>(Arrays.asList(A, B)), false, NOW);
        assertEquals(0, r.missing.size());
        assertEquals(2, r.left.size());
        assertEquals(0, r.rest, 0.001);
    }

    @Test
    public void aPictureAccusesNoRecord() throws Exception {
        StatementRead.Page p = StatementRead.parse(BANKILY, null);
        p.picture = true;
        StatementCheck.Result r = StatementCheck.compare(p, row(90_205, move(700, true, "2026-12-31", "2026-12-31T09:00:00")), x -> !x.contains("F"), Collections.emptySet(), false, NOW);
        assertTrue(r.extra.isEmpty());
        assertFalse(StatementCheck.smallGap(r));
    }

    @Test
    public void howFarBack() throws Exception {
        assertEquals(ReceiptRead.millis("2026-12-30T00:00:00"), StatementCheck.until(NOW, 0));
        assertEquals(ReceiptRead.millis("2026-12-30T00:00:00"), StatementCheck.until(NOW, NOW));
        assertEquals(ReceiptRead.millis("2026-12-27T00:00:00"), StatementCheck.until(NOW, ReceiptRead.millis("2026-12-28T21:00:00")));
        assertEquals(ReceiptRead.millis("2026-12-26T00:00:00"), StatementCheck.until(NOW, ReceiptRead.millis("2026-10-01T21:00:00")));
        // a line older than the books that came with it is not called missing
        assertEquals(0, StatementCheck.compare(StatementRead.parse(BANKILY, null), row(0), x -> false, Collections.emptySet(), false, NOW + 9 * 86_400_000L).missing.size());
    }

    @Test
    public void theReminderNamesOnlyTheBanksNotCheckedToday() throws Exception {
        JSONObject check = new JSONObject("{hour:21,banks:[{bank:'bankily',name:'بنكيلي'},{bank:'sedad',name:'سداد'}]}");
        long today = ReceiptRead.millis("2026-12-31T00:05:00");
        String one = StatementCheck.reminder(check, new JSONObject().put("bankily", today).put("sedad", today - 600_000), NOW);
        assertTrue(one.contains("سداد") && !one.contains("بنكيلي"));
        assertNull(StatementCheck.reminder(check, new JSONObject().put("bankily", today).put("sedad", today), NOW));
        assertNull(StatementCheck.reminder(check.put("hour", -1), new JSONObject(), NOW));
        assertNull(StatementCheck.reminder(null, new JSONObject(), NOW));
        assertEquals(ReceiptRead.millis("2026-12-31T21:00:00"), StatementCheck.nextAt(NOW, 21));
        assertEquals(ReceiptRead.millis("2027-01-01T12:00:00"), StatementCheck.nextAt(NOW, 12));
    }
}
