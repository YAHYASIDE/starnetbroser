package com.starnetbroser.localbrowser;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.app.NotificationCompat;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * 🔑 «أعد تسجيل الدخول تلقائيًا» (his Dec 26 2026 ask: 212 devices signed out on every phone): one device after another in the background,
 * each in its own isolated browser (the same invisible window over the screen as BackgroundSyncService), signed in by SignInRunner. The pace,
 * the rests and the reasons to stop are SignInRunPlan's. A signed-in device is told to the app at once, so its session goes to the whole
 * team; at the end his bot gets «نجح X، فشل Y ولماذا». It waits while a background sync runs - Starlink never gets both at once.
 */
public class SignInRunService extends Service {

    static final String ACTION_START = "com.starnetbroser.localbrowser.SIGN_IN_START";
    static final String ACTION_STOP = "com.starnetbroser.localbrowser.SIGN_IN_STOP";
    private static final String CHANNEL_ID = "starnet_sign_in_v1";
    private static final int NOTIFICATION_ID = 4418;
    private static final long MAX_HOLD_MS = 14L * 60 * 60 * 1000;
    private static final long SYNC_WAIT_MS = 60_000;
    private static final int LOW_BATTERY = 15;

    /** One device to sign in. The password never leaves this process and is never written down. */
    static final class Job {
        final String id;
        final String name;
        final String email;
        final String password;

        Job(String id, String name, String email, String password) {
            this.id = id;
            this.name = name == null || name.isEmpty() ? "جهاز" : name;
            this.email = email;
            this.password = password;
        }
    }

    private static List<Job> pending;
    private static boolean pendingTrial;
    private static String pendingExtra = "";
    private static volatile boolean running;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Random random = new Random();
    private final List<SignInRunPlan.Item> items = new ArrayList<>();
    private List<Job> jobs = new ArrayList<>();
    private SignInRunPlan plan = new SignInRunPlan();
    private boolean trial;
    private String extra = "";
    private int index;
    private WebView webView;
    private View awake;
    private SignInRunner runner;
    private PowerManager.WakeLock wakeLock;

    static boolean isRunning() {
        return running;
    }

    /** Main thread. `extra` = the app's own lines for the report (devices without a password, by name). */
    static void start(Context context, List<Job> jobs, boolean trial, String extra) {
        pending = new ArrayList<>(jobs);
        pendingTrial = trial;
        pendingExtra = extra == null ? "" : extra;
        Intent intent = new Intent(context, SignInRunService.class).setAction(ACTION_START);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent);
        else context.startService(intent);
    }

    static void stopRun(Context context) {
        if (running) context.startService(new Intent(context, SignInRunService.class).setAction(ACTION_STOP));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            Notification notification = buildProgress("🔑 يبدأ الدخول التلقائي…");
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(NOTIFICATION_ID, notification);
        } catch (RuntimeException refused) {
            pending = null;
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            finishRun(SignInRunPlan.STOP_USER);
            return START_NOT_STICKY;
        }
        if (running) {
            pending = null; // one run at a time
            return START_NOT_STICKY;
        }
        if (pending == null || pending.isEmpty() || !BackgroundSyncService.canRun(this) || !WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            pending = null;
            stopSelfNow();
            return START_NOT_STICKY;
        }
        jobs = pending;
        trial = pendingTrial;
        extra = pendingExtra;
        pending = null;
        items.clear();
        plan = new SignInRunPlan();
        index = 0;
        running = true;
        SignInRunStore.begin(this, jobs.size(), trial);
        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (power != null) {
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "starnet:signin");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire(MAX_HOLD_MS);
        }
        keepScreenOn();
        handler.post(this::runNext);
        return START_NOT_STICKY;
    }

    private void runNext() {
        if (!running) return;
        if (index >= jobs.size()) {
            finishRun(null);
            return;
        }
        if (batteryLow()) {
            finishRun(SignInRunPlan.STOP_BATTERY);
            return;
        }
        if (BackgroundSyncService.isRunning()) {
            say("wait", "⏳ ينتظر انتهاء المزامنة · " + index + " من " + jobs.size(), "", 0);
            handler.postDelayed(this::runNext, SYNC_WAIT_MS);
            return;
        }
        // ⏸ Starlink already asked to slow down (a sync or a device browser met the 429)
        long limitedAt = SyncPacing.rateLimitedAt(this);
        if (SyncPacing.inCooldown(limitedAt, System.currentTimeMillis())) {
            rest(SyncPacing.COOLDOWN_MS - (System.currentTimeMillis() - limitedAt) + 60_000, "Starlink طلبت الإبطاء");
            return;
        }
        Job job = jobs.get(index);
        say("running", "🔑 دخول تلقائي · " + (index + 1) + " من " + jobs.size() + " · " + job.name, job.name, 0);
        try {
            showWebView(ProfileNaming.profileNameFor(job.id));
        } catch (RuntimeException e) {
            deviceDone(job, SignInStep.STUCK, "");
            return;
        }
        runner = new SignInRunner(this, webView, job.id, job.email, job.password, (outcome, seen) -> deviceDone(job, outcome, seen));
        webView.loadUrl(LocalBrowserPlugin.DEFAULT_URL, EnglishPages.headers());
        runner.start();
    }

    private void deviceDone(Job job, String outcome, String seen) {
        if (!running) return;
        if (SignInRunPlan.isGood(outcome)) {
            try {
                // written to the phone's storage now, not in Chromium's own time
                ProfileStore.getInstance().getOrCreateProfile(ProfileNaming.profileNameFor(job.id)).getCookieManager().flush();
            } catch (RuntimeException noProfile) {
                // nothing to keep
            }
        }
        removeWebView();
        SignInRunPlan.Next next = plan.after(outcome);
        if (next.again) {
            rest(next.restMs, SignInStep.OFFLINE.equals(outcome) ? "لا إنترنت" : "Starlink طلبت الإبطاء");
            return;
        }
        SignInRunPlan.Item item = new SignInRunPlan.Item(job.id, job.name, outcome, seen);
        items.add(item);
        SignInRunStore.ended(this, item);
        index++;
        LocalBrowserPlugin.emitSignInRun();
        if (next.stop != null) finishRun(next.stop);
        else if (next.restMs > 0 && index < jobs.size()) rest(next.restMs, "راحة بين الدفعات");
        else handler.postDelayed(this::runNext, index < jobs.size() ? SyncPacing.chainGapMs(random) : 0);
    }

    private void rest(long ms, String why) {
        long until = System.currentTimeMillis() + ms;
        String clock = new java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(new java.util.Date(until));
        say("rest", "☕ " + why + " حتى " + clock + " · تم " + index + " من " + jobs.size(), "", until);
        handler.postDelayed(this::runNext, ms);
    }

    private void say(String state, String text, String current, long until) {
        SignInRunStore.state(this, state, current, until, null);
        LocalBrowserPlugin.emitSignInRun();
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            manager.notify(NOTIFICATION_ID, buildProgress(text));
        } catch (RuntimeException ignored) {
            // notifications off - the run goes on
        }
    }

    /** `stop` = why it ended early, null = every device had its turn. */
    private void finishRun(String stop) {
        boolean was = running;
        running = false;
        handler.removeCallbacksAndMessages(null);
        removeWebView();
        if (was) {
            SignInRunStore.state(this, "done", "", 0, stop);
            String report = SignInRunPlan.report(trial, items, jobs.size() - index, stop, extra);
            TelegramSendWorker.enqueue(this, report);
            AppEventNotifier.post(this, report, "/settings");
            AlertSound.play(this);
            LocalBrowserPlugin.emitSignInRun();
        }
        jobs = new ArrayList<>(); // the passwords are forgotten
        stopSelfNow();
    }

    private boolean batteryLow() {
        Intent battery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (battery == null || battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0) return false;
        int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        return level >= 0 && scale > 0 && level * 100 / scale < LOW_BATTERY;
    }

    private WindowManager.LayoutParams overlay(int size) {
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(size, size, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                // WebView needs a hardware-accelerated window to draw normally.
                | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            PixelFormat.TRANSLUCENT);
        params.alpha = 0.01f;
        params.setTitle("STAR NET sign-in");
        return params;
    }

    /** One invisible point for the whole run: with the screen off (between two batches) the next pages would not draw. */
    private void keepScreenOn() {
        try {
            View point = new View(this);
            ((WindowManager) getSystemService(Context.WINDOW_SERVICE)).addView(point, overlay(1));
            awake = point;
        } catch (RuntimeException noWindow) {
            awake = null;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showWebView(String profileName) {
        ProfileStore.getInstance().getOrCreateProfile(profileName);
        TaskWebView view = new TaskWebView(this);
        WebViewCompat.setProfile(view, profileName);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSupportMultipleWindows(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                String url = request.getUrl().toString();
                String scheme = request.getUrl().getScheme();
                if (scheme == null || (!scheme.equals("http") && !scheme.equals("https"))) return true;
                if (EnglishPages.shouldReissue(url, request.getMethod(), request.isForMainFrame(), request.getRequestHeaders())) {
                    v.loadUrl(url, EnglishPages.headers());
                    return true;
                }
                return false;
            }

            @Override
            public void onPageStarted(WebView v, String url, Bitmap favicon) {
                super.onPageStarted(v, url, favicon);
                if (runner != null && v == webView) runner.pageStarted();
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                super.onPageFinished(v, url);
                if (runner != null && v == webView) runner.pageFinished(url);
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(v, request, error);
                if (request.isForMainFrame() && runner != null && v == webView) runner.failed();
            }

            /** Starlink's «429 Too many requests»: the page itself, or the sign-in's own request. */
            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest request, WebResourceResponse response) {
                super.onReceivedHttpError(v, request, response);
                if (response == null || response.getStatusCode() != 429 || !AllowedUrl.isAllowed(request.getUrl().toString())) return;
                if (!request.isForMainFrame() && !isSignInRequest(request.getUrl())) return;
                SyncPacing.recordRateLimited(SignInRunService.this, System.currentTimeMillis());
                if (runner != null && v == webView) runner.rateLimited();
            }
        });
        view.setKeepVisible(true);
        // Full screen so the page lays out like on the phone, invisible (alpha) and untouchable.
        ((WindowManager) getSystemService(Context.WINDOW_SERVICE)).addView(view, overlay(WindowManager.LayoutParams.MATCH_PARENT));
        webView = view;
    }

    private static boolean isSignInRequest(Uri url) {
        String path = url.getPath();
        return path != null && path.toLowerCase(java.util.Locale.ROOT).matches(".*(auth|login|sign-?in|verify).*");
    }

    private void removeWebView() {
        if (runner != null) {
            runner.stop();
            runner = null;
        }
        if (webView == null) return;
        WebView old = webView;
        webView = null;
        try {
            ((WindowManager) getSystemService(Context.WINDOW_SERVICE)).removeView(old);
        } catch (RuntimeException ignored) {
            // already gone
        }
        old.stopLoading();
        // never inside one of its own callbacks
        handler.post(old::destroy);
    }

    private void stopSelfNow() {
        if (awake != null) {
            try {
                ((WindowManager) getSystemService(Context.WINDOW_SERVICE)).removeView(awake);
            } catch (RuntimeException ignored) {
                // already gone
            }
            awake = null;
        }
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        wakeLock = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        stopSelf();
    }

    private Notification buildProgress(String text) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "الدخول التلقائي", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("تقدّم «أعد تسجيل الدخول تلقائيًا»، مع زر الإيقاف");
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
        Intent stop = new Intent(this, SignInRunService.class).setAction(ACTION_STOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("STAR NET")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(0, "⏹ إيقاف", PendingIntent.getService(this, 2, stop, flags))
            .build();
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        running = false;
        handler.removeCallbacksAndMessages(null);
        removeWebView();
        jobs = new ArrayList<>();
        if (awake != null || wakeLock != null) stopSelfNow();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
