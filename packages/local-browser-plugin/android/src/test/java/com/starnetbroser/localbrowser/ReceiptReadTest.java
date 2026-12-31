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

    /** His Dec 31 2026: a receipt of the 30th, checked on the 31st. */
    @Test
    public void notOfToday() {
        String ref = "0526123015521612345";
        String on = "30-12-26 15:52:16";
        assertEquals(ReceiptRead.OK, ReceiptRead.judge(bankily(ref, on), MINE, ReceiptRead.millis("2026-12-30T23:50:00")).level);
        ReceiptRead.Verdict v = ReceiptRead.judge(bankily(ref, on), MINE, ReceiptRead.millis("2026-12-31T00:05:00"));
        assertEquals(ReceiptRead.WARN, v.level);
        assertEquals(1, v.old);
        assertTrue(v.why.toString().contains("أي أمس"));
        v = ReceiptRead.judge(bankily(ref, on), MINE, ReceiptRead.millis("2027-01-01T09:00:00"));
        assertEquals(2, v.old);
        assertTrue(v.why.toString().contains("يومين"));
        // made just before midnight
        assertEquals(ReceiptRead.OK, ReceiptRead.judge(bankily("0526123023580012345", "30-12-26 23:58:00"), MINE, ReceiptRead.millis("2026-12-31T00:20:00")).level);
        // a false one stays false
        assertEquals(ReceiptRead.FAKE, ReceiptRead.judge(bankily("0526122011200512345", "30-12-26 11:20:09"), MINE, ReceiptRead.millis("2026-12-31T09:00:00")).level);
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

    // ---- the shapes of his Dec 31 2026 pictures, every number invented ----

    private static final List<String> OWN = Arrays.asList("22000001", "10000007");
    /** Bank, branch, the account with his number inside it, the key. */
    private static final String HIS_ACCOUNT = "00099009992100000074199";

    /** The Arabic window as the reader gives it: its letters come as junk or not at all, and the sides may change. */
    @Test
    public void theArabicWindow() {
        for (String[] rows : new String[][] {
            { "!all Ji", "22000001 : l", "MRU 9370", ":", "1426122317543440001", "26-12-23 : 9l", "17:54:37" },
            { "22000001", "MRU 9370", "1426122317543440001", "26-12-23", "17:54:37" },
            { "النقل ناجح!", "المستفيد: 22000001 المبلغ المرسل:", "MRU 9370", "معرف المعاملة :", "1426122317543440001", "التاريخ والوقت : 26-12-23", "17:54:37" },
            { "المستفيد: 22000001 المبلغ المرسل: 9370", "MRU", "معرف المعاملة : 1426122317543440001", "التاريخ والوقت : 26-12-23 17:54:37" },
            { "9370 : Jl 22000001 :l", "MRU", "1426122317543440001 : l", "17:54:37 26-12-23 : l" },
            { "9370 :22000001", "1426122317543440001", "26-12-23 17:54:37" },
            { "0:54", "22000001", "370", "22000001", "MRU 9370", "1426122317543440001", "26-12-23", "17:54:37" },
        }) {
            ReceiptRead.Receipt r = read(rows);
            String at = Arrays.toString(rows);
            assertEquals(at, "bankily", r.bank);
            assertEquals(at, "1426122317543440001", r.ref);
            assertEquals(at, 9370, r.amount, 0);
            assertEquals(at, "MRU", r.unit);
            assertEquals(at, "2026-12-23T17:54:37", r.on);
            assertEquals(at, "22000001", r.to);
            assertEquals(at, ReceiptRead.OK, ReceiptRead.judge(r, OWN, ReceiptRead.millis("2026-12-23T21:00:00")).level);
        }
    }

    @Test
    public void aChangedDayInTheArabicWindowIsStillSeen() {
        ReceiptRead.Verdict v = ReceiptRead.judge(read("22000001", "MRU 9370", "1426122317543440001", "26-12-29", "17:54:37"), OWN, NOW);
        assertEquals(ReceiptRead.FAKE, v.level);
        assertTrue(v.why.toString(), v.why.get(0).contains("26-12-23") && v.why.get(0).contains("26-12-29"));
    }

    @Test
    public void aBankAccountIsHisOnlyWithHisNumberInside() {
        String[] rows = { HIS_ACCOUNT + " :l", "MRU 20000", "0926123012325140001", "26-12-30 12:32:51" };
        ReceiptRead.Receipt r = read(rows);
        assertEquals("0926123012325140001", r.ref);
        assertEquals(HIS_ACCOUNT, r.to);
        assertEquals(20000, r.amount, 0);
        assertEquals(ReceiptRead.OK, ReceiptRead.judge(r, OWN, NOW).level);
        assertEquals(ReceiptRead.OK, ReceiptRead.judge(r, Arrays.asList("22000001", HIS_ACCOUNT), NOW).level);
        // the phone alone is written: an account not known is told
        ReceiptRead.Verdict v = judge(r);
        assertEquals(ReceiptRead.WARN, v.level);
        assertTrue(v.why.toString(), v.why.get(1).contains("حساب بنكي"));
    }

    @Test
    public void anotherPhoneIsTold() {
        ReceiptRead.Verdict v = ReceiptRead.judge(read("33000009", "MRU 9370", "1426122917543440001", "26-12-29", "17:54:37"), OWN, NOW);
        assertEquals(ReceiptRead.WARN, v.level);
        assertTrue(v.why.toString(), v.why.get(1).contains("33000009"));
    }

    @Test
    public void theBanksSms() {
        for (String[] rows : new String[][] {
            { "Bankily", "54600.0 MRU :", "22000001 :", "ID : 052612301120051", "2345" },
            { "54600.0 MRU", "22000001", "ID: 052612301120051 2345" },
        }) {
            ReceiptRead.Receipt r = read(rows);
            assertEquals(Arrays.toString(rows), "0526123011200512345", r.ref);
            assertEquals(54600, r.amount, 0);
            assertEquals("22000001", r.to);
            assertNull(r.on);
            assertEquals(ReceiptRead.PLAIN, ReceiptRead.judge(r, OWN, NOW).level);
        }
    }

    private static final String[] NOTICES = {
        "19,2", "Notifications", "Générale  Demandes reçues  Demandes envoyées",
        "Transfert d'argent  30-12-26", "Montant : 2000 MRU", "Beneficiaire : DEMO UN", "DEUX,33000009", "0426123018485570001",
        "Transfert d'argent  30-12-26", "Montant : 500 MRU", "Expediteur : Demo Trois", "Quatre,44000009", "0526123018331650002",
        "Transfert d'argent  29-12-26", "Montant : 4000 MRU", "Expediteur : Demo", "Accueil  Favoris  Notifications  Aide",
    };

    @Test
    public void theNotificationsPage() {
        ReceiptRead.Receipt page = read(NOTICES);
        assertTrue(page.many);
        assertEquals(2, page.ops.size());
        ReceiptRead.Receipt sent = page.ops.get(0), got = page.ops.get(1);
        assertEquals("0426123018485570001", sent.ref);
        assertEquals(2000, sent.amount, 0);
        assertEquals("33000009", sent.to);
        assertEquals("2026-12-30", sent.on);
        assertEquals(ReceiptRead.WARN, judge(sent).level);
        assertEquals("0526123018331650002", got.ref);
        assertEquals(500, got.amount, 0);
        assertEquals("44000009", got.from);
        assertTrue(got.in);
        assertNull(got.to);
        assertEquals(ReceiptRead.OK, judge(got).level);
        // one alone on the screen is that receipt
        ReceiptRead.Receipt one = read(Arrays.copyOfRange(NOTICES, 8, 13));
        assertEquals("0526123018331650002", one.ref);
        assertEquals(500, one.amount, 0);
        assertTrue(one.ops.isEmpty() && !one.many);
    }

    @Test
    public void theAccountsPage() {
        ReceiptRead.Receipt page = read(
            "Comptes", "Banque Demo", HIS_ACCOUNT, "Solde", "90 324.61 MRU", "De  À", "30 Dec 2026  31 Dec 2026",
            "BKL-Tranfsert Argent Client  Dr 2 000 MRU", "22000001 33000009  30-12-26 18:48:59", "Trs id: 0426123018485570001",
            "BKL-Frais sur Opération  Dr 4.31 MRU", "22000001 33000009  30-12-26 18:49:00", "Trs id: 0426123018485570001",
            "BKL-Taxes sur Opération  Dr 0.86 MRU", "22000001 33000009  30-12-26 18:49:00", "Trs id: 0426123018485570001",
            "BKL-Tranfsert Argent Client  Cr 500 MRU", "44000009 22000001  30-12-26 18:33:17", "Trs id: 0526123018331650002",
            "BKL-Recharge Téléphonique  Dr 1 000 MRU", "22000001  30-12-26 18:16:59", "Trs id: 0626123018165890003");
        assertEquals(3, page.ops.size());
        ReceiptRead.Receipt sent = page.ops.get(0), got = page.ops.get(1), credit = page.ops.get(2);
        assertEquals(2000, sent.amount, 0);
        assertEquals("22000001", sent.from);
        assertEquals("33000009", sent.to);
        assertEquals("2026-12-30T18:48:59", sent.on);
        ReceiptRead.Verdict out = ReceiptRead.judge(sent, OWN, ReceiptRead.millis("2026-12-31T00:34:00"));
        assertEquals(ReceiptRead.WARN, out.level);
        assertTrue(out.why.toString(), out.why.get(1).contains("خرج من رقمك"));
        // «Cr» came to him, «Dr» left
        assertTrue(got.in && !sent.in && !credit.in);
        assertEquals(500, got.amount, 0);
        assertEquals("22000001", got.to);
        assertEquals(ReceiptRead.OK, ReceiptRead.judge(got, OWN, ReceiptRead.millis("2026-12-30T23:34:00")).level);
        assertTrue(credit.credit);
        assertTrue(ReceiptRead.judge(credit, OWN, ReceiptRead.millis("2026-12-31T00:34:00")).why.toString().contains("شحن رصيد"));
        // the transfer's own row went off the screen: its fee is not the amount
        ReceiptRead.Receipt cut = read("BKL-Frais sur Opération  Dr 4.31 MRU", "22000001 33000009  30-12-26 18:49:00", "Trs id: 0426123018485570001");
        assertEquals(0, cut.amount, 0);
        assertEquals("33000009", cut.to);
    }

    @Test
    public void sedad() {
        for (String[] rows : new String[][] {
            { "SEDAD BANK", "BY BMI", "4.320,00 ägil", "Demo Nom", "22000001", "20:09:50 25-12-2026", "TR07000000271" },
            { "2,7 K/s  00:46", "SEDAD BANK", "4.320,00", "J! Demo Nom", "22000001  :", "20:09:50 25-12-2026", "TRO7OOOOOO271" },
            { "ENVOI Vous avez envoyé 4320.0 MRU à Demo…", "SEDAD BANK", "Vous avez envoyé 4.320,00 MRU", "à Demo Nom", "Numéro de téléphone  22000001", "Date de paiement  25-12-2026 20:09:50", "ID de la transaction  TR07000000271", "Retour à l'accueil" },
            { "السداد", "SEDAD BANK", "لقد قمتم بإرسال 4.320,00 أوقية", "إلى Demo Nom", "رقم الهاتف 22000001", "تاريخ الدفع 25-12-2026 20:09:50", "رقم المعاملة TR07000000271" },
        }) {
            ReceiptRead.Receipt r = read(rows);
            String at = Arrays.toString(rows);
            assertEquals(at, "sedad", r.bank);
            assertEquals(at, "TR07000000271", r.ref);
            assertEquals(at, 4320, r.amount, 0);
            assertEquals(at, "MRU", r.unit);
            assertEquals(at, "22000001", r.to);
            assertEquals(at, "2026-12-25T20:09:50", r.on);
            assertEquals(at, ReceiptRead.PLAIN, ReceiptRead.judge(r, OWN, ReceiptRead.millis("2026-12-25T22:00:00")).level);
        }
        assertEquals(ReceiptRead.WARN, judge(read("SEDAD BANK", "4.320,00", "22000001", "20:09:50 30-12-2026", "TR0700000027")).level);
        assertEquals(ReceiptRead.WARN, judge(read("SEDAD BANK", "4.320,00", "33000009", "20:09:50 30-12-2026", "TR07000000271")).level);
    }

    @Test
    public void sedadsNotificationHasNoNumber() {
        ReceiptRead.Receipt r = read("Sedad", "ENVOI", "22000001 agil 20000.0", "(BANKILY)", "SEDAD BANK", "22000001  Demo Nom");
        assertEquals("sedad", r.bank);
        assertNull(r.ref);
        assertEquals(20000, r.amount, 0);
        assertEquals("22000001", r.to);
        ReceiptRead.Verdict v = judge(r);
        assertEquals(ReceiptRead.UNREAD, v.level);
        assertTrue(v.why.get(0).contains("لا يحمل رقم عملية"));
    }

    @Test
    public void sedadsNumbersGrowWithTheTime() {
        String early = "2026-12-14T18:54:01", late = "2026-12-25T20:09:50";
        assertNull(ReceiptRead.outOfOrder("TR07000000100", early, "TR07000000900", late));
        assertNull(ReceiptRead.outOfOrder("TR07000000900", late, "TR07000000100", early));
        assertTrue(ReceiptRead.outOfOrder("TR07000000100", late, "TR07000000900", early).contains("أصغر"));
        assertTrue(ReceiptRead.outOfOrder("TR07000000900", early, "TR07000000100", late).contains("أكبر"));
        // another hour of a country beside, no date, another shape: nothing is said
        assertNull(ReceiptRead.outOfOrder("TR07000000100", "2026-12-14T19:54:01", "TR07000000900", early));
        assertNull(ReceiptRead.outOfOrder("TR07000000100", null, "TR07000000900", early));
        assertNull(ReceiptRead.outOfOrder("0526123011200512345", late, "TR07000000900", early));
    }

    /** A photo of another phone, lying on its side: each line's letters run up or down the picture. */
    @Test
    public void aPhotoOnItsSide() {
        String[][] page = { { "22000001 : l", "200", "300" }, { "18000", "50", "302" }, { "MRU", "180", "340" }, { "1426122614492340001", "60", "420" }, { "26-12-26 14:49:23", "80", "460" } };
        for (int turn = 0; turn < 4; turn++) {
            for (double tilt : new double[] { 0, 0.06, -0.06 }) {
                List<ReceiptRead.Quad> quads = new java.util.ArrayList<>();
                double a = turn * Math.PI / 2 + tilt;
                for (String[] l : page) {
                    double x = Double.parseDouble(l[1]), y = Double.parseDouble(l[2]), w = l[0].length() * 9, h = 20;
                    double[] p = at(x, y, a), q = at(x + w, y, a), d = at(x, y + h, a);
                    quads.add(new ReceiptRead.Quad(l[0], p[0], p[1], q[0], q[1], d[0], d[1]));
                }
                // WhatsApp around the picture stands upright
                if (turn != 0) quads.add(new ReceiptRead.Quad("+222 33 00 00 09", 100, 20, 400, 20, 100, 60));
                assertEquals(turn, ReceiptRead.turnOf(quads));
                ReceiptRead.Receipt r = ReceiptRead.parse(ReceiptRead.rows(ReceiptRead.straight(quads)), NOW);
                String said = turn + " " + tilt + " " + ReceiptRead.rows(ReceiptRead.straight(quads));
                assertEquals(said, "1426122614492340001", r.ref);
                assertEquals(said, 18000, r.amount, 0);
                assertEquals(said, "22000001", r.to);
                assertEquals(said, "2026-12-26T14:49:23", r.on);
            }
        }
    }

    private static double[] at(double x, double y, double a) {
        return new double[] { 700 + x * Math.cos(a) - y * Math.sin(a), 700 + x * Math.sin(a) + y * Math.cos(a) };
    }
}
