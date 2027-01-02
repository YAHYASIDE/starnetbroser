package com.starnetbroser.localbrowser;

import static org.junit.Assert.*;

import android.app.Application;
import android.content.Context;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

/** 🔐 PhoneVault's file and answers. The Keystore itself exists on a real phone only: a plain key stands for it here. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class VaultTest {
    private Application app;
    private SecretKey key;

    private static SecretKey made() throws Exception {
        KeyGenerator g = KeyGenerator.getInstance("AES");
        g.init(256);
        return g.generateKey();
    }

    @Before
    public void up() throws Exception {
        app = RuntimeEnvironment.getApplication();
        key = made();
        PhoneVault.keys = make -> key;
    }

    private JSONObject ask(String op, String value) {
        return PhoneVault.apply(app, op, "claude", value);
    }

    @Test
    public void keptSealedAndGivenBack() throws Exception {
        assertTrue(ask("set", "demo-secret").getBoolean("ok"));
        String file = app.getSharedPreferences("starnet_vault", Context.MODE_PRIVATE).getAll().toString();
        assertFalse(file.contains("demo-secret"));
        assertEquals("demo-secret", ask("get", "").getString("value"));
        assertTrue(ask("remove", "").getBoolean("ok"));
        assertTrue(ask("get", "").isNull("value"));
    }

    @Test
    public void aCopyOnAnotherPhoneOpensNothing() throws Exception {
        ask("set", "demo-secret");
        key = made();
        JSONObject a = ask("get", "");
        assertTrue(a.getBoolean("ok"));
        assertTrue(a.isNull("value"));
    }

    @Test
    public void onlyTheNamesItKnows() throws Exception {
        assertFalse(PhoneVault.apply(app, "set", "other", "x").getBoolean("ok"));
        assertFalse(PhoneVault.apply(app, "read", "claude", "x").getBoolean("ok"));
    }

    @Test
    public void aPhoneThatRefusesSaysSo() throws Exception {
        PhoneVault.keys = make -> { throw new java.security.KeyStoreException("busy"); };
        assertFalse(ask("set", "demo-secret").getBoolean("ok"));
    }
}
