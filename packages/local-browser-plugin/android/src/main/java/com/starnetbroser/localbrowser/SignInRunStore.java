package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.Iterator;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🔑 Where the sign-in run is and how each device ended - what the app's page shows, and which devices were just signed in (their sessions
 * go to the team at once). Names and outcomes only: never an email's password, a code or a cookie.
 */
final class SignInRunStore {

    private static final String PREFS = "starnet_sign_in_run";
    private static final String KEY = "run";
    private static final String KEY_SIGNED = "signed";
    private static final long SIGNED_KEEP_MS = 24L * 60 * 60 * 1000;

    private SignInRunStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject load(Context context, String key) {
        try {
            return new JSONObject(prefs(context).getString(key, "{}"));
        } catch (JSONException broken) {
            return new JSONObject();
        }
    }

    static synchronized void begin(Context context, int total, boolean trial) {
        try {
            JSONObject run = new JSONObject();
            run.put("startedAt", System.currentTimeMillis());
            run.put("total", total);
            run.put("trial", trial);
            run.put("state", "running");
            run.put("items", new JSONArray());
            prefs(context).edit().putString(KEY, run.toString()).commit();
        } catch (JSONException impossible) {
            // plain values
        }
    }

    /** state = running | rest | wait | done; `current` = the device's name, `until` = the end of the rest (ms). */
    static synchronized void state(Context context, String state, String current, long until, String stop) {
        try {
            JSONObject run = load(context, KEY);
            run.put("state", state);
            run.put("current", current == null ? "" : current);
            run.put("until", until);
            if (stop != null) run.put("stop", stop);
            if ("done".equals(state)) run.put("endedAt", System.currentTimeMillis());
            prefs(context).edit().putString(KEY, run.toString()).commit();
        } catch (JSONException impossible) {
            // plain values
        }
    }

    static synchronized void ended(Context context, SignInRunPlan.Item item) {
        try {
            long now = System.currentTimeMillis();
            JSONObject run = load(context, KEY);
            JSONArray items = run.optJSONArray("items");
            if (items == null) items = new JSONArray();
            JSONObject one = new JSONObject();
            one.put("id", item.id);
            one.put("name", item.name);
            one.put("outcome", item.outcome);
            if (!item.seen.isEmpty()) one.put("seen", item.seen);
            one.put("at", now);
            items.put(one);
            run.put("items", items);
            SharedPreferences.Editor edit = prefs(context).edit().putString(KEY, run.toString());
            if (SignInRunPlan.isGood(item.outcome)) {
                JSONObject signed = load(context, KEY_SIGNED);
                JSONObject kept = new JSONObject();
                for (Iterator<String> it = signed.keys(); it.hasNext(); ) {
                    String id = it.next();
                    if (now - signed.optLong(id) < SIGNED_KEEP_MS) kept.put(id, signed.optLong(id));
                }
                kept.put(item.id, now);
                edit.putString(KEY_SIGNED, kept.toString());
            }
            edit.commit();
        } catch (JSONException impossible) {
            // plain values
        }
    }

    /** {run fields…, alive, signed: {device: when}} - `alive` false while the state says running = the phone ended the service. */
    static synchronized String json(Context context) {
        try {
            JSONObject run = load(context, KEY);
            run.put("alive", SignInRunService.isRunning());
            run.put("signed", load(context, KEY_SIGNED));
            return run.toString();
        } catch (JSONException impossible) {
            return "{}";
        }
    }
}
