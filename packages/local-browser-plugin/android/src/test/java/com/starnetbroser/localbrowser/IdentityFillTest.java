package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class IdentityFillTest {

    @Test
    public void usDateTurnsIsoIntoStarlinkFormat() {
        assertEquals("01/02/1990", IdentityFill.usDate("1990-01-02"));
        assertEquals("", IdentityFill.usDate(null));
        assertEquals("02.01.1990", IdentityFill.usDate("02.01.1990"));
    }

    @Test
    public void nothingToFillGivesNoScript() {
        assertNull(IdentityFill.script("", " ", null, "", "", ""));
    }

    @Test
    public void scriptCarriesTheValuesAsLiteralsAndNeverClicksAButton() {
        String s = IdentityFill.script("YAHYA \"H\"", "Mauritania", "1990-01-02", "A12345678", "", "data:image/jpeg;base64,AAAA");
        assertNotNull(s);
        assertTrue(s.contains("\"YAHYA \\\"H\\\"\""));
        assertTrue(s.contains("\"01/02/1990\""));
        assertTrue(s.contains("\"A12345678\""));
        assertFalse(s.contains("button(/")); // the helper exists in the shared prelude, but is never called
    }

    @Test
    public void kindsAreOnlyPassportAndSelfie() {
        assertTrue(IdentityStore.validKind("passport"));
        assertTrue(IdentityStore.validKind("selfie"));
        assertFalse(IdentityStore.validKind("../x"));
    }
}
