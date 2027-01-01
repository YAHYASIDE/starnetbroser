package com.starnetbroser.localbrowser;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🔎 His devices as «كلاص» finds them with STAR NET closed: the list lib/screenIndex.ts writes (no password in it; the customers with no device too), kept in the app's own folder while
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

    /** When the app last wrote it (ms), 0 = never. */
    static long savedAt(Context context) {
        return file(context).lastModified();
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
        /** Those of them a device in the trash has: the item's key → the device's name. */
        final Map<String, String> trashed = new HashMap<>();
        /** An email no device has, but one is a letter or two away: its key → those devices ({n, u, mail}). */
        final Map<String, List<JSONObject>> close = new HashMap<>();
        /** How many devices were searched, and when the list was written. */
        int searched;
        long savedAt;

        Found asOf(long at) {
            savedAt = at;
            return this;
        }
    }

    static Found find(JSONArray index, List<ScreenRead.Item> items) {
        Found found = new Found();
        Map<String, JSONObject> sure = new LinkedHashMap<>();
        Map<String, JSONObject> byPhone = new LinkedHashMap<>();
        for (int i = 0; i < index.length(); i++) if (!inTrash(index.optJSONObject(i))) found.searched++;
        for (ScreenRead.Item item : items) {
            if (ScreenRead.NAME.equals(item.kind)) continue;
            boolean phone = ScreenRead.PHONE.equals(item.kind);
            String key = ScreenRead.key(item);
            boolean number = ScreenRead.KIT.equals(item.kind) || ScreenRead.SERIAL.equals(item.kind);
            boolean hit = false;
            for (int i = 0; i < index.length(); i++) {
                JSONObject device = index.optJSONObject(i);
                if (device == null || device.optInt("c") == 1 || !(has(device.optJSONArray(phone ? "p" : "k"), key) || (number && alike(device.optJSONArray("k"), key)))) continue;
                if (inTrash(device)) {
                    found.trashed.put(key, device.optString("n"));
                    continue;
                }
                hit = true;
                (phone ? byPhone : sure).put(device.optString("id"), device);
            }
            if (hit) found.trashed.remove(key);
            if (hit || phone || ScreenRead.CODE.equals(item.kind)) continue;
            found.unknown.add(item);
            if (ScreenRead.MAIL.equals(item.kind) && !found.trashed.containsKey(key)) {
                List<JSONObject> close = near(index, key);
                if (!close.isEmpty()) found.close.put(key, close);
            }
        }
        for (Map.Entry<String, JSONObject> e : byPhone.entrySet()) sure.putIfAbsent(e.getKey(), e.getValue());
        found.devices.addAll(sure.values());
        return found;
    }

    /** The same number with an O for a 0 or an I for a 1, on either side: some were typed or read so. */
    private static boolean alike(JSONArray keys, String key) {
        for (int i = 0; keys != null && i < keys.length(); i++) if (keys.optString(i).indexOf('@') < 0 && same(keys.optString(i)).equals(same(key))) return true;
        return false;
    }

    private static String same(String number) {
        return number.replace('O', '0').replace('I', '1');
    }

    /** Not a device «كلاص» answers with: in the trash, or a customer with no device (the money windows find those). */
    private static boolean inTrash(JSONObject device) {
        return device == null || device.optInt("x") == 1 || device.optInt("c") == 1;
    }

    /**
     * The devices whose email is written almost like this one: the same name at another host, or a letter or two different. More than three equally
     * close is a family of numbered boxes, not a slip - then none.
     */
    private static List<JSONObject> near(JSONArray index, String mail) {
        List<JSONObject> best = new ArrayList<>();
        String name = mail.substring(0, mail.indexOf('@'));
        if (name.length() < 6) return best;
        int most = name.length() < 9 ? 1 : 2;
        for (int i = 0; i < index.length(); i++) {
            JSONObject device = index.optJSONObject(i);
            JSONArray keys = inTrash(device) ? null : device.optJSONArray("k");
            for (int j = 0; keys != null && j < keys.length(); j++) {
                String key = keys.optString(j);
                int at = key.indexOf('@');
                if (at < 0) continue;
                int far = distance(name, key.substring(0, at), most);
                if (far > most) continue;
                if (far < most) best.clear();
                most = far;
                try {
                    best.add(new JSONObject().put("n", device.optString("n")).put("u", device.optString("u")).put("mail", key));
                } catch (JSONException impossible) {
                    // texts always go in
                }
                break;
            }
        }
        if (best.size() > 3) best.clear();
        return best;
    }

    /** Letters added, dropped or changed between two words; stops counting past `most`. */
    static int distance(String a, String b, int most) {
        if (Math.abs(a.length() - b.length()) > most) return most + 1;
        int[] before = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) before[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            int[] now = new int[b.length() + 1];
            now[0] = i;
            int least = i;
            for (int j = 1; j <= b.length(); j++) {
                now[j] = Math.min(Math.min(before[j], now[j - 1]) + 1, before[j - 1] + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1));
                least = Math.min(least, now[j]);
            }
            if (least > most) return most + 1;
            before = now;
        }
        return before[b.length()];
    }

    private static boolean has(JSONArray keys, String key) {
        for (int i = 0; keys != null && i < keys.length(); i++) if (key.equals(keys.optString(i))) return true;
        return false;
    }
}
