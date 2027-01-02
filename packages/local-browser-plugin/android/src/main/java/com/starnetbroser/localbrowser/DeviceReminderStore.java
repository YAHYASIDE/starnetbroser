package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * ⏰ The reminders set in devices' browsers - app-private prefs (a phone convenience, like the codes log). Each:
 * id, accountId, the device's name, when, the note, fired (the notification went out), done («تم» in the app).
 */
final class DeviceReminderStore {

    private static final String PREFS = "starnet_device_reminders";
    private static final String KEY = "list";
    /** Done ones are forgotten after this long. */
    private static final long KEEP_DONE_MS = 7L * 24 * 60 * 60_000L;

    private DeviceReminderStore() {}

    static synchronized List<JSONObject> list(Context context) {
        List<JSONObject> out = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(prefs(context).getString(KEY, "[]"));
            for (int i = 0; i < array.length(); i++) out.add(array.getJSONObject(i));
        } catch (JSONException e) {
            // a broken list starts again
        }
        return out;
    }

    static synchronized JSONObject find(Context context, String id) {
        for (JSONObject r : list(context)) if (id != null && id.equals(r.optString("id"))) return r;
        return null;
    }

    static synchronized JSONObject add(Context context, String accountId, String device, long at, String note) {
        JSONObject r = new JSONObject();
        try {
            r.put("id", "rem-" + System.currentTimeMillis() + "-" + (int) (Math.random() * 10000));
            r.put("accountId", accountId == null ? "" : accountId);
            r.put("device", device == null ? "" : device);
            r.put("at", at);
            r.put("note", note == null ? "" : note.trim());
            r.put("createdAt", System.currentTimeMillis());
        } catch (JSONException e) {
            return null;
        }
        List<JSONObject> all = list(context);
        all.add(r);
        save(context, all);
        return r;
    }

    /**
     * ⏰ The team's reminders on customers and devices (his Dec 28 2026 ask, lib/myReminders.ts): the app hands over the open
     * ones, this phone's alarms become exactly those. They live in this list with `shared`, beside the browsers' own. One
     * already rung stays rung unless its time changed; one no longer in the list (done / deleted on any phone) is cancelled.
     */
    static synchronized void syncShared(Context context, JSONArray wanted) {
        List<JSONObject> before = list(context);
        List<JSONObject> next = new ArrayList<>();
        for (JSONObject r : before) if (!r.optBoolean("shared", false)) next.add(r);
        long now = System.currentTimeMillis();
        java.util.Set<String> kept = new java.util.HashSet<>();
        for (int i = 0; i < wanted.length(); i++) {
            JSONObject w = wanted.optJSONObject(i);
            String id = w == null ? "" : w.optString("id");
            long at = w == null ? 0 : w.optLong("at", 0);
            if (id.isEmpty() || at <= 0 || !kept.add(id)) continue;
            JSONObject old = null;
            for (JSONObject r : before) if (r.optBoolean("shared", false) && id.equals(r.optString("id"))) old = r;
            boolean known = old != null && old.optLong("at", 0) == at;
            long fired = known ? old.optLong("fired", 0) : DeviceReminderTime.tooLateToRing(at, now) ? now : 0;
            try {
                JSONObject r = new JSONObject();
                r.put("id", id);
                r.put("shared", true);
                r.put("accountId", "");
                r.put("device", w.optString("device"));
                r.put("at", at);
                r.put("note", w.optString("note"));
                r.put("route", w.optString("route"));
                if (fired > 0) r.put("fired", fired);
                next.add(r);
            } catch (JSONException e) {
                kept.remove(id);
            }
        }
        save(context, next);
        for (JSONObject r : before) {
            if (r.optBoolean("shared", false) && !kept.contains(r.optString("id"))) DeviceReminderReceiver.cancel(context, r.optString("id"));
        }
        for (JSONObject r : next) {
            if (r.optBoolean("shared", false) && r.optLong("fired", 0) == 0) DeviceReminderReceiver.schedule(context, r.optString("id"), r.optLong("at", 0));
        }
    }

    /** Sets a flag (fired / done) on one reminder. */
    static synchronized void mark(Context context, String id, String flag) {
        List<JSONObject> all = list(context);
        long now = System.currentTimeMillis();
        List<JSONObject> kept = new ArrayList<>();
        for (JSONObject r : all) {
            try {
                if (id != null && id.equals(r.optString("id"))) r.put(flag, now);
            } catch (JSONException ignored) {
                // left as it was
            }
            long done = r.optLong("done", 0);
            if (done == 0 || now - done < KEEP_DONE_MS) kept.add(r);
        }
        save(context, kept);
    }

    private static void save(Context context, List<JSONObject> all) {
        JSONArray array = new JSONArray();
        for (JSONObject r : all) array.put(r);
        prefs(context).edit().putString(KEY, array.toString()).apply();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
