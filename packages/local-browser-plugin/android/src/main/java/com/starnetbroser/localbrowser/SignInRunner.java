package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 🔑 Signs ONE device in, in its own browser: its saved email and password (LoginAutofill), «التالي» / «تسجيل الدخول»
 * (StarlinkLoginWatch.AUTO_SCRIPT), and Starlink's code read from «بريد الرموز» for this device's address only (StarlinkTwoStep). Only on
 * starlink.com. Every step is decided by SignInStep. The password lives in memory only; neither it nor the code is logged.
 */
final class SignInRunner {

    interface Listener {
        /** `outcome`: SignInStep's; `seen` = the page's heading. */
        void onEnd(String outcome, String seen);
    }

    /** The visible browser's list of codes already typed on a device (an old one is never typed twice). */
    static final String TRIED_CODES_PREFS = AccountBrowserActivity.TRIED_CODES_PREFS;
    private static final long CODE_POLL_MS = 5000;
    private static final int CODE_POLLS = 36; // 3 minutes
    /** The phone's clock and Gmail's may differ a little. */
    private static final long CLOCK_SLACK_MS = 2 * 60_000;

    private final Context context;
    private final WebView webView;
    private final String accountId;
    private final String email;
    private final String fillScript;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final Runnable poll = this::poll;
    private final long startedAt = System.currentTimeMillis();
    private final SignInStep step = new SignInStep(startedAt);
    private boolean loaded;
    private boolean ended;

    SignInRunner(Context context, WebView webView, String accountId, String email, String password, Listener listener) {
        this.context = context.getApplicationContext();
        this.webView = webView;
        this.accountId = accountId;
        this.email = email.trim();
        this.fillScript = LoginAutofill.script(this.email, password);
        this.listener = listener;
    }

    void start() {
        main.postDelayed(poll, SignInStep.POLL_MS);
    }

    void stop() {
        ended = true;
        main.removeCallbacksAndMessages(null);
        network.shutdownNow();
    }

    void pageStarted() {
        loaded = false;
    }

    /** The page is in: the same scripts as the device's own browser. */
    void pageFinished(String url) {
        loaded = true;
        if (ended || !AllowedUrl.isAllowed(url)) return;
        if (fillScript != null) webView.evaluateJavascript(fillScript, null);
        webView.evaluateJavascript(StarlinkLoginWatch.AUTO_SCRIPT, null);
    }

    void failed() {
        end(SignInStep.OFFLINE);
    }

    void rateLimited() {
        end(SignInStep.RATE_LIMITED);
    }

    private void end(String outcome) {
        if (ended) return;
        String seen = step.heading();
        stop();
        listener.onEnd(outcome, seen);
    }

    private void poll() {
        if (ended) return;
        SignInStep.Seen seen = new SignInStep.Seen();
        seen.loaded = loaded;
        seen.allowed = AllowedUrl.isAllowed(webView.getUrl());
        if (!seen.loaded || !seen.allowed) {
            decide(seen);
            return;
        }
        webView.evaluateJavascript(SessionProbe.SCRIPT, probe -> {
            if (ended) return;
            seen.probe = SessionProbe.parse(probe);
            webView.evaluateJavascript(StarlinkLoginWatch.SCRIPT, form -> {
                if (ended) return;
                seen.form = StarlinkLoginWatch.parse(form);
                webView.evaluateJavascript(StarlinkTwoStep.DETECT_SCRIPT, two -> {
                    if (ended) return;
                    String state = two == null ? "" : two.replace("\"", "");
                    // the email step's own field next to a word like «passcode» is not the code page
                    boolean fields = seen.form != null && (seen.form.hasEmailField || seen.form.hasPasswordField);
                    seen.twoStep = !fields && ("1".equals(state) || "2".equals(state));
                    webView.evaluateJavascript(SignInStep.PAGE_SCRIPT, page -> {
                        if (ended) return;
                        SignInStep.readPage(page, seen);
                        seen.ticket = SessionCookies.hasTicket(accountId);
                        decide(seen);
                    });
                });
            });
        });
    }

    private void decide(SignInStep.Seen seen) {
        String next = step.poll(seen, System.currentTimeMillis());
        if (SignInStep.FETCH.equals(next)) network.execute(this::fetchCode);
        else if (SignInStep.HOME.equals(next)) webView.loadUrl(LocalBrowserPlugin.DEFAULT_URL, EnglishPages.headers());
        else if (next != null) {
            end(next);
            return;
        }
        main.postDelayed(poll, SignInStep.POLL_MS);
    }

    private SharedPreferences tried() {
        return context.getSharedPreferences(TRIED_CODES_PREFS, Context.MODE_PRIVATE);
    }

    /** «بريد الرموز»: the newest code Starlink sent to THIS device's address since the sign-in began. Blocking, off the main thread. */
    private void fetchCode() {
        String linked = GmailCodeFetcher.linkedEmail(context);
        int refused = 0;
        String token = null;
        boolean checked = false;
        for (int i = 0; i < CODE_POLLS && !ended; i++) {
            try {
                if (token == null) token = linked == null ? null : DriveAuthorizer.tokenInBackground(context, GmailCodes.SCOPE, linked);
                if (token == null) refused++;
                else {
                    if (!checked) {
                        if (!linked.equals(GmailCodes.profileEmail(GmailCodeFetcher.get(GmailCodes.PROFILE_URL, token)))) {
                            refused = 3; // another Google account answered
                        }
                        checked = true;
                    }
                    if (refused < 3) {
                        String code = GmailCodeFetcher.newestStarlinkCode(token, startedAt - CLOCK_SLACK_MS, tried().getString(accountId, ""), email);
                        refused = 0;
                        if (code != null) {
                            main.post(() -> type(code));
                            return;
                        }
                    }
                }
            } catch (GmailCodeFetcher.HttpError error) {
                if (error.status == 401 || error.status == 403) {
                    refused++;
                    token = null;
                }
            } catch (IOException offline) {
                // the next round tries again
            } catch (RuntimeException unexpected) {
                refused++;
            }
            if (refused >= 3) {
                main.post(() -> end(step.codeMissing(true)));
                return;
            }
            try {
                Thread.sleep(CODE_POLL_MS);
            } catch (InterruptedException stopped) {
                return;
            }
        }
        main.post(() -> end(step.codeMissing(false)));
    }

    private void type(String code) {
        if (ended) return;
        tried().edit().putString(accountId, StarlinkTwoStep.remember(tried().getString(accountId, ""), code)).apply();
        if (AllowedUrl.isAllowed(webView.getUrl())) webView.evaluateJavascript(StarlinkTwoStep.fillScript(code), null);
        step.codeTyped(System.currentTimeMillis());
    }
}
