package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.Before;
import org.junit.Test;

/** 🔐 The seal itself, with a plain key in the Keystore's place. */
public class PhoneVaultTest {

    private static SecretKey key(int fill) {
        byte[] b = new byte[32];
        java.util.Arrays.fill(b, (byte) fill);
        return new SecretKeySpec(b, "AES");
    }

    @Before
    public void up() {
        PhoneVault.keys = make -> key(1);
    }

    @Test
    public void opensWhatItSealed_andNeverTheSameTextTwice() {
        String a = PhoneVault.seal("claude", "demo-secret");
        assertNotEquals(a, PhoneVault.seal("claude", "demo-secret"));
        assertFalse(a.contains("demo-secret"));
        assertEquals("demo-secret", PhoneVault.open("claude", a).text);
    }

    @Test
    public void anotherKey_anotherName_orChangedText_opensNothing() {
        String a = PhoneVault.seal("claude", "demo-secret");
        assertTrue(PhoneVault.open("agent-pack", a).lost);
        char end = a.charAt(a.indexOf(':') + 1);
        assertTrue(PhoneVault.open("claude", a.replace(":" + end, ":" + (end == 'A' ? 'B' : 'A'))).lost);
        PhoneVault.keys = make -> key(2);
        assertNull(PhoneVault.open("claude", a).text);
        assertTrue(PhoneVault.open("claude", "{}").lost);
    }

    @Test
    public void aRefusalNow_isNotALostSecret() {
        String a = PhoneVault.seal("claude", "demo-secret");
        PhoneVault.keys = make -> { throw new java.security.KeyStoreException("busy"); };
        assertNull(PhoneVault.seal("claude", "x"));
        assertNull(PhoneVault.open("claude", a).text);
        assertFalse(PhoneVault.open("claude", a).lost);
    }
}
