package com.starnetbroser.localbrowser;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 👁 The floating «كلاص» (his Dec 6 2026 button, reworked on Dec 30 2026): a small see-through circle over every app, dragged anywhere and kept there.
 * A tap reads the screen under it and shows what is worth copying and which of his devices it is (KlasPanel); «🎙️ كلّمه» opens the assistant as
 * before. While a recipe runs a tap stops it; while he teaches one it ends the teaching. Runs as a foreground service (the notification says so), only
 * when «الظهور فوق التطبيقات» is allowed, and comes back by itself after a restart or an update until he turns it off.
 */
public class FloatingAssistantService extends Service {
    private static final String CHANNEL_ID = "starnet_assistant";
    private static final int NOTIFICATION_ID = 7720;
    private static final String PREFS = "starnet_klas";
    private static final int SIZE_DP = 46;
    private static volatile boolean running;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WindowManager windowManager;
    private TextView button;
    private View panel;
    /** A late answer of an older look is not shown. */
    private int look;
    /** When a touch beside the panel closed it: that same touch on the round button does not open it again. */
    private long closedByTouch = -10_000;

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    static boolean isWanted(Context context) {
        return prefs(context).getBoolean("on", false);
    }

    static void want(Context context, boolean on) {
        prefs(context).edit().putBoolean("on", on).apply();
        if (!on && !MoneyLineService.isWanted(context)) DeviceIndex.clear(context);
    }

    /** After a restart or an update of the app: the button he left on comes back. */
    static void refresh(Context context) {
        if (running || !isWanted(context) || !canOverlay(context)) return;
        try {
            ContextCompat.startForegroundService(context, new Intent(context, FloatingAssistantService.class));
        } catch (RuntimeException refused) {
            // Android said not now: it comes when the app opens
        }
    }

    /** The app's side (lib/screenIndexRun.ts): "" = is the list wanted (this button, or the bank icons' «دفعة زبون»); else the devices. */
    static JSONObject apply(Context context, String arg) {
        boolean on = isWanted(context) || MoneyLineService.isWanted(context);
        boolean list = on && arg != null && !arg.isEmpty();
        boolean saved = list && DeviceIndex.save(context, arg);
        if (!list) refresh(context);
        JSONObject answer = new JSONObject();
        try {
            if (list) answer.put("saved", saved);
            answer.put("on", on);
        } catch (JSONException impossible) {
            // a boolean always goes in
        }
        return answer;
    }

    /** Is the button showing right now. */
    public static boolean isRunning() {
        return running;
    }

    /** Can the button be shown? (the overlay permission) */
    public static boolean canOverlay(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Must call startForeground first, even when we stop right after (Android kills the app otherwise).
        startAsForeground();
        if (!canOverlay(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (button == null) showButton();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        closePanel();
        main.removeCallbacksAndMessages(null);
        if (button != null && windowManager != null) {
            try {
                windowManager.removeView(button);
            } catch (IllegalArgumentException ignored) {
                // already gone
            }
        }
        button = null;
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void showButton() {
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        button = new TextView(this);
        button.setText("كلاص");
        button.setTextSize(12);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        button.setTextColor(Color.WHITE);
        button.setShadowLayer(4f, 0f, 1f, Color.BLACK);
        button.setGravity(Gravity.CENTER);
        button.setIncludeFontPadding(false);
        button.setContentDescription("كلاص: اقرأ الشاشة");
        GradientDrawable circle = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] { Color.parseColor("#B32F7BF5"), Color.parseColor("#B37C3AED") });
        circle.setShape(GradientDrawable.OVAL);
        circle.setStroke(dp(1), Color.parseColor("#CCFFFFFF"));
        button.setBackground(circle);
        WindowManager.LayoutParams params = window(dp(SIZE_DP), dp(SIZE_DP), 0);
        params.x = prefs(this).getInt("x", dp(8));
        params.y = prefs(this).getInt("y", dp(220));
        inside(params);
        button.setOnTouchListener(new DragOrTap(params));
        windowManager.addView(button, params);
        running = true;
    }

    private static WindowManager.LayoutParams window(int width, int height, int more) {
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                width,
                height,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | more,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.LEFT;
        return params;
    }

    /** Never outside the screen (a rotation, a smaller screen). */
    private void inside(WindowManager.LayoutParams params) {
        android.util.DisplayMetrics m = getResources().getDisplayMetrics();
        params.x = Math.max(0, Math.min(params.x, m.widthPixels - dp(SIZE_DP)));
        params.y = Math.max(0, Math.min(params.y, m.heightPixels - dp(SIZE_DP)));
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        closePanel();
        if (button == null) return;
        WindowManager.LayoutParams params = (WindowManager.LayoutParams) button.getLayoutParams();
        inside(params);
        windowManager.updateViewLayout(button, params);
    }

    private void tapped() {
        // While a recipe runs, the button stops it (no app switch).
        if (AssistantAccessibilityService.isRunning()) {
            AssistantAccessibilityService.stopRun();
            return;
        }
        // While he teaches a recipe, the button ends the teaching and opens the recipe review.
        if (AssistantAccessibilityService.isRecording()) {
            AssistantAccessibilityService.stopRecording();
            openApp("/?action=recipes");
            return;
        }
        if (panel != null || SystemClock.uptimeMillis() - closedByTouch < 600) {
            closePanel();
            return;
        }
        if (!AssistantAccessibilityService.isConnected()) {
            open(new KlasPanel(this, answers).off());
            return;
        }
        final int mine = ++look;
        button.setText("…");
        AssistantAccessibilityService.readScreen(lines -> main.post(() -> {
            if (button == null || mine != look) return;
            button.setText("كلاص");
            List<ScreenRead.Item> items = ScreenRead.pick(lines == null ? new java.util.ArrayList<>() : lines);
            // nothing written as text (a picture, a game-like app): it looks at the picture by itself
            if (items.isEmpty() && ScreenPhoto.can()) photo();
            else show(items, false);
        }));
    }

    private void show(List<ScreenRead.Item> items, boolean fromPhoto) {
        JSONArray index = DeviceIndex.load(this);
        open(new KlasPanel(this, answers).show(items, index == null ? null : DeviceIndex.find(index, items).asOf(DeviceIndex.savedAt(this)), fromPhoto));
    }

    /** 📷 Without the panel and the button over the screen, or it would read them. */
    private void photo() {
        closePanel();
        final int mine = ++look;
        button.setVisibility(View.INVISIBLE);
        main.postDelayed(() -> AssistantAccessibilityService.readPhoto(lines -> main.post(() -> {
            if (button == null || mine != look) return;
            button.setVisibility(View.VISIBLE);
            if (lines == null) Toast.makeText(this, "هذه الشاشة محمية أو لا يسمح الهاتف بقراءة صورتها", Toast.LENGTH_LONG).show();
            else show(ScreenRead.pick(lines), true);
        })), 350);
        // whatever happens, the button comes back
        main.postDelayed(() -> {
            if (button != null) button.setVisibility(View.VISIBLE);
        }, 6000);
    }

    private void open(KlasPanel next) {
        closePanel();
        android.util.DisplayMetrics m = getResources().getDisplayMetrics();
        int width = Math.min(m.widthPixels - dp(16), dp(420));
        // not focusable: the keyboard and what he was typing under it stay as they are
        WindowManager.LayoutParams params = window(width, WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH);
        params.x = (m.widthPixels - width) / 2;
        params.y = dp(36);
        panel = next.content();
        windowManager.addView(panel, params);
    }

    private void closePanel() {
        if (panel == null) return;
        try {
            windowManager.removeView(panel);
        } catch (IllegalArgumentException ignored) {
            // already gone
        }
        panel = null;
    }

    private final KlasPanel.Listener answers = new KlasPanel.Listener() {
        @Override
        public void onCopy(String text) {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("كلاص", text));
        }

        @Override
        public void onRoute(String route) {
            closePanel();
            openApp(route);
        }

        @Override
        public void onPhoto() {
            photo();
        }

        @Override
        public void onTurnOn() {
            closePanel();
            go(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        }

        @Override
        public void onAppInfo() {
            closePanel();
            go(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        }

        @Override
        public void onClose() {
            closedByTouch = SystemClock.uptimeMillis();
            main.post(FloatingAssistantService.this::closePanel);
        }
    };

    private void go(Intent intent) {
        try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            Toast.makeText(this, "افتح إعدادات الهاتف ← إمكانية الوصول ← STAR NET", Toast.LENGTH_LONG).show();
        }
    }

    private void openApp(String route) {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open == null) {
            Toast.makeText(this, "STAR NET غير موجود", Toast.LENGTH_SHORT).show();
            return;
        }
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra(PhoneShortcuts.EXTRA_ROUTE, route);
        startActivity(open);
    }

    private void startAsForeground() {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "كلاص", NotificationManager.IMPORTANCE_MIN);
            channel.setDescription("الزر العائم «كلاص» فوق التطبيقات");
            manager.createNotificationChannel(channel);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pending = open == null ? null : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("👁 كلاص يعمل")
                .setContentText("اضغط زره ليقرأ الشاشة التي أمامك")
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setOngoing(true)
                .setContentIntent(pending)
                .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    /** A drag moves the button, and it is kept there; a short touch without movement is a tap. */
    private final class DragOrTap implements View.OnTouchListener {
        private final WindowManager.LayoutParams params;
        private int startX, startY;
        private float touchX, touchY;
        private boolean moved;
        private static final int SLOP_DP = 8;

        DragOrTap(WindowManager.LayoutParams params) {
            this.params = params;
        }

        @Override
        public boolean onTouch(View view, MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    startX = params.x;
                    startY = params.y;
                    touchX = event.getRawX();
                    touchY = event.getRawY();
                    moved = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = event.getRawX() - touchX;
                    float dy = event.getRawY() - touchY;
                    if (Math.abs(dx) > dp(SLOP_DP) || Math.abs(dy) > dp(SLOP_DP)) moved = true;
                    if (moved) {
                        params.x = startX + Math.round(dx);
                        params.y = startY + Math.round(dy);
                        windowManager.updateViewLayout(view, params);
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    if (!moved) {
                        tapped();
                        return true;
                    }
                    inside(params);
                    windowManager.updateViewLayout(view, params);
                    prefs(FloatingAssistantService.this).edit().putInt("x", params.x).putInt("y", params.y).apply();
                    return true;
                default:
                    return false;
            }
        }
    }
}
