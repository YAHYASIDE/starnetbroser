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
        assertEquals("05/26/2002", IdentityFill.usDate("2002-05-26"));
        assertEquals("", IdentityFill.usDate(null));
        assertEquals("26.05.2002", IdentityFill.usDate("26.05.2002"));
    }

    @Test
    public void nothingToFillGivesNoScript() {
        assertNull(IdentityFill.script("", " ", null, "", "", ""));
    }

    @Test
    public void scriptCarriesTheValuesAsLiteralsAndNeverClicksAButton() {
        String s = IdentityFill.script("YAHYA \"H\"", "Mauritania", "2002-05-26", "B03428947", "", "data:image/jpeg;base64,AAAA");
        assertNotNull(s);
        assertTrue(s.contains("\"YAHYA \\\"H\\\"\""));
        assertTrue(s.contains("\"05/26/2002\""));
        assertTrue(s.contains("\"B03428947\""));
        assertFalse(s.contains("button(/")); // the helper exists in the shared prelude, but is never called
    }

    @Test
    public void kindsAreOnlyPassportAndSelfie() {
        assertTrue(IdentityStore.validKind("passport"));
        assertTrue(IdentityStore.validKind("selfie"));
        assertFalse(IdentityStore.validKind("../x"));
    }
}
