package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.InvalidKeyException;
import java.security.KeyStore;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🔐 The phone's vault: a secret is sealed (AES-256-GCM) with a key made inside Android's Keystore - it never leaves it, so the app's files alone, copied or
 * backed up, open nothing. Each name is bound to its own seal: one secret's text cannot be put in another's place. Android 6+; older or refused = «ok» false,
 * and whoever asked keeps it the way they did before.
 */
final class PhoneVault {

    private static final String ALIAS = "starnet.vault.v1";
    private static final String FILE = "starnet_vault";
    private static final int TAG_BITS = 128;

    /** Where the sealing key comes from (a plain one in the tests). */
    interface Keys {
        /** @param make false = null when there is none. */
        SecretKey key(boolean make) throws GeneralSecurityException, java.io.IOException;
    }

    static volatile Keys keys = PhoneVault::keystoreKey;

    private PhoneVault() {}

    /** The names the pages may ask for. */
    static boolean known(String name) {
        return "claude".equals(name);
    }

    static synchronized JSONObject apply(Context context, String op, String name, String value) {
        JSONObject out = new JSONObject();
        try {
            out.put("ok", false);
            if (!known(name)) return out;
            SharedPreferences prefs = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
            if ("remove".equals(op)) return out.put("ok", prefs.edit().remove(name).commit());
            if ("set".equals(op)) {
                String sealed = value == null || value.isEmpty() ? null : seal(name, value);
                return out.put("ok", sealed != null && prefs.edit().putString(name, sealed).commit());
            }
            if ("get".equals(op)) {
                String sealed = prefs.getString(name, null);
                if (sealed == null) return out.put("ok", true).put("value", JSONObject.NULL);
                Opened opened = open(name, sealed);
                if (opened.lost) return out.put("ok", true).put("value", JSONObject.NULL);
                if (opened.text != null) out.put("ok", true).put("value", opened.text);
            }
        } catch (JSONException impossible) {
            // plain words
        }
        return out;
    }

    /** `text` null and not `lost` = refused this time, asked again later. */
    static final class Opened {
        final String text;
        final boolean lost;

        Opened(String text, boolean lost) {
            this.text = text;
            this.lost = lost;
        }
    }

    /** «iv:data», or null when the phone refuses. */
    static synchronized String seal(String name, String text) {
        try {
            SecretKey key = keys.key(true);
            if (key == null) return null;
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            // the Keystore picks a new iv each time
            cipher.init(Cipher.ENCRYPT_MODE, key);
            cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
            byte[] data = cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
            return AlertCrypto.toBase64(cipher.getIV()) + ":" + AlertCrypto.toBase64(data);
        } catch (GeneralSecurityException | java.io.IOException | RuntimeException refused) {
            return null;
        }
    }

    static synchronized Opened open(String name, String sealed) {
        int cut = sealed == null ? -1 : sealed.indexOf(':');
        if (cut < 0) return new Opened(null, true);
        try {
            SecretKey key = keys.key(false);
            if (key == null) return new Opened(null, Build.VERSION.SDK_INT >= 23);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, AlertCrypto.fromBase64(sealed.substring(0, cut))));
            cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
            return new Opened(new String(cipher.doFinal(AlertCrypto.fromBase64(sealed.substring(cut + 1))), StandardCharsets.UTF_8), false);
        } catch (AEADBadTagException | InvalidKeyException | IllegalArgumentException other) {
            // sealed by another phone, or damaged
            return new Opened(null, true);
        } catch (GeneralSecurityException | java.io.IOException | RuntimeException refused) {
            return new Opened(null, false);
        }
    }

    private static SecretKey keystoreKey(boolean make) throws GeneralSecurityException, java.io.IOException {
        if (Build.VERSION.SDK_INT < 23) return null;
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        java.security.Key had = store.getKey(ALIAS, null);
        if (had instanceof SecretKey) return (SecretKey) had;
        if (!make) return null;
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        maker.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return maker.generateKey();
    }
}
