package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

/** Made-up numbers. */
public class PrintedCodeTest {

    private static final List<String> NONE = Collections.emptyList();

    private static String picked(List<String> lines, List<String> codes) {
        return ScreenRead.pick(PrintedCode.fix(lines, codes)).toString();
    }

    @Test
    public void thePrintedSquareSaysTheNumberExactly() {
        List<String> read = Arrays.asList("SL-KIT alo", "STARLINK", "P/N: 04000000-500", "S/N: MIFVO0000123GBK", "Made in Vietnam");
        assertEquals("[sn:M1FV00000123GBK]", picked(read, Arrays.asList("M1FV00000123GBK")));
        // B read as 8, and one letter lost
        assertEquals("[sn:M1FV00000123GBK]", picked(Arrays.asList("S/N: M1FV0000123G8K"), Arrays.asList("M1FV00000123GBK")));
    }

    @Test
    public void withoutASquareNoLetterOAndNoLetterI() {
        assertEquals("[sn:M1FV00000123GBK]", picked(Arrays.asList("STARLINK", "S/N: MIFVO0000123GBK"), NONE));
        assertEquals("[kit:KIT00012345ABC]", picked(Arrays.asList("KITOO0I2345ABC"), NONE));
    }

    @Test
    public void aCodeAloneIsTaken() {
        assertEquals("[kit:KIT00012345ABC]", picked(Arrays.asList("STARLINK"), Arrays.asList("KIT00012345ABC")));
        assertEquals("[]", picked(Arrays.asList("STARLINK"), Arrays.asList("https://example.com/AB12345678901")));
    }

    @Test
    public void otherPicturesAreLeftAsTheyAre() {
        assertEquals("[mail:IO123456789@example.com]", picked(Arrays.asList("IO123456789@example.com"), NONE));
        assertEquals("[sn:OPI123456789]", picked(Arrays.asList("Reference OPI123456789"), NONE));
    }

    @Test
    public void sureOnlyOfWhatTheCodeSaid() {
        assertTrue(PrintedCode.sure(Arrays.asList("M1FV00000123GBK"), Arrays.asList("M1FV00000123GBK")));
        assertFalse(PrintedCode.sure(Arrays.asList("M1FV00000123GBK", "KIT00012345ABC"), Arrays.asList("M1FV00000123GBK")));
        assertFalse(PrintedCode.sure(Arrays.asList("22000001"), NONE));
    }
}
