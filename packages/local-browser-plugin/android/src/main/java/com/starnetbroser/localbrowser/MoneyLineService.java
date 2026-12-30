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
import android.text.TextUtils;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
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
 * 📌 «خط الرصيد» (his Dec 30 2026 ask): his balances on the right edge of the screen, over every app, and in one fixed notification. The numbers
 * come ready from the app or its background page (lib/moneyLineRun.ts → apply); they are only shown here, never counted.
 * On the line: a tap hides the numbers (a thin bar stays) or shows them, a drag moves it up or down, a long press opens «حسابي». It steps aside
 * while STAR NET itself is on the screen. The lock screen never shows the amounts. Nothing is logged.
 */
public class MoneyLineService extends Service {

    private static final String CHANNEL_ID = "starnet_money_line_v1";
    private static final int NOTIFICATION_ID = 1006;
    private static final String PREFS = "starnet_money_line";
    private static final String KEY_STATE = "state";
    private static final String KEY_Y = "y";
    private static final String KEY_FOLDED = "folded";
    /** How long a change stays marked. */
    private static final long MOVED_MS = 12_000L;

    private static volatile MoneyLineService live;
    private static volatile boolean appFront;

    private final Handler main = new Handler(Looper.getMainLooper());
    private WindowManager windows;
    private WindowManager.LayoutParams params;
    private LinearLayout box;
    private List<MoneyLineRules.Row> rows = new ArrayList<>();
    private Map<String, Double> moved = new HashMap<>();
    private final Runnable calm = () -> {
        moved = new HashMap<>();
        draw();
    };

    // ---- from the app ----

    /** `arg` = {line, notice, rows:[{id,name,value,text,unit,open}]}; "" = stop. Answers {canOverlay, canNotify, running}. Any thread. */
    static JSONObject apply(Context context, String arg) {
        Context app = context.getApplicationContext();
        if (arg == null || arg.isEmpty()) {
            prefs(app).edit().remove(KEY_STATE).apply();
            app.stopService(new Intent(app, MoneyLineService.class));
        } else {
            prefs(app).edit().putString(KEY_STATE, arg).apply();
            refresh(app);
        }
        JSONObject out = new JSONObject();
        try {
            out.put("canOverlay", FloatingAssistantService.canOverlay(app));
            out.put("canNotify", NotificationManagerCompat.from(app).areNotificationsEnabled());
            out.put("running", live != null);
        } catch (JSONException impossible) {
            // plain words
        }
        return out;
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
        service.main.post(service::draw);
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
        show();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        live = null;
        main.removeCallbacksAndMessages(null);
        remove();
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
        String longer = amounts ? MoneyLineRules.longText(now) : "على يمين الشاشة";
        NotificationCompat.Builder hidden = builder("📌 خط الرصيد", "افتح الهاتف لترى الأرصدة");
        return builder(title, amounts ? "اضغط لفتح «حسابي»" : longer)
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

    // ---- 📌 the line ----

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void remove() {
        if (box != null && windows != null) {
            try {
                windows.removeView(box);
            } catch (IllegalArgumentException alreadyGone) {
                // nothing on the screen
            }
        }
        box = null;
    }

    private void draw() {
        if (appFront || rows.isEmpty() || !state().optBoolean("line") || !FloatingAssistantService.canOverlay(this)) {
            remove();
            return;
        }
        boolean folded = prefs(this).getBoolean(KEY_FOLDED, false);
        if (box == null) {
            windows = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
            box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setOnTouchListener(new Finger());
            params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
            params.gravity = Gravity.TOP | Gravity.RIGHT;
            params.x = 0;
            params.y = prefs(this).getInt(KEY_Y, dp(160));
            fill(folded);
            try {
                windows.addView(box, params);
            } catch (RuntimeException refused) {
                // the permission was taken back meanwhile
                box = null;
            }
            return;
        }
        fill(folded);
    }

    private void fill(boolean folded) {
        box.removeAllViews();
        if (folded) {
            // a thin bar, inside a wider place for the finger; its colour says money moved
            box.setPadding(dp(14), dp(6), dp(3), dp(6));
            box.setBackground(null);
            View bar = new View(this);
            int color = Color.parseColor("#CC1668E3");
            for (double by : moved.values()) color = by > 0 ? GREEN : RED;
            bar.setBackground(round(color, dp(3)));
            box.addView(bar, new LinearLayout.LayoutParams(dp(5), dp(64)));
            return;
        }
        box.setPadding(dp(8), dp(5), dp(6), dp(5));
        GradientDrawable back = new GradientDrawable();
        back.setColor(Color.parseColor("#D90B1224"));
        float r = dp(12);
        back.setCornerRadii(new float[] {r, r, 0, 0, 0, 0, r, r});
        box.setBackground(back);
        for (MoneyLineRules.Row row : rows) {
            Double by = moved.get(row.id);
            box.addView(text(by == null ? row.name : MoneyLineRules.movedText(by), 9.5f, by == null ? Color.parseColor("#B9C4DC") : by > 0 ? GREEN : RED, false));
            String unit = "$".equals(row.unit) ? " $" : "";
            boolean open = !row.open.isEmpty();
            box.addView(text("\u2066" + row.text + unit + "\u2069" + (open ? " •" : ""), 13.5f, row.value < 0 ? RED : open ? Color.parseColor("#FFC53D") : Color.WHITE, true));
        }
    }

    private static final int GREEN = Color.parseColor("#2EE59D");
    private static final int RED = Color.parseColor("#FF6B81");

    private static GradientDrawable round(int color, float radius) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(radius);
        return d;
    }

    private TextView text(String words, float size, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(words);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setSingleLine(true);
        t.setEllipsize(TextUtils.TruncateAt.END);
        t.setMaxWidth(dp(130));
        t.setGravity(Gravity.RIGHT);
        t.setIncludeFontPadding(false);
        t.setPadding(0, dp(1), 0, dp(1));
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        return t;
    }

    /** A drag moves it up or down, a tap folds or opens it, a long press opens «حسابي». */
    private final class Finger implements View.OnTouchListener {
        private int startY;
        private float touchY;
        private boolean dragged;
        private boolean held;
        private final Runnable hold = () -> {
            held = true;
            Intent open = openMoney();
            if (open != null) startActivity(open);
        };

        @Override
        public boolean onTouch(View view, MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    startY = params.y;
                    touchY = event.getRawY();
                    dragged = false;
                    held = false;
                    main.postDelayed(hold, ViewConfiguration.getLongPressTimeout() + 200L);
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float by = event.getRawY() - touchY;
                    if (!dragged && Math.abs(by) > dp(8)) {
                        dragged = true;
                        main.removeCallbacks(hold);
                    }
                    if (dragged && !held && box != null) {
                        int most = Math.max(0, getResources().getDisplayMetrics().heightPixels - box.getHeight());
                        params.y = Math.max(0, Math.min(most, startY + Math.round(by)));
                        windows.updateViewLayout(box, params);
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    main.removeCallbacks(hold);
                    if (dragged) prefs(MoneyLineService.this).edit().putInt(KEY_Y, params.y).apply();
                    else if (!held) {
                        prefs(MoneyLineService.this).edit().putBoolean(KEY_FOLDED, !prefs(MoneyLineService.this).getBoolean(KEY_FOLDED, false)).apply();
                        draw();
                    }
                    return true;
                case MotionEvent.ACTION_CANCEL:
                    main.removeCallbacks(hold);
                    return true;
                default:
                    return false;
            }
        }
    }
}
