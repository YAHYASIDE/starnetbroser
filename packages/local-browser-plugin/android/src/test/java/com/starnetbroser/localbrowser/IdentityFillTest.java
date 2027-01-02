package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

/** Made-up people only. */
public class IdentityFillTest {

    @Test
    public void usDateTurnsIsoIntoStarlinkFormat() {
        assertEquals("01/02/1990", IdentityFill.usDate("1990-01-02"));
        assertEquals("", IdentityFill.usDate(null));
        assertEquals("02.01.1990", IdentityFill.usDate("02.01.1990"));
    }

    @Test
    public void nothingToFillGivesNoScript() {
        assertNull(IdentityFill.script("", " ", null, "", ""));
    }

    @Test
    public void scriptCarriesTheValuesAsLiteralsAndNeverClicksAButton() {
        String s = IdentityFill.script("DEMO \"H\"", "Mauritania", "1990-01-02", "X0000000", "data:image/jpeg;base64,AAAA");
        assertNotNull(s);
        assertTrue(s.contains("\"DEMO \\\"H\\\"\""));
        assertTrue(s.contains("\"01/02/1990\""));
        assertTrue(s.contains("\"1990-01-02\""));
        assertTrue(s.contains("\"X0000000\""));
        assertFalse(s.contains("button(/")); // the helper exists in the shared prelude, but is never called
        assertFalse(s.contains("passport.jpg")); // the document's photo is his to add
    }

    @Test
    public void kindsAreOnlyPassportAndSelfie() {
        assertTrue(IdentityStore.validKind("passport"));
        assertTrue(IdentityStore.validKind("selfie"));
        assertFalse(IdentityStore.validKind("../x"));
    }

    @Test
    public void theDevicesOwnPersonThenTheOneForEveryDevice() throws Exception {
        JSONObject all = new JSONObject("{\"*\":{\"name\":\"ALL\"},\"a\":{\"name\":\"OWN\"},\"b\":{\"nationality\":\"X\"}}");
        assertEquals("OWN", IdentityStore.pick(all, "a").optString("name"));
        assertEquals("ALL", IdentityStore.pick(all, "b").optString("name"));
        assertEquals("ALL", IdentityStore.pick(all, "z").optString("name"));
        assertEquals("ALL", IdentityStore.pick(all, null).optString("name"));
    }

    @Test
    public void onePersonSavedBeforeCountsForEveryDeviceTwoDoNot() throws Exception {
        assertEquals("ONE", IdentityStore.pick(new JSONObject("{\"a\":{\"name\":\"ONE\"},\"b\":{\"name\":\"ONE\"}}"), "z").optString("name"));
        assertNull(IdentityStore.pick(new JSONObject("{\"a\":{\"name\":\"ONE\"},\"b\":{\"name\":\"TWO\"}}"), "z"));
        assertNull(IdentityStore.pick(new JSONObject("{}"), "z"));
    }
}
