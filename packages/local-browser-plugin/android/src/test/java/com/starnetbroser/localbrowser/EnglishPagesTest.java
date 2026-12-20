package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class EnglishPagesTest {

    @Test
    public void asksForEnglish() {
        assertEquals("en-US,en;q=0.9", EnglishPages.headers().get("Accept-Language"));
        assertTrue(EnglishPages.LANGUAGE_SCRIPT.contains("en-US"));
    }

    @Test
    public void onlyStarlinkPagesAreReissued() {
        assertTrue(EnglishPages.shouldReissue("https://www.starlink.com/account/home", "GET", true, new HashMap<>()));
        assertFalse(EnglishPages.shouldReissue("https://bank.example.com/3ds", "GET", true, new HashMap<>()));
        assertFalse(EnglishPages.shouldReissue("https://www.starlink.com/account/home", "POST", true, new HashMap<>()));
        assertFalse(EnglishPages.shouldReissue("https://www.starlink.com/account/home", "GET", false, new HashMap<>()));
    }

    @Test
    public void aLoadThatAlreadyAsksForEnglishIsNotReissuedAgain() {
        Map<String, String> headers = new HashMap<>();
        headers.put("accept-language", "en-US,en;q=0.9");
        assertFalse(EnglishPages.shouldReissue("https://www.starlink.com/account/home", "GET", true, headers));
        Map<String, String> spanish = new HashMap<>();
        spanish.put("Accept-Language", "es-ES,es;q=0.9");
        assertTrue(EnglishPages.shouldReissue("https://www.starlink.com/account/home", "GET", true, spanish));
    }
}
