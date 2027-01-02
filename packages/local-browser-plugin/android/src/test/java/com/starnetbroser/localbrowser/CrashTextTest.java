package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class CrashTextTest {
    @Test
    public void keepsTheKindTheAppLinesAndTheCause() {
        IllegalStateException cause = new IllegalStateException("inner");
        RuntimeException top = new RuntimeException("outer", cause);
        top.setStackTrace(new StackTraceElement[] {
            new StackTraceElement("android.os.Handler", "dispatch", "H.java", 10),
            new StackTraceElement("com.starnetbroser.localbrowser.ScreenPhoto", "take", "S.java", 160),
        });
        String text = CrashText.of("main", top);
        assertTrue(text.startsWith("thread main\njava.lang.RuntimeException: outer"));
        assertTrue(text.contains("at com.starnetbroser.localbrowser.ScreenPhoto.take:160"));
        assertTrue(text.contains("caused by java.lang.IllegalStateException: inner"));
    }

    @Test
    public void hidesLongNumbersAndCutsTheMessage() {
        assertEquals("card ••• ok", CrashText.message("card 4111111111111111 ok"));
        StringBuilder longText = new StringBuilder();
        for (int i = 0; i < 300; i++) longText.append('x');
        assertEquals(CrashText.MAX_MESSAGE + 1, CrashText.message(longText.toString()).length());
        assertEquals("", CrashText.message(null));
    }

    @Test
    public void staysShort() {
        RuntimeException e = new RuntimeException("x");
        StackTraceElement[] frames = new StackTraceElement[100];
        for (int i = 0; i < frames.length; i++) frames[i] = new StackTraceElement("com.starnetbroser.A", "m" + i, "A.java", i + 1);
        e.setStackTrace(frames);
        assertEquals(CrashText.MAX_LINES, CrashText.of("t", e).split("\n").length);
    }

    @Test
    public void picksTheCrashNearTheExit() {
        long[] times = { 1_000_000L, 5_000_000L };
        String[] texts = { "old", "new" };
        assertEquals("new", CrashText.near(times, texts, 5_020_000L));
        assertEquals("", CrashText.near(times, texts, 9_000_000L));
        assertFalse(CrashText.near(new long[0], new String[0], 1L).length() > 0);
    }
}
