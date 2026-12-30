package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

/** 🧾 A receipt's own number against what is printed on it. Every number here is invented. */
public class ReceiptReadTest {

    private static final List<String> MINE = Arrays.asList("22000001");
    private static final long NOW = ReceiptRead.millis("2026-12-30T18:00:00");

    private static ReceiptRead.Receipt read(String... rows) {
        return ReceiptRead.parse(Arrays.asList(rows), NOW);
    }

    private static ReceiptRead.Verdict judge(ReceiptRead.Receipt r) {
        return ReceiptRead.judge(r, MINE, NOW);
    }

    private static ReceiptRead.Receipt bankily(String number, String date) {
        return read("Transfert réussi!", "Expéditeur : Demo Un  46000009", "Receveur : Demo Deux  22000001", "Montant envoyé: 1 500 MRU", "Frais : 0 MRU", "Date et heure : " + date, "Trs ID : " + number);
    }

    @Test
    public void aTrueOne() {
        ReceiptRead.Receipt r = bankily("0526123011200512345", "30-12-26 11:20:09");
        assertEquals("bankily", r.bank);
        assertEquals("0526123011200512345", r.ref);
        assertEquals(1500, r.amount, 0);
        assertEquals("MRU", r.unit);
        assertEquals("2026-12-30T11:20:09", r.on);
        assertEquals("22000001", r.to);
        ReceiptRead.Verdict v = judge(r);
        assertEquals(v.why.toString(), ReceiptRead.OK, v.level);
    }

    @Test
    public void theDateWasChanged() {
        ReceiptRead.Verdict v = judge(bankily("0526122911200512345", "30-12-26 11:20:09"));
        assertEquals(ReceiptRead.FAKE, v.level);
        assertTrue(v.why.toString(), v.why.get(0).contains("26-12-29") && v.why.get(0).contains("26-12-30"));
        // no such day in the number at all
        assertEquals(ReceiptRead.FAKE, judge(bankily("0599999911200512345", "30-12-26 11:20:09")).level);
    }

    @Test
    public void theHourAloneOnlyWarns() {
        assertEquals(ReceiptRead.WARN, judge(bankily("0526123009432412345", "30-12-26 11:20:09")).level);
        // midnight between the number and the print, and a sender one hour ahead
        assertEquals(ReceiptRead.OK, judge(bankily("0526122923595812345", "30-12-26 00:00:02")).level);
        assertEquals(ReceiptRead.WARN, judge(bankily("0526122923300012345", "30-12-26 00:30:04")).level);
    }

    @Test
    public void aDigitThePhoneMissedAccusesNobody() {
        ReceiptRead.Verdict v = judge(bankily("052612301120051234", "30-12-26 11:20:09"));
        assertEquals(ReceiptRead.WARN, v.level);
        assertTrue(v.why.get(0).contains("18"));
    }

    @Test
    public void howTheNumberIsPrinted() {
        for (String[] rows : new String[][] {
            { "ID Trs : 052612301120051 2345", "30/12/2026 11:20" },
            { "Trs lD", "O526l23O1120051 2345", "Date: 2026-12-30 11:20:09" },
            { "Trs ID : 0526123011200", "512345", "Date et heure", "26-12-30 11:20:09" },
            { "0526123011200512345", "30-12-2026 11:20:09" },
        }) {
            ReceiptRead.Receipt r = read(rows);
            assertEquals(Arrays.toString(rows), "0526123011200512345", r.ref);
            assertEquals("bankily", r.bank);
            assertEquals(Arrays.toString(rows), ReceiptRead.OK, judge(r).level);
        }
    }

    @Test
    public void twoReceiptsAndNone() {
        assertTrue(read("Trs ID : 0526123011200512345", "Trs ID : 0526123017500012346").many);
        ReceiptRead.Receipt none = read("Bonjour", "Montant envoyé: 1 500 MRU", "30-12-26 11:20:09");
        assertNull(none.ref);
        assertEquals(ReceiptRead.UNREAD, judge(none).level);
    }

    @Test
    public void whoGotItAndWhen() {
        ReceiptRead.Verdict v = ReceiptRead.judge(bankily("0526123011200512345", "30-12-26 11:20:09"), Collections.singletonList("33000009"), NOW);
        assertEquals(ReceiptRead.WARN, v.level);
        assertTrue(v.why.get(1).contains("ليس من أرقامك"));
        assertEquals(ReceiptRead.WARN, judge(bankily("0526122011200512345", "20-12-26 11:20:09")).level);
        assertEquals(ReceiptRead.FAKE, judge(bankily("0527011511200512345", "15-01-27 11:20:09")).level);
    }

    @Test
    public void anotherBankIsOnlyRead() {
        ReceiptRead.Receipt r = read("Orange Money", "Solde 111 163 CFA", "Montant", "67 500 FCFA", "Référence", "PP261230.1120.A00001", "30/12/2026 11:20");
        assertEquals("orange", r.bank);
        assertEquals("PP261230.1120.A00001", r.ref);
        assertEquals(67500, r.amount, 0);
        assertEquals("CFA", r.unit);
        assertEquals(ReceiptRead.PLAIN, judge(r).level);
    }

    @Test
    public void aLabelAndItsValueAreOneRow() {
        List<String> rows = ReceiptRead.rows(Arrays.asList(new ReceiptRead.Box("0526123011200512345", 300, 102, 20), new ReceiptRead.Box("Trs ID :", 10, 100, 22), new ReceiptRead.Box("Transfert", 10, 10, 30)));
        assertEquals(Arrays.asList("Transfert", "Trs ID :  0526123011200512345"), rows);
    }
}
