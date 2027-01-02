package com.starnetbroser.localbrowser;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 💳 The operator's payment cards for filling Starlink's card form, as the app last sent them
 * (setFillCards): what the picker shows and what goes to the page ("payload", the card's
 * JSON). Kept on this phone only, never logged; the app is the source (its own store is backed up).
 */
final class CardFillStore {

    private CardFillStore() {}

    private static final String PREFS = "starnet_card_fill";
    private static final String KEY = "cards";
    /** {card id: when it was last used from this phone} - no card data in it. */
    private static final String KEY_USED = "used";

    static final class Card {
        final String id;
        final String name;
        final String payload;
        final int devices;
        final long usedAt;

        Card(String id, String name, String payload, int devices, long usedAt) {
            this.id = id;
            this.name = name;
            this.payload = payload;
            this.devices = devices;
            this.usedAt = usedAt;
        }
    }

    static void save(Context context, JSONArray cards) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, cards == null ? "[]" : cards.toString()).commit();
    }

    static List<Card> cards(Context context) {
        List<Card> out = new ArrayList<>();
        JSONObject used = used(context);
        try {
            JSONArray all = new JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"));
            for (int i = 0; i < all.length(); i++) {
                JSONObject c = all.optJSONObject(i);
                if (c == null) continue;
                String label = c.optString("label", "");
                String payload = c.optString("payload", "");
                if (label.isEmpty() || payload.isEmpty()) continue;
                // (a list saved by the app before this update has the label alone)
                String id = c.optString("id", label);
                out.add(new Card(id, c.optString("name", label), payload, c.optInt("devices", 0), used.optLong(id, 0)));
            }
        } catch (JSONException ignored) {
            // nothing usable - no cards
        }
        return out;
    }

    /** This card was just used: it goes to the top of the list. */
    static void markUsed(Context context, String id, long now) {
        try {
            JSONObject used = used(context);
            used.put(id, now);
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_USED, used.toString()).apply();
        } catch (JSONException ignored) {
            // the order only
        }
    }

    private static JSONObject used(Context context) {
        try {
            return new JSONObject(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_USED, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }
}
