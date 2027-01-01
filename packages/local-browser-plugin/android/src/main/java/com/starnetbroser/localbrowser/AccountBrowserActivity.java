package com.starnetbroser.localbrowser;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.net.Uri;
import android.provider.MediaStore;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ProgressBar;
import android.widget.Toast;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.widget.Toolbar;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;

/**
 * A standalone, full-screen browser for exactly one Starlink account. Every
 * instance is bound to a WebView profile derived from account.id
 * (ProfileNaming) before the WebView does anything else, so its cookies,
 * localStorage and login state never mix with any other account's - this is
 * the isolation boundary the whole plugin exists for, not just a UI detail.
 *
 * The profile is only ever selected here; it is never deleted here. Content
 * (cookies/storage) lives in Chromium's own per-profile on-disk directory
 * and is untouched by this Activity's lifecycle, which is what makes a
 * login survive closing this screen, closing STAR NET entirely, and a
 * phone reboot - there is nothing in this class that could lose it.
 */
public class AccountBrowserActivity extends AppCompatActivity {

    public static final String EXTRA_PROFILE_NAME = "com.starnetbroser.localbrowser.PROFILE_NAME";
    public static final String EXTRA_ACCOUNT_ID = "com.starnetbroser.localbrowser.ACCOUNT_ID";
    public static final String EXTRA_ACCOUNT_NAME = "com.starnetbroser.localbrowser.ACCOUNT_NAME";
    /** 📸 The device's customer - his name and number, for the ready messages with a screenshot. */
    public static final String EXTRA_CUSTOMER_NAME = "com.starnetbroser.localbrowser.CUSTOMER_NAME";
    public static final String EXTRA_CUSTOMER_PHONE = "com.starnetbroser.localbrowser.CUSTOMER_PHONE";
    /** 📨 His ready messages as edited in Settings (JSON from apps/web lib/customerMessages.ts messagesForBrowser). */
    public static final String EXTRA_CUSTOMER_MESSAGES = "com.starnetbroser.localbrowser.CUSTOMER_MESSAGES";
    public static final String EXTRA_URL = "com.starnetbroser.localbrowser.URL";
    public static final String EXTRA_LOGIN_EMAIL = "com.starnetbroser.localbrowser.LOGIN_EMAIL";
    public static final String EXTRA_LOGIN_PASSWORD = "com.starnetbroser.localbrowser.LOGIN_PASSWORD";
    /** The device email's own password, for its mailbox (📧 البريد) - never the Starlink one. */
    public static final String EXTRA_MAIL_PASSWORD = "com.starnetbroser.localbrowser.MAIL_PASSWORD";
    /** Offered in «📧 البريد» when the email's password is missing or wrong. */
    public static final String EXTRA_MAIL_SUGGESTIONS = "com.starnetbroser.localbrowser.MAIL_SUGGESTIONS";
    /** Typed into Microsoft's «Add an email address» in «📧 البريد». */
    public static final String EXTRA_MAIL_RECOVERY = "com.starnetbroser.localbrowser.MAIL_RECOVERY";
    /** 🆕 «إنشاء حساب جديد»: what «تفعيل Starlink» is filled with (SignupFill), else absent. */
    public static final String EXTRA_ACTIVATION_KIT = "com.starnetbroser.localbrowser.ACTIVATION_KIT";
    public static final String EXTRA_ACTIVATION_FIRST_NAME = "com.starnetbroser.localbrowser.ACTIVATION_FIRST_NAME";
    public static final String EXTRA_ACTIVATION_LAST_NAME = "com.starnetbroser.localbrowser.ACTIVATION_LAST_NAME";
    public static final String EXTRA_ACTIVATION_EMAIL = "com.starnetbroser.localbrowser.ACTIVATION_EMAIL";
    public static final String EXTRA_ACTIVATION_PHONE = "com.starnetbroser.localbrowser.ACTIVATION_PHONE";
    /** 🎓 «teach» / «do» / «guide»: how the new account of this window is finished, from «كلاص» ← «حساب جديد». */
    public static final String EXTRA_LESSON_HOW = "com.starnetbroser.localbrowser.LESSON_HOW";
    /** 🤖 «إضافة الحساب»: press «التالي» and «تسجيل الدخول» by itself once the fields are typed
     * (StarlinkLoginWatch.autoStep); «التحقق بخطوتين» is already typed and pressed by itself. */
    public static final String EXTRA_AUTO_LOGIN = "com.starnetbroser.localbrowser.AUTO_LOGIN";
    /** 🛑 «إلغاء الاشتراك»: cancel every subscription of this device on Starlink with this reason
     * (the operator pressed the card's button and confirmed). */
    public static final String EXTRA_CANCEL_REASON = "com.starnetbroser.localbrowser.CANCEL_REASON";
    /** 🚨 The device's persistent alerts, JSON [{"id","text","by"}] (apps/web lib/deviceAlerts.ts alertsForBrowser): the 🚩 tab's red number and list. */
    public static final String EXTRA_DEVICE_ALERTS = "com.starnetbroser.localbrowser.DEVICE_ALERTS";
    /** A rep's phone: the alerts are read-only and the 🛑 STOP tab is hidden (his Dec 14 2026: admins only). */
    public static final String EXTRA_REP_MODE = "com.starnetbroser.localbrowser.REP_MODE";
    /** 🔄 «تحديث من Starlink» / «مزامنة الآن»: sign in if needed, run «مزامنة» by itself, then close
     * and go back to the app (the same read as the manual button - it's the same code). */
    public static final String EXTRA_AUTO_SYNC = "com.starnetbroser.localbrowser.AUTO_SYNC";
    /** Shown while it runs, e.g. "3 / 10" in a run over several devices. */
    public static final String EXTRA_AUTO_SYNC_LABEL = "com.starnetbroser.localbrowser.AUTO_SYNC_LABEL";
    /** 🛂 «كشف توثيق»: the auto-sync reads Home only, and its reads are marked check-only (the app
     * takes nothing from them but the travel-registration notice). */
    public static final String EXTRA_AUTO_SYNC_HOME_ONLY = "com.starnetbroser.localbrowser.AUTO_SYNC_HOME_ONLY";
    /** 💱 The app's rates as JSON {"MRU":460,"SIFA":600,"ARS":1400,…} (rateFromUsd) - the balance strip's أوقية / سيفا. */
    public static final String EXTRA_BALANCE_RATES = "com.starnetbroser.localbrowser.BALANCE_RATES";
    /** ⏳ {"amount":8000,"currency":"SIFA"}: the device's last charge, filled into «شحن بانتظار الفاتورة». */
    public static final String EXTRA_CHARGE_DEFAULT = "com.starnetbroser.localbrowser.CHARGE_DEFAULT";

    private static final String NOTIFICATION_PERMISSION_PREFS = "starnet_notification_permission";
    private static final String KEY_ASKED_NOTIFICATION_PERMISSION = "asked_post_notifications";
    private static final int REQUEST_CODE_POST_NOTIFICATIONS = 1001;

    /** Icon-rail positions (see navigation.ts's own doc for the confirmed, real, screenshot-
     * verified top-to-bottom order: home, edit, briefcase, receipt, gift, envelope, gear). */
    private static final int ICON_RAIL_INDEX_SUBSCRIPTIONS = 1;

    /** Extra wait after a navigation-causing tap before the next step reads/clicks anything -
     * the same client-rendered-SPA-settle assumption AutoSyncWorker's own SETTLE_DELAY_MS already
     * makes, just shorter since this flow is on-screen and the user is actively waiting on it. */
    private static final long SYNC_STEP_DELAY_MS = 1500;
    private static final long DEVICES_SETTLE_DELAY_MS = 3500;
    /** Reading a page until it settles (SettleTracker): one read every READ_POLL_MS; after a tap the
     * next step starts after AFTER_TAP_ADVANCE_MS (the read step does the real waiting). */
    private static final long READ_POLL_MS = 500;
    private static final long AFTER_TAP_ADVANCE_MS = 300;
    private static final long CURRENT_PAGE_MAX_MS = 3000;
    private static final long AFTER_TAP_MIN_MS = 600;
    private static final long AFTER_TAP_MAX_MS = 6000;
    private static final long DEVICES_MAX_MS = 7000;
    /** Billing shows the balance first and its «Billing Cycle» (the renewal day) a moment later -
     * real, confirmed: a read taken in between saved the balance without the date. Wait for it. */
    private static final long BILLING_MAX_MS = 9000;
    /** What a settled read must contain before the step may stop early. */
    private static final int WANT_ANY = 0;
    private static final int WANT_DOTS = 1;
    private static final int WANT_RENEWAL = 2;
    /** 🛂 «كشف توثيق»: Home has really loaded (its account line or the travel banner was read). */
    private static final int WANT_HOME = 3;
    /** Home's banners appear a moment after the page: never read it as final before this. */
    private static final long HOME_MIN_MS = 3500;
    private static final long HOME_MAX_MS = 8000;
    /** 🛂 A slow phone shows Home's spinner for a long while (real, confirmed on a rep's phone):
     * the check waits for the page itself, up to this long. */
    private static final long HOME_CHECK_MIN_MS = 4000;
    private static final long HOME_CHECK_MAX_MS = 30_000;
    /** Switching Starlink to English (language.ts): at most this many taps/checks per sync, and the
     * wait after tapping "English" for the page to come back in the new language. */
    private static final int MAX_ENGLISH_STEPS = 7;
    private static final long ENGLISH_RELOAD_DELAY_MS = 4500;
    /** Home's banners load a moment after the page - wait this long before reading it. */
    private static final long HOME_SETTLE_DELAY_MS = 6000;

    private WebView webView;
    /** 💰 Reads «Balance Due» behind the page once signed in, shown under the name (his Nov 3 2026 ask). */
    private final BalancePeek balancePeek = new BalancePeek(this);
    private final Handler balanceHandler = new Handler(Looper.getMainLooper());
    private boolean balanceShown;
    private String profileName;
    private long balanceReadAt;
    /** A read this recent is kept when he comes back to the same device's window. */
    private static final long BALANCE_FRESH_MS = 2 * 60 * 1000;
    private int balanceSignedInPolls;
    private long balanceWaitStartedAt;
    private static final long BALANCE_POLL_MS = 1500;
    /** Waits this long for a sign-in (he may type it himself) before giving up on the line. */
    private static final long BALANCE_WAIT_MAX_MS = 5 * 60 * 1000;
    /** ⬇️ Saves the files the page hands out (PageDownloads). */
    private PageDownloads pageDownloads;
    private ProgressBar progressBar;
    private View errorOverlay;
    private String homeUrl;
    private String accountId;
    /** The login form autofill script for this device (see LoginAutofill), or null. */
    private String autofillScript;
    /** «تفعيل Starlink» for a new account being created (SignupFill), or null. */
    private String activationScript;
    /** 🪪 Starlink's identity form (IdentityFill) - from what he saved for every device or for this one, or null. */
    private String identityScript;

    /** Non-null only while a multi-page "تحديث من Starlink" sync is in progress - each step polls
     * and runs the next one, so a null queue is also this class's "not currently syncing" flag. */
    private Deque<Runnable> syncSteps;
    /** True once anything was actually found and durably saved across ANY of this run's pages -
     * tracked separately from a single page's own result, since a page with nothing on it (e.g.
     * an unexpectedly-shaped "الاشتراكات" list) must never flip an already-true result back. */
    private boolean syncFoundAnything;
    /** 🛂 «كشف توثيق»: Home said whether the travel registration is needed. */
    private boolean syncSawHomeRead;
    /** True the moment PendingSyncStore.save fails even once - takes priority over
     * syncFoundAnything when this run finishes, since a save failure is real data loss the
     * operator must be told about, never silently outweighed by an earlier page's success. */
    private boolean syncSaveFailed;
    /** A page in this run read the service as stopped (see keepStoppedWithinRun). */
    private boolean syncSawStopped;
    /** A page in this run showed the region-restricted banner (see keepRestrictedWithinRun). */
    private boolean syncSawRestricted;
    /** The run already ended on the account's Home page (its last read), so finishSync needn't reload it. */
    private boolean syncEndedHome;
    /** This run's steps toward an English page so far, and whether its ☰ was already tapped. */
    private int englishSteps;
    private boolean englishMenuOpened;
    /** Schedules the settle delay between sync steps - its own field (not WebView#postDelayed) so
     * onDestroy can cancel every pending step in one well-defined call
     * (Handler#removeCallbacksAndMessages), rather than relying on View#removeCallbacks, which
     * has no documented "remove everything" form. */
    private final Handler syncHandler = new Handler(Looper.getMainLooper());

    // ---- «التحقق بخطوتين»: the code is read from the device's own mailbox and typed in ----
    /** Codes already typed per device (StarlinkTwoStep.remember) - an old code is never retried. */
    static final String TRIED_CODES_PREFS = "starnet_mail_codes";
    private static final long TWO_STEP_POLL_MS = 2500;
    /** After typing a code, wait this long before deciding it was refused and fetching again. */
    private static final long REFILL_AFTER_MS = 12000;
    private static final int MAX_AUTO_FILLS = 3;
    private final Handler twoStepHandler = new Handler(Looper.getMainLooper());
    private final Runnable twoStepPoll = this::checkTwoStep;
    private CodeSource codeFetcher;
    /** Off for this screen after the mailbox needed a sign-in, no code came, or 3 tries. */
    private boolean autoCodeOff;
    /** Off only until the operator comes back from «📧 البريد» (signed in there / checked it):
     * then it reads the code by itself again. Real, confirmed miss: after signing in to the
     * mailbox the code never came automatically on returning to Starlink. */
    private boolean autoCodeWaitsForMail;

    // ---- كلمة المرور: Starlink said it is wrong, the operator typed the right one -> kept ----
    private static final long LOGIN_WATCH_MS = 1500;
    private final Runnable loginWatchPoll = this::checkLogin;
    /** The password this device signs in with now (the saved one, then any new one that worked). */
    private String savedLoginPassword;
    /** The last password seen typed in Starlink's form, waiting to see whether it gets in. */
    private String typedPassword;
    private boolean warnedWrongPassword;
    private long lastFillAt;
    private int autoFills;
    /** 🤖 The automatic sign-in (EXTRA_AUTO_LOGIN): on until signed in, a wrong password, or a page
     * that doesn't move on after a few presses. */
    private boolean autoLogin;
    /** Polls on a sign-in page with nothing to press (no field seen) - said once after a while. */
    private int autoIdlePolls;
    private boolean autoWarned;
    /** The sign-in page (a field, or the page script at work) was seen - only then can an account
     * page mean "signed in" (StarlinkLoginWatch.signInDone). */
    private boolean autoSawSignIn;

    // ---- 🛑 «إلغاء الاشتراك»: signed in → English → «الاشتراكات» → each row → cancel (cancelSubscription.ts) ----
    private static final long CANCEL_POLL_MS = 2000;
    private static final int CANCEL_SIGN_IN_POLLS = 150; // 5 minutes for the sign-in (and its code)
    /** 🔄 Auto-sync: closes this long after its sync ended (its toast and sound play first). */
    private static final long AUTO_SYNC_CLOSE_DELAY_MS = 600;
    /** How often the auto-sync checks whether the page is signed in (short: no idle waiting). */
    private static final long AUTO_SYNC_POLL_MS = 700;
    /** A device that hasn't finished by then is skipped ("stuck") so a run over many goes on. */
    private static final long AUTO_SYNC_MAX_MS = 120_000;
    /** The sign-in page seen this many polls in a row (~3.5 s): the device isn't signed in - skipped. */
    private static final int AUTO_SYNC_SIGNED_OUT_POLLS = 5;
    /** 🚨 The device's persistent alerts {id, text, by} and whether this is a rep's phone (read-only, no STOP). */
    private final java.util.List<String[]> deviceAlerts = new java.util.ArrayList<>();
    private boolean repMode;
    /** 🛑 The fixed reason the card's button uses too (apps/web lib/subscriptionCancel.ts CANCEL_SUBSCRIPTION_REASON). */
    private static final String STOP_REASON = "Service is too expensive";
    private static final int MAX_DEVICE_ALERTS = 10;
    /** The operator's own words for «Please describe your reason» (null = the reason itself). */
    private String cancelDescribe;

    private enum CancelPhase { SIGN_IN, ENGLISH, LIST, ROW, CANCELLING }
    private final Runnable cancelPoll = this::cancelTick;
    /** Non-null only while a cancellation runs. */
    private String cancelReason;
    private CancelPhase cancelPhase;
    private CancelProgress cancelProgress;
    private int cancelPolls;
    private int cancelSignInPolls;
    private int cancelRow;
    private int cancelRows;
    private int cancelEnglishSteps;
    private boolean cancelMenuOpened;
    private String cancelEndDate;
    /** The device's name, for the ⏳ notification while a task runs (BusyService). */
    private String deviceLabel;
    private String customerName = "";
    private String travelBody = ShotMessages.TRAVEL_DONE;
    private String[][] statusMessages = ShotMessages.STATUS;
    private String[][] activationMessages = ShotMessages.ACTIVATION;
    private String customerPhone = "";
    /** 📸 Android 14+: told when he takes a screenshot here. */
    private Object shotCallback;
    /** 🗂️ «لقطات متعددة»: each press of the tab adds one shot here; a long press sends the whole batch at once. */
    private final java.util.ArrayList<java.io.File> multiShots = new java.util.ArrayList<>();

    // ---- 📷 Starlink's identity check: «التقاط صورة» and uploading a proof (CameraAccess) ----
    /** A page's camera request waiting for Android's camera permission, or null. */
    private PermissionRequest pendingCameraRequest;
    /** The page's open file input (must always be answered, else it never opens again), or null. */
    private ValueCallback<Uri[]> pendingFileCallback;
    private WebChromeClient.FileChooserParams pendingFileParams;
    /** The file input waits for the camera permission before showing the camera/gallery choice. */
    private boolean fileChooserAwaitsCamera;
    /** Where «الكاميرا» saves the photo for the current file input, or null. */
    private File pendingCaptureFile;
    private Uri pendingCaptureUri;
    private final ActivityResultLauncher<String> cameraPermissionLauncher =
        registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> onCameraPermissionResult(Boolean.TRUE.equals(granted)));
    private final ActivityResultLauncher<Intent> fileChooserLauncher =
        registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> onFileChosen(result.getResultCode(), result.getData()));

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        profileName = getIntent().getStringExtra(EXTRA_PROFILE_NAME);
        accountId = getIntent().getStringExtra(EXTRA_ACCOUNT_ID);
        LaunchGate.opened(accountId == null ? null : "account:" + accountId, this);
        String accountName = getIntent().getStringExtra(EXTRA_ACCOUNT_NAME);
        deviceLabel = accountName != null ? accountName : "";
        String cn = getIntent().getStringExtra(EXTRA_CUSTOMER_NAME);
        String cp = getIntent().getStringExtra(EXTRA_CUSTOMER_PHONE);
        customerName = cn != null ? cn : "";
        customerPhone = cp != null ? cp : "";
        readCustomerMessages(getIntent().getStringExtra(EXTRA_CUSTOMER_MESSAGES));
        repMode = getIntent().getBooleanExtra(EXTRA_REP_MODE, false);
        readDeviceAlerts(getIntent().getStringExtra(EXTRA_DEVICE_ALERTS));
        homeUrl = getIntent().getStringExtra(EXTRA_URL);
        autofillScript = LoginAutofill.script(getIntent().getStringExtra(EXTRA_LOGIN_EMAIL), getIntent().getStringExtra(EXTRA_LOGIN_PASSWORD));
        savedLoginPassword = getIntent().getStringExtra(EXTRA_LOGIN_PASSWORD);
        autoLogin = getIntent().getBooleanExtra(EXTRA_AUTO_LOGIN, false);
        activationScript = SignupFill.starlinkScript(getIntent().getStringExtra(EXTRA_ACTIVATION_KIT),
            getIntent().getStringExtra(EXTRA_ACTIVATION_FIRST_NAME), getIntent().getStringExtra(EXTRA_ACTIVATION_LAST_NAME),
            getIntent().getStringExtra(EXTRA_ACTIVATION_EMAIL), getIntent().getStringExtra(EXTRA_ACTIVATION_PHONE),
            savedLoginPassword);
        org.json.JSONObject who = IdentityStore.person(getApplicationContext(), accountId);
        if (who != null) {
            identityScript = IdentityFill.script(who.optString("name"), who.optString("nationality"), who.optString("birth"), who.optString("passport"),
                IdentityStore.photoDataUrl(getApplicationContext(), "selfie"));
        }

        // Defensive re-check: the plugin already verified this before
        // starting the Activity, but this screen must never silently fall
        // back to a shared session if it is somehow reached without that
        // check (e.g. a stale PendingIntent) having happened.
        if (profileName == null || !WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            Toast.makeText(this, R.string.starnet_unsupported_device, Toast.LENGTH_LONG).show();
            finish();
            return;
        }

        // Defensive re-check of the same allow-list LocalBrowserPlugin already enforced before
        // starting this Activity: never load anything other than the real Starlink portal over
        // HTTPS, whatever reached this Activity (a caller bug, a crafted Intent, ...).
        if (!AllowedUrl.isAllowed(homeUrl)) {
            Toast.makeText(this, R.string.starnet_invalid_request, Toast.LENGTH_LONG).show();
            finish();
            return;
        }

        // Ensure the profile exists (idempotent - resumes it if this account was opened before)
        // before the WebView touches anything, per androidx.webkit's required call order.
        ProfileStore.getInstance().getOrCreateProfile(profileName);

        setContentView(R.layout.activity_account_browser);

        Toolbar toolbar = findViewById(R.id.starnet_toolbar);
        toolbar.setTitle(accountName != null ? accountName : "STAR NET");
        setSupportActionBar(toolbar);

        progressBar = findViewById(R.id.starnet_progress);
        errorOverlay = findViewById(R.id.starnet_error_overlay);
        webView = findViewById(R.id.starnet_webview);

        // Must be the first interaction with this WebView instance - before
        // reading/writing settings or loading anything - per
        // WebViewCompat#setProfile's documented contract.
        WebViewCompat.setProfile(webView, profileName);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSupportMultipleWindows(false);
        // 💳 His Dec 2 2026 «الدفع يفشل في متصفح ستار نت وينجح في كروم بالبطاقة نفسها»: the card form and the bank's 3-D Secure window
        // are other sites' iframes / pop-ups. A WebView refuses third-party cookies and script pop-ups by default and says it is a
        // WebView in its user agent («; wv», «Version/4.0») - the payment provider then declines or never shows the code window.
        // Third-party cookies on, pop-ups opened in this same page, and Chrome's own user agent (no WebView marks).
        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setUserAgentString(BrowserAgent.chromeLike(settings.getUserAgentString()));
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        // 📷 Starlink's identity check shows the live camera in a <video> the page starts by itself;
        // WebView's default blocks that until a tap, so the camera stayed a gray ▶ (his Oct 2026 report).
        settings.setMediaPlaybackRequiresUserGesture(false);
        // 🔑 No WebAuthn here (his Oct 30 2026 screenshot): the Oct 21 experiment left Starlink stuck on
        // «Signing in with passkey…» - Google's password manager answers only browsers on its own list. The
        // page now goes straight to the password; LoginAutofill also taps «Continue with Password».

        // ⬇️ Starlink's «Invoice PDF» and any other file the page hands out (PageDownloads).
        pageDownloads = new PageDownloads(this, webView, profileName);
        pageDownloads.attach();

        webView.setWebViewClient(new IsolatedWebViewClient());
        webView.setWebChromeClient(
            new WebChromeClient() {
                @Override
                public void onProgressChanged(WebView view, int newProgress) {
                    if (newProgress >= 100) {
                        progressBar.setVisibility(View.GONE);
                    } else {
                        progressBar.setVisibility(View.VISIBLE);
                        progressBar.setProgress(newProgress);
                    }
                }

                /** No gray ▶ placeholder over the camera preview while it starts. */
                @Override
                public Bitmap getDefaultVideoPoster() {
                    return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                }

                @Override
                public void onPermissionRequest(PermissionRequest request) {
                    onCameraRequest(request);
                }

                @Override
                public void onPermissionRequestCanceled(PermissionRequest request) {
                    if (request == pendingCameraRequest) pendingCameraRequest = null;
                }

                @Override
                public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                    showFileChooser(callback, params);
                    return true;
                }
            }
        );
        deleteOldCaptures();

        // ✋ every button on a long press only (his Nov 2 2026 ask)
        BrowserBar.setUp(this, this::goBackInWebView, this::reload, "⇣", getString(R.string.starnet_action_sync), this::syncFromStarlink, true);
        ((Button) findViewById(R.id.starnet_error_retry)).setOnClickListener(v -> reload());
        findViewById(R.id.starnet_pin_handle).setOnClickListener(v -> askPinUnrecorded());
        findViewById(R.id.starnet_remind_handle).setOnClickListener(v -> askReminder());
        findViewById(R.id.starnet_flag_handle).setOnClickListener(v -> onFlagTab());
        refreshFlagBadge();
        // 🛑 STOP: cancel this device's subscription (admins only)
        findViewById(R.id.starnet_stop_handle).setVisibility(repMode ? android.view.View.GONE : android.view.View.VISIBLE);
        findViewById(R.id.starnet_stop_handle).setOnClickListener(v -> askStop());
        findViewById(R.id.starnet_shot_handle).setOnClickListener(v -> takeShot());
        findViewById(R.id.starnet_multishot_handle).setOnClickListener(v -> addMultiShot());
        findViewById(R.id.starnet_multishot_handle).setOnLongClickListener(v -> {
            sendMultiShots();
            return true;
        });

        // 💳 Before the first page: the card-fill script must run at the start of every frame.
        cardFill.setUp(webView);
        // 🎓 the lesson script too (main frame only): records his steps / rings the guided button
        lessons.setUp(webView);
        readLesson(getIntent());
        // 🇬🇧 the page's own navigator.language answers English before its scripts run
        try {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                WebViewCompat.addDocumentStartJavaScript(webView, EnglishPages.LANGUAGE_SCRIPT, EnglishPages.origins());
            }
        } catch (RuntimeException ignored) {
            // the request header alone still asks for English
        }
        openPage(homeUrl);
        requestNotificationPermissionOnceIfNeeded();
        if (autoLogin && getIntent().getStringExtra(EXTRA_CANCEL_REASON) == null) {
            Toast.makeText(this, "🤖 تسجيل الدخول إلى Starlink يجري وحده - ورمز التحقق يُجلب من البريد", Toast.LENGTH_LONG).show();
        }
        startCancel(getIntent().getStringExtra(EXTRA_CANCEL_REASON));
        if (getIntent().getBooleanExtra(EXTRA_AUTO_SYNC, false)) startAutoSync(getIntent().getStringExtra(EXTRA_AUTO_SYNC_LABEL), getIntent().getBooleanExtra(EXTRA_AUTO_SYNC_HOME_ONLY, false));
        startBalanceRead();
    }

    // ---- 💰 the balance under the device's name ----

    /** Opened by hand (not an auto-sync - that reads Billing itself - nor a cancel or a new account's
     * activation): once the page is signed in, BalancePeek reads Billing behind it. */
    private void startBalanceRead() {
        if (autoSyncThenClose || cancelReason != null || activationScript != null || webView == null) return;
        if (SyncPacing.inCooldown(SyncPacing.rateLimitedAt(this), System.currentTimeMillis())) return;
        balanceSignedInPolls = 0;
        balanceWaitStartedAt = System.currentTimeMillis();
        balanceHandler.postDelayed(this::balanceWaitTick, BALANCE_POLL_MS);
    }

    private void balanceWaitTick() {
        if (webView == null || balanceShown || balancePeek.isRunning()) return;
        if (autoSyncThenClose || cancelReason != null) return;
        if (System.currentTimeMillis() - balanceWaitStartedAt > BALANCE_WAIT_MAX_MS) return;
        if (!AllowedUrl.isAllowed(webView.getUrl())) {
            balanceHandler.postDelayed(this::balanceWaitTick, BALANCE_POLL_MS);
            return;
        }
        webView.evaluateJavascript(StarlinkLoginWatch.SCRIPT, value -> {
            if (webView == null || balanceShown) return;
            StarlinkLoginWatch.State state = StarlinkLoginWatch.parse(value);
            boolean signedIn = state != null && StarlinkLoginWatch.isSignedInUrl(webView.getUrl()) && !state.hasEmailField && !state.hasPasswordField;
            balanceSignedInPolls = signedIn ? balanceSignedInPolls + 1 : 0;
            if (balanceSignedInPolls >= 2) {
                showBalanceLine(BalanceLine.READING, 0xFFB8C4D6);
                balancePeek.start(profileName, homeUrl != null && homeUrl.contains("/account") ? homeUrl : LocalBrowserPlugin.DEFAULT_URL,
                    (ViewGroup) webView.getParent(), new BalancePeek.Listener() {
                        @Override
                        public void onRead(JSObject fields) {
                            if (webView == null) return;
                            showBalance(fields);
                            // Into the app too (the card's balance), like a «مزامنة»'s Billing read.
                            String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
                            if (syncId != null) LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
                        }

                        @Override
                        public void onNothing(boolean limited) {
                            if (webView == null || balanceShown) return;
                            showBalanceLine(limited ? BalanceLine.LIMITED : BalanceLine.NOT_READ, 0xFFB8C4D6);
                        }
                    });
                return;
            }
            balanceHandler.postDelayed(this::balanceWaitTick, BALANCE_POLL_MS);
        });
    }

    /** The last balance read (for 🙈 / 👁 on the strip). */
    private String stripBalanceDue = "";
    private String stripCurrency = "";
    private static final String BALANCE_PREFS = "starnet_browser_balance";
    /** 👁 Shown by default now (his Nov 19 2026 «المبلغ بالدولار والعملات لا يظهر فوق في كثير من الأجهزة») - a new key, so
     * the old hidden default doesn't carry over; 🙈 still hides it. */
    private static final String BALANCE_LOCAL_SHOWN = "localShown2";

    /** Any read with a balance (BalancePeek, or a «مزامنة» passing Billing) updates the strip. */
    private void showBalance(JSObject fields) {
        if (fields == null) return;
        String due = fields.optString("balanceDue", "");
        String line = BalanceLine.text(due, fields.optString("currency", ""));
        if (line.isEmpty()) return;
        balanceShown = true;
        balanceReadAt = System.currentTimeMillis();
        stripBalanceDue = due;
        stripCurrency = fields.optString("currency", "");
        renderBalanceStrip();
    }

    /** «💰 عليه ARS 191,843.16  🙈» - tapped: «… · 52,000 أوقية · 68,000 سيفا  👁» (smaller, muted). */
    private void renderBalanceStrip() {
        android.widget.TextView strip = findViewById(R.id.starnet_balance_strip);
        if (strip == null || stripBalanceDue.isEmpty()) return;
        String line = BalanceLine.text(stripBalanceDue, stripCurrency);
        String local = BalanceLine.local(stripBalanceDue, stripCurrency, balanceRates());
        boolean shown = getSharedPreferences(BALANCE_PREFS, MODE_PRIVATE).getBoolean(BALANCE_LOCAL_SHOWN, true);
        android.text.SpannableStringBuilder text = new android.text.SpannableStringBuilder(line);
        text.setSpan(new android.text.style.ForegroundColorSpan(BalanceLine.owes(stripBalanceDue) ? 0xFFFF8A80 : 0xFF69F0AE), 0, line.length(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        if (!local.isEmpty()) {
            int from = text.length();
            text.append(shown ? "  ·  " + local + "  👁" : "   🙈");
            text.setSpan(new android.text.style.RelativeSizeSpan(0.82f), from, text.length(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            strip.setOnClickListener(v -> {
                SharedPreferences prefs = getSharedPreferences(BALANCE_PREFS, MODE_PRIVATE);
                prefs.edit().putBoolean(BALANCE_LOCAL_SHOWN, !prefs.getBoolean(BALANCE_LOCAL_SHOWN, true)).apply();
                renderBalanceStrip();
            });
        } else {
            strip.setOnClickListener(null);
        }
        strip.setText(text);
        strip.setVisibility(View.VISIBLE);
    }

    /** The app's rates (rateFromUsd per currency code) passed when it opened this browser. */
    private java.util.Map<String, Double> balanceRates() {
        java.util.Map<String, Double> rates = new java.util.HashMap<>();
        String json = getIntent().getStringExtra(EXTRA_BALANCE_RATES);
        if (json == null || json.isEmpty()) return rates;
        try {
            org.json.JSONObject o = new org.json.JSONObject(json);
            java.util.Iterator<String> keys = o.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                double r = o.optDouble(k, 0);
                if (r > 0) rates.put(k.toUpperCase(java.util.Locale.ROOT), r);
            }
        } catch (org.json.JSONException ignored) {
            // no rates - the strip shows the bill alone
        }
        return rates;
    }

    /** «💰 يقرأ الرصيد…» / «لم يظهر الرصيد» on the strip (no amount yet). */
    private void showBalanceLine(String text, int color) {
        android.widget.TextView strip = findViewById(R.id.starnet_balance_strip);
        if (strip == null) return;
        strip.setText(text);
        strip.setTextColor(color);
        strip.setOnClickListener(null);
        strip.setVisibility(View.VISIBLE);
    }

    /** The device's browser was already open (one window per device): a new request - e.g.
     * «إلغاء الاشتراك» from the card - reaches it here. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent.getBooleanExtra(EXTRA_AUTO_LOGIN, false)) autoLogin = true;
        // 🆕 «إنشاء حساب جديد» while this window was open: its activation page, filled as on a fresh open
        if (intent.getStringExtra(EXTRA_ACTIVATION_KIT) != null && webView != null) {
            activationScript = SignupFill.starlinkScript(intent.getStringExtra(EXTRA_ACTIVATION_KIT),
                intent.getStringExtra(EXTRA_ACTIVATION_FIRST_NAME), intent.getStringExtra(EXTRA_ACTIVATION_LAST_NAME),
                intent.getStringExtra(EXTRA_ACTIVATION_EMAIL), intent.getStringExtra(EXTRA_ACTIVATION_PHONE),
                intent.getStringExtra(EXTRA_LOGIN_PASSWORD));
            readLesson(intent);
            openPage(intent.getStringExtra(EXTRA_URL));
        }
        startCancel(intent.getStringExtra(EXTRA_CANCEL_REASON));
        if (intent.getBooleanExtra(EXTRA_AUTO_SYNC, false)) startAutoSync(intent.getStringExtra(EXTRA_AUTO_SYNC_LABEL), intent.getBooleanExtra(EXTRA_AUTO_SYNC_HOME_ONLY, false));
        // 💰 entered again (its window was still open): a fresh read, unless one was just made
        if (!balancePeek.isRunning() && System.currentTimeMillis() - balanceReadAt > BALANCE_FRESH_MS) {
            balanceShown = false;
            balanceHandler.removeCallbacksAndMessages(null);
            startBalanceRead();
        }
    }

    // ---- 🔄 auto-sync: «مزامنة» by itself, then back to the app ----

    /** True from the request until this screen closes itself after the sync. */
    private boolean autoSyncThenClose;
    /** 🛂 This auto-sync is a «كشف توثيق»: Home only, reads marked checkOnly. */
    private boolean syncHomeOnly;
    private int autoSyncSignedInPolls;
    private int autoSyncSignedOutPolls;
    private final Runnable autoSyncPoll = this::autoSyncTick;
    private final Runnable autoSyncWatchdog = () -> autoSyncGiveUp("stuck", "⚠️ تعلّقت المزامنة - تخطّي هذا الجهاز");

    private void startAutoSync(String label, boolean homeOnly) {
        if (webView == null || autoSyncThenClose) return;
        autoSyncThenClose = true;
        syncHomeOnly = homeOnly;
        autoSyncSignedInPolls = 0;
        autoSyncSignedOutPolls = 0;
        // ⏸ Starlink asked to slow down a moment ago: don't add to it - skip at once.
        if (SyncPacing.inCooldown(SyncPacing.rateLimitedAt(this), System.currentTimeMillis())) {
            int minutes = SyncPacing.cooldownMinutesLeft(SyncPacing.rateLimitedAt(this), System.currentTimeMillis());
            autoSyncGiveUp("rateLimited", "⏸ ستارلينك طلبت التمهّل - أعد المحاولة بعد " + minutes + " دقيقة");
            return;
        }
        // The phone mustn't sleep in the middle of a run over several devices.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // 🤫 No toast at the bottom in a run (his Nov 3 2026 ask) - the app's green line tells it.
        twoStepHandler.removeCallbacks(autoSyncPoll);
        twoStepHandler.removeCallbacks(autoSyncWatchdog);
        twoStepHandler.postDelayed(autoSyncPoll, AUTO_SYNC_POLL_MS);
        twoStepHandler.postDelayed(autoSyncWatchdog, AUTO_SYNC_MAX_MS);
    }

    /** Waits until the account page is signed in (twice in a row - not the moment before the sign-in
     * form shows), then runs the same «مزامنة» as the button. The sign-in page instead (a device
     * not signed in to Starlink) is skipped at once - the operator's choice: no sign-in attempt. */
    private void autoSyncTick() {
        if (webView == null || !autoSyncThenClose || syncSteps != null) return;
        if (cancelReason != null || !AllowedUrl.isAllowed(webView.getUrl())) {
            twoStepHandler.postDelayed(autoSyncPoll, AUTO_SYNC_POLL_MS);
            return;
        }
        webView.evaluateJavascript(StarlinkLoginWatch.SCRIPT, value -> {
            if (webView == null || !autoSyncThenClose) return;
            StarlinkLoginWatch.State state = StarlinkLoginWatch.parse(value);
            boolean signedInUrl = StarlinkLoginWatch.isSignedInUrl(webView.getUrl());
            boolean signedIn = state != null && signedInUrl && !state.hasEmailField && !state.hasPasswordField;
            boolean signInPage = state != null && (state.hasEmailField || state.hasPasswordField);
            if (signedIn && ++autoSyncSignedInPolls >= 2) {
                syncFromStarlink();
                return;
            }
            if (!signedIn) autoSyncSignedInPolls = 0;
            if (signInPage && ++autoSyncSignedOutPolls >= AUTO_SYNC_SIGNED_OUT_POLLS) {
                autoSyncGiveUp("signedOut", "⚠️ الجهاز غير مسجّل في Starlink - تخطّي");
                return;
            }
            if (!signInPage) autoSyncSignedOutPolls = 0;
            twoStepHandler.postDelayed(autoSyncPoll, AUTO_SYNC_POLL_MS);
        });
    }

    /** Ends this device's auto-sync without a finished read (signed out / stuck): recorded, then closed. */
    private void autoSyncGiveUp(String outcome, String message) {
        if (!autoSyncThenClose) return;
        AutoSyncResults.record(this, accountId, outcome);
        syncHandler.removeCallbacksAndMessages(null);
        if (syncSteps != null) {
            syncSteps = null;
            taskChanged("sync", null);
        }
        // 🤫 `message` is not toasted any more: the app's green line shows each device's outcome.
        AlertSound.play(this);
        closeAfterAutoSync();
    }

    private void closeAfterAutoSync() {
        if (!autoSyncThenClose) return;
        autoSyncThenClose = false;
        syncHomeOnly = false;
        twoStepHandler.removeCallbacks(autoSyncPoll);
        twoStepHandler.removeCallbacks(autoSyncWatchdog);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        twoStepHandler.postDelayed(() -> {
            if (!isFinishing()) finish();
        }, AUTO_SYNC_CLOSE_DELAY_MS);
    }

    // ---- 🛑 «إلغاء الاشتراك» ----

    private void startCancel(String reason) {
        startCancel(reason, null);
    }

    private void startCancel(String reason, String describe) {
        if (reason == null || reason.trim().isEmpty() || webView == null) return;
        if (cancelReason != null) {
            Toast.makeText(this, "🛑 إلغاء الاشتراك يجري الآن", Toast.LENGTH_SHORT).show();
            return;
        }
        cancelReason = reason.trim();
        cancelDescribe = describe == null || describe.trim().isEmpty() ? null : describe.trim();
        taskChanged("cancel", "🛑 إلغاء اشتراك " + deviceLabel);
        cancelPhase = CancelPhase.SIGN_IN;
        cancelPolls = 0;
        cancelSignInPolls = 0;
        cancelRow = 0;
        cancelRows = 0;
        cancelEnglishSteps = 0;
        cancelMenuOpened = false;
        cancelEndDate = null;
        Toast.makeText(this, "🛑 جارِ إلغاء الاشتراك… لا تلمس الصفحة", Toast.LENGTH_LONG).show();
        twoStepHandler.removeCallbacks(cancelPoll);
        twoStepHandler.postDelayed(cancelPoll, CANCEL_POLL_MS);
    }

    private void cancelAgainIn(long delayMs) {
        if (cancelReason != null) twoStepHandler.postDelayed(cancelPoll, delayMs);
    }

    private void cancelTick() {
        if (webView == null || cancelReason == null) return;
        String url = webView.getUrl();
        if (syncSteps != null || !AllowedUrl.isAllowed(url)) {
            cancelAgainIn(CANCEL_POLL_MS);
            return;
        }
        String script;
        try {
            switch (cancelPhase) {
                case SIGN_IN:
                    webView.evaluateJavascript(StarlinkLoginWatch.SCRIPT, value -> {
                        StarlinkLoginWatch.State state = StarlinkLoginWatch.parse(value);
                        boolean signedIn = state != null && StarlinkLoginWatch.isSignedInUrl(webView == null ? null : webView.getUrl())
                            && !state.hasEmailField && !state.hasPasswordField;
                        if (signedIn && ++cancelPolls >= 2) { // twice in a row: not the moment before the sign-in shows
                            cancelPhase = CancelPhase.ENGLISH;
                            cancelPolls = 0;
                        } else if (!signedIn && cancelPolls > 0) {
                            cancelPolls = 0;
                        }
                        if (!signedIn && ++cancelSignInPolls >= CANCEL_SIGN_IN_POLLS) {
                            failCancel("لم يكتمل تسجيل الدخول");
                            return;
                        }
                        cancelAgainIn(CANCEL_POLL_MS);
                    });
                    return;
                case ENGLISH:
                    script = StarlinkExtractorSupport.loadEnsureEnglishScript(getApplicationContext(), cancelMenuOpened);
                    webView.evaluateJavascript(script, value -> {
                        String step = StarlinkExtractorSupport.parseStringResult(value);
                        cancelEnglishSteps++;
                        if ("english".equals(step) || "unknown".equals(step) || step.isEmpty() || cancelEnglishSteps >= MAX_ENGLISH_STEPS) {
                            if (cancelMenuOpened && !"english".equals(step) && webView != null) openPage(homeUrl);
                            cancelMenuOpened = false;
                            cancelPhase = CancelPhase.LIST;
                            cancelAgainIn(cancelEnglishSteps > 1 ? HOME_SETTLE_DELAY_MS : CANCEL_POLL_MS);
                            return;
                        }
                        if ("menu".equals(step)) cancelMenuOpened = true;
                        if ("clicked".equals(step)) {
                            cancelMenuOpened = false;
                            // The language picker may land on the public site: back to the account.
                            twoStepHandler.postDelayed(() -> {
                                if (webView == null || cancelReason == null) return;
                                String now = webView.getUrl();
                                if (now == null || !now.contains("/account")) openPage(homeUrl != null && homeUrl.contains("/account") ? homeUrl : LocalBrowserPlugin.DEFAULT_URL);
                                cancelAgainIn(ENGLISH_RELOAD_DELAY_MS);
                            }, ENGLISH_RELOAD_DELAY_MS);
                            return;
                        }
                        cancelAgainIn(SYNC_STEP_DELAY_MS);
                    });
                    return;
                case LIST:
                    script = StarlinkExtractorSupport.loadClickSubscriptionsRailItemScript(getApplicationContext());
                    webView.evaluateJavascript(script, value -> {
                        cancelPhase = CancelPhase.ROW;
                        cancelPolls = 0;
                        cancelAgainIn(DEVICES_SETTLE_DELAY_MS);
                    });
                    return;
                case ROW:
                    script = StarlinkExtractorSupport.loadSubscriptionRowCountScript(getApplicationContext());
                    webView.evaluateJavascript(script, value -> {
                        int rows;
                        try {
                            rows = (int) Double.parseDouble(value == null ? "0" : value.replace("\"", ""));
                        } catch (NumberFormatException e) {
                            rows = 0;
                        }
                        if (rows <= cancelRow) {
                            if (++cancelPolls >= 4) failCancel(rows == 0 ? "لم أجد قائمة الاشتراكات" : "لم أجد الاشتراك التالي");
                            else cancelAgainIn(CANCEL_POLL_MS);
                            return;
                        }
                        if (cancelRows == 0) cancelRows = rows;
                        try {
                            webView.evaluateJavascript(StarlinkExtractorSupport.loadClickSubscriptionRowScript(getApplicationContext(), cancelRow), clicked -> {
                                cancelPhase = CancelPhase.CANCELLING;
                                cancelProgress = new CancelProgress();
                                cancelAgainIn(DEVICES_SETTLE_DELAY_MS);
                            });
                        } catch (IOException e) {
                            failCancel("تعذر تحميل خطوات الإلغاء");
                        }
                    });
                    return;
                case CANCELLING:
                    script = StarlinkExtractorSupport.loadCancelStepScript(getApplicationContext(), cancelReason, cancelDescribe);
                    webView.evaluateJavascript(script, value -> {
                        if (cancelReason == null) return;
                        String answer = StarlinkExtractorSupport.parseStringResult(value);
                        String date = CancelProgress.doneDate(answer);
                        if (date != null) {
                            if (!date.isEmpty()) cancelEndDate = date;
                            cancelRow++;
                            if (cancelRow < cancelRows) {
                                cancelPhase = CancelPhase.LIST; // the device's next subscription
                                cancelAgainIn(CANCEL_POLL_MS);
                            } else {
                                finishCancel();
                            }
                            return;
                        }
                        String stop = cancelProgress.onAnswer(answer);
                        if (stop != null) failCancel(stop);
                        else cancelAgainIn(CANCEL_POLL_MS);
                    });
                    return;
                default:
            }
        } catch (IOException e) {
            failCancel("تعذر تحميل خطوات الإلغاء");
        }
    }

    /** Every subscription says it ends: the card shows it (red «إلغاء الاشتراك»). */
    private void finishCancel() {
        cancelReason = null;
        taskChanged("cancel", null);
        if (cancelEndDate != null && accountId != null) {
            JSObject fields = new JSObject();
            fields.put("pendingCancellationDate", cancelEndDate);
            String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
            if (syncId != null) LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
        }
        Toast.makeText(this, "✅ أُلغي الاشتراك" + (cancelEndDate != null ? " - ينتهي في " + cancelEndDate : ""), Toast.LENGTH_LONG).show();
    }

    private void failCancel(String why) {
        cancelReason = null;
        taskChanged("cancel", null);
        twoStepHandler.removeCallbacks(cancelPoll);
        Toast.makeText(this, "⏸️ لم يكتمل إلغاء الاشتراك: " + why + " - أكمل بنفسك", Toast.LENGTH_LONG).show();
        AlertSound.play(this);
    }

    /**
     * The background sync notification (SyncNotifier) needs this permission on API 33+, but a
     * background Worker can never request it itself - only an Activity can. This screen is a
     * natural, already-engaged moment to ask (the user just opened a Starlink account), asked at
     * most once ever regardless of the answer: a denial is the user's choice, not something to
     * keep re-prompting about on every subsequent "فتح" tap.
     */
    private void requestNotificationPermissionOnceIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return;
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            return;
        }
        SharedPreferences prefs = getSharedPreferences(NOTIFICATION_PERMISSION_PREFS, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_ASKED_NOTIFICATION_PERMISSION, false)) {
            return;
        }
        prefs.edit().putBoolean(KEY_ASKED_NOTIFICATION_PERMISSION, true).apply();
        ActivityCompat.requestPermissions(this, new String[] { Manifest.permission.POST_NOTIFICATIONS }, REQUEST_CODE_POST_NOTIFICATIONS);
    }

    /**
     * Tears down this screen's WebView instance without touching what it stores. Cookies,
     * localStorage and login state live in Chromium's own per-profile on-disk directory, owned
     * by the profile (ProfileStore), not by this WebView object or this Activity - destroying
     * the WebView only releases the in-memory engine so it can be garbage-collected, and is what
     * lets the profile be deleted later (ProfileStore#deleteProfile rejects a profile that still
     * has a live WebView attached) without a stale reference to this screen keeping it "in use".
     */
    /** 💬 The device whose browser is in front now ({id, name}), for the floating «كلاص»; null = another page or app. */
    static String[] front() {
        AccountBrowserActivity page = inFront;
        return page == null || page.accountId == null || page.repMode ? null : new String[] { page.accountId, String.valueOf(page.getIntent().getStringExtra(EXTRA_ACCOUNT_NAME)) };
    }

    private static volatile AccountBrowserActivity inFront;

    /** 🎓 «كلاص» over a device's browser: teaching begins / ends here, or a lesson of his runs here. False = no such window in front, or an old WebView. */
    static boolean teachHere() {
        AccountBrowserActivity page = inFront;
        if (page == null || page.repMode || !page.lessons.isOn()) return false;
        page.lessons.startRecording();
        return true;
    }

    static boolean isTeaching() {
        AccountBrowserActivity page = inFront;
        return page != null && page.lessons.isRecording();
    }

    static void endTeaching() {
        AccountBrowserActivity page = inFront;
        if (page != null) page.lessons.endRecording();
    }

    static boolean runHere(String lessonId, boolean guide) {
        AccountBrowserActivity page = inFront;
        return page != null && !page.repMode && page.lessons.runById(lessonId, guide);
    }

    /** ✍️ What a lesson writes in this account's boxes, and the lesson asked with this window. */
    private void readLesson(Intent intent) {
        String kit = intent.getStringExtra(EXTRA_ACTIVATION_KIT);
        boolean fresh = kit != null && !kit.trim().isEmpty();
        java.util.Map<String, String> who = new java.util.HashMap<>();
        if (fresh) {
            String first = intent.getStringExtra(EXTRA_ACTIVATION_FIRST_NAME);
            String last = intent.getStringExtra(EXTRA_ACTIVATION_LAST_NAME);
            who.put("kit", kit);
            who.put("first", first);
            who.put("last", last);
            who.put("name", ((first == null ? "" : first) + " " + (last == null ? "" : last)).trim());
            who.put("email", intent.getStringExtra(EXTRA_ACTIVATION_EMAIL));
            who.put("phone", intent.getStringExtra(EXTRA_ACTIVATION_PHONE));
        } else {
            who.put("email", intent.getStringExtra(EXTRA_LOGIN_EMAIL));
            who.put("name", customerName);
            who.put("phone", customerPhone);
        }
        who.put("password", intent.getStringExtra(EXTRA_LOGIN_PASSWORD));
        lessons.setAccount(who, fresh && !repMode ? intent.getStringExtra(EXTRA_URL) : null);
        lessons.plan(intent.getStringExtra(EXTRA_LESSON_HOW));
    }

    @Override
    protected void onResume() {
        super.onResume();
        inFront = this;
        twoStepHandler.removeCallbacks(loginWatchPoll);
        twoStepHandler.postDelayed(loginWatchPoll, LOGIN_WATCH_MS);
        if (autoCodeWaitsForMail) {
            autoCodeWaitsForMail = false;
            autoCodeOff = false;
            lastFillAt = 0;
        }
        scheduleTwoStepCheck();
    }

    @Override
    protected void onStart() {
        super.onStart();
        // 📸 His Nov 27 2026 «اجعل هذه اللقطة التي تظهر الخيارات لا تظهر إلا إن استخدمت لقطة الكاميرا الداخلية»: the phone's own
        // screenshot (its buttons) no longer opens the buttons sheet - only the 📸 tab does (starnet_shot_handle → takeShot). The
        // Android 14 ScreenCaptureCallback that opened it from the phone's buttons is not registered any more.
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (Build.VERSION.SDK_INT >= 34 && shotCallback != null) {
            try {
                unregisterScreenCaptureCallback((Activity.ScreenCaptureCallback) shotCallback);
            } catch (RuntimeException e) {
                // already gone
            }
            shotCallback = null;
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (inFront == this) inFront = null;
        twoStepHandler.removeCallbacks(twoStepPoll);
        twoStepHandler.removeCallbacks(loginWatchPoll);
        // 🔑 the sign-in is written to the phone's storage now (his Nov 21 2026 report: a device just activated came
        // back signed out) - Chromium otherwise keeps new cookies in memory for up to 30 s, lost if Android ends the app
        flushCookies();
    }

    private void flushCookies() {
        if (profileName == null) return;
        try {
            ProfileStore.getInstance().getOrCreateProfile(profileName).getCookieManager().flush();
        } catch (RuntimeException e) {
            // no profile (unsupported phone) - nothing to keep
        }
    }

    /** Every 1.5 s on Starlink's pages: remembers the password typed in the sign-in form, says so
     * once when Starlink calls it wrong, and - once an account page opens with a password that
     * isn't the saved one - keeps it for this device (the old one is replaced). */
    private void checkLogin() {
        if (webView == null || accountId == null || syncSteps != null || !AllowedUrl.isAllowed(webView.getUrl())) {
            if (webView != null) twoStepHandler.postDelayed(loginWatchPoll, LOGIN_WATCH_MS);
            return;
        }
        webView.evaluateJavascript(StarlinkLoginWatch.SCRIPT, value -> {
            if (webView == null) return;
            StarlinkLoginWatch.State state = StarlinkLoginWatch.parse(value);
            if (state != null && state.hasPasswordField) {
                if (!state.password.isEmpty()) typedPassword = state.password;
                if (state.wrongPassword && !warnedWrongPassword) {
                    warnedWrongPassword = true;
                    autoLogin = false; // the right one is the operator's to type
                    Toast.makeText(this, "❌ كلمة المرور غير صحيحة - اكتب الصحيحة وسيحفظها التطبيق لهذا الجهاز بعد الدخول", Toast.LENGTH_LONG).show();
                    AlertSound.play(AccountBrowserActivity.this);
                }
            } else if (state != null && typedPassword != null && StarlinkLoginWatch.isSignedInUrl(webView.getUrl())) {
                if (StarlinkLoginWatch.isNewPassword(typedPassword, savedLoginPassword)) {
                    JSObject fields = new JSObject();
                    fields.put("loginPassword", typedPassword);
                    String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
                    if (syncId != null) {
                        LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
                        savedLoginPassword = typedPassword;
                        Toast.makeText(this, "✅ حُفظت كلمة المرور الجديدة لهذا الجهاز", Toast.LENGTH_LONG).show();
                    }
                }
                typedPassword = null;
                warnedWrongPassword = false;
            }
            if (autoLogin && state != null) autoStep(state);
            twoStepHandler.postDelayed(loginWatchPoll, LOGIN_WATCH_MS);
        });
    }

    /** 🤖 Watches the in-page automatic sign-in (StarlinkLoginWatch.AUTO_SCRIPT): says once when it
     * is stuck or when nothing was pressed for a while, with what it sees (for a screenshot). */
    private void autoStep(StarlinkLoginWatch.State state) {
        String url = webView.getUrl();
        if (state.hasEmailField || state.hasPasswordField || state.note.startsWith("next") || state.note.startsWith("in")) autoSawSignIn = true;
        if (state.note.startsWith("next") || state.note.startsWith("in")) {
            autoIdlePolls = 0;
            return;
        }
        if (StarlinkLoginWatch.signInDone(autoSawSignIn, state, url)) {
            autoLogin = false; // in
            return;
        }
        // Already signed in (no sign-in page ever showed): nothing to press, nothing to say.
        if (StarlinkLoginWatch.isSignedInUrl(url) && !state.hasEmailField && !state.hasPasswordField) return;
        if (state.note.startsWith("stuck") && !autoWarned) {
            autoWarned = true;
            Toast.makeText(this, "⏸️ الصفحة لا تتقدم بعد الضغط - أكمل بنفسك وأرسل لقطة", Toast.LENGTH_LONG).show();
            AlertSound.play(AccountBrowserActivity.this);
        } else if (++autoIdlePolls >= 8 && !autoWarned) {
            autoWarned = true;
            Toast.makeText(this, "🧪 لم أضغط شيئاً - أرى: " + StarlinkLoginWatch.describe(state, url), Toast.LENGTH_LONG).show();
            AlertSound.play(AccountBrowserActivity.this);
        }
    }

    private void scheduleTwoStepCheck() {
        twoStepHandler.removeCallbacks(twoStepPoll);
        twoStepHandler.postDelayed(twoStepPoll, TWO_STEP_POLL_MS);
    }

    /** Watches for Starlink's «التحقق بخطوتين» page; when it shows, fetches the code by itself. */
    private void checkTwoStep() {
        if (webView == null || autoCodeOff || syncSteps != null || codeFetcher != null || accountId == null
            || !AllowedUrl.isAllowed(webView.getUrl())) {
            if (webView != null && !autoCodeOff) scheduleTwoStepCheck();
            return;
        }
        webView.evaluateJavascript(StarlinkTwoStep.DETECT_SCRIPT, value -> {
            if (webView == null) return;
            String state = value == null ? "" : value.replace("\"", "");
            boolean onTwoStep = "1".equals(state) || "2".equals(state);
            if (onTwoStep && codeFetcher == null && System.currentTimeMillis() - lastFillAt > REFILL_AFTER_MS) startCodeFetch();
            if (!autoCodeOff) scheduleTwoStepCheck();
        });
    }

    private void startCodeFetch() {
        String mailEmail = getIntent().getStringExtra(EXTRA_LOGIN_EMAIL);
        // 📮 An address on his forwarded domain: its codes arrive in «بريد الرموز» (Gmail).
        final boolean forwarded = ForwardedMail.isForwarded(this, mailEmail);
        final boolean gmail = forwarded || MailUrl.providerFor(mailEmail) == MailUrl.Provider.GMAIL;
        if (forwarded && GmailCodeFetcher.linkedEmail(this) == null) {
            autoCodeOff = true;
            Toast.makeText(this, "📮 اربط «بريد الرموز» (Gmail) في الإعدادات ليُدخل التطبيق رموز بريد نطاقك تلقائياً", Toast.LENGTH_LONG).show();
            return;
        }
        if (!forwarded && gmail && !GmailCodeFetcher.isDeviceLinked(this, mailEmail)) {
            // Gmail can't be opened inside the app: read through Google once it's linked («📧 Gmail»).
            autoCodeOff = true;
            Toast.makeText(this, "📧 اربط Gmail هذا الجهاز من زر «📧 Gmail» في البطاقة ليُدخل التطبيق الرمز تلقائياً", Toast.LENGTH_LONG).show();
            return;
        }
        if (autoFills >= MAX_AUTO_FILLS) {
            autoCodeOff = true;
            Toast.makeText(this, "جُرّب الرمز " + MAX_AUTO_FILLS + " مرات - أدخله بنفسك من «📧 البريد»", Toast.LENGTH_LONG).show();
            AlertSound.play(AccountBrowserActivity.this);
            return;
        }
        final SharedPreferences prefs = getSharedPreferences(TRIED_CODES_PREFS, MODE_PRIVATE);
        try {
            CodeSource.Listener listener = new CodeSource.Listener() {
                @Override
                public void onCode(String code) {
                    codeFetcher = null;
                    prefs.edit().putString(accountId, StarlinkTwoStep.remember(prefs.getString(accountId, ""), code)).apply();
                    CodeLogStore.record(AccountBrowserActivity.this, accountId, "starlink", code);
                    lastFillAt = System.currentTimeMillis();
                    autoFills++;
                    if (webView != null && AllowedUrl.isAllowed(webView.getUrl())) {
                        webView.evaluateJavascript(StarlinkTwoStep.fillScript(code), null);
                        Toast.makeText(AccountBrowserActivity.this, "✅ أُدخل رمز التحقق من البريد", Toast.LENGTH_SHORT).show();
                    }
                }

                @Override
                public void onSignedOut() {
                    codeFetcher = null;
                    autoCodeOff = true;
                    autoCodeWaitsForMail = true;
                    Toast.makeText(AccountBrowserActivity.this, gmail
                        ? "📧 لم يسمح Google بقراءة Gmail - أعد ربطه من زر «📧 Gmail» في البطاقة"
                        : "📧 سجّل الدخول في «البريد» مرة واحدة ليُدخل التطبيق الرمز تلقائياً", Toast.LENGTH_LONG).show();
                    AlertSound.play(AccountBrowserActivity.this);
                }

                @Override
                public void onGiveUp() {
                    codeFetcher = null;
                    autoCodeOff = true;
                    autoCodeWaitsForMail = true;
                    Toast.makeText(AccountBrowserActivity.this, gmail
                        ? "لم يصل رمز جديد إلى Gmail - اطلب رمزاً جديداً من Starlink"
                        : "لم يصل رمز جديد إلى البريد - افتح «📧 البريد»", Toast.LENGTH_LONG).show();
                    AlertSound.play(AccountBrowserActivity.this);
                }
            };
            codeFetcher = forwarded
                ? GmailCodeFetcher.forForwarded(this, mailEmail, System.currentTimeMillis() - 10L * 60 * 1000, prefs.getString(accountId, ""), listener)
                : gmail
                // Codes of the last 10 minutes only - an older one is long expired.
                ? new GmailCodeFetcher(this, mailEmail, System.currentTimeMillis() - 10L * 60 * 1000, prefs.getString(accountId, ""), listener)
                : new MailCodeFetcher(this, accountId, mailEmail, prefs.getString(accountId, ""), listener);
        } catch (RuntimeException e) {
            codeFetcher = null;
            autoCodeOff = true;
            return;
        }
        Toast.makeText(this, "📧 أجلب رمز التحقق من البريد…", Toast.LENGTH_SHORT).show();
        codeFetcher.start();
    }

    /**
     * ⏳ A task on this screen started (label) or ended (null): while any runs, BusyService keeps
     * the app going and the page keeps believing it is on screen, so leaving STAR NET for another
     * app no longer pauses it (real report: «تحديث» and «إلغاء الاشتراك» stopped until the operator
     * came back, and sometimes failed).
     */
    private void taskChanged(String kind, String label) {
        String key = kind + ":" + accountId;
        if (label != null) BusyService.start(this, key, label);
        else BusyService.stop(this, key);
        if (webView instanceof TaskWebView) ((TaskWebView) webView).setKeepVisible(syncSteps != null || cancelReason != null);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        LaunchGate.closed(accountId == null ? null : "account:" + accountId, this);
        // Closed (by hand, or by Android) before its auto-sync ended.
        if (autoSyncThenClose) AutoSyncResults.record(this, accountId, "closed");
        twoStepHandler.removeCallbacksAndMessages(null);
        balanceHandler.removeCallbacksAndMessages(null);
        balancePeek.stop();
        cardFill.release();
        lessons.release();
        BusyService.stop(this, "sync:" + accountId);
        BusyService.stop(this, "cancel:" + accountId);
        if (codeFetcher != null) {
            codeFetcher.stop();
            codeFetcher = null;
        }
        if (webView != null) {
            // Cancels any still-pending sync step's settle-delay callback - without this, a
            // queued step could still fire after this screen is gone (syncGuardOk's own
            // webView == null check makes that safe either way, but this avoids a stray toast
            // appearing once the operator has already left).
            syncHandler.removeCallbacksAndMessages(null);
            syncSteps = null;
            if (pendingCameraRequest != null) {
                pendingCameraRequest.deny();
                pendingCameraRequest = null;
            }
            finishFileChooser(null);
            webView.stopLoading();
            webView.setWebViewClient(null);
            webView.setWebChromeClient(null);
            ViewGroup parent = (ViewGroup) webView.getParent();
            if (parent != null) {
                parent.removeView(webView);
            }
            webView.destroy();
            webView = null;
        }
    }

    // ---- 📷 camera + proof upload ----

    private boolean hasCameraPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    /** The page asked for the camera (getUserMedia): only the camera, only on Starlink; Android's
     * own permission is asked the first time it's needed. */
    private void onCameraRequest(PermissionRequest request) {
        String[] grant = CameraAccess.grantFor(webView != null ? webView.getUrl() : null, String.valueOf(request.getOrigin()), request.getResources());
        if (grant.length == 0) {
            request.deny();
            return;
        }
        if (hasCameraPermission()) {
            request.grant(grant);
            return;
        }
        if (pendingCameraRequest != null) pendingCameraRequest.deny();
        pendingCameraRequest = request;
        cameraPermissionLauncher.launch(Manifest.permission.CAMERA);
    }

    private void onCameraPermissionResult(boolean granted) {
        if (pendingCameraRequest != null) {
            PermissionRequest request = pendingCameraRequest;
            pendingCameraRequest = null;
            String[] grant = CameraAccess.grantFor(webView != null ? webView.getUrl() : null, String.valueOf(request.getOrigin()), request.getResources());
            if (granted && grant.length > 0) request.grant(grant);
            else request.deny();
        }
        if (fileChooserAwaitsCamera) {
            fileChooserAwaitsCamera = false;
            launchFileChooser(granted);
        }
        if (!granted) {
            Toast.makeText(this, "📷 الكاميرا غير مسموحة لـ STAR NET - اسمح بها من إعدادات الهاتف ← التطبيقات ← STAR NET ← الأذونات", Toast.LENGTH_LONG).show();
        }
    }

    /** A file input on the page (uploading a proof): Android's picker - gallery and files, plus the
     * camera when the input takes photos. */
    private void showFileChooser(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        finishFileChooser(null);
        pendingFileCallback = callback;
        pendingFileParams = params;
        boolean offerCamera = webView != null && AllowedUrl.isAllowed(webView.getUrl()) && CameraAccess.acceptsImages(params.getAcceptTypes());
        if (offerCamera && !hasCameraPermission()) {
            fileChooserAwaitsCamera = true;
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA);
            return;
        }
        launchFileChooser(offerCamera);
    }

    private void launchFileChooser(boolean withCamera) {
        if (pendingFileCallback == null || pendingFileParams == null) return;
        Intent content;
        try {
            content = pendingFileParams.createIntent();
        } catch (RuntimeException e) {
            content = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        }
        if (pendingFileParams.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
            content.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        Intent chooser = Intent.createChooser(content, "📎 اختر صورة الإثبات");
        pendingCaptureFile = null;
        pendingCaptureUri = null;
        if (withCamera && hasCameraPermission()) {
            try {
                File dir = new File(getCacheDir(), CaptureFileProvider.DIR);
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no capture dir");
                File photo = new File(dir, "proof-" + System.currentTimeMillis() + ".jpg");
                Uri uri = FileProvider.getUriForFile(this, getPackageName() + CaptureFileProvider.AUTHORITY_SUFFIX, photo);
                Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                camera.putExtra(MediaStore.EXTRA_OUTPUT, uri);
                camera.setClipData(ClipData.newRawUri("", uri));
                camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (camera.resolveActivity(getPackageManager()) != null) {
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera });
                    pendingCaptureFile = photo;
                    pendingCaptureUri = uri;
                }
            } catch (IOException | RuntimeException e) {
                pendingCaptureFile = null;
                pendingCaptureUri = null;
            }
        }
        try {
            fileChooserLauncher.launch(chooser);
        } catch (ActivityNotFoundException e) {
            finishFileChooser(null);
        }
    }

    private void onFileChosen(int resultCode, Intent data) {
        Uri[] chosen = null;
        if (resultCode == RESULT_OK) {
            if (pendingCaptureFile != null && pendingCaptureFile.length() > 0) {
                chosen = new Uri[] { pendingCaptureUri };
            } else if (data != null && data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                ClipData clip = data.getClipData();
                chosen = new Uri[clip.getItemCount()];
                for (int i = 0; i < clip.getItemCount(); i++) chosen[i] = clip.getItemAt(i).getUri();
            } else if (data != null && data.getData() != null) {
                chosen = new Uri[] { data.getData() };
            }
        }
        finishFileChooser(chosen);
    }

    /** Answers the page's file input (null = cancelled) - always exactly once. */
    private void finishFileChooser(Uri[] chosen) {
        ValueCallback<Uri[]> callback = pendingFileCallback;
        pendingFileCallback = null;
        pendingFileParams = null;
        fileChooserAwaitsCamera = false;
        pendingCaptureFile = null;
        pendingCaptureUri = null;
        if (callback != null) callback.onReceiveValue(chosen);
    }

    /** Camera photos are only needed until the page has uploaded them: drop those over a day old. */
    private void deleteOldCaptures() {
        File[] old = new File(getCacheDir(), CaptureFileProvider.DIR).listFiles();
        if (old == null) return;
        long cutoff = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
        for (File file : old) {
            if (file.lastModified() < cutoff) file.delete();
        }
    }

    /** Phone hardware back button: navigate within the account's own page history first. */
    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private void goBackInWebView() {
        if (webView.canGoBack()) {
            webView.goBack();
        }
    }

    private void reload() {
        errorOverlay.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        webView.reload();
    }

    /**
     * On-device Starlink sync: reads not just whichever page happens to be open right now, but
     * drives the SAME sequence of taps a human operator already has to do to see the "الاشتراك"
     * and "الفوترة" sections at all (real, confirmed user report: a single tap used to only ever
     * read the currently-open page, so anything on those two sections required leaving this
     * button alone and navigating there by hand first, then tapping it again on each one).
     *
     * The sequence (see navigation.ts for the confirmed, screenshot-verified details of each
     * step): read the current page -> open "الاشتراكات" (icon rail index 1) -> open the account's
     * one subscription -> expand "الأجهزة" (confirmed ALWAYS collapsed by default, which is what
     * hid the dish/Wi-Fi status dots from every previous read of this page) -> read that page ->
     * open "الفوترة" (icon rail index 3) -> read that page -> return to the Home page.
     *
     * Every step here is independently tolerant of "found nothing"/"click missed its target" -
     * never fatal, since a page whose structure doesn't match what was confirmed just means that
     * one step contributes nothing, exactly like the old single-page read already could. Only a
     * URL leaving the allow-listed domain aborts the run outright (checked before each step, via
     * syncGuardOk) - the same defensive check the original single-page flow already made before
     * and after its one evaluateJavascript call.
     */
    private void syncFromStarlink() {
        if (!syncGuardOk()) {
            Toast.makeText(this, R.string.starnet_sync_wrong_domain, Toast.LENGTH_LONG).show();
            return;
        }

        syncFoundAnything = false;
        syncSawHomeRead = false;
        syncSaveFailed = false;
        syncSawStopped = false;
        syncSawRestricted = false;
        syncEndedHome = false;
        englishSteps = 0;
        englishMenuOpened = false;
        lastSavedPageKey = "";
        if (!autoSyncThenClose) Toast.makeText(this, R.string.starnet_sync_in_progress, Toast.LENGTH_SHORT).show();

        syncSteps = new ArrayDeque<>();
        taskChanged("sync", "🔄 تحديث " + deviceLabel);
        if (syncHomeOnly) {
            // 🛂 «كشف توثيق»: only Home's banners matter - nothing else is read, and the page keeps
            // its language (the banner is recognized in English, French and Arabic).
            syncSteps.add(this::syncStepReturnHome);
            syncSteps.add(() -> syncStepReadSettled(HOME_CHECK_MIN_MS, HOME_CHECK_MAX_MS, 3, false, WANT_HOME));
            syncSteps.add(this::finishSync);
            advanceSyncSteps();
            return;
        }
        // Starlink reads cleanly in English (real, confirmed: the Arabic page kept syncing badly), so
        // the page is switched first - ☰ → region/language → "UNITED STATES / English". The choice
        // stays in this device's own browser, so later syncs find it already English.
        syncSteps.add(this::syncStepEnsureEnglish);
        // Each page is read until it has settled (SettleTracker) instead of once after a fixed wait:
        // the sync moves on as soon as the page is complete, and a slow page gets more time. After a
        // tap the read only counts once the page actually changed (the old page stays on screen for
        // a moment); a tap that found nothing (no billing icon on a limited email) just waits it out.
        syncSteps.add(() -> syncStepReadSettled(0, CURRENT_PAGE_MAX_MS, 2, false, WANT_ANY)); // whatever page the operator is already on
        syncSteps.add(() -> syncStepClick(StarlinkExtractorSupport::loadClickSubscriptionsRailItemScript));
        syncSteps.add(() -> syncStepReadSettled(AFTER_TAP_MIN_MS, AFTER_TAP_MAX_MS, 2, true, WANT_ANY)); // the list itself: every subscription's name (a device can have more than one)
        syncSteps.add(() -> syncStepClick(StarlinkExtractorSupport::loadClickFirstSubscriptionRowScript));
        syncSteps.add(() -> syncStepReadSettled(AFTER_TAP_MIN_MS, AFTER_TAP_MAX_MS, 2, true, WANT_ANY)); // the subscription page is open before «الأجهزة» is tapped
        syncSteps.add(() -> syncStepClick(StarlinkExtractorSupport::loadExpandDevicesSectionScript));
        // The dish/Wi-Fi dots fill in only after the section's telemetry loads: wait for a colored dot.
        syncSteps.add(() -> syncStepReadSettled(AFTER_TAP_MIN_MS, DEVICES_MAX_MS, 2, false, WANT_DOTS)); // plan + devices (now expanded) + identifiers
        syncSteps.add(() -> syncStepClick(StarlinkExtractorSupport::loadClickBillingRailItemScript)); // skipped on a limited email
        syncSteps.add(() -> syncStepReadSettled(AFTER_TAP_MIN_MS, BILLING_MAX_MS, 2, true, WANT_RENEWAL)); // billing: balance + the paying card + the renewal day
        syncSteps.add(() -> syncStepClick(StarlinkExtractorSupport::loadClickSettingsRailItemScript)); // Settings → Users
        syncSteps.add(() -> syncStepReadSettled(AFTER_TAP_MIN_MS, AFTER_TAP_MAX_MS, 2, true, WANT_ANY)); // the Users table: which login email is Admin (the primary email)
        // Home once more, fully settled: its banners ("restricted - outside its home country",
        // "scheduled to end on …") appear a moment after the page itself, and the first read can
        // come before them - real, confirmed miss right after the page was switched to English.
        syncSteps.add(this::syncStepReturnHome);
        syncSteps.add(() -> syncStepReadSettled(HOME_MIN_MS, HOME_MAX_MS, 3, false, WANT_ANY));
        syncSteps.add(this::finishSync);

        advanceSyncSteps();
    }

    /** Pops and runs the next queued step - every step above is responsible for calling this
     * itself once its own async work settles, never called automatically. */
    private void advanceSyncSteps() {
        if (syncSteps == null || syncSteps.isEmpty()) {
            return;
        }
        syncSteps.poll().run();
    }

    private boolean syncGuardOk() {
        return webView != null && AllowedUrl.isAllowed(webView.getUrl());
    }

    /** A functional interface (not java.util.function.Function) purely so each script-loader
     * method reference can declare `throws IOException` directly, matching
     * StarlinkExtractorSupport's own signatures without a try/catch at every call site. */
    private interface ScriptLoader {
        String load(Context context) throws IOException;
    }

    /** The comparable form of the last page read that was saved (for "did the tap change the page?"). */
    private String lastSavedPageKey = "";

    /**
     * Reads the open page every READ_POLL_MS until it has settled (SettleTracker), then saves the
     * last full read once. {@code mustChange}: right after a tap - a read equal to the previous
     * page's is the old page still on screen, not the new one. {@code wantDots}: the devices section
     * - settled only once a dish/Wi-Fi dot has its color (or at the time limit).
     */
    private void syncStepReadSettled(long minMs, long maxMs, int stableReads, boolean mustChange, int want) {
        if (!syncGuardOk()) {
            finishSync();
            return;
        }
        String script;
        try {
            script = StarlinkExtractorSupport.loadExtractScript(getApplicationContext());
        } catch (IOException e) {
            advanceSyncSteps();
            return;
        }
        SettleTracker tracker = new SettleTracker(minMs, maxMs, stableReads);
        long started = android.os.SystemClock.elapsedRealtime();
        JSObject[] latest = new JSObject[1];
        String previousPage = lastSavedPageKey;
        readSettledPoll(script, tracker, started, latest, mustChange ? previousPage : null, want);
    }

    private void readSettledPoll(String script, SettleTracker tracker, long started, JSObject[] latest, String previousPage, int want) {
        if (syncSteps == null) return;
        if (!syncGuardOk()) {
            finishSync();
            return;
        }
        webView.evaluateJavascript(script, value -> {
            if (syncSteps == null) return;
            if (!syncGuardOk()) {
                finishSync();
                return;
            }
            JSObject fields = StarlinkExtractorSupport.parseExtractedFields(value);
            String key = StarlinkExtractorSupport.settleKey(fields);
            boolean stillOldPage = previousPage != null && !key.isEmpty() && key.equals(previousPage);
            if (!key.isEmpty() && !stillOldPage) latest[0] = fields;
            boolean good = !stillOldPage
                && (want != WANT_DOTS || StarlinkExtractorSupport.hasColoredDot(fields))
                && (want != WANT_RENEWAL || StarlinkExtractorSupport.hasRenewalDate(fields))
                && (want != WANT_HOME || StarlinkExtractorSupport.hasHomeRead(fields));
            long elapsed = android.os.SystemClock.elapsedRealtime() - started;
            if (tracker.offer(stillOldPage ? "" : key, good, elapsed)) {
                saveSyncRead(latest[0]);
                advanceSyncSteps();
                return;
            }
            syncHandler.postDelayed(() -> readSettledPoll(script, tracker, started, latest, previousPage, want), READ_POLL_MS);
        });
    }

    /** Durably saves one page's read (and remembers it as "the page we were on"). */
    /**
     * 📌 The right-edge tab (his Oct 12 2026 ask): after paying off a device's old debt and starting
     * a new service, Billing shows 0 for minutes or hours until the invoice comes down.
     * ⏳ His Oct 19 2026 ask: he types the customer's price here - the app records the charge at once
     * with a D that fills itself from the invoice (web lib/awaitingBill.ts, background checks after
     * 30 min / 1 h / 2 h / 6 h / 12 h). «📌 ثبّت فقط» keeps the old pin with its note. Saved like a sync read
     * (PendingSyncStore, `pinRequest`) so it reaches the app even while it is stopped.
     */
    private void askPinUnrecorded() {
        if (accountId == null) return;
        SharedPreferences prefs = getSharedPreferences("starnet_pin_charge", MODE_PRIVATE);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setPadding(pad, pad / 2, pad, 0);
        android.widget.EditText amountInput = new android.widget.EditText(this);
        amountInput.setHint("سعر الزبون");
        amountInput.setInputType(android.text.InputType.TYPE_CLASS_NUMBER | android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL);
        // ⏳ his Nov 12 2026 ask: the customer's usual price and currency come by themselves (the device's last charge)
        String usualCurrency = null;
        try {
            String json = getIntent().getStringExtra(EXTRA_CHARGE_DEFAULT);
            if (json != null && !json.isEmpty()) {
                org.json.JSONObject usual = new org.json.JSONObject(json);
                double usualAmount = usual.optDouble("amount", 0);
                if (usualAmount > 0) {
                    amountInput.setText(PinRequest.amountText(usualAmount));
                    amountInput.setSelection(amountInput.getText().length());
                }
                usualCurrency = usual.optString("currency", null);
            }
        } catch (org.json.JSONException ignored) {
            // nothing to fill in - typed by hand as before
        }
        box.addView(amountInput);
        android.widget.RadioGroup currencies = new android.widget.RadioGroup(this);
        currencies.setOrientation(android.widget.RadioGroup.HORIZONTAL);
        int chosen = PinRequest.currencyIndex(usualCurrency != null && !usualCurrency.isEmpty() ? usualCurrency : prefs.getString("currency", null));
        for (int i = 0; i < PinRequest.CURRENCIES.length; i++) {
            android.widget.RadioButton option = new android.widget.RadioButton(this);
            option.setId(View.generateViewId());
            option.setText(PinRequest.CURRENCY_NAMES[i]);
            option.setTag(PinRequest.CURRENCIES[i]);
            currencies.addView(option);
            if (i == chosen) option.setChecked(true);
        }
        box.addView(currencies);

        androidx.appcompat.app.AlertDialog dialog = new androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("⏳ شحن بانتظار الفاتورة")
            .setMessage("اكتب سعر الزبون فقط: يُسجَّل الشحن عليه الآن، ويُملأ D وحده حين تنزل فاتورة Starlink.")
            .setView(box)
            .setPositiveButton("⏳ سجّل الشحن", null)
            .setNeutralButton("📌 ثبّت فقط", (d, which) -> stagePin(null, null))
            .setNegativeButton("إلغاء", null)
            .create();
        dialog.setOnShowListener(d -> dialog.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            double amount = PinRequest.parseAmount(amountInput.getText().toString());
            if (amount <= 0) {
                amountInput.setError("اكتب سعر الزبون");
                return;
            }
            View picked = currencies.findViewById(currencies.getCheckedRadioButtonId());
            String currency = picked != null && picked.getTag() != null ? picked.getTag().toString() : PinRequest.CURRENCIES[0];
            prefs.edit().putString("currency", currency).apply();
            if (stagePin(amount, currency)) dialog.dismiss();
        }));
        dialog.show();
    }

    /**
     * ⏰ «تذكير» (his Oct 30 2026 ask): a note (typed or one of his ready ones) and when - a quick time or a date and
     * time he picks. It rings as a notification with sound (DeviceReminderReceiver) and shows in the app («⏰
     * تذكيراتي», the device's card) until he taps «تم».
     */
    private void askReminder() {
        if (accountId == null) return;
        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (20 * density);
        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setPadding(pad, pad / 2, pad, 0);
        android.widget.EditText noteInput = new android.widget.EditText(this);
        noteInput.setHint("ملاحظة (اختياري)");
        box.addView(noteInput);
        android.widget.HorizontalScrollView readyScroll = new android.widget.HorizontalScrollView(this);
        android.widget.LinearLayout ready = new android.widget.LinearLayout(this);
        for (String text : DeviceReminderTime.READY_NOTES) {
            android.widget.Button chip = new android.widget.Button(this, null, android.R.attr.buttonStyleSmall);
            chip.setText(text);
            chip.setAllCaps(false);
            chip.setOnClickListener(v -> noteInput.setText(text));
            ready.addView(chip);
        }
        readyScroll.addView(ready);
        box.addView(readyScroll);
        android.widget.TextView when = new android.widget.TextView(this);
        when.setText("متى أذكّرك؟");
        when.setPadding(0, pad / 2, 0, pad / 4);
        box.addView(when);
        androidx.appcompat.app.AlertDialog[] holder = new androidx.appcompat.app.AlertDialog[1];
        java.util.TimeZone zone = java.util.TimeZone.getDefault();
        for (int i = 0; i < DeviceReminderTime.QUICK_LABELS.length; i++) {
            int index = i;
            android.widget.Button quick = new android.widget.Button(this);
            quick.setText("⏰ " + DeviceReminderTime.QUICK_LABELS[i]);
            quick.setAllCaps(false);
            quick.setOnClickListener(v -> {
                if (saveReminder(DeviceReminderTime.quick(index, System.currentTimeMillis(), zone), noteInput.getText().toString())) holder[0].dismiss();
            });
            box.addView(quick);
        }
        android.widget.Button pick = new android.widget.Button(this);
        pick.setText("📅 وقت أختاره");
        pick.setAllCaps(false);
        pick.setOnClickListener(v -> pickReminderTime(noteInput.getText().toString(), holder[0]));
        box.addView(pick);
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.addView(box);
        holder[0] = new androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("⏰ تذكير - " + (deviceLabel.isEmpty() ? "هذا الجهاز" : deviceLabel))
            .setView(scroll)
            .setNegativeButton("إلغاء", null)
            .create();
        holder[0].show();
    }

    // ---- 🚨 «تنبيه ثابت على الجهاز» and 🛑 STOP (his Dec 14 2026) ----

    private void readDeviceAlerts(String json) {
        deviceAlerts.clear();
        if (json == null || json.isEmpty()) return;
        try {
            org.json.JSONArray list = new org.json.JSONArray(json);
            for (int i = 0; i < list.length(); i++) {
                org.json.JSONObject item = list.optJSONObject(i);
                if (item == null) continue;
                String id = item.optString("id", "");
                String text = item.optString("text", "");
                if (!id.isEmpty() && !text.isEmpty()) deviceAlerts.add(new String[] {id, text, item.optString("by", "")});
            }
        } catch (org.json.JSONException e) {
            deviceAlerts.clear(); // no alerts is safe; a broken list is never shown half
        }
    }

    /** The red number on the 🚩 tab: how many persistent alerts this device has (hidden at 0). */
    private void refreshFlagBadge() {
        android.widget.TextView badge = findViewById(R.id.starnet_flag_badge);
        if (badge == null) return;
        badge.setVisibility(deviceAlerts.isEmpty() ? android.view.View.GONE : android.view.View.VISIBLE);
        badge.setText(String.valueOf(deviceAlerts.size()));
    }

    /** 🚩: the persistent alerts (a sentence that stays until an admin deletes it) or the one-time «تنبيه للمسؤول» as before. */
    private void onFlagTab() {
        if (repMode && deviceAlerts.isEmpty()) {
            askTeamFlag(null);
            return;
        }
        String[] items = {
            "🚨 تنبيهات ثابتة" + (deviceAlerts.isEmpty() ? "" : " (" + deviceAlerts.size() + ")"),
            "🚩 تنبيه للمسؤول (مرة واحدة)",
        };
        new androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("🚩 " + (deviceLabel.isEmpty() ? "هذا الجهاز" : deviceLabel))
            .setItems(items, (d, which) -> {
                if (which == 0) showDeviceAlerts();
                else askTeamFlag(null);
            })
            .setNegativeButton("إلغاء", null)
            .show();
    }

    /** The alerts as a list; an admin adds (a text box) and deletes (🗑️), a rep only reads. */
    private void showDeviceAlerts() {
        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (20 * density);
        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setPadding(pad, pad / 2, pad, 0);
        androidx.appcompat.app.AlertDialog.Builder builder = new androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("🚨 تنبيهات ثابتة - " + (deviceLabel.isEmpty() ? "هذا الجهاز" : deviceLabel));
        if (deviceAlerts.isEmpty()) {
            android.widget.TextView none = new android.widget.TextView(this);
            none.setText("لا تنبيهات ثابتة على هذا الجهاز.");
            box.addView(none);
        }
        final androidx.appcompat.app.AlertDialog[] holder = new androidx.appcompat.app.AlertDialog[1];
        for (String[] alert : new java.util.ArrayList<>(deviceAlerts)) {
            android.widget.LinearLayout row = new android.widget.LinearLayout(this);
            row.setOrientation(android.widget.LinearLayout.HORIZONTAL);
            row.setPadding(0, pad / 4, 0, pad / 4);
            android.widget.TextView text = new android.widget.TextView(this);
            text.setText("• " + alert[1] + (alert[2].isEmpty() ? "" : "  (" + alert[2] + ")"));
            text.setTextSize(15);
            row.addView(text, new android.widget.LinearLayout.LayoutParams(0, android.view.ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            if (!repMode) {
                android.widget.TextView delete = new android.widget.TextView(this);
                delete.setText("🗑️");
                delete.setTextSize(20);
                delete.setPadding(pad / 2, 0, 0, 0);
                delete.setOnClickListener(v -> new androidx.appcompat.app.AlertDialog.Builder(this)
                    .setTitle("حذف التنبيه؟")
                    .setMessage(alert[1])
                    .setPositiveButton("🗑️ احذف", (d, w) -> {
                        if (stageDeviceAlertRemove(alert[0])) {
                            if (holder[0] != null) holder[0].dismiss();
                            showDeviceAlerts();
                        }
                    })
                    .setNegativeButton("تراجع", null)
                    .show());
                row.addView(delete);
            }
            box.addView(row);
        }
        android.widget.EditText input = null;
        if (!repMode) {
            input = new android.widget.EditText(this);
            input.setHint("مثلًا: هذا الجهاز لا يمكن تغيير خدمته");
            input.setMinLines(2);
            input.setFilters(new android.text.InputFilter[] { new android.text.InputFilter.LengthFilter(200) });
            box.addView(input);
            builder.setPositiveButton("➕ أضف", null);
        }
        builder.setView(box).setNegativeButton("إغلاق", null);
        androidx.appcompat.app.AlertDialog dialog = builder.create();
        holder[0] = dialog;
        final android.widget.EditText field = input;
        dialog.setOnShowListener(d -> {
            if (field == null) return;
            dialog.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                if (stageDeviceAlert(field.getText().toString())) {
                    dialog.dismiss();
                    showDeviceAlerts();
                }
            });
        });
        dialog.show();
    }

    /** Staged like a read (PendingSyncStore, field «deviceAlert») - the app keeps it (lib/deviceAlerts.ts), never a Starlink read. */
    private boolean stageDeviceAlert(String note) {
        String text = note == null ? "" : note.trim();
        if (text.isEmpty()) {
            Toast.makeText(this, "اكتب التنبيه أولًا", Toast.LENGTH_SHORT).show();
            return false;
        }
        if (accountId == null || deviceAlerts.size() >= MAX_DEVICE_ALERTS) {
            Toast.makeText(this, "للجهاز أقصى عدد من التنبيهات - احذف قديمًا أولًا", Toast.LENGTH_LONG).show();
            return false;
        }
        JSObject alert = new JSObject();
        alert.put("text", text);
        alert.put("at", System.currentTimeMillis());
        JSObject fields = new JSObject();
        fields.put("deviceAlert", alert);
        String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
        if (syncId == null) {
            Toast.makeText(this, "تعذّر الحفظ - حاول مرة أخرى", Toast.LENGTH_LONG).show();
            return false;
        }
        LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
        deviceAlerts.add(new String[] {"browser-" + syncId, text, ""});
        refreshFlagBadge();
        Toast.makeText(this, "🚨 ثُبّت التنبيه على الجهاز - يصل لكل المسؤولين وللمندوب", Toast.LENGTH_SHORT).show();
        return true;
    }

    private boolean stageDeviceAlertRemove(String id) {
        if (accountId == null) return false;
        JSObject remove = new JSObject();
        remove.put("id", id);
        JSObject fields = new JSObject();
        fields.put("deviceAlertRemove", remove);
        String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
        if (syncId == null) {
            Toast.makeText(this, "تعذّر الحفظ - حاول مرة أخرى", Toast.LENGTH_LONG).show();
            return false;
        }
        LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
        for (java.util.Iterator<String[]> it = deviceAlerts.iterator(); it.hasNext();) {
            if (it.next()[0].equals(id)) it.remove();
        }
        refreshFlagBadge();
        Toast.makeText(this, "🗑️ حُذف التنبيه", Toast.LENGTH_SHORT).show();
        return true;
    }

    /**
     * 🛑 «STOP»: the card's cancel steps (cancelSubscriptionStep) on THIS device, after a clear question. The reason Starlink is
     * told stays the confirmed one; the operator's own words (optional) go in «Please describe your reason».
     */
    private void askStop() {
        if (repMode || webView == null) return;
        if (cancelReason != null) {
            Toast.makeText(this, "🛑 إلغاء الاشتراك يجري الآن", Toast.LENGTH_SHORT).show();
            return;
        }
        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (20 * density);
        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setPadding(pad, pad / 2, pad, 0);
        android.widget.TextView note = new android.widget.TextView(this);
        note.setText("سيضغط التطبيق وحده في Starlink: Manage ← Cancel service ← السبب «" + STOP_REASON + "» ← Continue To Cancel ← Continue To Cancel ← Confirm & Cancel Service. لا تلمس الصفحة أثناء ذلك. تنتهي الخدمة في آخر تاريخ مدفوع ولا يمكن التراجع من هنا.");
        note.setTextSize(14);
        box.addView(note);
        android.widget.EditText words = new android.widget.EditText(this);
        words.setHint("نص يُكتب في خانة Please describe (اختياري)");
        words.setMinLines(2);
        words.setFilters(new android.text.InputFilter[] { new android.text.InputFilter.LengthFilter(200) });
        box.addView(words);
        new androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("🛑 إلغاء اشتراك هذا الجهاز؟" + (deviceLabel.isEmpty() ? "" : " - " + deviceLabel))
            .setView(box)
            .setPositiveButton("🛑 نعم، ألغِ الاشتراك", (d, w) -> startCancel(STOP_REASON, words.getText().toString()))
            .setNegativeButton("تراجع", null)
            .show();
    }

    /**
     * 🚩 «تنبيه للمسؤول» (his Nov 7 2026 ask «لكل المسؤولين أن يضيفوا تنبيهًا على الأجهزة»): the problem in words,
     * 🔴 عاجل or 🟡 عادي. Staged like a read (PendingSyncStore, field «teamFlag») - the app turns it into a team alert
     * (lib/repFlags.ts teamFlagsFromBrowser), never a Starlink read.
     */
    private void askTeamFlag(String imageDataUrl) {
        if (accountId == null) return;
        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (20 * density);
        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setPadding(pad, pad / 2, pad, 0);
        android.widget.EditText noteInput = new android.widget.EditText(this);
        noteInput.setHint("ما المشكلة في هذا الجهاز؟");
        noteInput.setMinLines(2);
        noteInput.setFilters(new android.text.InputFilter[] { new android.text.InputFilter.LengthFilter(400) });
        box.addView(noteInput);
        if (imageDataUrl != null) {
            android.widget.TextView withShot = new android.widget.TextView(this);
            withShot.setText("📸 مع اللقطة");
            withShot.setPadding(0, pad / 4, 0, 0);
            box.addView(withShot);
        }
        androidx.appcompat.app.AlertDialog dialog = new androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("🚩 تنبيه للمسؤول - " + (deviceLabel.isEmpty() ? "هذا الجهاز" : deviceLabel))
            .setView(box)
            .setPositiveButton("🔴 عاجل", null)
            .setNeutralButton("🟡 عادي", null)
            .setNegativeButton("إلغاء", null)
            .create();
        dialog.setOnShowListener(d -> {
            dialog.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                if (stageTeamFlag(noteInput.getText().toString(), "urgent", imageDataUrl)) dialog.dismiss();
            });
            dialog.getButton(androidx.appcompat.app.AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v -> {
                if (stageTeamFlag(noteInput.getText().toString(), "normal", imageDataUrl)) dialog.dismiss();
            });
        });
        dialog.show();
    }

    private boolean stageTeamFlag(String note, String level, String imageDataUrl) {
        String text = note == null ? "" : note.trim();
        if (text.isEmpty()) {
            Toast.makeText(this, "اكتب المشكلة أولًا", Toast.LENGTH_SHORT).show();
            return false;
        }
        JSObject flag = new JSObject();
        flag.put("note", text);
        flag.put("level", level);
        flag.put("at", System.currentTimeMillis());
        if (imageDataUrl != null) flag.put("image", imageDataUrl);
        JSObject fields = new JSObject();
        fields.put("teamFlag", flag);
        String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
        if (syncId == null) {
            Toast.makeText(this, "تعذّر الحفظ - حاول مرة أخرى", Toast.LENGTH_LONG).show();
            return false;
        }
        LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
        Toast.makeText(this, "🚩 أُرسل التنبيه - يظهر للمسؤول في التطبيق", Toast.LENGTH_SHORT).show();
        return true;
    }

    /**
     * 📸 «لقطة ذكية» (his Nov 7 2026 ask, like Alibaba's screenshot pop-up): the page as it is, with buttons for what
     * he does with it - ✅ تم التوثيق to the customer (and the device marked «✅ تم التوثيق»), a ready message, 📎 kept
     * in the device's record, 🚩 an alert with it, 📤 any app. From the 📸 tab, or the phone's own screenshot (14+).
     */
    private void takeShot() {
        captureShot(this::keepShot);
    }

    /** Receives a captured shot, or null when it could not be taken. */
    private interface ShotSink {
        void got(android.graphics.Bitmap shot);
    }

    /** The screen as it is, for the single 📸 and the batch 🗂️ alike; `sink` gets the picture. */
    private void captureShot(ShotSink sink) {
        if (webView == null || accountId == null || isFinishing()) return;
        // 📸 the screen exactly as he sees it (the window - the balance line and the whole page part on screen); drawing
        // the WebView itself lost what was scrolled (his report: «تأتي صورة مقطوعة»)
        if (Build.VERSION.SDK_INT >= 26) {
            android.view.View root = getWindow().getDecorView();
            int w = Math.max(1, root.getWidth());
            int h = Math.max(1, root.getHeight());
            android.graphics.Bitmap shot;
            try {
                shot = android.graphics.Bitmap.createBitmap(w, h, android.graphics.Bitmap.Config.ARGB_8888);
            } catch (OutOfMemoryError e) {
                Toast.makeText(this, "تعذّرت اللقطة", Toast.LENGTH_SHORT).show();
                return;
            }
            try {
                android.view.PixelCopy.request(getWindow(), shot, result -> {
                    if (result == android.view.PixelCopy.SUCCESS) sink.got(shot);
                    else sink.got(drawWebView());
                }, new android.os.Handler(android.os.Looper.getMainLooper()));
                return;
            } catch (IllegalArgumentException e) {
                // the window isn't ready - the page alone below
            }
        }
        sink.got(drawWebView());
    }

    /** The page alone, drawn where it is scrolled to (older phones / PixelCopy refused). */
    private android.graphics.Bitmap drawWebView() {
        try {
            int w = Math.max(1, webView.getWidth());
            int h = Math.max(1, webView.getHeight());
            android.graphics.Bitmap bmp = android.graphics.Bitmap.createBitmap(w, h, android.graphics.Bitmap.Config.ARGB_8888);
            android.graphics.Canvas canvas = new android.graphics.Canvas(bmp);
            canvas.translate(-webView.getScrollX(), -webView.getScrollY());
            webView.draw(canvas);
            return bmp;
        } catch (RuntimeException | OutOfMemoryError e) {
            return null;
        }
    }

    private void keepShot(android.graphics.Bitmap shot) {
        java.io.File file = saveShotFile(shot);
        if (file == null) return;
        showShotActions(shot, file);
    }

    /** The picture as a PNG in the app's share folder; null (after a message) when it could not be taken or saved. */
    private java.io.File saveShotFile(android.graphics.Bitmap shot) {
        if (shot == null || isFinishing()) {
            Toast.makeText(this, "تعذّرت اللقطة", Toast.LENGTH_SHORT).show();
            return null;
        }
        try {
            java.io.File dir = new java.io.File(getCacheDir(), "starnet_share");
            if (!dir.exists() && !dir.mkdirs()) throw new java.io.IOException("cache");
            java.io.File file = new java.io.File(dir, "shot-" + System.currentTimeMillis() + ".png");
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(file)) {
                shot.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, out);
            }
            return file;
        } catch (java.io.IOException e) {
            Toast.makeText(this, "تعذّر حفظ اللقطة", Toast.LENGTH_SHORT).show();
            return null;
        }
    }

    /** 🗂️ One more shot for the batch: the page as it is now. The tab shows how many are waiting. */
    private void addMultiShot() {
        captureShot(shot -> {
            java.io.File file = saveShotFile(shot);
            if (file == null) return;
            multiShots.add(file);
            refreshMultiShotTab();
            Toast.makeText(this, "أُضيفت اللقطة (" + multiShots.size() + ") - اضغط مطولًا على 🗂️ لإرسالها كلها", Toast.LENGTH_SHORT).show();
        });
    }

    private void refreshMultiShotTab() {
        android.widget.TextView tab = findViewById(R.id.starnet_multishot_handle);
        tab.setText(multiShots.isEmpty() ? "🗂️" : "🗂️" + multiShots.size());
    }

    /** 📤 Every shot of the batch in one share (a long press on 🗂️); the batch stays until he clears it. */
    private void sendMultiShots() {
        if (multiShots.isEmpty()) {
            Toast.makeText(this, "لا لقطات بعد - اضغط 🗂️ على كل لقطة تريدها", Toast.LENGTH_LONG).show();
            return;
        }
        new android.app.AlertDialog.Builder(this)
            .setTitle("🗂️ " + multiShots.size() + " لقطة")
            .setItems(new String[] {"📤 أرسل الكل دفعة واحدة", "🗑️ امسح الكل"}, (d, which) -> {
                if (which == 0) {
                    shareShots(new java.util.ArrayList<>(multiShots));
                } else {
                    multiShots.clear();
                    refreshMultiShotTab();
                }
            })
            .setNegativeButton("إلغاء", null)
            .show();
    }

    private void shareShots(java.util.ArrayList<java.io.File> files) {
        try {
            java.util.ArrayList<android.net.Uri> uris = new java.util.ArrayList<>();
            android.content.ClipData clip = null;
            for (java.io.File f : files) {
                android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(this, getPackageName() + CaptureFileProvider.AUTHORITY_SUFFIX, f);
                uris.add(uri);
                // the ClipData carries the read permission to the app he picks for every picture
                if (clip == null) clip = android.content.ClipData.newRawUri("", uri);
                else clip.addItem(new android.content.ClipData.Item(uri));
            }
            Intent send = new Intent(Intent.ACTION_SEND_MULTIPLE);
            send.setType("image/png");
            send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            send.setClipData(clip);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(send, "أرسل اللقطات"));
        } catch (RuntimeException e) {
            Toast.makeText(this, "تعذّر إرسال اللقطات", Toast.LENGTH_LONG).show();
        }
    }

    private void showShotActions(android.graphics.Bitmap shot, java.io.File file) {
        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (16 * density);
        android.widget.LinearLayout box = new android.widget.LinearLayout(this);
        box.setOrientation(android.widget.LinearLayout.VERTICAL);
        box.setPadding(pad, pad / 2, pad, 0);
        android.widget.ImageView preview = new android.widget.ImageView(this);
        preview.setImageBitmap(shot);
        preview.setAdjustViewBounds(true);
        preview.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);
        box.addView(preview, new android.widget.LinearLayout.LayoutParams(android.widget.LinearLayout.LayoutParams.MATCH_PARENT, (int) (200 * density)));
        if (customerPhone.isEmpty()) {
            android.widget.TextView hint = new android.widget.TextView(this);
            hint.setText("لا رقم لزبون هذا الجهاز - واتساب يفتح لتختار المحادثة");
            hint.setPadding(0, pad / 3, 0, 0);
            box.addView(hint);
        }
        androidx.appcompat.app.AlertDialog[] holder = new androidx.appcompat.app.AlertDialog[1];
        String[] labels = {
            "✅ تم التوثيق - أرسل للزبون",
            "📨 حالة الجهاز - رسالة للزبون",
            "⚡ رسالة تفعيل للزبون",
            "📎 احفظ في سجل الجهاز",
            "🚩 تنبيه للمسؤول مع الصورة",
            "📤 مشاركة",
        };
        for (int i = 0; i < labels.length; i++) {
            int which = i;
            android.widget.Button b = new android.widget.Button(this);
            b.setText(labels[i]);
            b.setAllCaps(false);
            b.setOnClickListener(v -> {
                if (holder[0] != null) holder[0].dismiss();
                onShotAction(which, shot, file);
            });
            box.addView(b);
        }
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.addView(box);
        holder[0] = new androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("📸 " + (deviceLabel.isEmpty() ? "لقطة" : deviceLabel))
            .setView(scroll)
            .setNegativeButton("إغلاق", null)
            .create();
        holder[0].show();
    }

    private void onShotAction(int which, android.graphics.Bitmap shot, java.io.File file) {
        switch (which) {
            case 0:
                shareShot(file, ShotMessages.text(travelBody, customerName, deviceLabel), true);
                stageCustomerMessage(ShotMessages.TRAVEL_ID, "✅ تم التوثيق", "✅ عُلّم الجهاز «تم التوثيق»");
                break;
            case 1:
                pickMessage("📨 حالة الجهاز", statusMessages, file);
                break;
            case 2:
                pickMessage("⚡ رسالة تفعيل", activationMessages, file);
                break;
            case 3: {
                JSObject keep = new JSObject();
                keep.put("image", jpegDataUrl(shot, 900, 70));
                stageShotField("deviceShot", keep, "📎 حُفظت اللقطة في سجل الجهاز");
                break;
            }
            case 4:
                askTeamFlag(jpegDataUrl(shot, 480, 55));
                break;
            default:
                shareShot(file, null, false);
        }
    }

    /** One of his ready messages, with the picture, into the customer's chat. */
    private void pickMessage(String title, String[][] list, java.io.File file) {
        new androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle(title)
            .setItems(ShotMessages.labels(list), (d, i) -> {
                shareShot(file, ShotMessages.text(list[i][1], customerName, deviceLabel), true);
                stageCustomerMessage(list[i][2], list[i][0], "📨 سُجّلت الرسالة في سجل الجهاز");
            })
            .setNegativeButton("إلغاء", null)
            .show();
    }

    /** The picture (and the message) into the customer's WhatsApp chat - or any app (`toCustomer` false / no number). */
    private void shareShot(java.io.File file, String text, boolean toCustomer) {
        try {
            android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(this, getPackageName() + CaptureFileProvider.AUTHORITY_SUFFIX, file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            if (text != null) send.putExtra(Intent.EXTRA_TEXT, text);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (toCustomer) {
                // 💬 his Nov 27 2026 choice (WhatsAppChoice): both installed and «ask» → he is asked by name, once per send
                String choice = WhatsAppChoice.get(this);
                if ("ask".equals(choice) && WhatsAppChoice.installed(this, "com.whatsapp") && WhatsAppChoice.installed(this, "com.whatsapp.w4b")) {
                    new android.app.AlertDialog.Builder(this)
                        .setTitle("💬 أي واتساب؟")
                        .setItems(new String[] {"💬 واتساب", "💼 واتساب الأعمال (Business)"}, (d, which) -> sendShot(send, which == 0 ? "personal" : "business"))
                        .setNegativeButton("إلغاء", null)
                        .show();
                    return;
                }
                sendShot(send, choice);
                return;
            }
            startActivity(Intent.createChooser(send, "أرسل الصورة"));
        } catch (RuntimeException e) {
            Toast.makeText(this, "تعذّر فتح واتساب", Toast.LENGTH_LONG).show();
        }
    }

    /** The shot's picture into the customer's chat in the app he chose (WhatsAppShare.packagesFor), else Android's list. */
    private void sendShot(Intent send, String choice) {
        try {
            String jid = WhatsAppShare.jid(customerPhone);
            for (String pkg : WhatsAppShare.packagesFor(choice)) {
                Intent direct = new Intent(send).setPackage(pkg);
                if (jid != null) direct.putExtra("jid", jid);
                if (direct.resolveActivity(getPackageManager()) == null) continue;
                startActivity(direct);
                return;
            }
            startActivity(Intent.createChooser(send, "أرسل الصورة"));
        } catch (RuntimeException e) {
            Toast.makeText(this, "تعذّر فتح واتساب", Toast.LENGTH_LONG).show();
        }
    }

    /** A small JPEG of the shot as a data URL (it travels with a read, and in the team link for an alert). */
    private static String jpegDataUrl(android.graphics.Bitmap shot, int maxWidth, int quality) {
        android.graphics.Bitmap small = shot;
        if (shot.getWidth() > maxWidth) {
            int h = Math.max(1, Math.round(shot.getHeight() * (maxWidth / (float) shot.getWidth())));
            small = android.graphics.Bitmap.createScaledBitmap(shot, maxWidth, h, true);
        }
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        small.compress(android.graphics.Bitmap.CompressFormat.JPEG, quality, out);
        return "data:image/jpeg;base64," + android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP);
    }

    /** His lists from the app (Settings «📨 رسائل الزبون»), each falling back to ShotMessages when missing or broken. */
    private void readCustomerMessages(String json) {
        if (json == null || json.isEmpty()) return;
        try {
            org.json.JSONObject pack = new org.json.JSONObject(json);
            org.json.JSONObject travel = pack.optJSONObject("travel");
            String body = travel != null ? travel.optString("body", "").trim() : "";
            if (!body.isEmpty()) travelBody = body;
            statusMessages = ShotMessages.pick(messageRows(pack.optJSONArray("status")), ShotMessages.STATUS);
            activationMessages = ShotMessages.pick(messageRows(pack.optJSONArray("activation")), ShotMessages.ACTIVATION);
        } catch (org.json.JSONException e) {
            // his defaults stay
        }
    }

    private static String[][] messageRows(org.json.JSONArray list) {
        if (list == null) return null;
        String[][] rows = new String[list.length()][];
        for (int i = 0; i < list.length(); i++) {
            org.json.JSONObject m = list.optJSONObject(i);
            if (m == null) return null;
            rows[i] = new String[] {m.optString("label", ""), m.optString("body", ""), m.optString("id", "")};
        }
        return rows;
    }

    /** 📜 «I sent this message to the customer» - the app logs it and does what the message means for the device
     * (lib/customerMessages.ts: «تم التوثيق» marks it, «محروق» → المعطلة, «إطفاء 3 أيام» → a reminder). */
    private void stageCustomerMessage(String id, String label, String done) {
        JSObject message = new JSObject();
        message.put("id", id);
        message.put("label", label);
        stageShotField("customerMessage", message, done);
    }

    /** Staged like a read (PendingSyncStore) - the app does the rest when it drains it (never a Starlink read). */
    private void stageShotField(String field, JSObject value, String done) {
        value.put("at", System.currentTimeMillis());
        JSObject fields = new JSObject();
        fields.put(field, value);
        String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
        if (syncId == null) {
            Toast.makeText(this, "تعذّر الحفظ - حاول مرة أخرى", Toast.LENGTH_LONG).show();
            return;
        }
        LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
        Toast.makeText(this, done, Toast.LENGTH_SHORT).show();
    }

    private void pickReminderTime(String note, androidx.appcompat.app.AlertDialog parent) {
        java.util.Calendar now = java.util.Calendar.getInstance();
        new android.app.DatePickerDialog(this, (dateView, year, month, day) ->
            new android.app.TimePickerDialog(this, (timeView, hour, minute) -> {
                Long at = DeviceReminderTime.picked(System.currentTimeMillis(), java.util.TimeZone.getDefault(), year, month, day, hour, minute);
                if (at == null) {
                    Toast.makeText(this, "اختر وقتًا بعد الآن", Toast.LENGTH_LONG).show();
                    return;
                }
                if (saveReminder(at, note) && parent != null) parent.dismiss();
            }, 9, 0, true).show(),
            now.get(java.util.Calendar.YEAR), now.get(java.util.Calendar.MONTH), now.get(java.util.Calendar.DAY_OF_MONTH)).show();
    }

    private boolean saveReminder(long at, String note) {
        org.json.JSONObject r = DeviceReminderStore.add(getApplicationContext(), accountId, deviceLabel, at, note);
        if (r == null) {
            Toast.makeText(this, "تعذّر حفظ التذكير - حاول مرة أخرى", Toast.LENGTH_LONG).show();
            return false;
        }
        DeviceReminderReceiver.schedule(getApplicationContext(), r.optString("id"), at);
        String time = new java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.US).format(new java.util.Date(at));
        Toast.makeText(this, "⏰ سيذكّرك " + time, Toast.LENGTH_LONG).show();
        return true;
    }

    /** Stages the pin (and the charge when `amount` is set); false when it couldn't be saved. */
    private boolean stagePin(Double amount, String currency) {
        JSObject pin = new JSObject();
        pin.put("note", PinRequest.NOTE);
        pin.put("at", System.currentTimeMillis());
        if (amount != null) {
            JSObject charge = new JSObject();
            charge.put("amount", amount);
            charge.put("currency", currency);
            pin.put("charge", charge);
        }
        JSObject fields = new JSObject();
        fields.put(PinRequest.FIELD, pin);
        String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
        if (syncId == null) {
            Toast.makeText(this, "تعذّر الحفظ - حاول مرة أخرى", Toast.LENGTH_LONG).show();
            return false;
        }
        LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
        Toast.makeText(this, amount != null ? "⏳ سُجّل الشحن - D ينتظر الفاتورة" : "📌 ثُبّت الجهاز - لم يُسجَّل الشحن بعد", Toast.LENGTH_SHORT).show();
        return true;
    }

    private void saveSyncRead(JSObject fields) {
        if (fields == null || fields.length() == 0) return;
        lastSavedPageKey = StarlinkExtractorSupport.settleKey(fields);
        // 🛂 A «كشف توثيق» read changes nothing on the device but the travel-registration notice.
        if (syncHomeOnly) {
            fields.put("checkOnly", true);
            if (StarlinkExtractorSupport.hasHomeRead(fields)) syncSawHomeRead = true;
        }
        syncSawStopped = StarlinkExtractorSupport.keepStoppedWithinRun(fields, syncSawStopped);
        syncSawRestricted = StarlinkExtractorSupport.keepRestrictedWithinRun(fields, syncSawRestricted);
        // Durable write FIRST: the final toast must never claim more than what is actually safe on
        // disk. The main STAR NET Activity this screen sits on may be stopped right now, so the live
        // event below can be dropped - PendingSyncStore (drained by the web UI on open/resume) is
        // what guarantees the result is never lost.
        if (!syncHomeOnly && fields.has("balanceDue")) showBalance(fields);
        String syncId = PendingSyncStore.save(getApplicationContext(), accountId, fields);
        if (syncId != null) {
            syncFoundAnything = true;
            LocalBrowserPlugin.emitAccountDataSynced(syncId, accountId, fields);
        } else {
            syncSaveFailed = true;
        }
    }

    /** One tap toward an English page (language.ts), repeated until the page reads English, nothing
     * more can be found, or MAX_ENGLISH_STEPS - never fatal: the sync then reads the page as it is. */
    private void syncStepEnsureEnglish() {
        if (!syncGuardOk()) {
            finishSync();
            return;
        }
        String script;
        try {
            script = StarlinkExtractorSupport.loadEnsureEnglishScript(getApplicationContext(), englishMenuOpened);
        } catch (IOException e) {
            advanceSyncSteps();
            return;
        }
        webView.evaluateJavascript(script, value -> {
            if (syncSteps == null) return;
            String step = StarlinkExtractorSupport.parseStringResult(value);
            englishSteps++;
            boolean done = "english".equals(step) || "unknown".equals(step) || step.isEmpty() || englishSteps >= MAX_ENGLISH_STEPS;
            if (done && englishMenuOpened && !"english".equals(step)) {
                // Gave up with the ☰ panel still open over the page - reload so the rail is reachable.
                englishMenuOpened = false;
                openPage(homeUrl);
                syncHandler.postDelayed(this::advanceSyncSteps, ENGLISH_RELOAD_DELAY_MS);
                return;
            }
            if (done) {
                // The page was just switched and reloaded: let Home's banners appear before the read.
                syncHandler.postDelayed(this::advanceSyncSteps, englishSteps > 1 ? HOME_SETTLE_DELAY_MS : 0);
                return;
            }
            if ("menu".equals(step)) englishMenuOpened = true;
            syncSteps.addFirst(this::syncStepEnsureEnglish);
            if ("clicked".equals(step)) {
                englishMenuOpened = false;
                syncHandler.postDelayed(this::afterEnglishChosen, ENGLISH_RELOAD_DELAY_MS);
                return;
            }
            syncHandler.postDelayed(this::advanceSyncSteps, SYNC_STEP_DELAY_MS);
        });
    }

    /** After "English" was tapped: the picker may land on starlink.com's public site instead of
     * the account - back to the account's own page, then check again. */
    private void afterEnglishChosen() {
        if (webView == null || syncSteps == null) return;
        String url = webView.getUrl();
        if (url == null || !url.contains("/account")) {
            openPage(homeUrl != null && homeUrl.contains("/account") ? homeUrl : LocalBrowserPlugin.DEFAULT_URL);
            syncHandler.postDelayed(this::advanceSyncSteps, ENGLISH_RELOAD_DELAY_MS);
            return;
        }
        advanceSyncSteps();
    }

    /** Runs one Stage-2 navigation tap (see navigation.ts) and moves on regardless of whether it
     * actually found its target - a click that missed just means the following extract step(s)
     * find nothing new on whatever page it left the operator on, exactly as tolerated everywhere
     * else in this flow. */
    private void syncStepClick(ScriptLoader loader) {
        syncStepClick(loader, AFTER_TAP_ADVANCE_MS);
    }

    private void syncStepClick(ScriptLoader loader, long settleDelayMs) {
        if (!syncGuardOk()) {
            finishSync();
            return;
        }
        String script;
        try {
            script = loader.load(getApplicationContext());
        } catch (IOException e) {
            advanceSyncSteps();
            return;
        }
        webView.evaluateJavascript(script, value -> syncHandler.postDelayed(this::advanceSyncSteps, settleDelayMs));
    }

    /** Back to the account's Home page, then a long settle so its banners have appeared. */
    private void syncStepReturnHome() {
        if (!syncGuardOk()) {
            finishSync();
            return;
        }
        syncEndedHome = true;
        lastSavedPageKey = "";
        openPage(homeUrl);
        syncHandler.postDelayed(this::advanceSyncSteps, AFTER_TAP_ADVANCE_MS);
    }

    /** Always the last step: returns to the Home page (regardless of which page the run ends on)
     * so the operator lands back somewhere familiar, then reports one combined result for the
     * whole run - never a separate toast per page, which would otherwise fire up to four times in
     * a row for one button tap. */
    private void finishSync() {
        syncSteps = null;
        taskChanged("sync", null);
        if (webView != null && !syncEndedHome) {
            openPage(homeUrl);
        }
        if (autoSyncThenClose) {
            // 🤫 in a run: no toast at the bottom - the app's green line shows it
        } else if (syncSaveFailed) {
            Toast.makeText(this, R.string.starnet_sync_save_failed, Toast.LENGTH_LONG).show();
        } else if (syncFoundAnything) {
            Toast.makeText(this, R.string.starnet_sync_success, Toast.LENGTH_SHORT).show();
        } else {
            Toast.makeText(this, R.string.starnet_sync_nothing_found, Toast.LENGTH_LONG).show();
        }
        // 🔔 The operator asked for a sound when a sync ends (silent mode stays silent).
        AlertSound.play(this);
        // 🛂 A check counts only when Home really said whether registration is needed - a page that
        // never loaded is "nothing" (not checked), never a silent «لا يحتاج».
        boolean found = syncHomeOnly ? syncSawHomeRead : syncFoundAnything;
        if (autoSyncThenClose) AutoSyncResults.record(this, accountId, syncSaveFailed ? "saveFailed" : found ? "ok" : "nothing");
        closeAfterAutoSync();
    }

    private static final int MENU_SNAPSHOT = 7001;
    private static final int MENU_MAIL = 7002;
    private static final int MENU_CARD = 7003;
    private static final int MENU_DEVICE_CARD = 7004;
    private static final int MENU_LESSON_TEACH = 7005;
    private static final int MENU_LESSONS = 7006;
    /** 🎓 «علّمني خطوات» / «📚 دروسي» (his Dec 29 2026 ask) - LessonController. */
    private final LessonController lessons = new LessonController(this);
    /** 💳 Fills Starlink's card form with one of the operator's saved cards. */
    private final CardFillController cardFill = new CardFillController(this, new CardFillController.Host() {
        @Override
        public void openBilling() {
            if (webView == null || !AllowedUrl.isAllowed(webView.getUrl())) return;
            try {
                webView.evaluateJavascript(StarlinkExtractorSupport.loadClickBillingRailItemScript(getApplicationContext()), null);
            } catch (IOException e) {
                Toast.makeText(AccountBrowserActivity.this, "افتح Billing بنفسك - يكمل التطبيق بعدها", Toast.LENGTH_LONG).show();
            }
        }

        @Override
        public void cardSaved() {
            // Read the new card into the app (Billing's «ending in ####»).
            if (syncSteps == null && webView != null) syncFromStarlink();
        }
    });

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        cardFill.onWindowFocus(hasFocus);
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        // ✋ the top buttons act on a long press only too (his Nov 2 2026 ask): each is a view that holds its action
        // 🧭 the same look for every top button: an icon over a small label (his Nov 3 2026 ask «نظم كل
        // الايقونات»); «🧪 لقطة» lives in the ⋮ menu now, out of the way.
        holdItem(menu, MENU_DEVICE_CARD, "🗂️", "البطاقة");
        holdItem(menu, MENU_MAIL, "📧", "البريد");
        if (cardFill.isOn()) holdItem(menu, MENU_CARD, "💳", "تعبئة");
        if (lessons.isOn()) {
            menu.add(Menu.NONE, MENU_LESSON_TEACH, Menu.NONE, "🎓 علّمني خطوات").setShowAsAction(MenuItem.SHOW_AS_ACTION_NEVER);
            menu.add(Menu.NONE, MENU_LESSONS, Menu.NONE, "📚 دروسي").setShowAsAction(MenuItem.SHOW_AS_ACTION_NEVER);
        }
        menu.add(Menu.NONE, MENU_SNAPSHOT, Menu.NONE, "🧪 لقطة تشخيص").setShowAsAction(MenuItem.SHOW_AS_ACTION_NEVER);
        return true;
    }

    private void holdItem(Menu menu, int id, String icon, String label) {
        MenuItem item = menu.add(Menu.NONE, id, Menu.NONE, icon + " " + label);
        item.setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS);
        android.widget.TextView view = new android.widget.TextView(this);
        android.text.SpannableString text = new android.text.SpannableString(icon + "\n" + label);
        text.setSpan(new android.text.style.RelativeSizeSpan(1.45f), 0, icon.length(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        view.setText(text);
        view.setTextColor(android.graphics.Color.WHITE);
        view.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 11);
        view.setLineSpacing(0, 0.95f);
        float density = getResources().getDisplayMetrics().density;
        int pad = Math.round(6 * density);
        view.setPadding(pad, 0, pad, 0);
        view.setGravity(android.view.Gravity.CENTER);
        view.setMinWidth(Math.round(52 * density));
        view.setMinHeight(Math.round(48 * density));
        BrowserBar.onHold(view, () -> onOptionsItemSelected(item));
        item.setActionView(view);
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        if (item.getItemId() == MENU_DEVICE_CARD) {
            // 🗂️ back to the app on this device's card; this page stays open behind it, like «الرئيسية»
            BrowserBar.returnToApp(this, DeviceCardRoute.of(getIntent().getStringExtra(EXTRA_LOGIN_EMAIL), getTitle() != null ? getTitle().toString() : null));
            return true;
        }
        if (item.getItemId() == MENU_CARD) {
            cardFill.showPicker();
            return true;
        }
        if (item.getItemId() == MENU_SNAPSHOT) {
            sendSnapshot();
            return true;
        }
        if (item.getItemId() == MENU_LESSON_TEACH) {
            lessons.startRecording();
            return true;
        }
        if (item.getItemId() == MENU_LESSONS) {
            lessons.showLessons();
            return true;
        }
        if (item.getItemId() == MENU_MAIL) {
            // This device's mailbox, e.g. to copy the Starlink verification code and come back.
            MailBrowserActivity.open(this, accountId, getTitle() != null ? getTitle().toString() : null,
                getIntent().getStringExtra(EXTRA_LOGIN_EMAIL), getIntent().getStringExtra(EXTRA_MAIL_PASSWORD),
                getIntent().getStringArrayExtra(EXTRA_MAIL_SUGGESTIONS), getIntent().getStringExtra(EXTRA_MAIL_RECOVERY));
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    /**
     * 🧪 "لقطة تشخيص": the open Starlink page's structure and colors, every personal word masked
     * (snapshot.ts), sent as a file to the owner's own Telegram bot - to be forwarded for a real
     * test of a misread page. Only from the real Starlink site.
     */
    private void sendSnapshot() {
        if (webView == null || !AllowedUrl.isAllowed(webView.getUrl())) {
            Toast.makeText(this, R.string.starnet_sync_wrong_domain, Toast.LENGTH_LONG).show();
            return;
        }
        if (!TelegramStore.isConfigured(getApplicationContext())) {
            Toast.makeText(this, "اربط بوت تيليغرام الشخصي أولاً من الإعدادات", Toast.LENGTH_LONG).show();
            return;
        }
        String script;
        try {
            script = StarlinkExtractorSupport.loadSnapshotScript(getApplicationContext());
        } catch (IOException e) {
            Toast.makeText(this, "تعذر أخذ اللقطة", Toast.LENGTH_LONG).show();
            return;
        }
        Toast.makeText(this, "🧪 جارِ أخذ اللقطة…", Toast.LENGTH_SHORT).show();
        webView.evaluateJavascript(script, value -> {
            String html;
            try {
                html = new org.json.JSONArray("[" + value + "]").getString(0);
            } catch (org.json.JSONException e) {
                html = null;
            }
            if (html == null || html.isEmpty()) {
                Toast.makeText(this, "تعذر أخذ اللقطة", Toast.LENGTH_LONG).show();
                return;
            }
            final byte[] file = html.getBytes(java.nio.charset.StandardCharsets.UTF_8);
            final android.content.Context app = getApplicationContext();
            final String name = "starnet-snapshot-" + new java.text.SimpleDateFormat("MMdd-HHmmss", java.util.Locale.US).format(new java.util.Date()) + ".html";
            new Thread(() -> {
                boolean sent;
                try {
                    TelegramClient.sendDocument(TelegramStore.token(app), TelegramStore.chatId(app), name, "text/html", file,
                        "🧪 لقطة تشخيص (بدون بيانات شخصية) - أرسلها لمطوّر التطبيق");
                    sent = true;
                } catch (IOException | TelegramClient.TelegramError e) {
                    sent = false;
                }
                final boolean ok = sent;
                runOnUiThread(() -> Toast.makeText(app, ok ? "✅ أُرسلت اللقطة إلى بوتك في تيليغرام" : "تعذر الإرسال - تحقق من الإنترنت", Toast.LENGTH_LONG).show());
            }).start();
        });
    }

    /** 🇬🇧 Loads a page asking for English (EnglishPages) - a Starlink page whatever the phone's language. */
    private void openPage(String url) {
        if (EnglishPages.wants(url)) webView.loadUrl(url, EnglishPages.headers());
        else webView.loadUrl(url);
    }

    /**
     * Keeps every navigation inside this WebView (never hands off to an
     * external browser/app via an intent: URL) and shows a real error
     * screen instead of leaving a blank white page on a load failure.
     */
    private class IsolatedWebViewClient extends WebViewClient {

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            cardFill.onNewPage();
            lessons.onNewPage();
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String scheme = request.getUrl().getScheme();
            // ⬇️ A page opening its own blob: / data: file (the invoice PDF) - save it.
            if (("blob".equals(scheme) || "data".equals(scheme)) && pageDownloads != null) {
                pageDownloads.start(request.getUrl().toString(), null, null, null);
                return true;
            }
            if (scheme == null || (!scheme.equals("http") && !scheme.equals("https"))) {
                // Refuse non-http(s) schemes (e.g. intent:, market:) rather than dispatching
                // them as external intents - this stays a contained, isolated browser.
                return true;
            }
            // 🇬🇧 a Starlink page (a link, a redirect) is asked for in English too - the same page, with the header
            if (EnglishPages.shouldReissue(request.getUrl().toString(), request.getMethod(), request.isForMainFrame(), request.getRequestHeaders())) {
                view.loadUrl(request.getUrl().toString(), EnglishPages.headers());
                return true;
            }
            return false;
        }

        /** Fills the Starlink login form (only on the real Starlink site, only empty fields). */
        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (autofillScript != null && AllowedUrl.isAllowed(url)) view.evaluateJavascript(autofillScript, null);
            // 🔢 a code field opens the number pad (his Oct 30 2026 ask)
            if (AllowedUrl.isAllowed(url)) view.evaluateJavascript(LoginAutofill.NUMPAD_SCRIPT, null);
            if (autoLogin && AllowedUrl.isAllowed(url)) view.evaluateJavascript(StarlinkLoginWatch.AUTO_SCRIPT, null);
            if (activationScript != null && !lessons.fillsBoxes() && AllowedUrl.isAllowed(url)) view.evaluateJavascript(activationScript, null);
            if (identityScript != null && AllowedUrl.isAllowed(url)) view.evaluateJavascript(identityScript, null);
            if (pageDownloads != null) pageDownloads.hookPage();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request.isForMainFrame()) {
                webView.setVisibility(View.GONE);
                errorOverlay.setVisibility(View.VISIBLE);
            }
        }

        /** Starlink's "429 Too many requests": pause the background sync (SyncPacing) so it
         * stops adding to the load, and tell the operator it clears by itself in a minute. */
        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            super.onReceivedHttpError(view, request, response);
            if (request.isForMainFrame() && response != null && response.getStatusCode() == 429) {
                SyncPacing.recordRateLimited(AccountBrowserActivity.this, System.currentTimeMillis());
                // In a run over several devices: this one ends as "rateLimited" and the app stops the run.
                if (autoSyncThenClose) autoSyncGiveUp("rateLimited", getString(R.string.starnet_rate_limited));
                else Toast.makeText(AccountBrowserActivity.this, R.string.starnet_rate_limited, Toast.LENGTH_LONG).show();
            }
        }
    }
}
