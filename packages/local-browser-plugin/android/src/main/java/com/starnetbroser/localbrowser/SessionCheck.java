package com.starnetbroser.localbrowser;

import android.annotation.SuppressLint;
import android.content.Context;
import android.os.Handler;
import android.os.SystemClock;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewCompat;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 🔎 «فحص الجلسة»: the device's Starlink home in a hidden page on its own browser - signed in, or the sign-in page (SessionProbe: nothing else
 * is read). Used by the plugin's checkSession and by the closed-app service (LinkBackgroundService). Main thread only.
 */
final class SessionCheck {

    /** Extra wait between reports once the page has loaded, and the hard limit for
     * one account - same reasoning as AutoSyncWorker's SETTLE_DELAY_MS/PER_ACCOUNT_TIMEOUT_MS. */
    private static final long SETTLE_MS = 3000;
    private static final long TIMEOUT_MS = 25000;

    private SessionCheck() {}

    /** java.util.function.Consumer needs API 24; minSdk is lower. */
    interface StatusSink {
        void done(String status);
    }

    @SuppressLint("SetJavaScriptEnabled")
    static void run(Context context, Handler handler, String accountId, String profileName, String homeUrl, StatusSink sink) {
        CookieManager cookieManager = SessionCookies.existing(accountId);
        if (cookieManager == null || !SessionCookies.any(cookieManager)) {
            sink.done(SessionProbe.STATUS_NONE);
            return;
        }

        WebView webView = new WebView(context);
        WebViewCompat.setProfile(webView, profileName);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);

        AtomicBoolean finished = new AtomicBoolean(false);
        AtomicBoolean probing = new AtomicBoolean(false);
        int[] consecutiveAccount = { 0 };
        String[] lastProbe = { null };

        // Resolves exactly once and always tears the hidden WebView down.
        StatusSink finish = status -> {
            if (!finished.compareAndSet(false, true)) {
                return;
            }
            handler.removeCallbacksAndMessages(webView);
            webView.stopLoading();
            webView.setWebViewClient(new WebViewClient());
            webView.destroy();
            sink.done(status);
        };

        Runnable[] probe = new Runnable[1];
        probe[0] = () -> {
            if (finished.get()) {
                return;
            }
            if (!AllowedUrl.isAllowed(webView.getUrl())) {
                // Left the allow-listed portal - never run script there; keep waiting (it may
                // come back) and let the timeout answer.
                lastProbe[0] = SessionProbe.PROBE_OTHER;
                consecutiveAccount[0] = 0;
                handler.postAtTime(probe[0], webView, SystemClock.uptimeMillis() + SETTLE_MS);
                return;
            }
            webView.evaluateJavascript(SessionProbe.SCRIPT, value -> {
                if (finished.get()) {
                    return;
                }
                String report = SessionProbe.parse(value);
                lastProbe[0] = report;
                String status = SessionProbe.decide(report, consecutiveAccount);
                if (status != null) {
                    finish.done(status);
                } else {
                    handler.postAtTime(probe[0], webView, SystemClock.uptimeMillis() + SETTLE_MS);
                }
            });
        };

        webView.setWebViewClient(
            new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    if (probing.compareAndSet(false, true)) {
                        handler.postAtTime(probe[0], webView, SystemClock.uptimeMillis() + SETTLE_MS);
                    }
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request.isForMainFrame()) {
                        finish.done(SessionProbe.STATUS_UNKNOWN);
                    }
                }
            }
        );

        handler.postAtTime(() -> finish.done(SessionProbe.onTimeout(lastProbe[0])), webView, SystemClock.uptimeMillis() + TIMEOUT_MS);
        webView.loadUrl(homeUrl);
    }
}
