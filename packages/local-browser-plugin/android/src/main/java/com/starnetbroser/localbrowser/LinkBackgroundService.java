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
import androidx.webkit.WebViewFeature;

import java.io.IOException;
import java.io.InputStream;
import java.util.Iterator;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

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
    private static volatile LinkBackgroundService live;

    /** 📌 A bank's or the card's notification was kept: the background page moves «خط الرصيد» now, not at its next look. Any thread. */
    static void bankNews() {
        bankNews(0);
    }

    /** 🧾 A receipt was just checked on «كلاص»: the background page tells the team now (components/ReceiptChecksRunner.tsx). Any thread. */
    static void receiptChecked() {
        tellPage("starnet:receipt-checked", 0);
    }

    /** 🎙️ He gave «كلاص» a job over an app, or stopped it (components/KlasPhoneRunner.tsx). Any thread. */
    static void klasTask() {
        tellPage("starnet:klas-task", 0);
    }

    static void klasStop() {
        tellPage("starnet:klas-stop", 0);
    }

    /** This service was started for a job of «كلاص» only: he keeps «الفريق في الخلفية» off. */
    private static volatile boolean forKlas = false;

    /** The page that thinks for «كلاص» - started when it is not there. */
    static void wakeForKlas(Context context) {
        if (running) return;
        start(context);
        forKlas = true;
    }

    static void restAfterKlas(Context context) {
        if (!forKlas) return;
        // Android closes the whole app when a service is stopped before it showed its notification: it stops itself right after
        if (shown) stop(context);
        else restSoon = true;
    }

    private static volatile boolean shown = false;
    private static volatile boolean restSoon = false;

    static void bankNews(long afterMs) {
        tellPage("starnet:bank-news", afterMs);
    }

    private static void tellPage(String event, long afterMs) {
        final LinkBackgroundService service = live;
        if (service == null || service.main == null) return;
        service.main.postDelayed(() -> {
            if (service.webView != null) service.webView.evaluateJavascript("window.dispatchEvent(new Event('" + event + "'))", null);
        }, afterMs);
    }

    public static void start(Context context) {
        forKlas = false;
        restSoon = false;
        try {
            ContextCompat.startForegroundService(context, new Intent(context, LinkBackgroundService.class));
        } catch (RuntimeException refused) {
            // the system refused a background start - tried again the next time the app opens
        }
    }

    public static void stop(Context context) {
        forKlas = false;
        context.stopService(new Intent(context, LinkBackgroundService.class));
    }

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        CrashNote.install(this);
        main = new Handler(Looper.getMainLooper());
        running = true;
        live = this;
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
        shown = true;
        if (restSoon) {
            restSoon = false;
            forKlas = false;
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

    /**
     * 🔐 The devices' Starlink sessions, for the team's round with the app closed (his Dec 26 2026 «حتى والتطبيق مغلق»): the same reads
     * and writes as the plugin's (SessionCookies, SessionCheck). A few devices per call; the answer comes back to the page as
     * window.__starnetSessions(ticket, answer). Main thread.
     */
    private void sessions(String op, String arg, int ticket) {
        JSONObject answer = new JSONObject();
        try {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) throw new IllegalStateException("multi-profile");
            if ("export".equals(op)) {
                JSONObject out = new JSONObject();
                JSONArray ids = new JSONArray(arg);
                for (int i = 0; i < ids.length(); i++) {
                    JSONObject one = SessionCookies.read(ids.getString(i));
                    if (one != null) out.put(ids.getString(i), one);
                }
                answer.put("sessions", out);
            } else if ("import".equals(op)) {
                JSONObject in = new JSONObject(arg);
                int count = 0;
                for (Iterator<String> it = in.keys(); it.hasNext(); ) {
                    String id = it.next();
                    if (SessionCookies.put(id, in.optJSONObject(id))) count++;
                }
                answer.put("importedCount", count);
            } else if ("check".equals(op)) {
                SessionCheck.run(getApplicationContext(), main, arg, ProfileNaming.profileNameFor(arg), LocalBrowserPlugin.DEFAULT_URL, status -> {
                    try {
                        tell(ticket, new JSONObject().put("status", status));
                    } catch (JSONException impossible) {
                        // a plain word
                    }
                });
                return;
            }
        } catch (JSONException | RuntimeException refused) {
            try {
                answer.put("error", "رفض الهاتف قراءة الجلسات");
            } catch (JSONException impossible) {
                // a plain word
            }
        }
        tell(ticket, answer);
    }

    private void tell(int ticket, JSONObject answer) {
        if (webView == null) return;
        webView.evaluateJavascript("window.__starnetSessions&&window.__starnetSessions(" + ticket + "," + LoginAutofill.literal(answer.toString()) + ")", null);
    }

    /** What the background page can call: its notifications, whether the app is in front, and the devices' sessions. */
    final class Bridge {
        @JavascriptInterface
        public boolean postAppEvent(String text, String route) {
            try {
                return AppEventNotifier.post(LinkBackgroundService.this, text, route);
            } catch (RuntimeException refused) {
                return false;
            }
        }

        /** ⏰ The team's open reminders, as the round with the app closed just read them: this phone's alarms follow. */
        @JavascriptInterface
        public void setSharedReminders(String json) {
            try {
                DeviceReminderStore.syncShared(LinkBackgroundService.this, new JSONArray(json));
            } catch (JSONException | RuntimeException refused) {
                // the alarms stay as they were - set again when the app opens
            }
        }

        /** op = export (ids) | import (sessions) | check (one id); the answer comes later, with the same ticket. */
        @JavascriptInterface
        public void sessions(String op, String arg, int ticket) {
            main.post(() -> LinkBackgroundService.this.sessions(op, arg, ticket));
        }

        /** 📌 «خط الرصيد» (MoneyLineService.apply), answered at once. */
        @JavascriptInterface
        public String moneyLine(String arg) {
            return MoneyLineService.apply(LinkBackgroundService.this, arg).toString();
        }

        /** 👁 The devices the floating «كلاص» searches (FloatingAssistantService.apply), answered at once. */
        @JavascriptInterface
        public String klasScreen(String arg) {
            return FloatingAssistantService.apply(LinkBackgroundService.this, arg).toString();
        }

        /** 📇 The phone's contacts (PhoneContacts.apply), answered at once: a few at a time. */
        @JavascriptInterface
        public String phoneContacts(String arg) {
            return PhoneContacts.apply(LinkBackgroundService.this, arg).toString();
        }

        /** 🔐 A secret in the phone's vault (PhoneVault), answered at once: {ok, value}. */
        @JavascriptInterface
        public String phoneSecret(String op, String name, String value) {
            return PhoneVault.apply(LinkBackgroundService.this, op, name, value).toString();
        }

        /** 📱 «كلاص» over any app (FloatingAssistantService.phone); the answer comes as window.__starnetKlas(ticket, answer). */
        @JavascriptInterface
        public void klasPhone(String arg, int ticket) {
            FloatingAssistantService.phone(arg, answer -> main.post(() -> {
                if (webView == null) return;
                webView.evaluateJavascript("window.__starnetKlas&&window.__starnetKlas(" + ticket + "," + LoginAutofill.literal(answer.toString()) + ")", null);
            }));
        }

        /** 📥 «لقطات التحويل» with the app closed (WhatsAppShots.run); the answer comes as window.__starnetShots(ticket, answer). */
        @JavascriptInterface
        public void shots(String op, String arg, int ticket) {
            WhatsAppShots.run(LinkBackgroundService.this, op, arg, answer -> main.post(() -> {
                if (webView == null) return;
                webView.evaluateJavascript("window.__starnetShots&&window.__starnetShots(" + ticket + "," + LoginAutofill.literal(answer.toString()) + ")", null);
            }));
        }

        /** 🔑 The sign-in run and the devices it just signed in (SignInRunStore). */
        @JavascriptInterface
        public String signInRun() {
            return SignInRunStore.json(LinkBackgroundService.this);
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
        shown = false;
        live = null;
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
