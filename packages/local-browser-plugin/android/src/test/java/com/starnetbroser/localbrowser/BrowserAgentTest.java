package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class BrowserAgentTest {

    @Test
    public void dropsTheWebViewMarks() {
        String webView = "Mozilla/5.0 (Linux; Android 14; SM-A546B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36";
        assertEquals("Mozilla/5.0 (Linux; Android 14; SM-A546B Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", BrowserAgent.chromeLike(webView));
    }

    @Test
    public void leavesAChromeAgentAndNullAlone() {
        String chrome = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
        assertEquals(chrome, BrowserAgent.chromeLike(chrome));
        assertNull(BrowserAgent.chromeLike(null));
    }
}
