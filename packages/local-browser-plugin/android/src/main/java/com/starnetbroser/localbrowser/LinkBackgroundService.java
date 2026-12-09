package com.starnetbroser.localbrowser;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.webkit.WebViewAssetLoader;

import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

/**
 * 🔔 «الفريق يعمل في الخلفية» (his Dec 9 2026 choice «خدمة تعمل دائمًا»): while he has it on, this small foreground service
 * keeps the team link running with the app closed. It opens THIS app's page (`linkbg.html`, the static export) in a hidden
 * WebView on the same origin (https://localhost), so it reads the same data and settings. The page runs the link only
 * when the app in front does not hold it (lib/linkOwner.ts), and it never runs while the app is in front (appFront).
 * Its notifications come through the JavaScript bridge `StarnetLinkBg` (lib/appEvents.ts).
 */
public class LinkBackgroundService extends Service {

    static final String CHANNEL_ID = "link_background";
    static final int NOTIFICATION_ID = 4471;
    static final String PAGE = "https://localhost/linkbg.html";

    /** The app is in front (set by LocalBrowserPlugin on resume / pause): the background page stays idle. */
    static volatile boolean appFront = false;
    private static volatile boolean running = false;

    private Handler main;
    private WebView webView;

    public static void start(Context context) {
        try {
            ContextCompat.startForegroundService(context, new Intent(context, LinkBackgroundService.class));
        } catch (RuntimeException refused) {
            // the system refused a background start - tried again the next time the app opens
        }
    }

    public static void stop(Context context) {
        context.stopService(new Intent(context, LinkBackgroundService.class));
    }

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        main = new Handler(Looper.getMainLooper());
        running = true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            Notification notification = buildNotification();
            if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(NOTIFICATION_ID, notification);
        } catch (RuntimeException refused) {
            stopSelf();
            return START_NOT_STICKY;
        }
        main.post(this::openPage);
        return START_STICKY;
    }

    @SuppressWarnings("deprecation")
    private void openPage() {
        if (webView != null) return;
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain("localhost")
                .addPathHandler("/", path -> serve(path))
                .build();
        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        webView.addJavascriptInterface(new Bridge(), "StarnetLinkBg");
        webView.loadUrl(PAGE);
    }

    /** The static export's file for a path under https://localhost/ (the app's own assets live under public/). */
    private WebResourceResponse serve(String path) {
        String file = path == null ? "" : path;
        if (file.startsWith("/")) file = file.substring(1);
        if (file.isEmpty() || file.endsWith("/")) file = file + "index.html";
        try {
            InputStream in = getAssets().open("public/" + file);
            return new WebResourceResponse(mimeOf(file), "utf-8", in);
        } catch (IOException missing) {
            return null;
        }
    }

    static String mimeOf(String file) {
        String f = file.toLowerCase(Locale.ROOT);
        if (f.endsWith(".html")) return "text/html";
        if (f.endsWith(".js")) return "text/javascript";
        if (f.endsWith(".css")) return "text/css";
        if (f.endsWith(".json") || f.endsWith(".txt")) return "application/json";
        if (f.endsWith(".svg")) return "image/svg+xml";
        if (f.endsWith(".png")) return "image/png";
        if (f.endsWith(".jpg") || f.endsWith(".jpeg")) return "image/jpeg";
        if (f.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    /** What the background page can call: its notifications, and whether the app is in front. */
    final class Bridge {
        @JavascriptInterface
        public boolean postAppEvent(String text, String route) {
            try {
                return AppEventNotifier.post(LinkBackgroundService.this, text, route);
            } catch (RuntimeException refused) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean appFront() {
            return appFront;
        }
    }

    private Notification buildNotification() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "الفريق في الخلفية", NotificationManager.IMPORTANCE_MIN);
            channel.setShowBadge(false);
            manager.createNotificationChannel(channel);
        }
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent open = launch == null ? null
                : PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_notify_sync)
                .setContentTitle("🔗 الفريق يُزامَن في الخلفية")
                .setContentText("تصل تغييرات الأجهزة الأخرى وأنت لا تفتح التطبيق")
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setContentIntent(open)
                .build();
    }

    @Override
    public void onDestroy() {
        running = false;
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        stopForeground(true); // minSdk 22: the boolean form (STOP_FOREGROUND_REMOVE is API 24+)
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
