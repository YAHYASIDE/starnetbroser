package com.starnetbroser.localbrowser;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * ⛔ Money the bank showed before and shows no more (his Jan 1 2027 ask: «فلينبهني عليها تنبيها ثابتا لكي نرجع للعملية»). What «كلاص» read on a statement is
 * kept here, on this phone alone; what vanished stays told - a notification that comes back when it is swiped, and a red part on top of the bank's
 * window - until he says he looked at it. It changes no record.
 */
final class VanishedMoney {

    static final String ACTION_SHOW = "com.starnetbroser.localbrowser.VANISHED_SHOW";
    static final String ACTION_AGAIN = "com.starnetbroser.localbrowser.VANISHED_AGAIN";

    private static final String PREFS = "starnet_bank_past";
    private static final String CHANNEL_ID = "starnet_vanished";
    private static final int NOTIFICATION_ID = 9131;

    private VanishedMoney() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static synchronized JSONArray past(Context context, String bank) {
        try {
            return new JSONArray(prefs(context).getString(bank, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static void save(Context context, String bank, JSONArray all) {
        prefs(context).edit().putString(bank, all.toString()).commit();
    }

    /** One reading of the page, once: what vanished is marked and told. Returns what only he can say (a filter on the page, another account). */
    static synchronized List<JSONObject> read(Context context, StatementRead.Page page, JSONObject row, long now) {
        List<JSONObject> unsure = new ArrayList<>();
        try {
            JSONArray past = past(context, page.bank);
            StatementPast.Lost lost = StatementPast.lost(past, page);
            List<JSONObject> gone = lost.gone;
            unsure = lost.unsure;
            if (!page.twice) {
                // he stopped the second look, or left the bank
                unsure = lost.all();
                gone = new ArrayList<>();
            }
            name(context, lost.all(), page, row, now, past);
            save(context, page.bank, StatementPast.remember(past, page, gone, now));
            if (!gone.isEmpty()) tell(context, true);
            else tell(context, false);
        } catch (JSONException impossible) {
            // plain words
        }
        return unsure;
    }

    /** 🧠 What this comparison settled is kept (not from a picture: a figure may be wrong). */
    static synchronized void settled(Context context, StatementCheck.Result r) {
        if (r.page.picture) return;
        try {
            JSONArray past = past(context, r.page.bank);
            if (StatementPast.pair(past, r)) save(context, r.page.bank, past);
        } catch (JSONException impossible) {
            // plain words
        }
    }

    /** What each was written as in his books. */
    private static void name(Context context, List<JSONObject> lost, StatementRead.Page page, JSONObject row, long now, JSONArray past) throws JSONException {
        Map<JSONObject, JSONObject> records = StatementPast.records(lost, page, row, ReceiptDesk.recorded(context), now, past);
        for (JSONObject e : lost) {
            JSONObject m = records.get(e);
            if (m == null) continue;
            e.put("l", m.optString("l")).put("d", m.optString("d"));
            if (m.has("r") && !m.optString("r").startsWith("ST") && !MasrviRead.marked(m.optString("r"))) e.put("m", m.optString("r"));
        }
    }

    /** «لا فلتر، اختفت فعلًا». */
    static synchronized void sure(Context context, String bank, List<JSONObject> which, long now) {
        change(context, bank, which, "g", now);
        tell(context, true);
    }

    /** «راجعتها». */
    static synchronized void answered(Context context, String bank, JSONObject one) {
        change(context, bank, java.util.Collections.singletonList(one), "x", true);
        tell(context, false);
    }

    private static void change(Context context, String bank, List<JSONObject> which, String key, Object value) {
        try {
            JSONArray all = past(context, bank);
            for (int i = 0; i < all.length(); i++) {
                JSONObject e = all.getJSONObject(i);
                for (JSONObject w : which) {
                    if (!w.optString("r").equals(e.optString("r")) || w.optLong("a") != e.optLong("a")) continue;
                    e.put(key, value);
                    for (String k : new String[] {"l", "d", "m"}) if (w.has(k)) e.put(k, w.get(k));
                }
            }
            save(context, bank, all);
        } catch (JSONException impossible) {
            // plain words
        }
    }

    /** Not answered yet, newest first; `bank` null = of every bank. Each says its `bank`. */
    static synchronized List<JSONObject> open(Context context, String bank) {
        List<JSONObject> out = new ArrayList<>();
        for (String b : prefs(context).getAll().keySet()) {
            if (bank != null && !bank.equals(b)) continue;
            JSONArray all = past(context, b);
            for (int i = 0; i < all.length(); i++) {
                JSONObject e = all.optJSONObject(i);
                if (e == null || !StatementPast.open(e)) continue;
                try {
                    out.add(e.put("bank", b));
                } catch (JSONException impossible) {
                    // plain words
                }
            }
        }
        out.sort((a, b) -> Long.compare(b.optLong("a"), a.optLong("a")));
        return out;
    }

    // ---- what he reads ----

    /** «وصلت 5,000 فرانك من 70000009 · 30/12 18:20» */
    static String line(JSONObject e) {
        int way = e.optInt("w");
        String on = e.optString("o");
        boolean ouguiya = "MRU".equals(e.optString("u"));
        String money = "\u2066" + MoneyLineRules.plain(MoneyLineRules.receiptAmount(e.optDouble("v"), e.optString("u"), ouguiya ? "أوقية" : "فرانك")) + "\u2069 " + (ouguiya ? "أوقية" : "فرانك");
        return (way > 0 ? "وصلت " : way < 0 ? "خرجت " : "") + money + (e.has("n") ? (way < 0 ? " إلى " : " من ") + "\u2068" + e.optString("n") + "\u2069" : "") + (on.length() >= 16 ? " · \u2066" + on.substring(8, 10) + "/" + on.substring(5, 7) + " " + on.substring(11, 16) + "\u2069" : "");
    }

    /** Where it is in STAR NET. */
    static String record(JSONObject e) {
        String d = e.optString("d");
        return e.has("l") ? "📒 مسجّلة عندك: «\u2068" + e.optString("l") + "\u2069»" + (d.length() >= 10 ? " يوم \u2066" + d.substring(8, 10) + "/" + d.substring(5, 7) + "\u2069" : "") : "📒 لم أجدها مسجّلة في STAR NET";
    }

    /** The bank's own number for it, or the one of the receipt it was recorded with; null = none is known. */
    static String number(JSONObject e) {
        return !e.optString("r").startsWith("ST") ? e.optString("r") : e.has("m") ? e.optString("m") : null;
    }

    // ---- 🔔 the notification ----

    /** `loud`: something new. Without anything open it goes away. */
    static void tell(Context context, boolean loud) {
        Context app = context.getApplicationContext();
        NotificationManager manager = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        List<JSONObject> all = MoneyLineService.isWanted(app) ? open(app, null) : new ArrayList<>();
        if (all.isEmpty()) {
            manager.cancel(NOTIFICATION_ID);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "عمليات اختفت من البنك", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("مال رآه «كلاص» في كشف البنك ثم اختفى. يبقى حتى تراجعه");
            manager.createNotificationChannel(channel);
        }
        StringBuilder text = new StringBuilder();
        for (JSONObject e : all.subList(0, Math.min(5, all.size()))) text.append(text.length() == 0 ? "" : "\n").append("• ").append(ReceiptRead.bankLabel(e.optString("bank"))).append(": ").append(line(e));
        if (all.size() > 5) text.append("\nو").append(all.size() - 5).append(" غيرها");
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        NotificationCompat.Builder b = new NotificationCompat.Builder(app, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(all.size() == 1 ? "⛔ عملية اختفت من البنك" : all.size() == 2 ? "⛔ عمليتان اختفتا من البنك" : "⛔ " + all.size() + (all.size() <= 10 ? " عمليات اختفت" : " عملية اختفت") + " من البنك")
            .setContentText(text.toString().split("\n")[0])
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text + "\nاضغط لتراجعها"))
            .setOngoing(true)
            .setOnlyAlertOnce(!loud)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(PendingIntent.getService(app, NOTIFICATION_ID, new Intent(app, FloatingAssistantService.class).setAction(ACTION_SHOW), flags))
            // newer phones let him swipe a fixed one: it comes back, without a sound
            .setDeleteIntent(PendingIntent.getBroadcast(app, NOTIFICATION_ID, new Intent(app, BankCheckReminder.class).setAction(ACTION_AGAIN), flags));
        try {
            manager.notify(NOTIFICATION_ID, b.build());
        } catch (RuntimeException refused) {
            // the red part of the bank's window still says it
        }
    }
}
