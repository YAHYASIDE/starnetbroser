package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import org.json.JSONArray;
import org.junit.Test;

/** 👤 Whose receipt it is, from what is around it. */
public class WhoIsItTest {

    private static JSONArray people() throws Exception {
        return new JSONArray("[{id:'client:a',n:'أحمد التجريبي',k:[],p:['33000001'],l:[],c:1},{id:'client:b',n:'محمد سالم',k:[],p:['33000002'],l:[],c:1},{id:'client:c',n:'محمد فال',k:[],p:[],l:[],c:1},"
            + "{id:'d1',n:'جهاز السوق',k:['shop@example.com','00000123GBK'],p:['33000001'],l:[],g:'client:a'},{id:'d2',n:'جهاز سالم',k:['two@example.com'],p:['44000002'],l:[],g:'client:b'},{id:'d3',n:'بلا زبون',k:['alone@example.com'],p:[],l:[]},{id:'d4',n:'قديم',k:['gone@example.com'],x:1}]");
    }

    private static WhoIsIt.Clues in(String title, String... lines) {
        WhoIsIt.Clues c = new WhoIsIt.Clues();
        c.title = title;
        c.lines = Arrays.asList(lines);
        c.mine = Arrays.asList("22000001");
        return c;
    }

    private static String said(WhoIsIt.Clues c) throws Exception {
        StringBuilder out = new StringBuilder();
        for (WhoIsIt.Guess g : WhoIsIt.guess(people(), c)) out.append(g.id()).append(g.sure ? "! " : " ");
        return out.toString().trim();
    }

    @Test
    public void theNumberOverTheConversation() throws Exception {
        assertEquals("client:a!", said(in("+222 33 00 00 01")));
        // the number of one of their devices is theirs too
        assertEquals("client:b!", said(in("\u202A+222 44 00 00 02\u202C")));
        assertEquals("", said(in("+222 22 00 00 01")));
    }

    @Test
    public void theName() throws Exception {
        assertEquals("client:a!", said(in("احمد التجريبي ستارلينك")));
        // near it: shown, not chosen
        assertEquals("client:b", said(in("محمد سالم السوق")));
        assertEquals("client:b client:c", said(in("محمد")));
        assertEquals("", said(in("مجموعة العمل")));
    }

    @Test
    public void anEmailOrADeviceInTheConversation() throws Exception {
        assertEquals("client:a!", said(in("صاحب المحل", "السلام عليكم", "Shop@Example.com", "شكرا")));
        assertEquals("d3!", said(in("x", "alone@example.com")));
        assertEquals("", said(in("x", "gone@example.com")));
        // two customers' emails: he chooses
        WhoIsIt.Clues both = in("x", "shop@example.com", "two@example.com");
        List<WhoIsIt.Guess> g = WhoIsIt.guess(people(), both);
        assertEquals(2, g.size());
        assertFalse(g.get(0).sure);
        // the one over the conversation is before what is in it
        both.title = "33000002";
        assertEquals("client:b", WhoIsIt.guess(people(), both).get(0).id());
        assertTrue(WhoIsIt.guess(people(), both).get(0).sure);
    }

    @Test
    public void theNumberOnTheReceiptAndNeverHisOwn() throws Exception {
        WhoIsIt.Clues c = in("", "حول على 22000001", "محمد فال");
        assertEquals("client:c", said(c));
        c.number = "33000001";
        assertEquals("client:a! client:c", said(c));
        c.number = "22000001";
        assertEquals("client:c", said(c));
    }

    @Test
    public void whoItWasLastTime() throws Exception {
        WhoIsIt.Clues c = in("السوق الكبير", "33000001");
        c.before = "client:c";
        assertEquals("client:c! client:a", said(c));
        // deleted since
        c.before = "client:z";
        assertEquals("client:a", said(c));
    }
}
