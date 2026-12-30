package com.starnetbroser.localbrowser;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🔎 His devices as «كلاص» finds them with STAR NET closed: the list lib/screenIndex.ts writes (no password in it), kept in the app's own folder while
 * the floating button is on, or the bank icons are («دفعة زبون» in MoneyPanel searches it too).
 */
final class DeviceIndex {

    static final int MOST = 8;
    private static final String FILE = "klas_devices.json";

    private DeviceIndex() {}

    private static File file(Context context) {
        return new File(context.getNoBackupFilesDir(), FILE);
    }

    static synchronized boolean save(Context context, String json) {
        try {
            new JSONArray(json);
            File next = new File(context.getNoBackupFilesDir(), FILE + ".new");
            try (FileOutputStream out = new FileOutputStream(next)) {
                out.write(json.getBytes(StandardCharsets.UTF_8));
            }
            return next.renameTo(file(context));
        } catch (JSONException | IOException e) {
            return false;
        }
    }

    static synchronized void clear(Context context) {
        File f = file(context);
        if (f.exists() && !f.delete()) f.deleteOnExit();
    }

    /** Null = the app has not written it yet. */
    static synchronized JSONArray load(Context context) {
        try {
            File f = file(context);
            if (!f.exists()) return null;
            ByteArrayOutputStream bytes = new ByteArrayOutputStream((int) f.length());
            try (FileInputStream in = new FileInputStream(f)) {
                byte[] part = new byte[16_384];
                for (int n; (n = in.read(part)) > 0; ) bytes.write(part, 0, n);
            }
            return new JSONArray(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
        } catch (JSONException | IOException e) {
            return null;
        }
    }

    static final class Found {
        /** Each device once, the ones found by an email, a KIT or a serial before those of a phone number. */
        final List<JSONObject> devices = new ArrayList<>();
        /** Emails, KIT and serials that no device has. */
        final List<ScreenRead.Item> unknown = new ArrayList<>();
    }

    static Found find(JSONArray index, List<ScreenRead.Item> items) {
        Found found = new Found();
        Map<String, JSONObject> sure = new LinkedHashMap<>();
        Map<String, JSONObject> byPhone = new LinkedHashMap<>();
        for (ScreenRead.Item item : items) {
            if (ScreenRead.NAME.equals(item.kind)) continue;
            boolean phone = ScreenRead.PHONE.equals(item.kind);
            String key = ScreenRead.key(item);
            boolean hit = false;
            for (int i = 0; i < index.length(); i++) {
                JSONObject device = index.optJSONObject(i);
                if (device == null || !has(device.optJSONArray(phone ? "p" : "k"), key)) continue;
                hit = true;
                (phone ? byPhone : sure).put(device.optString("id"), device);
            }
            if (!hit && !phone && !ScreenRead.CODE.equals(item.kind)) found.unknown.add(item);
        }
        for (Map.Entry<String, JSONObject> e : byPhone.entrySet()) sure.putIfAbsent(e.getKey(), e.getValue());
        found.devices.addAll(sure.values());
        return found;
    }

    private static boolean has(JSONArray keys, String key) {
        for (int i = 0; keys != null && i < keys.length(); i++) if (key.equals(keys.optString(i))) return true;
        return false;
    }
}
