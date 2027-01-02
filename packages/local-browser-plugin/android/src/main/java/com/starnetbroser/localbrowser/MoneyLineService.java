package com.starnetbroser.localbrowser;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.text.SpannableStringBuilder;
import android.text.style.ForegroundColorSpan;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 📌 «خط الرصيد» (his Dec 30 2026 asks): a very small coloured, see-through icon for each of his places, over every app, and one fixed
 * notification. The numbers come ready from the app or its background page (lib/moneyLineRun.ts → apply); they are only shown here, never
 * counted. They are one block (his «يكونون كلهم معًا في مكان واحد»): a drag moves it anywhere. The amounts are always hidden (his «دائمًا تختفي…
 * لمدة 10 ثوانٍ فقط»): a tap shows them all for ten seconds, and a tap on an icon meanwhile opens its small window (MoneyPanel);
 * «＋» opens it at once with the place still to choose, a long press hides the block behind one dot. What he writes
 * in the window waits here (`ops`) until a page of the app wrote it into «حسابي» - kept over a restart, handed to one page at a time.
 * They step aside while STAR NET itself is on the screen. The lock screen never shows the amounts. Never FLAG_SECURE
 * on a window over the apps: his phone then refuses every screenshot, of any app. Nothing is logged.
 */
public class MoneyLineService extends Service {

    private static final String CHANNEL_ID = "starnet_money_line_v1";
    private static final int NOTIFICATION_ID = 1006;
    private static final String PREFS = "starnet_money_line";
    private static final String KEY_STATE = "state";
    /** 🧾 The banks a checked receipt is recorded on, where the icons are not shown (another manager's phone): names only, never an amount. */
    private static final String KEY_PLACES = "places";
    private static final String KEY_FOLDED = "folded";
    private static final String KEY_OPS = "ops";
    /** The receipts recorded here: number → {at, id}, until the app's own list says it (ReceiptDesk). */
    private static final String KEY_REFS = "refs";
    private static final long REF_MS = 10 * 60_000L;
    /** 🔶 Withdrawals from Binance: those seen (BinanceWatch), and those he has not answered yet [{v, at}]. */
    private static final String KEY_SEEN = "withdrawn";
    private static final String KEY_OFFERS = "offers";
    private static final long OFFER_MS = 24 * 60 * 60_000L;
    /** `x_block` / `y_block`: where he put them, as a part of the free room (a turned screen keeps it). */
    /** 🏦 When each bank's statement was last checked; the operations he said to leave. */
    private static final String KEY_CHECKED = "checked";
    private static final String KEY_SKIPPED = "skipped";
    private static final int MOST_SKIPPED = 400;
    /** When the app last wrote his operations into the books, and when it last counted them. */
    private static final String KEY_WROTE = "wrote";
    private static final String KEY_COUNTED = "counted";
    private static final String KEY_X = "x_";
    private static final String KEY_Y = "y_";
    private static final String BLOCK = "block";
    private static final String DOT = "dot";
    private static final String ADD = "add";
    private static final String ACTION_FOLD = "com.starnetbroser.localbrowser.MONEY_FOLD";
    /** An operation handed to a page that died comes back after this long (it finds itself if it was written). */
    private static final long LEASE_MS = 30_000L;
    /** How long a change stays marked. */
    private static final long MOVED_MS = 12_000L;
    /** How long a tap shows the amounts. */
    static final long PEEK_MS = 10_000L;

    private static volatile MoneyLineService live;
    private static volatile boolean appFront;

    private final Handler main = new Handler(Looper.getMainLooper());
    private WindowManager windows;
    /** On the screen now, or null. */
    private Block block;
    private View panel;
    private List<MoneyLineRules.Row> rows = new ArrayList<>();
    private Map<String, Double> moved = new HashMap<>();
    /** The amounts are on the icons now (a tap, for PEEK_MS). */
    private boolean peek;
    /** The ten seconds are over: the amounts go, and the icons with them, into the small ball (his Jan 1 2027 ask). */
    private final Runnable cover = this::cover;
    private boolean covering;

    private void cover() {
        // not from under his finger
        if (block != null && block.dragging) {
            main.postDelayed(cover, 1_000L);
            return;
        }
        covering = false;
        peek = false;
        fold(true);
        show();
    }
    private final Runnable calm = () -> {
        moved = new HashMap<>();
        draw();
    };

    // ---- from the app ----

    /** `arg` = {line, notice, size, glass, rows, outCats, inCats, usdt}; "" = stop; {do:"places", rows…} = where he may record with the icons off; {do:"take"} = hand over what he wrote; {do:"done",
     * results, offer?} = these are written, and whose statement he may send; {do:"picture", id, base64?} = that statement's picture; {do:"reset"} = the block back to the edge. Answers {canOverlay, canNotify, running, ops}. Any thread. */
    static JSONObject apply(Context context, String arg) {
        Context app = context.getApplicationContext();
        JSONObject out = new JSONObject();
        try {
            JSONObject ask = arg == null || arg.isEmpty() ? null : new JSONObject(arg);
            String what = ask == null ? "" : ask.optString("do");
            if (ask == null) {
                prefs(app).edit().remove(KEY_STATE).apply();
                BankCheckReminder.schedule(app);
                if (!FloatingAssistantService.isWanted(app)) DeviceIndex.clear(app);
                app.stopService(new Intent(app, MoneyLineService.class));
            } else if ("take".equals(what)) {
                out.put("ops", take(app, System.currentTimeMillis()));
            } else if ("places".equals(what)) {
                if (ask.optJSONArray("rows") == null) prefs(app).edit().remove(KEY_PLACES).apply();
                else prefs(app).edit().putString(KEY_PLACES, arg).apply();
            } else if ("done".equals(what)) {
                written(app, ask.optJSONArray("results"));
                if (ask.optJSONObject("offer") != null) StatementOffer.show(app, ask.optJSONObject("offer"));
            } else if ("picture".equals(what)) {
                StatementOffer.picture(app, ask.optString("id"), ask.optString("base64"));
            } else if ("reset".equals(what)) {
                SharedPreferences.Editor edit = prefs(app).edit();
                for (String key : prefs(app).getAll().keySet()) if (key.startsWith(KEY_X) || key.startsWith(KEY_Y)) edit.remove(key);
                edit.remove(KEY_FOLDED).apply();
                final MoneyLineService service = live;
                if (service != null) service.main.post(() -> {
                    service.removeIcons();
                    service.draw();
                });
            } else {
                prefs(app).edit().putString(KEY_STATE, arg).putLong(KEY_COUNTED, System.currentTimeMillis()).apply();
                BankCheckReminder.schedule(app);
                refresh(app);
            }
            out.put("canOverlay", FloatingAssistantService.canOverlay(app));
            out.put("canNotify", NotificationManagerCompat.from(app).areNotificationsEnabled());
            out.put("running", live != null);
        } catch (JSONException impossible) {
            // plain words
        }
        return out;
    }

    // ---- ➕ what he wrote on the screen ----

    private static JSONArray ops(Context context) {
        try {
            return new JSONArray(prefs(context).getString(KEY_OPS, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** What he wrote in the window: it waits here until a page of the app keeps it. */
    static synchronized void keep(Context context, List<JSONObject> written, String said) {
        JSONArray all = ops(context);
        JSONObject refs = refs(context);
        long now = System.currentTimeMillis();
        try {
            for (JSONObject op : written) {
                all.put(op);
                if (op.has("ref")) refs.put(ReceiptDesk.key(op.optString("ref")), new JSONObject().put("at", now).put("id", op.optString("id")));
                JSONArray fees = op.optJSONArray("fees");
                for (int i = 0; fees != null && i < fees.length(); i++) refs.put(ReceiptDesk.key(fees.optString(i)), new JSONObject().put("at", now).put("id", op.optString("id")));
            }
        } catch (JSONException impossible) {
            // plain words
        }
        prefs(context).edit().putString(KEY_OPS, all.toString()).putString(KEY_REFS, refs.toString()).commit();
        tell(context, "✓ " + said + (LinkBackgroundService.isRunning() ? "" : (written.size() == 1 && "person".equals(written.get(0).optString("act")) ? "\nيُضاف حين تفتح STAR NET" : "\nتدخل «حسابي» حين تفتح STAR NET")));
        LinkBackgroundService.bankNews();
    }

    private static JSONObject refs(Context context) {
        try {
            return new JSONObject(prefs(context).getString(KEY_REFS, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** This receipt was recorded here and the app's list does not say it yet; null = no. */
    static synchronized String recorded(Context context, String key) {
        JSONObject r = key.isEmpty() ? null : refs(context).optJSONObject(key);
        if (r == null) return null;
        boolean waits = System.currentTimeMillis() - r.optLong("at") < REF_MS;
        JSONArray all = ops(context);
        for (int i = 0; i < all.length() && !waits; i++) waits = r.optString("id").equals(all.optJSONObject(i).optString("id"));
        return waits ? "سجّلته أنت · " + ReceiptDesk.when(r.optLong("at")) : null;
    }

    /** He records from the screen here: the icons are on, or the app gave the places alone. */
    static boolean records(Context context) {
        return isWanted(context) || prefs(context).contains(KEY_PLACES);
    }

    /** What the small window is drawn from. */
    static JSONObject recordState(Context context) {
        if (isWanted(context)) return state(context);
        try {
            return new JSONObject(prefs(context).getString(KEY_PLACES, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** The place a bank's receipts are recorded on, on any phone of his team; null = that bank is not in «حسابي». */
    static JSONObject recordRow(Context context, String bank) {
        return rowOf(records(context) ? recordState(context) : null, bank);
    }

    /** The same with its balance and its books: only where the icons are on. */
    static JSONObject bankRow(Context context, String bank) {
        return rowOf(isWanted(context) ? state(context) : null, bank);
    }

    private static JSONObject rowOf(JSONObject state, String bank) {
        for (String list : new String[] {"rows", "more"}) {
            JSONArray all = state == null ? null : state.optJSONArray(list);
            for (int i = 0; all != null && i < all.length(); i++) {
                JSONObject row = all.optJSONObject(i);
                if (row != null && !bank.isEmpty() && bank.equals(row.optString("bank"))) return row;
            }
        }
        return null;
    }

    /** Those no page holds now; each is held for LEASE_MS, so the app and its background page never write the same one together. */
    static synchronized JSONArray take(Context context, long now) throws JSONException {
        JSONArray all = ops(context);
        JSONArray out = new JSONArray();
        for (int i = 0; i < all.length(); i++) {
            JSONObject op = all.getJSONObject(i);
            if (now - op.optLong("held", 0) < LEASE_MS) continue;
            op.put("held", now);
            out.put(op);
        }
        if (out.length() > 0) prefs(context).edit().putString(KEY_OPS, all.toString()).commit();
        return out;
    }

    static synchronized void written(Context context, JSONArray results) throws JSONException {
        if (results == null) return;
        JSONArray kept = new JSONArray();
        JSONArray all = ops(context);
        for (int i = 0; i < all.length(); i++) {
            boolean gone = false;
            for (int k = 0; k < results.length(); k++) if (all.getJSONObject(i).optString("id").equals(results.getJSONObject(k).optString("id"))) gone = true;
            if (!gone) kept.put(all.getJSONObject(i));
        }
        // refused: its receipt is free again; old ones go
        JSONObject refs = refs(context);
        JSONObject still = new JSONObject();
        for (java.util.Iterator<String> keys = refs.keys(); keys.hasNext(); ) {
            String key = keys.next();
            JSONObject r = refs.getJSONObject(key);
            boolean refused = false;
            for (int k = 0; k < results.length(); k++) refused |= !results.getJSONObject(k).optBoolean("ok") && results.getJSONObject(k).optString("id").equals(r.optString("id"));
            boolean waits = false;
            for (int i = 0; i < kept.length(); i++) waits |= kept.getJSONObject(i).optString("id").equals(r.optString("id"));
            if (!refused && (waits || System.currentTimeMillis() - r.optLong("at") < REF_MS)) still.put(key, r);
        }
        prefs(context).edit().putString(KEY_OPS, kept.toString()).putString(KEY_REFS, still.toString()).putLong(KEY_WROTE, System.currentTimeMillis()).commit();
        for (int k = 0; k < results.length(); k++) {
            if (!results.getJSONObject(k).optBoolean("ok")) tell(context, "⚠️ لم تُسجَّل العملية: " + results.getJSONObject(k).optString("text") + ". تجدها في «حسابي» ← 📌");
        }
    }

    // ---- 🏦 the bank's statement ----

    /** Something he wrote is not in the numbers the app counted yet: the two balances can't be compared now. */
    static synchronized boolean waits(Context context) {
        return ops(context).length() > 0 || prefs(context).getLong(KEY_WROTE, 0) > prefs(context).getLong(KEY_COUNTED, 0);
    }

    static JSONObject checked(Context context) {
        try {
            return new JSONObject(prefs(context).getString(KEY_CHECKED, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static synchronized void setChecked(Context context, String bank, long now) {
        try {
            prefs(context).edit().putString(KEY_CHECKED, checked(context).put(bank, now).toString()).apply();
        } catch (JSONException impossible) {
            // plain words
        }
    }

    static synchronized java.util.Set<String> skipped(Context context) {
        java.util.Set<String> out = new java.util.LinkedHashSet<>();
        JSONArray all = list(context, KEY_SKIPPED);
        for (int i = 0; i < all.length(); i++) out.add(all.optString(i));
        return out;
    }

    /** «تجاهل», or brought back. */
    static synchronized void skip(Context context, List<String> refs, boolean on) {
        java.util.Set<String> all = skipped(context);
        if (on) all.addAll(refs);
        else all.removeAll(refs);
        List<String> kept = new ArrayList<>(all);
        prefs(context).edit().putString(KEY_SKIPPED, new JSONArray(kept.subList(Math.max(0, kept.size() - MOST_SKIPPED), kept.size())).toString()).commit();
    }

    // ---- 🔶 a withdrawal from Binance ----

    private static JSONArray list(Context context, String key) {
        try {
            return new JSONArray(prefs(context).getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Asks him about it, once; it waits here until he answers. `again`: he asked for it himself. False = this phone does not write money. Any thread. */
    static synchronized boolean offer(Context context, BinanceWatch.Withdrawal w, boolean again) {
        if (!isWanted(context) || state(context).optJSONObject("binance") == null) return false;
        try {
            JSONArray seen = list(context, KEY_SEEN);
            if (!BinanceWatch.isNew(seen, w) && !again) {
                prefs(context).edit().putString(KEY_SEEN, seen.toString()).commit();
                return true;
            }
            JSONArray offers = list(context, KEY_OFFERS);
            boolean waits = false;
            for (int i = 0; again && i < offers.length(); i++) waits |= Math.abs(offers.getJSONObject(i).optDouble("v") - w.amount) < 0.001;
            if (!waits) offers.put(new JSONObject().put("v", w.amount).put("at", w.at));
            prefs(context).edit().putString(KEY_SEEN, seen.toString()).putString(KEY_OFFERS, offers.toString()).commit();
        } catch (JSONException impossible) {
            return false;
        }
        final MoneyLineService service = live;
        if (service != null) service.main.post(service::nextOffer);
        else refresh(context);
        return true;
    }

    private static synchronized void answered(Context context, JSONObject offer) {
        JSONArray offers = list(context, KEY_OFFERS);
        for (int i = offers.length() - 1; i >= 0; i--) if (offers.optJSONObject(i) != null && offers.optJSONObject(i).optLong("at") == offer.optLong("at")) offers.remove(i);
        prefs(context).edit().putString(KEY_OFFERS, offers.toString()).commit();
    }

    /** The oldest one he has not answered, when nothing else is open and STAR NET itself is not on the screen. */
    private void nextOffer() {
        if (panel != null || appFront || !FloatingAssistantService.canOverlay(this)) return;
        JSONArray offers = list(this, KEY_OFFERS);
        for (int i = 0; i < offers.length(); i++) {
            JSONObject one = offers.optJSONObject(i);
            if (one == null || System.currentTimeMillis() - one.optLong("at") > OFFER_MS) continue;
            openPanel("", one);
            return;
        }
    }

    private static void tell(Context context, String words) {
        new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(context.getApplicationContext(), words, Toast.LENGTH_LONG).show());
    }

    /** Shows the last numbers again (a change, or the phone restarted) while he has it on. */
    static void refresh(Context context) {
        if (!prefs(context).contains(KEY_STATE)) return;
        final MoneyLineService service = live;
        if (service != null) {
            service.main.post(service::show);
            return;
        }
        try {
            ContextCompat.startForegroundService(context, new Intent(context, MoneyLineService.class));
        } catch (RuntimeException notAllowedNow) {
            // Android refuses a start from the background right now - the next app open starts it
        }
    }

    /** He has it on: his customers' list (DeviceIndex) is kept for «دفعة زبون». */
    static boolean isWanted(Context context) {
        return prefs(context).contains(KEY_STATE);
    }

    /** STAR NET came to the front / left it. */
    static void appFront(boolean front) {
        appFront = front;
        final MoneyLineService service = live;
        if (service == null) return;
        service.main.post(() -> {
            if (front) service.closePanel();
            service.draw();
            service.nextOffer();
        });
        // what he wrote just before leaving: the background page counts it once the app's save is on the disk
        if (!front) LinkBackgroundService.bankNews(2_500);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ---- the service ----

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        CrashNote.install(this);
        // startForeground first, even when it stops right after (Android ends the app otherwise)
        try {
            Notification notification = notification();
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(NOTIFICATION_ID, notification);
        } catch (RuntimeException refused) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!prefs(this).contains(KEY_STATE)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (live == null) VanishedMoney.tell(this, false);
        live = this;
        if (intent != null && ACTION_FOLD.equals(intent.getAction())) flip();
        else show();
        nextOffer();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        live = null;
        main.removeCallbacksAndMessages(null);
        closePanel();
        removeIcons();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private JSONObject state() {
        return state(this);
    }

    static JSONObject state(Context context) {
        try {
            return new JSONObject(prefs(context).getString(KEY_STATE, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static List<MoneyLineRules.Row> rowsOf(JSONObject state) {
        List<MoneyLineRules.Row> out = new ArrayList<>();
        JSONArray all = state.optJSONArray("rows");
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            if (r != null) out.add(new MoneyLineRules.Row(r.optString("id"), r.optString("name"), r.optDouble("value", 0), r.optString("text"), r.optString("unit"), r.optString("open")));
        }
        return out;
    }

    /** New numbers: the notification, then the line, with what moved marked for a while. */
    private void show() {
        List<MoneyLineRules.Row> next = rowsOf(state());
        Map<String, Double> by = MoneyLineRules.moved(rows, next);
        rows = next;
        if (!by.isEmpty()) {
            moved = by;
            main.removeCallbacks(calm);
            main.postDelayed(calm, MOVED_MS);
        }
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.notify(NOTIFICATION_ID, notification());
        draw();
    }

    // ---- 🔔 the fixed notification ----

    private Notification notification() {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "خط الرصيد", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("أرصدتك التي اخترتها، ثابتة في الإشعارات");
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
        JSONObject state = state();
        List<MoneyLineRules.Row> now = rowsOf(state);
        boolean amounts = state.optBoolean("notice") && !now.isEmpty();
        String title = amounts ? MoneyLineRules.shortText(now) : "📌 خط الرصيد يعمل";
        String longer = amounts ? MoneyLineRules.longText(now) : "أيقوناتك على الشاشة";
        NotificationCompat.Builder hidden = builder("📌 خط الرصيد", "افتح الهاتف لترى الأرصدة");
        NotificationCompat.Builder shown = builder(title, amounts ? "اضغط لفتح «حسابي»" : longer);
        if (state.optBoolean("line")) {
            Intent fold = new Intent(this, MoneyLineService.class).setAction(ACTION_FOLD);
            shown.addAction(0, folded() ? "👁 أظهر الأيقونات" : "🙈 أخفِ الأيقونات", PendingIntent.getService(this, NOTIFICATION_ID, fold, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        }
        return shown
            .setStyle(new NotificationCompat.BigTextStyle().setBigContentTitle("📌 ما عندك الآن").bigText(longer))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(hidden.build())
            .build();
    }

    private NotificationCompat.Builder builder(String title, String text) {
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_sort_by_size)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW);
        Intent open = openMoney();
        if (open != null) b.setContentIntent(PendingIntent.getActivity(this, NOTIFICATION_ID, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        return b;
    }

    private Intent openMoney() {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open == null) return null;
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra(PhoneShortcuts.EXTRA_ROUTE, "/money");
        return open;
    }

    // ---- 📌 the icons ----

    private static final int GREEN = Color.parseColor("#2EE59D");
    private static final int RED = Color.parseColor("#FF6B81");
    private static final int YELLOW = Color.parseColor("#FFD43B");

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private boolean folded() {
        return prefs(this).getBoolean(KEY_FOLDED, false);
    }

    /** The ball opens into the icons with their amounts, for ten seconds; the icons go back into the ball. */
    private void flip() {
        boolean open = folded();
        peek = open;
        fold(!open);
        if (open) later();
        show();
    }

    private void later() {
        covering = true;
        main.removeCallbacks(cover);
        main.postDelayed(cover, PEEK_MS);
    }

    private void fold(boolean on) {
        prefs(this).edit().putBoolean(KEY_FOLDED, on).apply();
    }

    private WindowManager windows() {
        if (windows == null) windows = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        return windows;
    }

    private void drop(View view) {
        try {
            windows().removeView(view);
        } catch (IllegalArgumentException alreadyGone) {
            // nothing on the screen
        }
    }

    private void removeIcons() {
        if (block != null) {
            main.removeCallbacks(block.hold);
            drop(block.view);
        }
        block = null;
    }

    private static int overlayType() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
    }

    /** What is on the screen = what is chosen: one block, only refilled while it is there, so it never blinks or jumps. */
    private void draw() {
        JSONObject state = state();
        if (appFront || rows.isEmpty() || !state.optBoolean("line") || !FloatingAssistantService.canOverlay(this)) {
            removeIcons();
            peek = false;
            return;
        }
        boolean fresh = block == null;
        if (fresh) block = new Block();
        boolean dot = folded();
        // names alone do not stay either
        if (!dot && !covering) later();
        block.fill(state, dot);
        block.place();
        try {
            if (fresh) windows().addView(block.view, block.params);
            else windows().updateViewLayout(block.view, block.params);
        } catch (RuntimeException refused) {
            // the permission was taken back meanwhile
            if (fresh) block = null;
        }
    }

    private static JSONObject rowJson(JSONObject state, String id) {
        JSONArray all = state.optJSONArray("rows");
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            if (r != null && id.equals(r.optString("id"))) return r;
        }
        return null;
    }

    private void peek() {
        peek = true;
        later();
        draw();
    }

    /** One icon: its short name - over its number only while `amounts` - on its own colour; the dot when all are hidden. Its colour lets the
     * app behind show. A place that just moved has a green or red edge, never its amount unasked. */
    static void fillIcon(LinearLayout box, JSONObject json, MoneyLineRules.Row row, Double by, JSONObject state, boolean amounts) {
        Context context = box.getContext();
        float d = context.getResources().getDisplayMetrics().density;
        int size = Math.max(1, Math.min(3, state.optInt("size", 1)));
        int glass = Math.max(1, Math.min(3, state.optInt("glass", 1)));
        int alpha = glass == 1 ? 0x8C : glass == 2 ? 0xB8 : 0xF0;
        box.removeAllViews();
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        GradientDrawable back = new GradientDrawable();
        if (row == null || json == null) {
            // room for the finger around a small dot
            int pad = Math.round(9 * d);
            box.setPadding(pad, pad, pad, pad);
            box.setBackground(null);
            View dot = new View(context);
            back.setShape(GradientDrawable.OVAL);
            back.setColor(Color.parseColor("#991668E3"));
            back.setStroke(Math.round((by == null ? 1.5f : 2.5f) * d), by == null ? Color.parseColor("#CCFFFFFF") : by > 0 ? GREEN : by < 0 ? RED : YELLOW);
            dot.setBackground(back);
            box.addView(dot, new LinearLayout.LayoutParams(Math.round(16 * d), Math.round(16 * d)));
            return;
        }
        int color;
        try {
            color = Color.parseColor(json.optString("color", "#1668E3"));
        } catch (IllegalArgumentException e) {
            color = Color.parseColor("#1668E3");
        }
        // a deeper shade of its colour: see-through, and the white number still reads over a white page
        back.setColor(Color.argb(alpha, Color.red(color) * 7 / 10, Color.green(color) * 7 / 10, Color.blue(color) * 7 / 10));
        back.setCornerRadius((size == 1 ? 8 : size == 2 ? 10 : 12) * d);
        // the total is nearly black: an edge keeps it seen over a dark app
        if (row.id.startsWith("total|")) back.setStroke(Math.round(d), Color.parseColor("#80FFFFFF"));
        if (by != null) back.setStroke(Math.round(1.5f * d), by > 0 ? GREEN : RED);
        box.setBackground(back);
        int side = Math.round((size == 1 ? 5 : size == 2 ? 7 : 9) * d);
        int up = Math.round((size == 1 ? 2 : 3) * d);
        box.setPadding(side, up, side, up);
        float number = size == 1 ? 10f : size == 2 ? 12f : 15f;
        String name = json.optString("tag", row.name);
        if (!amounts) {
            SpannableStringBuilder only = new SpannableStringBuilder(name);
            waiting(only, row);
            TextView label = words(context, only, number, d);
            label.setTypeface(Typeface.DEFAULT_BOLD);
            label.setPadding(0, up, 0, up);
            box.addView(label);
            box.setContentDescription(row.name + " - اضغط ليظهر الرصيد");
            return;
        }
        box.addView(words(context, by == null ? name : MoneyLineRules.movedText(by), number * 0.72f, d));
        String unit = "$".equals(row.unit) ? "$" : "";
        SpannableStringBuilder line = new SpannableStringBuilder("\u2066" + json.optString("short", row.text) + unit + "\u2069");
        waiting(line, row);
        TextView value = words(context, line, number, d);
        value.setTypeface(Typeface.DEFAULT_BOLD);
        box.addView(value);
        box.setContentDescription(row.name + " " + row.text + " " + row.unit);
    }

    /** The yellow dot: the bank said something he has not written yet. */
    private static void waiting(SpannableStringBuilder line, MoneyLineRules.Row row) {
        if (row.open.isEmpty()) return;
        line.append(" •");
        line.setSpan(new ForegroundColorSpan(YELLOW), line.length() - 1, line.length(), 0);
    }

    /** «＋»: write an operation on any of them. */
    private static View addButton(Context context, JSONObject state) {
        float d = context.getResources().getDisplayMetrics().density;
        int size = Math.max(1, Math.min(3, state.optInt("size", 1)));
        TextView add = words(context, "＋", size == 1 ? 16f : size == 2 ? 19f : 23f, d);
        add.setTypeface(Typeface.DEFAULT_BOLD);
        int up = Math.round(4 * d);
        add.setPadding(0, up, 0, up);
        GradientDrawable back = new GradientDrawable();
        back.setColor(Color.parseColor("#D92F7BF5"));
        back.setCornerRadius((size == 1 ? 8 : size == 2 ? 10 : 12) * d);
        add.setBackground(back);
        add.setContentDescription("أضف عملية");
        return add;
    }

    private static TextView words(Context context, CharSequence text, float size, float d) {
        TextView t = new TextView(context);
        t.setText(text);
        t.setTextSize(size);
        t.setTextColor(Color.WHITE);
        // readable over a white page too: the icon itself is see-through
        t.setShadowLayer(2.2f * d, 0, 0, Color.parseColor("#E6000000"));
        t.setSingleLine(true);
        t.setGravity(Gravity.CENTER);
        t.setIncludeFontPadding(false);
        return t;
    }

    /** All of them together (his «يكونون معًا كلهم في مكان واحد»): one window, moved as one; the total and «＋» close it. */
    private final class Block implements View.OnTouchListener {
        final LinearLayout view = new LinearLayout(MoneyLineService.this);
        final WindowManager.LayoutParams params = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT);
        /** What each piece opens: a place's id, ADD, or DOT. */
        private final Map<View, String> pieces = new HashMap<>();
        private String touched = "";
        private int startX;
        private int startY;
        private float touchX;
        private float touchY;
        private boolean dragging;
        private boolean held;
        private final Runnable hold = () -> {
            held = true;
            flip();
        };

        Block() {
            view.setOrientation(LinearLayout.HORIZONTAL);
            view.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            view.setGravity(Gravity.TOP);
            view.setOnTouchListener(this);
            params.gravity = Gravity.TOP | Gravity.LEFT;
        }

        private int screenW() {
            return getResources().getDisplayMetrics().widthPixels;
        }

        private int screenH() {
            return getResources().getDisplayMetrics().heightPixels;
        }

        /** What the ball's edge says: green or red = an account just moved, yellow (0) = the bank said something not written yet; null = nothing. */
        private Double news() {
            Double out = null;
            for (MoneyLineRules.Row row : rows) {
                if (moved.get(row.id) != null) return moved.get(row.id);
                if (!row.open.isEmpty()) out = 0d;
            }
            return out;
        }

        void fill(JSONObject state, boolean dot) {
            view.removeAllViews();
            pieces.clear();
            if (dot) {
                LinearLayout one = new LinearLayout(MoneyLineService.this);
                fillIcon(one, null, null, news(), state, false);
                pieces.put(one, DOT);
                view.addView(one);
                return;
            }
            List<View> all = new ArrayList<>();
            int tallest = 0;
            for (MoneyLineRules.Row row : rows) {
                LinearLayout one = new LinearLayout(MoneyLineService.this);
                fillIcon(one, rowJson(state, row.id), row, moved.get(row.id), state, peek);
                pieces.put(one, row.id);
                all.add(one);
            }
            View add = addButton(MoneyLineService.this, state);
            pieces.put(add, ADD);
            all.add(add);
            for (View one : all) {
                one.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED);
                tallest = Math.max(tallest, one.getMeasuredHeight());
            }
            // a phone lying on its side: beside each other when one column is taller than the screen
            int perColumn = MoneyLineRules.perColumn(all.size(), tallest + dp(2), screenH() - dp(48));
            LinearLayout column = null;
            for (int i = 0; i < all.size(); i++) {
                if (i % perColumn == 0) {
                    column = new LinearLayout(MoneyLineService.this);
                    column.setOrientation(LinearLayout.VERTICAL);
                    LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                    if (i > 0) at.setMarginEnd(0);
                    if (i > 0) at.setMarginStart(dp(2));
                    view.addView(column, at);
                }
                // one width for all: a block, not pieces
                LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                if (i % perColumn > 0) at.topMargin = dp(2);
                column.addView(all.get(i), at);
            }
        }

        /** Where he put it; first time: on the right edge. */
        void place() {
            if (dragging) return;
            view.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED);
            SharedPreferences p = prefs(MoneyLineService.this);
            params.x = MoneyLineRules.spot(p.getFloat(KEY_X + BLOCK, 1f), screenW(), view.getMeasuredWidth());
            params.y = p.contains(KEY_Y + BLOCK) ? MoneyLineRules.spot(p.getFloat(KEY_Y + BLOCK, 0f), screenH(), view.getMeasuredHeight()) : Math.max(0, Math.min(dp(120), screenH() - view.getMeasuredHeight()));
        }

        /** The piece under the finger; between two of them, the nearest. */
        private String under(float x, float y) {
            String best = "";
            float least = Float.MAX_VALUE;
            for (Map.Entry<View, String> e : pieces.entrySet()) {
                View v = e.getKey();
                float left = v.getLeft();
                float top = v.getTop();
                if (v.getParent() != view) {
                    left += ((View) v.getParent()).getLeft();
                    top += ((View) v.getParent()).getTop();
                }
                float dx = Math.max(0, Math.max(left - x, x - left - v.getWidth()));
                float dy = Math.max(0, Math.max(top - y, y - top - v.getHeight()));
                if (dx + dy < least) {
                    least = dx + dy;
                    best = e.getValue();
                }
            }
            return best;
        }

        @Override
        public boolean onTouch(View v, MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    // now, not when he lifts: new numbers may refill the block meanwhile
                    touched = under(event.getX(), event.getY());
                    startX = params.x;
                    startY = params.y;
                    touchX = event.getRawX();
                    touchY = event.getRawY();
                    dragging = false;
                    held = false;
                    main.postDelayed(hold, ViewConfiguration.getLongPressTimeout() + 200L);
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = event.getRawX() - touchX;
                    float dy = event.getRawY() - touchY;
                    if (!dragging && !held && Math.max(Math.abs(dx), Math.abs(dy)) > dp(8)) {
                        dragging = true;
                        main.removeCallbacks(hold);
                    }
                    if (dragging && block == this) {
                        params.x = Math.max(0, Math.min(Math.max(0, screenW() - view.getWidth()), startX + Math.round(dx)));
                        params.y = Math.max(0, Math.min(Math.max(0, screenH() - view.getHeight()), startY + Math.round(dy)));
                        windows().updateViewLayout(view, params);
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    main.removeCallbacks(hold);
                    if (dragging) {
                        dragging = false;
                        prefs(MoneyLineService.this).edit()
                            .putFloat(KEY_X + BLOCK, MoneyLineRules.kept(params.x, screenW(), view.getWidth()))
                            .putFloat(KEY_Y + BLOCK, MoneyLineRules.kept(params.y, screenH(), view.getHeight()))
                            .apply();
                    } else if (!held) {
                        if (DOT.equals(touched)) {
                            flip();
                        } else if (ADD.equals(touched)) openPanel("");
                        else if (!touched.isEmpty() && !peek) peek();
                        else if (!touched.isEmpty()) openPanel(touched);
                    }
                    return true;
                case MotionEvent.ACTION_CANCEL:
                    main.removeCallbacks(hold);
                    dragging = false;
                    return true;
                default:
                    return false;
            }
        }
    }

    // ---- ➕ the small window ----

    private void closePanel() {
        if (panel != null) drop(panel);
        panel = null;
    }

    /** `id` "" = «＋»: he chooses the place in the window. */
    private void openPanel(String id) {
        openPanel(id, null);
    }

    /** `offer`: the withdrawal he is asked about (its place is بينانس). */
    private void openPanel(String id, JSONObject offer) {
        closePanel();
        final JSONObject state = state();
        JSONObject binance = offer == null ? null : state.optJSONObject("binance");
        JSONObject row = binance != null ? binance.optJSONObject("row") : rowJson(state, id);
        if (row == null && (!id.isEmpty() || offer != null)) return;
        panel = window(this, windows(), state, row, null, offer, null, new MoneyPanel.Listener() {
            private void answer() {
                closePanel();
                if (offer != null) answered(MoneyLineService.this, offer);
                main.post(MoneyLineService.this::nextOffer);
            }

            @Override
            public void onSave(List<JSONObject> ops, String said) {
                keep(MoneyLineService.this, ops, said);
                answer();
            }

            @Override
            public void onHideAll() {
                closePanel();
                peek = false;
                fold(true);
                show();
            }

            @Override
            public void onOpenApp() {
                closePanel();
                Intent open = openMoney();
                if (open != null) startActivity(open);
            }

            @Override
            public void onClose() {
                answer();
            }
        });
    }

    /** The small window over any app, for the icons and for «كلاص» (a checked receipt); null = Android refused it. */
    static View window(Context context, WindowManager windows, JSONObject state, JSONObject row, MoneyPanel.Receipts receipts, MoneyPanel.Listener listener) {
        return window(context, windows, state, row, receipts, null, null, listener);
    }

    /** 👤 From a customer's conversation: no receipt, he chooses where the money is; `act` is ready. */
    static View person(Context context, WindowManager windows, String act, java.util.List<WhoIsIt.Guess> who, MoneyPanel.Listener listener) {
        return window(context, windows, recordState(context), null, null, null, who, act, listener);
    }

    /** `who`: the customers the receipt is likely from, the best first. */
    static View window(Context context, WindowManager windows, JSONObject state, JSONObject row, MoneyPanel.Receipts receipts, java.util.List<WhoIsIt.Guess> who, MoneyPanel.Listener listener) {
        return window(context, windows, state, row, receipts, null, who, listener);
    }

    private static View window(Context context, WindowManager windows, JSONObject state, JSONObject row, MoneyPanel.Receipts receipts, JSONObject offer, java.util.List<WhoIsIt.Guess> who, MoneyPanel.Listener listener) {
        return window(context, windows, state, row, receipts, offer, who, "", listener);
    }

    private static View window(Context context, WindowManager windows, JSONObject state, JSONObject row, MoneyPanel.Receipts receipts, JSONObject offer, java.util.List<WhoIsIt.Guess> who, String act, MoneyPanel.Listener listener) {
        // the app's own theme: the text fields and their marks are drawn with it
        Context themed = new android.view.ContextThemeWrapper(context, android.R.style.Theme_DeviceDefault);
        View view = new MoneyPanel(themed, state, row, DeviceIndex.load(context), receipts, offer, listener).who(who, act).content();
        int flags = WindowManager.LayoutParams.FLAG_DIM_BEHIND;
        WindowManager.LayoutParams at = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, overlayType(), flags, PixelFormat.TRANSLUCENT);
        at.dimAmount = 0.12f;
        at.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;
        try {
            windows.addView(view, at);
            return view;
        } catch (RuntimeException refused) {
            return null; // the permission was taken back meanwhile
        }
    }
}
