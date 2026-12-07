package com.starnetbroser.localbrowser;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;

/**
 * 🎙️ The floating assistant button (his Dec 6 2026 ask): a small round button that stays on top of every app. It can be dragged
 * anywhere; a tap opens STAR NET. Voice commands and the taught recipes come in the next step. Runs as a foreground service
 * (the notification says so), and only when «الظهور فوق التطبيقات» is allowed for STAR NET.
 */
public class FloatingAssistantService extends Service {
    private static final String CHANNEL_ID = "starnet_assistant";
    private static final int NOTIFICATION_ID = 7720;
    private static volatile boolean running;
    private WindowManager windowManager;
    private TextView button;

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
        button.setText("🎙️");
        button.setTextSize(22);
        button.setGravity(Gravity.CENTER);
        button.setBackgroundResource(android.R.drawable.dialog_holo_dark_frame);
        button.setElevation(10f);
        int size = dp(56);
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                size,
                size,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.START;
        params.x = dp(12);
        params.y = dp(220);
        button.setOnTouchListener(new DragOrTap(params));
        windowManager.addView(button, params);
        running = true;
    }

    private void openApp() {
        // While a recipe runs, the button stops it (no app switch).
        if (AssistantAccessibilityService.isRunning()) {
            AssistantAccessibilityService.stopRun();
            return;
        }
        // While he teaches a recipe, the button ends the teaching and opens the recipe review.
        String route = "/?action=voice";
        if (AssistantAccessibilityService.isRecording()) {
            AssistantAccessibilityService.stopRecording();
            route = "/?action=recipes";
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open != null) {
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            // The app opens on the voice assistant (which listens), or on the recipe review after teaching.
            open.putExtra(PhoneShortcuts.EXTRA_ROUTE, route);
            startActivity(open);
        } else {
            Toast.makeText(this, "STAR NET غير موجود", Toast.LENGTH_SHORT).show();
        }
    }

    private void startAsForeground() {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "المساعد العائم", NotificationManager.IMPORTANCE_MIN);
            channel.setDescription("الزر العائم للمساعد الصوتي");
            manager.createNotificationChannel(channel);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pending = open == null ? null : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("🎙️ المساعد العائم يعمل")
                .setContentText("اضغط الزر فوق الشاشة")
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

    /** A drag moves the button; a short touch without movement is a tap (opens STAR NET). */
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
                    if (!moved) openApp();
                    return true;
                default:
                    return false;
            }
        }
    }
}
