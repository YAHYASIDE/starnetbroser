package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🪪 «بيانات التوثيق» (his Dec 2 2026 ask): the legal name, nationality, birth date and passport number for every
 * device (or one device's own), plus ONE selfie, pushed by the app and kept only here - private app storage, never logged, never backed up. Read by the
 * Starlink page's identity form (IdentityFill).
 */
final class IdentityStore {

    private IdentityStore() {}

    private static final String PREFS = "starnet_identity";
    private static final String KEY = "people";
    static final String EVERY_DEVICE = "*";

    static boolean validKind(String kind) {
        return "passport".equals(kind) || "selfie".equals(kind);
    }

    /** The whole {accountId: {name, nationality, birth, passport}} map, as the app sends it. */
    static void setPeople(Context context, String json) {
        try {
            new JSONObject(json == null ? "{}" : json);
        } catch (JSONException e) {
            return;
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json == null ? "{}" : json).apply();
    }

    /** Who a device's identity page is filled with, or null when nothing is saved. */
    static JSONObject person(Context context, String accountId) {
        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            return pick(new JSONObject(p.getString(KEY, "{}")), accountId);
        } catch (JSONException e) {
            return null;
        }
    }

    /** The device's own person; else the one for every device («*», his Dec 27 2026 ask «في كل جهاز»); else, when all he saved is one
     * and the same person, that one. */
    static JSONObject pick(JSONObject all, String accountId) {
        JSONObject own = accountId == null ? null : usable(all.optJSONObject(accountId));
        if (own != null) return own;
        JSONObject everyone = usable(all.optJSONObject(EVERY_DEVICE));
        if (everyone != null) return everyone;
        JSONObject only = null;
        for (java.util.Iterator<String> it = all.keys(); it.hasNext(); ) {
            JSONObject one = usable(all.optJSONObject(it.next()));
            if (one == null) continue;
            if (only != null && !same(only, one)) return null;
            only = one;
        }
        return only;
    }

    private static JSONObject usable(JSONObject one) {
        return one == null || (one.optString("name").trim().isEmpty() && one.optString("passport").trim().isEmpty()) ? null : one;
    }

    private static boolean same(JSONObject a, JSONObject b) {
        for (String k : new String[] { "name", "nationality", "birth", "passport" }) if (!a.optString(k).trim().equals(b.optString(k).trim())) return false;
        return true;
    }

    private static File file(Context context, String kind) {
        return new File(new File(context.getFilesDir(), "identity"), kind + ".jpg");
    }

    /** A data URL from the app → the photo file (replaced). */
    static boolean savePhoto(Context context, String kind, String dataUrl) {
        if (!validKind(kind) || dataUrl == null) return false;
        int comma = dataUrl.indexOf(',');
        if (!dataUrl.startsWith("data:image/") || comma < 0) return false;
        try {
            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            File f = file(context, kind);
            File dir = f.getParentFile();
            if (dir != null && !dir.isDirectory() && !dir.mkdirs()) return false;
            try (FileOutputStream out = new FileOutputStream(f)) {
                out.write(bytes);
            }
            return true;
        } catch (IOException | IllegalArgumentException e) {
            return false;
        }
    }

    static boolean hasPhoto(Context context, String kind) {
        return validKind(kind) && file(context, kind).length() > 0;
    }

    static void deletePhoto(Context context, String kind) {
        if (validKind(kind)) file(context, kind).delete();
    }

    /** The photo as a data URL for the page's file input, or "" when there is none. */
    static String photoDataUrl(Context context, String kind) {
        if (!hasPhoto(context, kind)) return "";
        try {
            byte[] bytes = Files.readAllBytes(file(context, kind).toPath());
            return "data:image/jpeg;base64," + new String(Base64.encode(bytes, Base64.NO_WRAP), StandardCharsets.US_ASCII);
        } catch (IOException e) {
            return "";
        }
    }
}
