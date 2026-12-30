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
 * counted. A drag moves an icon anywhere, a tap opens its small window (MoneyPanel), a long press hides them all behind one dot. What he writes
 * in the window waits here (`ops`) until a page of the app wrote it into «حسابي» - kept over a restart, handed to one page at a time.
 * They step aside while STAR NET itself is on the screen. The lock screen never shows the amounts, nor a screenshot (FLAG_SECURE, his choice in
 * the settings). Nothing is logged.
 */
public class MoneyLineService extends Service {

    private static final String CHANNEL_ID = "starnet_money_line_v1";
    private static final int NOTIFICATION_ID = 1006;
    private static final String PREFS = "starnet_money_line";
    private static final String KEY_STATE = "state";
    private static final String KEY_FOLDED = "folded";
    private static final String KEY_OPS = "ops";
    /** `x_<id>` / `y_<id>`: where he put an icon, as a part of the free room (a turned screen keeps it). */
    private static final String KEY_X = "x_";
    private static final String KEY_Y = "y_";
    private static final String DOT = "dot";
    private static final String ACTION_FOLD = "com.starnetbroser.localbrowser.MONEY_FOLD";
    /** An operation handed to a page that died comes back after this long (it finds itself if it was written). */
    private static final long LEASE_MS = 30_000L;
    /** How long a change stays marked. */
    private static final long MOVED_MS = 12_000L;

    private static volatile MoneyLineService live;
    private static volatile boolean appFront;

    private final Handler main = new Handler(Looper.getMainLooper());
    private WindowManager windows;
    /** On the screen now, by place (or DOT). */
    private final Map<String, Icon> icons = new HashMap<>();
    private View panel;
    private List<MoneyLineRules.Row> rows = new ArrayList<>();
    private Map<String, Double> moved = new HashMap<>();
    private final Runnable calm = () -> {
        moved = new HashMap<>();
        draw();
    };

    // ---- from the app ----

    /** `arg` = {line, notice, size, glass, secure, rows, outCats, inCats, usdt}; "" = stop; {do:"take"} = hand over what he wrote; {do:"done",
     * results} = these are written; {do:"reset"} = the icons back to the edge. Answers {canOverlay, canNotify, running, ops}. Any thread. */
    static JSONObject apply(Context context, String arg) {
        Context app = context.getApplicationContext();
        JSONObject out = new JSONObject();
        try {
            JSONObject ask = arg == null || arg.isEmpty() ? null : new JSONObject(arg);
            String what = ask == null ? "" : ask.optString("do");
            if (ask == null) {
                prefs(app).edit().remove(KEY_STATE).apply();
                app.stopService(new Intent(app, MoneyLineService.class));
            } else if ("take".equals(what)) {
                out.put("ops", take(app, System.currentTimeMillis()));
            } else if ("done".equals(what)) {
                written(app, ask.optJSONArray("results"));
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
                prefs(app).edit().putString(KEY_STATE, arg).apply();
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

    private static synchronized void keep(Context context, JSONObject op) {
        prefs(context).edit().putString(KEY_OPS, ops(context).put(op).toString()).commit();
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
        prefs(context).edit().putString(KEY_OPS, kept.toString()).commit();
        for (int k = 0; k < results.length(); k++) {
            if (!results.getJSONObject(k).optBoolean("ok")) tell(context, "⚠️ لم تُسجَّل العملية: " + results.getJSONObject(k).optString("text") + ". تجدها في «حسابي» ← 📌");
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

    /** STAR NET came to the front / left it. */
    static void appFront(boolean front) {
        appFront = front;
        final MoneyLineService service = live;
        if (service == null) return;
        service.main.post(() -> {
            if (front) service.closePanel();
            service.draw();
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
        live = this;
        if (intent != null && ACTION_FOLD.equals(intent.getAction())) fold(!folded());
        show();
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
        try {
            return new JSONObject(prefs(this).getString(KEY_STATE, "{}"));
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
        for (Icon icon : icons.values()) drop(icon.view);
        icons.clear();
    }

    private static int overlayType() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
    }

    /** What is on the screen = what is chosen; an icon already there is only refilled, so it never blinks or jumps. */
    private void draw() {
        JSONObject state = state();
        if (appFront || rows.isEmpty() || !state.optBoolean("line") || !FloatingAssistantService.canOverlay(this)) {
            removeIcons();
            return;
        }
        List<String> wanted = new ArrayList<>();
        if (folded()) wanted.add(DOT);
        else for (MoneyLineRules.Row row : rows) wanted.add(row.id);
        for (String id : new ArrayList<>(icons.keySet())) if (!wanted.contains(id)) drop(icons.remove(id).view);
        for (int i = 0; i < wanted.size(); i++) {
            String id = wanted.get(i);
            Icon icon = icons.get(id);
            boolean fresh = icon == null;
            if (fresh) icon = new Icon(id, i);
            fill(icon.view, DOT.equals(id) ? null : rowJson(state, id), DOT.equals(id) ? null : rows.get(i), moved.get(id), state);
            icon.place();
            boolean secure = state.optBoolean("secure", true) && !DOT.equals(id);
            int flags = secure ? icon.params.flags | WindowManager.LayoutParams.FLAG_SECURE : icon.params.flags & ~WindowManager.LayoutParams.FLAG_SECURE;
            icon.params.flags = flags;
            try {
                if (fresh) {
                    windows().addView(icon.view, icon.params);
                    icons.put(id, icon);
                } else windows().updateViewLayout(icon.view, icon.params);
            } catch (RuntimeException refused) {
                // the permission was taken back meanwhile
                return;
            }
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

    /** One icon: its short name over its number, on its own colour; the dot when all are hidden. Its colour lets the app behind show. */
    static void fill(LinearLayout box, JSONObject json, MoneyLineRules.Row row, Double by, JSONObject state) {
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
            back.setStroke(Math.round(1.5f * d), Color.parseColor("#CCFFFFFF"));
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
        box.addView(words(context, by == null ? name : MoneyLineRules.movedText(by), number * 0.72f, d));
        String unit = "$".equals(row.unit) ? "$" : "";
        SpannableStringBuilder line = new SpannableStringBuilder("\u2066" + json.optString("short", row.text) + unit + "\u2069");
        if (!row.open.isEmpty()) {
            line.append(" •");
            line.setSpan(new ForegroundColorSpan(YELLOW), line.length() - 1, line.length(), 0);
        }
        TextView value = words(context, line, number, d);
        value.setTypeface(Typeface.DEFAULT_BOLD);
        box.addView(value);
        box.setContentDescription(row.name + " " + row.text + " " + row.unit);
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

    /** One window on the screen. */
    private final class Icon implements View.OnTouchListener {
        final String id;
        final int order;
        final LinearLayout view = new LinearLayout(MoneyLineService.this);
        final WindowManager.LayoutParams params = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT);
        private int startX;
        private int startY;
        private float touchX;
        private float touchY;
        private boolean dragging;
        private boolean held;
        private final Runnable hold = () -> {
            held = true;
            fold(!folded());
            show();
        };

        Icon(String id, int order) {
            this.id = id;
            this.order = order;
            view.setOnTouchListener(this);
            params.gravity = Gravity.TOP | Gravity.LEFT;
        }

        /** Where he put it; first time: under each other on the right edge. */
        void place() {
            if (dragging) return;
            view.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED);
            int w = getResources().getDisplayMetrics().widthPixels;
            int h = getResources().getDisplayMetrics().heightPixels;
            SharedPreferences p = prefs(MoneyLineService.this);
            params.x = MoneyLineRules.spot(p.getFloat(KEY_X + id, 1f), w, view.getMeasuredWidth());
            params.y = p.contains(KEY_Y + id) ? MoneyLineRules.spot(p.getFloat(KEY_Y + id, 0f), h, view.getMeasuredHeight()) : dp(120) + order * (view.getMeasuredHeight() + dp(4));
        }

        @Override
        public boolean onTouch(View v, MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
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
                    if (dragging && icons.get(id) == this) {
                        int w = getResources().getDisplayMetrics().widthPixels;
                        int h = getResources().getDisplayMetrics().heightPixels;
                        params.x = Math.max(0, Math.min(Math.max(0, w - view.getWidth()), startX + Math.round(dx)));
                        params.y = Math.max(0, Math.min(Math.max(0, h - view.getHeight()), startY + Math.round(dy)));
                        windows().updateViewLayout(view, params);
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    main.removeCallbacks(hold);
                    if (dragging) {
                        dragging = false;
                        prefs(MoneyLineService.this).edit()
                            .putFloat(KEY_X + id, MoneyLineRules.kept(params.x, getResources().getDisplayMetrics().widthPixels, view.getWidth()))
                            .putFloat(KEY_Y + id, MoneyLineRules.kept(params.y, getResources().getDisplayMetrics().heightPixels, view.getHeight()))
                            .apply();
                    } else if (!held) {
                        if (DOT.equals(id)) {
                            fold(false);
                            show();
                        } else openPanel(id);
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

    private void openPanel(String id) {
        closePanel();
        final JSONObject state = state();
        JSONObject row = rowJson(state, id);
        if (row == null) return;
        // the app's own theme: the text fields and their marks are drawn with it
        Context themed = new android.view.ContextThemeWrapper(this, android.R.style.Theme_DeviceDefault);
        View view = new MoneyPanel(themed, state, row, new MoneyPanel.Listener() {
            @Override
            public void onSave(JSONObject op, String said) {
                keep(MoneyLineService.this, op);
                closePanel();
                boolean now = LinkBackgroundService.isRunning();
                tell(MoneyLineService.this, "✓ " + said + (now ? "" : "\nتدخل «حسابي» حين تفتح STAR NET"));
                LinkBackgroundService.bankNews();
            }

            @Override
            public void onHideAll() {
                closePanel();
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
                closePanel();
            }
        }).content();
        int flags = WindowManager.LayoutParams.FLAG_DIM_BEHIND | (state.optBoolean("secure", true) ? WindowManager.LayoutParams.FLAG_SECURE : 0);
        WindowManager.LayoutParams at = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT, overlayType(), flags, PixelFormat.TRANSLUCENT);
        at.dimAmount = 0.35f;
        at.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;
        try {
            windows().addView(view, at);
            panel = view;
        } catch (RuntimeException refused) {
            // the permission was taken back meanwhile
        }
    }
}
