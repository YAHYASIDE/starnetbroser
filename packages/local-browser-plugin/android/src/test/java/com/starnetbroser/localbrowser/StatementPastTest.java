package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** ⛔ What a bank showed before and shows no more, with made-up people and amounts. */
public class StatementPastTest {

    private static final long NOW = ReceiptRead.millis("2026-12-31T12:00:00");
    private static final long LATER = NOW + 3_600_000L;

    /** «in 5 000 70000001 30 10:45» for each operation, as Orange writes it. */
    private static StatementRead.Page orange(String... ops) {
        List<String> words = new ArrayList<>(Arrays.asList("Dernières transactions"));
        for (String op : ops) {
            String[] p = op.split(" ");
            words.addAll(Arrays.asList("Transfert national " + (p[0].equals("in") ? "De " : "à ") + p[2], (p[0].equals("in") ? "" : "- ") + p[1] + " CFA", p[3] + " décembre 2026 à " + p[4], "Voir détails"));
        }
        StatementRead.Page page = StatementRead.parse(words, "orange");
        page.twice = true;
        return page;
    }

    private static JSONArray seen(StatementRead.Page page) throws Exception {
        return StatementPast.remember(new JSONArray(), page, Collections.emptyList(), NOW);
    }

    private static final String A = "in 5000 70000001 30 10:45";
    private static final String B = "in 7000 70000002 30 09:30";
    private static final String C = "out 2000 70000003 30 08:15";
    private static final String D = "in 1000 70000004 29 20:00";
    private static final String NEW = "in 300 70000005 31 11:00";

    @Test
    public void takenBack() throws Exception {
        JSONArray past = seen(orange(A, B, C, D));
        StatementPast.Lost lost = StatementPast.lost(past, orange(NEW, A, C, D));
        assertEquals(1, lost.gone.size());
        assertTrue(lost.unsure.isEmpty());
        assertEquals("70000002", lost.gone.get(0).getString("n"));
        assertEquals(7000, lost.gone.get(0).getDouble("v"), 0);
    }

    @Test
    public void whatIsThereOrBelowTheLastLineIsNotLost() throws Exception {
        JSONArray past = seen(orange(A, B, C, D));
        assertTrue(StatementPast.lost(past, orange(NEW, A, B, C, D)).all().isEmpty());
        // the page was read to the 30th 09:30 only: the older ones are not missed, nor one of that very minute
        assertTrue(StatementPast.lost(past, orange(NEW, A, B)).all().isEmpty());
        assertTrue(StatementPast.lost(past, orange(NEW, A, "in 50 70000009 30 09:30")).all().isEmpty());
    }

    @Test
    public void toldUntilHeAnswersAndGoneWhenItComesBack() throws Exception {
        JSONArray past = seen(orange(A, B, C, D));
        StatementRead.Page page = orange(NEW, A, C, D);
        JSONArray next = StatementPast.remember(past, page, StatementPast.lost(past, page).gone, LATER);
        assertEquals(5, next.length());
        int open = 0;
        for (int i = 0; i < next.length(); i++) if (StatementPast.open(next.getJSONObject(i))) open++;
        assertEquals(1, open);
        // not found a second time
        assertTrue(StatementPast.lost(next, page).all().isEmpty());
        // the bank shows it again
        JSONArray back = StatementPast.remember(next, orange(NEW, A, B, C, D), Collections.emptyList(), LATER);
        assertEquals(5, back.length());
        for (int i = 0; i < back.length(); i++) assertFalse(StatementPast.open(back.getJSONObject(i)));
    }

    @Test
    public void anOpenOneIsNeverForgotten() throws Exception {
        JSONArray past = seen(orange(A, B, C, D));
        StatementRead.Page page = orange(NEW, A, C, D);
        JSONArray next = StatementPast.remember(past, page, StatementPast.lost(past, page).gone, NOW + 60 * 86_400_000L);
        assertEquals(1, next.length());
        assertEquals("70000002", next.getJSONObject(0).getString("n"));
    }

    @Test
    public void aFilteredPageIsAsked() throws Exception {
        JSONArray past = seen(orange(A, B, C, "in 800 70000006 30 08:10", "in 900 70000007 30 08:05", D));
        // a search: one is left of many
        StatementPast.Lost search = StatementPast.lost(past, orange(A, D));
        assertTrue(search.gone.isEmpty());
        assertEquals(4, search.unsure.size());
        // only what came in
        StatementPast.Lost in = StatementPast.lost(past, orange(A, B, "in 800 70000006 30 08:10", "in 900 70000007 30 08:05", D));
        assertTrue(in.gone.isEmpty());
        assertEquals(1, in.unsure.size());
    }

    @Test
    public void anotherAccountIsAsked() throws Exception {
        JSONArray past = seen(orange(A, D));
        past = StatementPast.remember(past, orange(B, C, "in 60 70000008 29 10:00"), Collections.emptyList(), LATER);
        StatementPast.Lost lost = StatementPast.lost(past, orange(NEW, B, C, "in 60 70000008 29 10:00"));
        assertTrue(lost.gone.isEmpty());
        assertEquals(2, lost.unsure.size());
    }

    @Test
    public void twoAlikeAndOneTakenBack() throws Exception {
        String same = "in 5000 70000001 30 10:45";
        JSONArray past = seen(orange(NEW, same, same, C));
        assertEquals(4, past.length());
        assertEquals(1, StatementPast.lost(past, orange(NEW, same, C)).gone.size());
    }

    @Test
    public void aFigureReadWrongInAPictureIsNotAVanishedOne() throws Exception {
        StatementRead.Page first = orange(A, "in 7800 70000002 30 09:30", C, D);
        first.picture = true;
        JSONArray past = seen(first);
        assertTrue(StatementPast.lost(past, orange(NEW, A, B, C, D)).all().isEmpty());
        // and it is known right from now on
        past = StatementPast.remember(past, orange(NEW, A, B, C, D), Collections.emptyList(), LATER);
        assertEquals(5, past.length());
        assertEquals(1, StatementPast.lost(past, orange(NEW, A, C, D)).gone.size());
    }

    @Test
    public void theSecondLookFindsIt() throws Exception {
        StatementRead.Page page = orange(NEW, A, C, D);
        List<JSONObject> lost = StatementPast.lost(seen(orange(A, B, C, D)), page).all();
        assertEquals(1, lost.size());
        StatementPast.found(lost, orange(NEW, A), page);
        assertEquals(1, lost.size());
        StatementPast.found(lost, orange(A, B), page);
        assertTrue(lost.isEmpty());
        assertEquals(5, page.ops.size());
    }

    @Test
    public void theRecordItWasWrittenAs() throws Exception {
        StatementRead.Page page = orange(NEW, A, C, D);
        List<JSONObject> gone = StatementPast.lost(seen(orange(A, "in 5000 70000002 30 09:30", C, D)), page).gone;
        JSONObject first = new JSONObject("{v:5000,in:true,d:'2026-12-30',l:'زبون أ'}").put("t", ReceiptRead.millis("2026-12-30T10:50:00"));
        JSONObject second = new JSONObject("{v:5000,in:true,d:'2026-12-30',l:'زبون ب'}").put("t", ReceiptRead.millis("2026-12-30T09:33:00"));
        JSONObject row = new JSONObject().put("unit", "فرانك").put("books", new JSONObject().put("from", "2020-01-01").put("moves", new JSONArray(Arrays.asList(first, second))));
        Map<JSONObject, JSONObject> records = StatementPast.records(gone, page, row, r -> false, NOW, new JSONArray());
        assertEquals("زبون ب", records.get(gone.get(0)).getString("l"));
        assertTrue(StatementPast.records(gone, page, null, r -> false, NOW, new JSONArray()).isEmpty());
    }

    private static ReceiptRead.Receipt receipt(String ref, double amount, String on, String to) {
        ReceiptRead.Receipt r = new ReceiptRead.Receipt();
        r.bank = "orange";
        r.ref = ref;
        r.amount = amount;
        r.unit = "CFA";
        r.on = on;
        r.to = to;
        return r;
    }

    private static int unseen(ReceiptRead.Receipt... list) {
        return StatementPast.unseen(orange(NEW, A, B, C, D), Arrays.asList(list), Arrays.asList("22000001"), Collections.singleton("SKIPPED1"), NOW).size();
    }

    @Test
    public void aCheckedReceiptMustBeOnThePage() throws Exception {
        assertEquals(0, unseen(receipt("PP261230.1045.A11111", 5000, "2026-12-30T10:45:10", "22000001")));
        assertEquals(1, unseen(receipt("PP261230.1100.A11112", 6000, "2026-12-30T11:00:10", "22000001")));
        // two receipts of one transfer's amount, and one transfer
        assertEquals(1, unseen(receipt("PP261230.1045.A11111", 5000, "2026-12-30T10:45:10", null), receipt("PP261230.1046.A11119", 5000, "2026-12-30T10:46:10", null)));
        // to another's number, older than the page, too new, left by him, without a time
        assertEquals(0, unseen(receipt("X1", 6000, "2026-12-30T11:00:10", "33000009"), receipt("X2", 6000, "2026-12-29T11:00:10", null), receipt("X3", 6000, "2026-12-31T11:55:00", null), receipt("SKIPPED1", 6000, "2026-12-30T11:00:10", null), receipt("X4", 6000, "2026-12-30", null)));
    }
}
