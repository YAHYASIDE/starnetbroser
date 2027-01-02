package com.starnetbroser.localbrowser;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🔑 The card codes one manager's phone read, seen by the other managers' phones (his Dec 31 2026 ask: «أربطهم بالبريد من هذا الهاتف ويكون كل المسؤولين
 * يمكنهم رؤية آخر رمز»). One sealed document per kind on the operator's own server, in the managers' space (a rep's phone has no key to it and the server
 * refuses it), written over by the next code and removed after 5 minutes. Blocking; nothing is logged.
 */
final class CardCodeCloud {

    private CardCodeCloud() {}

    static final String COL = "t/cardCodes";
    private static final int TIMEOUT_MS = 12_000;

    static boolean can(Context context) {
        return AlertWatch.teamDoor(context) != null;
    }

    /** False = offline or refused. */
    static boolean put(Context context, CardCode.Found f, long now) {
        JSONObject door = AlertWatch.teamDoor(context);
        if (door == null) return false;
        try {
            JSONObject o = new JSONObject().put("code", f.code).put("card", f.card).put("what", f.what).put("payment", f.payment).put("age", Math.max(0, now - f.sent));
            String[] sealed = AlertCrypto.seal(o.toString(), door.optString("key"));
            if (sealed == null) return false;
            JSONObject fields = new JSONObject().put("sealed", new JSONObject().put("iv", sealed[0]).put("data", sealed[1]).toString());
            return write(door, new JSONObject().put("op", "put").put("col", COL).put("id", f.kind()).put("f", fields));
        } catch (JSONException | IOException e) {
            return false;
        }
    }

    static boolean clear(Context context, String kind) {
        JSONObject door = AlertWatch.teamDoor(context);
        if (door == null) return false;
        try {
            return write(door, new JSONObject().put("op", "del").put("col", COL).put("id", kind));
        } catch (JSONException | IOException e) {
            return false;
        }
    }

    private static boolean write(JSONObject door, JSONObject op) throws JSONException, IOException {
        long[] serverNow = new long[1];
        return post(door, door.optString("write"), new JSONObject().put("by", door.optString("me")).put("ops", new JSONArray().put(op)), serverNow) != null;
    }

    /** The codes of the others that are still good, or null when the server did not answer. */
    static List<CardCode.Found> read(Context context, long now) {
        JSONObject door = AlertWatch.teamDoor(context);
        if (door == null) return null;
        try {
            long[] serverNow = new long[1];
            JSONObject got = post(door, door.optString("read"), new JSONObject().put("list", new JSONArray().put(new JSONObject().put("col", COL))).put("not", door.optString("me")), serverNow);
            if (got == null) return null;
            List<CardCode.Found> out = new ArrayList<>();
            JSONArray docs = got.optJSONArray("docs");
            for (int i = 0; docs != null && i < docs.length(); i++) {
                JSONObject doc = docs.getJSONObject(i);
                // by the server's own clock: two phones' clocks differ
                long there = serverNow[0] - AlertWatch.timeOf(doc.optString("at"));
                JSONObject o = AlertWatch.openSealed(new JSONObject(doc.optString("f")), door.optString("key"));
                if (o == null) continue;
                long age = Math.max(0, there) + o.optLong("age");
                if (age > CardCode.KEEP_MS || !o.optString("code").matches("\\d{4,8}")) continue;
                out.add(new CardCode.Found(o.optString("code"), o.optString("card"), o.optString("what"), now, now - age, o.optBoolean("payment")));
            }
            return out;
        } catch (JSONException | IOException e) {
            return null;
        }
    }

    private static JSONObject post(JSONObject door, String path, JSONObject body, long[] serverNow) throws IOException, JSONException {
        HttpURLConnection connection = (HttpURLConnection) new URL(door.optString("url") + path).openConnection();
        try {
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestProperty("Authorization", "Bearer " + door.optString("secret"));
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setDoOutput(true);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (connection.getResponseCode() != 200) return null;
            long date = connection.getDate();
            serverNow[0] = date > 0 ? date : System.currentTimeMillis();
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) > 0) all.write(buffer, 0, n);
                return new JSONObject(new String(all.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally {
            connection.disconnect();
        }
    }
}
