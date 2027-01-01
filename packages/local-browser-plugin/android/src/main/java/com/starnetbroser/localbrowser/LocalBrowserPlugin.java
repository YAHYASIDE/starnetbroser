package com.starnetbroser.localbrowser;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.core.content.ContextCompat;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.content.ComponentName;
import android.content.pm.ResolveInfo;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.webkit.Profile;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.io.File;
import java.io.IOException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Bridges the web UI's "فتح" button to a real, isolated native Android
 * browser. Every method here is careful never to fall back to a shared
 * session: if this device can't do Multi-Profile isolation, callers get a
 * rejected promise, never a resolved one that quietly opened something
 * unsafe.
 */
@CapacitorPlugin(name = "LocalBrowser")
public class LocalBrowserPlugin extends Plugin {

    /** Telegram calls block on the network - one at a time, never on the main thread. */
    private final ExecutorService telegramExecutor = Executors.newSingleThreadExecutor();

    public static final String DEFAULT_URL = "https://starlink.com/account/home";
    public static final String ERROR_CODE_UNSUPPORTED = "MULTI_PROFILE_UNSUPPORTED";
    public static final String ERROR_CODE_INVALID_URL = "INVALID_URL";
    public static final String ERROR_CODE_NO_ACCOUNTS = "NO_ACCOUNTS_TO_SYNC";
    public static final String EVENT_ACCOUNT_DATA_SYNCED = "accountDataSynced";

    // androidx.webkit's Profile/ProfileStore and every WebView are @UiThread, while plugin methods
    // run on Capacitor's own background thread - anything touching them is posted here.
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    // AccountBrowserActivity is a separate Activity, not this Plugin, so it has no direct way to
    // call notifyListeners() - it reaches back through this single live instance instead. A weak
    // reference costs nothing and avoids ever being the reason the plugin (and its Bridge/
    // WebView) can't be garbage-collected.
    private static WeakReference<LocalBrowserPlugin> activeInstance;

    private final DriveAuthorizer driveAuthorizer = new DriveAuthorizer();

    /** 📌 The page a home-screen shortcut asked for, until the app takes it. */
    private static String pendingShortcutRoute;

    @Override
    public void load() {
        CrashNote.install(getContext());
        activeInstance = new WeakReference<>(this);
        driveAuthorizer.register(getActivity());
        TelegramReplyService.appVisible = true;
        TelegramReplyService.refresh(getContext());
        // 🏦 The app opened (a foreground start is allowed now): the permanent bank reader.
        BankWatchService.refresh(getContext());
        rememberShortcutRoute(getContext(), getActivity() != null ? getActivity().getIntent() : null, false);
    }

    /** Opened from a 📌 shortcut while the app was running: go there now. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String route = rememberShortcutRoute(getContext(), intent, true);
        if (route != null) {
            JSObject data = new JSObject();
            data.put("route", route);
            notifyListeners("shortcutOpened", data);
        }
    }

    /** `tapped`: a new intent while the app runs - always a real tap (the same notification tapped
     * again opens its page again); at launch it may be Android rebuilding the app from an old one. */
    private static String rememberShortcutRoute(Context context, Intent intent, boolean tapped) {
        if (intent == null) return null;
        String route = intent.getStringExtra(PhoneShortcuts.EXTRA_ROUTE);
        String id = intent.getStringExtra(RouteOnce.EXTRA_ID);
        intent.removeExtra(PhoneShortcuts.EXTRA_ROUTE); // not again on a rotation / recreate
        if (!PhoneShortcuts.isRoute(route)) return null;
        // 🔔 Android rebuilds a killed app from the intent it was opened with: a notification's page
        // must not open again then (RouteOnce), nor from the recents list.
        boolean fromHistory = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        android.content.SharedPreferences prefs = context.getSharedPreferences("starnet_route_once", Context.MODE_PRIVATE);
        java.util.List<String> opened = RouteOnce.decode(prefs.getString("opened", null));
        if (!RouteOnce.shouldOpen(route, tapped ? null : id, fromHistory && !tapped, opened)) return null;
        if (id != null) prefs.edit().putString("opened", RouteOnce.encode(RouteOnce.remember(opened, id))).commit();
        pendingShortcutRoute = route;
        return route;
    }

    /** 🖼️ A picture into one customer's WhatsApp chat (WhatsAppShare); `direct` false = his number isn't usable or
     * WhatsApp isn't installed, the phone's share list opened instead. */
    @PluginMethod
    public void shareImageToWhatsApp(PluginCall call) {
        String base64 = call.getString("base64");
        JSObject ret = new JSObject();
        if (base64 == null || base64.isEmpty() || getActivity() == null) {
            call.reject("no image");
            return;
        }
        try {
            java.io.File dir = new java.io.File(getContext().getCacheDir(), "starnet_share");
            if (!dir.exists() && !dir.mkdirs()) throw new java.io.IOException("cache");
            java.io.File file = new java.io.File(dir, WhatsAppShare.fileName(call.getString("fileName")));
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(file)) {
                out.write(android.util.Base64.decode(base64, android.util.Base64.DEFAULT));
            }
            Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + CaptureFileProvider.AUTHORITY_SUFFIX, file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            String text = call.getString("text");
            if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            String jid = WhatsAppShare.jid(call.getString("phone"));
            // 💬 the app he chose for this send (asked by the app), else his saved choice, else the old order
            String asked = call.getString("app");
            String choice = asked != null && !asked.isEmpty() ? WhatsAppChoice.normalize(asked) : WhatsAppChoice.get(getContext());
            String[] packages = WhatsAppShare.packagesFor(choice);
            if (jid != null) {
                for (String pkg : packages) {
                    Intent direct = new Intent(send).setPackage(pkg).putExtra("jid", jid);
                    if (direct.resolveActivity(getContext().getPackageManager()) == null) continue;
                    getActivity().startActivity(direct);
                    ret.put("direct", true);
                    call.resolve(ret);
                    return;
                }
            }
            // no usable number but he chose an app: that app's own contact list, not Android's list of everything
            if (!"ask".equals(choice)) {
                for (String pkg : packages) {
                    Intent only = new Intent(send).setPackage(pkg);
                    if (only.resolveActivity(getContext().getPackageManager()) == null) continue;
                    getActivity().startActivity(only);
                    ret.put("direct", false);
                    call.resolve(ret);
                    return;
                }
            }
            getActivity().startActivity(Intent.createChooser(send, "أرسل الصورة"));
            ret.put("direct", false);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("تعذّر فتح واتساب");
        }
    }

    /** ☁️ Uploads a backup file the app wrote into its cache (path relative to the cache folder), streamed from disk. */
    @PluginMethod
    public void uploadDriveFile(PluginCall call) {
        String token = call.getString("accessToken");
        String folderId = call.getString("folderId");
        String name = call.getString("name");
        String path = call.getString("path");
        if (token == null || folderId == null || name == null || path == null || path.contains("..")) {
            call.reject("بيانات الرفع ناقصة");
            return;
        }
        telegramExecutor.execute(() -> {
            try {
                File file = new File(getContext().getCacheDir(), path);
                // 📊 the page draws the bar from these (driveUploadProgress), always on the UI thread
                String id = DriveUploader.upload(token, folderId, name, file, (sent, total) -> mainHandler.post(() -> {
                    JSObject event = new JSObject();
                    event.put("sent", sent);
                    event.put("total", total);
                    event.put("percent", total <= 0 ? 100 : (int) Math.min(100, sent * 100 / total));
                    notifyListeners("driveUploadProgress", event);
                }));
                JSObject ret = new JSObject();
                ret.put("id", id);
                ret.put("name", name);
                call.resolve(ret);
            } catch (DriveUploader.UploadError e) {
                call.reject(e.getMessage() == null ? "تعذر الرفع" : e.getMessage(), String.valueOf(e.status));
            } catch (IOException | RuntimeException e) {
                call.reject("تعذر الرفع إلى Google Drive");
            }
        });
    }

    /** 🩺 Why the app's last processes ended - and, for a hang, the main thread's stack (AnrReport). */
    @PluginMethod
    public void exitReasons(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("items", AnrReport.last(getContext(), 8));
        call.resolve(ret);
    }

    /** 📈 The app's memory now (his Dec 14 2026: «8 خروج killedByOS» - what did the app hold before Android closed it?).
     * totalPssMb = the app's real share of RAM (the number Android's low-memory killer weighs); javaHeapMb / nativeHeapMb its
     * two heaps; availMb / thresholdMb / lowMemory = the phone's free RAM and the line where it starts killing. Numbers only. */
    @PluginMethod
    public void memoryInfo(PluginCall call) {
        try {
            android.os.Debug.MemoryInfo info = new android.os.Debug.MemoryInfo();
            android.os.Debug.getMemoryInfo(info);
            Runtime rt = Runtime.getRuntime();
            android.app.ActivityManager.MemoryInfo system = new android.app.ActivityManager.MemoryInfo();
            android.app.ActivityManager am = (android.app.ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) am.getMemoryInfo(system);
            JSObject ret = new JSObject();
            ret.put("totalPssMb", info.getTotalPss() / 1024);
            ret.put("javaHeapMb", (rt.totalMemory() - rt.freeMemory()) / (1024 * 1024));
            ret.put("nativeHeapMb", android.os.Debug.getNativeHeapAllocatedSize() / (1024 * 1024));
            ret.put("availMb", system.availMem / (1024 * 1024));
            ret.put("thresholdMb", system.threshold / (1024 * 1024));
            ret.put("lowMemory", system.lowMemory);
            // ⚡ where the rest is (his Dec 31 2026 🩺: 1.4 GB with 41 + 48 MB heaps): screen buffers, code, the rest
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
                ret.put("graphicsMb", statMb(info, "summary.graphics"));
                ret.put("codeMb", statMb(info, "summary.code"));
                ret.put("otherMb", statMb(info, "summary.private-other"));
            }
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("تعذّر قراءة الذاكرة");
        }
    }

    private static long statMb(android.os.Debug.MemoryInfo info, String name) {
        try {
            String kb = info.getMemoryStat(name);
            return kb == null ? -1 : Long.parseLong(kb.trim()) / 1024;
        } catch (RuntimeException e) {
            return -1;
        }
    }

    /** 🪪 Every device's identity ({accountId: {name, nationality, birth, passport}} as JSON) - kept only here, for the identity form. */
    @PluginMethod
    public void saveIdentity(PluginCall call) {
        IdentityStore.setPeople(getContext(), call.getString("people"));
        call.resolve();
    }

    /** 🪪 The ONE passport photo / selfie (a data URL), replacing the last. */
    @PluginMethod
    public void saveIdentityPhoto(PluginCall call) {
        String kind = call.getString("kind");
        if (!IdentityStore.savePhoto(getContext(), kind, call.getString("dataUrl"))) {
            call.reject("تعذّر حفظ الصورة");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void deleteIdentityPhoto(PluginCall call) {
        IdentityStore.deletePhoto(getContext(), call.getString("kind"));
        call.resolve();
    }

    @PluginMethod
    public void identityStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("passport", IdentityStore.hasPhoto(getContext(), "passport"));
        ret.put("selfie", IdentityStore.hasPhoto(getContext(), "selfie"));
        call.resolve(ret);
    }

    /** 💬 His choice of WhatsApp, kept here for the shares the phone makes by itself (the shot's «أرسل للزبون»). */
    @PluginMethod
    public void setWhatsAppApp(PluginCall call) {
        WhatsAppChoice.set(getContext(), call.getString("app"));
        call.resolve();
    }

    /** 📋 The phone's clipboard text (the home search's «لصق»): the WebView does not let the page read it itself. */
    @PluginMethod
    public void readClipboard(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            android.content.ClipboardManager clipboard = (android.content.ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            String text = "";
            if (clipboard != null && clipboard.hasPrimaryClip() && clipboard.getPrimaryClip() != null && clipboard.getPrimaryClip().getItemCount() > 0) {
                CharSequence item = clipboard.getPrimaryClip().getItemAt(0).coerceToText(getContext());
                if (item != null) text = item.toString();
            }
            ret.put("text", text);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("تعذّر قراءة الحافظة");
        }
    }

    /** 💬 Which of WhatsApp / WhatsApp Business are installed (WhatsAppLink): [{id: "personal" | "business", installed}]. */
    @PluginMethod
    public void whatsappApps(PluginCall call) {
        JSArray apps = new JSArray();
        for (String id : new String[] {"personal", "business"}) {
            boolean installed = false;
            try {
                getContext().getPackageManager().getPackageInfo(WhatsAppLink.packageFor(id), 0);
                installed = true;
            } catch (Exception ignored) {
                // not installed (or not visible)
            }
            JSObject app = new JSObject();
            app.put("id", id);
            app.put("installed", installed);
            apps.put(app);
        }
        JSObject ret = new JSObject();
        ret.put("apps", apps);
        call.resolve(ret);
    }

    /** 💬 Opens a wa.me / api.whatsapp.com link in the chosen WhatsApp - his choice, never Android's list. */
    @PluginMethod
    public void openWhatsAppLink(PluginCall call) {
        String url = call.getString("url");
        String pkg = WhatsAppLink.packageFor(call.getString("app"));
        if (!WhatsAppLink.isAllowedUrl(url) || pkg == null || getActivity() == null) {
            call.reject("bad link");
            return;
        }
        try {
            Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(pkg);
            getActivity().startActivity(open);
            call.resolve();
        } catch (Exception e) {
            call.reject("تعذّر فتح واتساب");
        }
    }

    /** 📌 Pins a page of the app to the phone's home screen (the launcher asks to confirm). */
    @PluginMethod
    public void pinShortcut(PluginCall call) {
        String route = call.getString("route");
        String id = call.getString("id");
        JSObject ret = new JSObject();
        if (id == null || !id.matches("[a-z0-9_-]{1,60}") || !PhoneShortcuts.isRoute(route)) {
            call.reject("invalid shortcut");
            return;
        }
        if (!PhoneShortcuts.supported(getContext())) {
            ret.put("pinned", false);
            ret.put("unsupported", true);
            call.resolve(ret);
            return;
        }
        ret.put("pinned", PhoneShortcuts.pin(getContext(), id, call.getString("label"), route, call.getString("emoji"), call.getString("color")));
        ret.put("unsupported", false);
        call.resolve(ret);
    }

    /** 🖐 Whether a fingerprint (or face) can unlock the app on this phone right now. */
    @PluginMethod
    public void biometricStatus(PluginCall call) {
        JSObject ret = new JSObject();
        boolean available = false;
        try {
            available = getActivity() != null && BiometricUnlock.available(getActivity());
        } catch (RuntimeException e) {
            available = false;
        }
        ret.put("available", available);
        call.resolve(ret);
    }

    /** 🖐 Asks for the fingerprint; resolves { ok } (never rejects - a refusal means "use the PIN"). */
    @PluginMethod
    public void authenticateBiometric(PluginCall call) {
        String title = call.getString("title", "فتح STAR NET");
        String subtitle = call.getString("subtitle", "");
        String cancel = call.getString("cancel", "استخدم الرمز");
        if (getActivity() == null) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", "no activity");
            call.resolve(ret);
            return;
        }
        getActivity().runOnUiThread(() -> showBiometricWhenReady(call, title, subtitle, cancel, BIOMETRIC_READY_TRIES));
    }

    /** 🖐 How long (×150 ms) the prompt waits for the app to be really back on screen. */
    private static final int BIOMETRIC_READY_TRIES = 20;

    /**
     * His Oct 22 2026 report: coming back to the app, the fingerprint prompt often never showed - it was
     * asked while the Activity was still resuming, and Android drops a prompt shown then. It now waits
     * until the app is resumed and has the window focus (up to 3 s), then shows.
     */
    private void showBiometricWhenReady(PluginCall call, String title, String subtitle, String cancel, int triesLeft) {
        androidx.appcompat.app.AppCompatActivity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", "no activity");
            call.resolve(ret);
            return;
        }
        boolean ready = activity.getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED) && activity.hasWindowFocus();
        if (!ready && triesLeft > 0) {
            new Handler(Looper.getMainLooper()).postDelayed(() -> showBiometricWhenReady(call, title, subtitle, cancel, triesLeft - 1), 150);
            return;
        }
        try {
            BiometricUnlock.authenticate(activity, title, subtitle, cancel, (ok, error) -> {
                JSObject ret = new JSObject();
                ret.put("ok", ok);
                if (error != null) ret.put("error", error);
                call.resolve(ret);
            });
        } catch (RuntimeException e) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("error", "unavailable");
            call.resolve(ret);
        }
    }

    /** An app event in the phone's notification bar; tapping it opens `route` (AppEventNotifier). */
    @PluginMethod
    public void postAppEvent(PluginCall call) {
        String text = call.getString("text", "");
        String route = call.getString("route", AppEventText.HOME_ROUTE);
        JSObject ret = new JSObject();
        ret.put("posted", AppEventNotifier.post(getContext(), text, route));
        call.resolve(ret);
    }

    /** 🔔 The app events the app hasn't copied into its own list yet, oldest first. */
    @PluginMethod
    public void appEventsPending(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ret.put("events", new com.getcapacitor.JSArray(AppEventLog.pending(getContext()).toString()));
        } catch (org.json.JSONException e) {
            ret.put("events", new com.getcapacitor.JSArray());
        }
        call.resolve(ret);
    }

    /** The app saved these in its 🔔 list - forget them here. */
    @PluginMethod
    public void appEventsAck(PluginCall call) {
        java.util.Set<String> ids = new java.util.HashSet<>(java.util.Arrays.asList(stringArray(call.getData(), "ids")));
        AppEventLog.ack(getContext(), ids);
        call.resolve();
    }

    /** 🆕 Only STAR NET's own release files may be downloaded and installed. */
    private static final String UPDATE_URL_PREFIX = "https://github.com/YAHYASIDE/starnetbroser/releases/download/";

    /** 🆕 Downloads the update APK inside the app (progress: "appUpdateProgress" {percent}) and opens
     * Android's installer - resolves {status: "installing" | "needsPermission"}. */
    @PluginMethod
    public void downloadAppUpdate(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !url.startsWith(UPDATE_URL_PREFIX) || !url.endsWith(".apk")) {
            call.reject("رابط التحديث غير معروف");
            return;
        }
        Context context = getContext().getApplicationContext();
        new Thread(() -> {
            try {
                String status = AppUpdateInstaller.downloadAndInstall(context, url, call.getString("commit"), (percent) -> {
                    JSObject event = new JSObject();
                    event.put("percent", percent);
                    notifyListeners("appUpdateProgress", event);
                });
                JSObject ret = new JSObject();
                ret.put("status", status);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("تعذّر تنزيل التحديث - تحقق من الإنترنت وحاول مرة أخرى");
            }
        }, "starnet-app-update").start();
    }

    /** 📲 Downloads an update in the background (nothing opens): `ready` when its file is here for one-tap install. */
    @PluginMethod
    public void prefetchAppUpdate(PluginCall call) {
        String url = call.getString("url", "");
        String commit = call.getString("commit", "");
        if (url == null || !url.startsWith(UPDATE_URL_PREFIX) || !url.endsWith(".apk") || commit == null || !commit.matches("[0-9a-fA-F]{7,40}")) {
            call.reject("رابط التحديث غير معروف");
            return;
        }
        boolean wifiOnly = Boolean.TRUE.equals(call.getBoolean("wifiOnly", true));
        Context context = getContext().getApplicationContext();
        new Thread(() -> {
            JSObject ret = new JSObject();
            try {
                ret.put("ready", AppUpdateInstaller.prefetch(context, url, commit, wifiOnly));
            } catch (Exception e) {
                ret.put("ready", false);
            }
            call.resolve(ret);
        }, "starnet-app-update-prefetch").start();
    }

    /** 📷 «البحث بصورة» (his Oct 30 2026 ask): the text of a picture (a data URL), read on the phone with ML Kit's
     * bundled Latin model - resolves {text}. */
    @PluginMethod
    public void readImageText(PluginCall call) {
        String data = call.getString("dataUrl", "");
        if (data == null || data.isEmpty()) {
            call.reject("لا توجد صورة");
            return;
        }
        int comma = data.indexOf(',');
        byte[] bytes;
        try {
            bytes = android.util.Base64.decode(comma >= 0 ? data.substring(comma + 1) : data, android.util.Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("الصورة غير صالحة");
            return;
        }
        android.graphics.Bitmap bitmap = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        if (bitmap == null) {
            call.reject("تعذّرت قراءة الصورة");
            return;
        }
        com.google.mlkit.vision.text.TextRecognizer recognizer =
            com.google.mlkit.vision.text.TextRecognition.getClient(com.google.mlkit.vision.text.latin.TextRecognizerOptions.DEFAULT_OPTIONS);
        recognizer
            .process(com.google.mlkit.vision.common.InputImage.fromBitmap(bitmap, 0))
            .addOnSuccessListener(result -> {
                recognizer.close();
                new Thread(() -> {
                    JSObject ret = new JSObject();
                    ret.put("text", String.join("\n", PrintedCode.fix(java.util.Arrays.asList(result.getText().split("\n")), ScreenCodes.read(bitmap))));
                    call.resolve(ret);
                }, "starnet-picture-codes").start();
            })
            .addOnFailureListener(e -> {
                call.reject("تعذّرت قراءة النص من الصورة");
                recognizer.close();
            });
    }

    /** 📥 «لقطات التحويل»: WhatsApp's pictures on this phone (WhatsAppShots.run) - resolves {answer}, never rejects. */
    @PluginMethod
    public void whatsappShots(PluginCall call) {
        WhatsAppShots.run(getContext(), call.getString("op", ""), call.getString("arg", ""), answer -> {
            JSObject ret = new JSObject();
            ret.put("answer", answer);
            call.resolve(ret);
        });
    }

    /** 📌 «خط الرصيد» on the screen's edge and in the fixed notification (MoneyLineService.apply). */
    @PluginMethod
    public void moneyLine(PluginCall call) {
        try {
            call.resolve(JSObject.fromJSONObject(MoneyLineService.apply(getContext(), call.getString("arg", ""))));
        } catch (org.json.JSONException e) {
            call.reject("failed");
        }
    }

    /** 👁 «كلاص»: is the floating button on, and the devices it searches (FloatingAssistantService.apply). */
    @PluginMethod
    public void klasScreen(PluginCall call) {
        try {
            call.resolve(JSObject.fromJSONObject(FloatingAssistantService.apply(getContext(), call.getString("arg", ""))));
        } catch (org.json.JSONException e) {
            call.reject("failed");
        }
    }

    /** 📇 The phone's contacts (PhoneContacts.apply) - resolves {answer}; «ask» opens Android's question, `status` is read again when he comes back. */
    @PluginMethod
    public void phoneContacts(PluginCall call) {
        final String arg = call.getString("arg", "");
        if (arg.contains("\"do\":\"ask\"")) {
            Activity activity = getActivity();
            if (activity != null) activity.runOnUiThread(() -> PhoneContacts.ask(activity));
        }
        final Context context = getContext();
        new Thread(() -> {
            JSObject ret = new JSObject();
            ret.put("answer", PhoneContacts.apply(context, arg));
            call.resolve(ret);
        }, "contacts").start();
    }

    /** 📥 Asks for Android's «الصور» permission; read `status` again when he comes back. */
    @PluginMethod
    public void askPhotoAccess(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) activity.runOnUiThread(() -> WhatsAppShots.ask(activity));
        call.resolve();
    }

    /** The page a 📌 shortcut opened the app on (once), or null. */
    @PluginMethod
    public void takeShortcutRoute(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("route", pendingShortcutRoute);
        pendingShortcutRoute = null;
        call.resolve(ret);
    }

    /** In front, the app answers Telegram itself with live data; behind, TelegramReplyService does. */
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        TelegramReplyService.appVisible = true;
        LinkBackgroundService.appFront = true;
        MoneyLineService.appFront(true);
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        TelegramReplyService.appVisible = false;
        LinkBackgroundService.appFront = false;
        MoneyLineService.appFront(false);
    }

    /** Google Drive (drive.file) access token for the off-phone backup - see DriveAuthorizer.
     * `interactive: false` never shows any Google screen: it fails with DRIVE_CONSENT_REQUIRED
     * instead (used by the automatic daily upload). */
    @PluginMethod
    public void authorizeDrive(PluginCall call) {
        driveAuthorizer.authorizeDrive(getActivity(), call, call.getString("account", ""), call.getBoolean("interactive", true));
    }

    /** 📨 «بريد الرموز»: links the shop's Gmail (read-only) once - the Google screen lets the
     * operator pick the account, and it must be `email` itself (checked against Gmail's profile). */
    @PluginMethod
    public void linkGmailCodes(PluginCall call) {
        String email = call.getString("email", "").trim().toLowerCase(java.util.Locale.ROOT);
        if (email.isEmpty()) {
            call.reject("اكتب بريد Gmail أولاً");
            return;
        }
        driveAuthorizer.authorize(getActivity(), GmailCodes.SCOPE, email, true, "يلزم ربط Gmail", new DriveAuthorizer.TokenCallback() {
            @Override
            public void onToken(String token) {
                telegramExecutor.execute(() -> {
                    try {
                        String account = GmailCodes.profileEmail(GmailCodeFetcher.get(GmailCodes.PROFILE_URL, token));
                        if (!email.equals(account)) {
                            call.reject("اخترت حساباً آخر (" + account + ") - اختر " + email);
                            return;
                        }
                        GmailCodeFetcher.setLinkedEmail(getContext(), email);
                        JSObject ret = new JSObject();
                        ret.put("email", email);
                        call.resolve(ret);
                    } catch (java.io.IOException ex) {
                        call.reject(gmailError(ex));
                    }
                });
            }

            @Override
            public void onError(String message, String code) {
                call.reject(message + " - تأكد أن " + email + " مضاف في إعدادات الهاتف ← الحسابات", code);
            }
        });
    }

    /** Which Gmail «بريد الرموز» is linked to (no `email` when none). */
    @PluginMethod
    public void gmailCodesStatus(PluginCall call) {
        JSObject ret = new JSObject();
        String email = GmailCodeFetcher.linkedEmail(getContext());
        if (email != null) ret.put("email", email); // absent = not linked
        call.resolve(ret);
    }

    @PluginMethod
    public void unlinkGmailCodes(PluginCall call) {
        GmailCodeFetcher.setLinkedEmail(getContext(), null);
        call.resolve();
    }

    // ---- 💳 the card's billing Gmail (the card company's STARLINK payment code) ----

    /** Links the Gmail that receives card verification codes (read-only), through Google's own
     * screen - the account must be on the phone. Used by «أضف البطاقة» to read no-reply's code. */
    @PluginMethod
    public void linkCardGmail(PluginCall call) {
        String email = call.getString("email", "").trim().toLowerCase(java.util.Locale.ROOT);
        if (email.isEmpty()) {
            call.reject("اكتب بريد البطاقة (Gmail) أولاً");
            return;
        }
        driveAuthorizer.authorize(getActivity(), GmailCodes.SCOPE, email, true, "يلزم ربط Gmail", new DriveAuthorizer.TokenCallback() {
            @Override
            public void onToken(String token) {
                telegramExecutor.execute(() -> {
                    try {
                        String account = GmailCodes.profileEmail(GmailCodeFetcher.get(GmailCodes.PROFILE_URL, token));
                        if (!email.equals(account)) {
                            call.reject("اخترت حساباً آخر (" + account + ") - اختر " + email);
                            return;
                        }
                        GmailCodeFetcher.setCardCodeEmail(getContext(), email);
                        JSObject ret = new JSObject();
                        ret.put("email", email);
                        call.resolve(ret);
                    } catch (java.io.IOException ex) {
                        call.reject(gmailError(ex));
                    }
                });
            }

            @Override
            public void onError(String message, String code) {
                call.reject(message + " - تأكد أن " + email + " مضاف في إعدادات الهاتف ← الحسابات", code);
            }
        });
    }

    /** ⏰ The reminders set in devices' browsers (DeviceReminderStore), not done yet - for «⏰ تذكيراتي» and the cards. */
    @PluginMethod
    public void listDeviceReminders(PluginCall call) {
        com.getcapacitor.JSArray list = new com.getcapacitor.JSArray();
        for (org.json.JSONObject r : DeviceReminderStore.list(getContext())) {
            if (r.optLong("done", 0) > 0 || r.optBoolean("shared", false)) continue; // the shared ones: the app's own store has them
            JSObject item = new JSObject();
            item.put("id", r.optString("id"));
            item.put("accountId", r.optString("accountId"));
            item.put("device", r.optString("device"));
            item.put("at", r.optLong("at", 0));
            item.put("note", r.optString("note"));
            item.put("fired", r.optLong("fired", 0) > 0);
            list.put(item);
        }
        JSObject ret = new JSObject();
        ret.put("reminders", list);
        call.resolve(ret);
    }

    /** ⏰ «تم»: the reminder is over (its alarm cancelled if it hasn't rung). */
    /** ⬇️ The chat's picture / voice / file saved on the phone (gallery, music, downloads) - `open` shows it too. */
    @PluginMethod
    public void saveMedia(PluginCall call) {
        String name = call.getString("fileName", "starnet");
        String base64 = call.getString("base64", "");
        byte[] bytes;
        try {
            bytes = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("bad data");
            return;
        }
        String where = ChatMediaSaver.save(getContext(), name, bytes, call.getString("mimeType", ""), Boolean.TRUE.equals(call.getBoolean("open", false)));
        JSObject ret = new JSObject();
        ret.put("saved", where != null);
        ret.put("where", where == null ? "" : where);
        call.resolve(ret);
    }

    /** 📞 An incoming call rings (ringtone + vibration + call notification) until stopCallRing or 45 s. */
    @PluginMethod
    public void ringCall(PluginCall call) {
        CallRinger.ring(getContext(), call.getString("title", "📞 مكالمة صوتية"), call.getString("body", "اضغط للرد"));
        call.resolve();
    }

    @PluginMethod
    public void stopCallRing(PluginCall call) {
        CallRinger.stop(getContext());
        call.resolve();
    }

    /** 📞 During a call: the voice to the loudspeaker or the earpiece; `active` false = back to normal. */
    @PluginMethod
    public void callAudio(PluginCall call) {
        CallRinger.audio(getContext(), Boolean.TRUE.equals(call.getBoolean("active", false)), Boolean.TRUE.equals(call.getBoolean("speaker", false)));
        call.resolve();
    }

    /** 🔴🟡 What the background service watches while the app is closed (AlertWatch): the Firebase, the reps'
     * channels and the team's alerts - `config` empty = nothing. */
    @PluginMethod
    public void setAlertWatch(PluginCall call) {
        String config = call.getString("config", "");
        AlertWatch.configure(getContext(), config);
        boolean running = TelegramReplyService.refresh(getContext());
        JSObject ret = new JSObject();
        ret.put("running", running && TelegramReplyService.shouldRun(getContext()));
        ret.put("readsToday", AlertWatch.readsToday(getContext()));
        call.resolve(ret);
    }

    /** ⏰ A reminder set by the app (his «⏸️ إطفاء 3 أيام» message: tell the customer to turn it on again). */
    @PluginMethod
    public void addDeviceReminder(PluginCall call) {
        Long at = call.getLong("at");
        if (at == null || at <= System.currentTimeMillis()) {
            call.reject("bad time");
            return;
        }
        org.json.JSONObject r = DeviceReminderStore.add(getContext(), call.getString("accountId", ""), call.getString("device", ""), at, call.getString("note", ""));
        if (r == null) {
            call.reject("not saved");
            return;
        }
        DeviceReminderReceiver.schedule(getContext(), r.optString("id"), at);
        JSObject ret = new JSObject();
        ret.put("id", r.optString("id"));
        call.resolve(ret);
    }

    /** ⏰ The team's open reminders (customers and devices): this phone's alarms become exactly these. */
    @PluginMethod
    public void setSharedReminders(PluginCall call) {
        com.getcapacitor.JSArray reminders = call.getArray("reminders");
        DeviceReminderStore.syncShared(getContext(), reminders == null ? new org.json.JSONArray() : reminders);
        call.resolve();
    }

    @PluginMethod
    public void doneDeviceReminder(PluginCall call) {
        String id = call.getString("id", "");
        DeviceReminderReceiver.cancel(getContext(), id);
        DeviceReminderStore.mark(getContext(), id, "done");
        call.resolve();
    }

    @PluginMethod
    public void cardGmailStatus(PluginCall call) {
        JSObject ret = new JSObject();
        String email = GmailCodeFetcher.cardCodeEmail(getContext());
        if (email != null) ret.put("email", email);
        call.resolve(ret);
    }

    /** 🔍 «فحص» (his Oct 30 2026 report): can the app still read the card's Gmail without asking, and when did the
     * last card-code mail arrive there (this week). Never returns or logs a code. */
    @PluginMethod
    public void checkCardGmail(PluginCall call) {
        String email = GmailCodeFetcher.cardCodeEmail(getContext());
        if (email == null) {
            call.reject("لا بريد بطاقة مربوط - اكتب البريد واضغط «ربط Gmail»");
            return;
        }
        DriveAuthorizer.authorizeSilently(getActivity(), GmailCodes.SCOPE, email, new DriveAuthorizer.TokenCallback() {
            @Override
            public void onToken(String token) {
                telegramExecutor.execute(() -> {
                    try {
                        String account = GmailCodes.profileEmail(GmailCodeFetcher.get(GmailCodes.PROFILE_URL, token));
                        if (!email.equals(account)) {
                            call.reject("الإذن لحساب آخر (" + account + ") - اضغط «إعادة الربط» واختر " + email);
                            return;
                        }
                        JSObject ret = new JSObject();
                        ret.put("email", email);
                        java.util.List<String> ids = GmailCodes.parseIds(GmailCodeFetcher.get(GmailCodes.paymentCheckUrl(), token));
                        if (!ids.isEmpty()) {
                            long at = GmailCodes.internalDate(GmailCodeFetcher.get(GmailCodes.messageUrl(ids.get(0)), token));
                            if (at > 0) ret.put("lastCodeMailAt", at);
                        }
                        call.resolve(ret);
                    } catch (java.io.IOException ex) {
                        call.reject(gmailError(ex));
                    }
                });
            }

            @Override
            public void onError(String message, String code) {
                call.reject(DriveAuthorizer.ERROR_CONSENT_REQUIRED.equals(code)
                    ? "انتهى إذن Google لهذا البريد - اضغط «إعادة الربط» ووافق على «قراءة البريد»"
                    : message, code);
            }
        });
    }

    @PluginMethod
    public void unlinkCardGmail(PluginCall call) {
        GmailCodeFetcher.setCardCodeEmail(getContext(), null);
        call.resolve();
    }

    // ---- 🔑 the mails of his KAST / RedotPay codes (CardCodeWatch) ----

    /** The linked mails, those Google stopped, and whether «كلاص» (which reads and shows them) is on. */
    @PluginMethod
    public void cardCodeMails(PluginCall call) {
        java.util.Set<String> lost = CardCodeWatch.lost(getContext());
        JSArray mails = new JSArray();
        for (String email : CardCodeWatch.emails(getContext())) {
            JSObject mail = new JSObject();
            mail.put("email", email);
            mail.put("lost", lost.contains(email));
            mails.put(mail);
        }
        JSObject ret = new JSObject();
        ret.put("mails", mails);
        ret.put("klas", FloatingAssistantService.isRunning());
        ret.put("team", CardCodeCloud.can(getContext()));
        ret.put("shared", CardCodeWatch.isShared(getContext()));
        ret.put("eyes", AssistantAccessibilityService.live() != null);
        call.resolve(ret);
    }

    /** 👥 The other managers' phones see this phone's codes, or not. */
    @PluginMethod
    public void shareCardCodes(PluginCall call) {
        CardCodeWatch.share(getContext(), call.getBoolean("on", true));
        call.resolve();
    }

    /** Links one (read-only), through Google's own screens: no `email` = he picks it from the phone's accounts; with it = its permission again. */
    @PluginMethod
    public void linkCardCodeMail(PluginCall call) {
        String again = call.getString("email", "").trim().toLowerCase(java.util.Locale.ROOT);
        if (!again.isEmpty()) {
            driveAuthorizer.authorize(getActivity(), GmailCodes.SCOPE, again, true, "يلزم ربط Gmail", new DriveAuthorizer.TokenCallback() {
                @Override
                public void onToken(String token) {
                    keepCardCodeMail(call, again, token);
                }

                @Override
                public void onError(String message, String code) {
                    call.reject(message, code);
                }
            });
            return;
        }
        driveAuthorizer.authorizePicked(getActivity(), GmailCodes.SCOPE, "يلزم ربط Gmail", new DriveAuthorizer.PickedCallback() {
            @Override
            public void onToken(String email, String token) {
                keepCardCodeMail(call, email, token);
            }

            @Override
            public void onError(String message, String code) {
                call.reject(message, code);
            }
        });
    }

    private void keepCardCodeMail(PluginCall call, String email, String token) {
        telegramExecutor.execute(() -> {
            try {
                String account = GmailCodes.profileEmail(GmailCodeFetcher.get(GmailCodes.PROFILE_URL, token));
                if (!email.equals(account)) {
                    call.reject("وافقت على حساب آخر (" + account + "). اختر " + email);
                    return;
                }
                CardCodeWatch.link(getContext(), email, true);
                JSObject ret = new JSObject();
                ret.put("email", email);
                call.resolve(ret);
            } catch (java.io.IOException ex) {
                call.reject(gmailError(ex));
            }
        });
    }

    @PluginMethod
    public void unlinkCardCodeMail(PluginCall call) {
        CardCodeWatch.link(getContext(), call.getString("email", ""), false);
        call.resolve();
    }

    /** 🔍 Per mail: can it be read without asking, and when a card's last mail came there (30 days). Never a code. */
    @PluginMethod
    public void checkCardCodeMails(PluginCall call) {
        telegramExecutor.execute(() -> {
            JSArray mails = new JSArray();
            for (String email : CardCodeWatch.emails(getContext())) {
                JSObject mail = new JSObject();
                mail.put("email", email);
                boolean[] ask = new boolean[1];
                String token = DriveAuthorizer.tokenInBackground(getContext(), GmailCodes.SCOPE, email, ask);
                try {
                    if (token == null) mail.put("problem", ask[0] ? "انتهى إذن Google. اضغط «أعد الربط»" : "لا يوجد اتصال الآن");
                    else {
                        java.util.List<String> ids = GmailCodes.parseIds(GmailCodeFetcher.get(GmailCodes.cardCheckUrl(), token));
                        if (!ids.isEmpty()) mail.put("lastAt", GmailCodes.internalDate(GmailCodeFetcher.get(GmailCodes.headUrl(ids.get(0)), token)));
                    }
                } catch (java.io.IOException ex) {
                    mail.put("problem", gmailError(ex));
                }
                mails.put(mail);
            }
            JSObject ret = new JSObject();
            ret.put("mails", mails);
            call.resolve(ret);
        });
    }

    /** «جرّب الإشعار»: a made-up code over the screen. `shown` false = «كلاص» is off. */
    @PluginMethod
    public void tryCardCode(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("shown", FloatingAssistantService.tryCode());
        call.resolve(ret);
    }

    // ---- 📧 a device's own Gmail (Starlink's codes) ----

    /** Links one device's Gmail (read-only), through Google's own screen - the account must be on
     * the phone (Settings → Accounts), which Google's own pages add safely. */
    @PluginMethod
    public void linkDeviceGmail(PluginCall call) {
        String email = call.getString("email", "").trim().toLowerCase(java.util.Locale.ROOT);
        if (email.isEmpty()) {
            call.reject("لا يوجد بريد Gmail لهذا الجهاز");
            return;
        }
        driveAuthorizer.authorize(getActivity(), GmailCodes.SCOPE, email, true, "يلزم ربط Gmail", new DriveAuthorizer.TokenCallback() {
            @Override
            public void onToken(String token) {
                telegramExecutor.execute(() -> {
                    try {
                        String account = GmailCodes.profileEmail(GmailCodeFetcher.get(GmailCodes.PROFILE_URL, token));
                        if (!email.equals(account)) {
                            call.reject("اخترت حساباً آخر (" + account + ") - اختر " + email);
                            return;
                        }
                        GmailCodeFetcher.setDeviceLinked(getContext(), email, true);
                        JSObject ret = new JSObject();
                        ret.put("email", email);
                        call.resolve(ret);
                    } catch (java.io.IOException ex) {
                        call.reject(gmailError(ex));
                    }
                });
            }

            @Override
            public void onError(String message, String code) {
                // DRIVE_AUTH_FAILED: mostly an account Google can't find on this phone.
                call.reject(message, code);
            }
        });
    }

    /** The devices' Gmail addresses linked on this phone. */
    @PluginMethod
    public void deviceGmailStatus(PluginCall call) {
        JSObject ret = new JSObject();
        JSArray emails = new JSArray();
        for (String email : GmailCodeFetcher.linkedDevices(getContext())) emails.put(email);
        ret.put("emails", emails);
        call.resolve(ret);
    }

    @PluginMethod
    public void unlinkDeviceGmail(PluginCall call) {
        GmailCodeFetcher.setDeviceLinked(getContext(), call.getString("email", ""), false);
        call.resolve();
    }

    /** «📧 Gmail» on a card: the newest Starlink code of the last day in that device's Gmail. */
    @PluginMethod
    public void latestDeviceGmailCode(PluginCall call) {
        String email = call.getString("email", "").trim().toLowerCase(java.util.Locale.ROOT);
        DriveAuthorizer.authorizeSilently(getActivity(), GmailCodes.SCOPE, email, new DriveAuthorizer.TokenCallback() {
            @Override
            public void onToken(String token) {
                telegramExecutor.execute(() -> {
                    try {
                        String code = GmailCodeFetcher.newestStarlinkCode(token, System.currentTimeMillis() - 24L * 60 * 60 * 1000, null);
                        JSObject ret = new JSObject();
                        if (code != null) ret.put("code", code); // absent = no Starlink code today
                        call.resolve(ret);
                    } catch (java.io.IOException ex) {
                        call.reject(gmailError(ex));
                    }
                });
            }

            @Override
            public void onError(String message, String code) {
                call.reject("NOT_LINKED", code);
            }
        });
    }

    /** Android's own «إضافة حساب Google» screen (Google's sign-in, not the app's). */
    @PluginMethod
    public void openAddGoogleAccount(PluginCall call) {
        try {
            android.content.Intent intent = new android.content.Intent(android.provider.Settings.ACTION_ADD_ACCOUNT);
            intent.putExtra(android.provider.Settings.EXTRA_ACCOUNT_TYPES, new String[] {"com.google"});
            intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("افتح إعدادات الهاتف ← الحسابات ← إضافة حساب ← Google");
        }
    }

    /** «🔍 جرّب»: the newest code of the last day in the linked Gmail (no `code` when none). */
    @PluginMethod
    public void latestGmailCode(PluginCall call) {
        DriveAuthorizer.authorizeSilently(getActivity(), GmailCodes.SCOPE, GmailCodeFetcher.linkedEmail(getContext()), new DriveAuthorizer.TokenCallback() {
            @Override
            public void onToken(String token) {
                telegramExecutor.execute(() -> {
                    try {
                        String code = GmailCodeFetcher.newestCode(token, System.currentTimeMillis() - 24L * 60 * 60 * 1000);
                        JSObject ret = new JSObject();
                        if (code != null) ret.put("code", code); // absent = no code today
                        call.resolve(ret);
                    } catch (java.io.IOException ex) {
                        call.reject(gmailError(ex));
                    }
                });
            }

            @Override
            public void onError(String message, String code) {
                call.reject("اربط Gmail الرموز أولاً", code);
            }
        });
    }

    private static String gmailError(java.io.IOException ex) {
        if (ex instanceof GmailCodeFetcher.HttpError && ((GmailCodeFetcher.HttpError) ex).status == 403) {
            return "Gmail رفض الطلب (403) - فعّل Gmail API في مشروع Google Cloud";
        }
        return "تعذر الاتصال بـ Gmail: " + ex.getMessage();
    }

    @PluginMethod
    public void clearDriveToken(PluginCall call) {
        String token = call.getString("accessToken");
        if (token == null || token.isEmpty()) {
            call.resolve();
            return;
        }
        driveAuthorizer.clearToken(getContext(), call, token);
    }

    /**
     * Called by AccountBrowserActivity after a successful "تحديث من Starlink" tap, once the
     * result is already durably staged in PendingSyncStore (see that class). This live event is
     * only a best-effort fast path for when the app's Bridge/WebView happens to be attached and
     * resumed right now - notifyListeners() silently drops the event otherwise, so
     * listPendingAccountSyncs() (drained on app open/resume) is what actually guarantees
     * delivery. `syncId` lets the web UI acknowledge this exact record (ackPendingAccountSyncs)
     * however it was received, live or via the pending list, without ever double-applying it.
     */
    public static void emitAccountDataSynced(String syncId, String accountId, JSObject fields) {
        LocalBrowserPlugin instance = activeInstance != null ? activeInstance.get() : null;
        if (instance == null) {
            return;
        }
        JSObject event = new JSObject();
        event.put("syncId", syncId);
        event.put("accountId", accountId);
        event.put("fields", fields);
        instance.notifyListeners(EVENT_ACCOUNT_DATA_SYNCED, event);
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("supported", isMultiProfileSupported());
        call.resolve(ret);
    }

    @PluginMethod
    public void openAccountBrowser(PluginCall call) {
        String accountId = call.getString("accountId");
        if (accountId == null || accountId.trim().isEmpty()) {
            call.reject("accountId is required");
            return;
        }

        if (!isMultiProfileSupported()) {
            call.reject("هذا الجهاز لا يدعم المتصفحات المستقلة", ERROR_CODE_UNSUPPORTED);
            return;
        }

        Intent intent;
        try {
            intent = accountBrowserIntent(accountId, call.getData());
        } catch (InvalidUrlException ex) {
            call.reject(ex.getMessage(), ERROR_CODE_INVALID_URL);
            return;
        } catch (RuntimeException ex) {
            call.reject("Invalid accountId: " + ex.getMessage());
            return;
        }
        // 👆 a repeated tap while it is still opening is ignored; an open one comes to the front (LaunchGate)
        if (!LaunchGate.mayOpen("account:" + accountId, SystemClock.elapsedRealtime())) {
            call.resolve();
            return;
        }
        getActivity().startActivity(intent);
        call.resolve();
    }

    /** A JS string[] option (empty when absent) - the passwords «📧 البريد» offers. */
    private static String[] stringArray(JSObject options, String key) {
        org.json.JSONArray array = options.optJSONArray(key);
        if (array == null) return new String[0];
        List<String> values = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            String value = array.optString(i, "");
            if (!value.isEmpty()) values.add(value);
        }
        return values.toArray(new String[0]);
    }

    /** Thrown by accountBrowserIntent for a start URL other than the real Starlink site. */
    private static final class InvalidUrlException extends RuntimeException {
        InvalidUrlException(String message) {
            super(message);
        }
    }

    /** The device's Starlink browser, opened with these options (openAccountBrowser's, or the
     * «تفعيل Starlink» that follows a new email in «إنشاء حساب جديد»). */
    private Intent accountBrowserIntent(String accountId, JSObject options) {
        String profileName = ProfileNaming.profileNameFor(accountId);

        String accountName = options.getString("accountName", accountId);
        String url = options.getString("url", DEFAULT_URL);

        // The caller (JS running in the app's WebView) is not trusted to pick where this
        // isolated, cookie-bearing browser navigates: only the real Starlink portal over HTTPS
        // is allowed, never http/file/javascript or an arbitrary host.
        if (!AllowedUrl.isAllowed(url)) {
            throw new InvalidUrlException("Only https://starlink.com (or a subdomain) is allowed as the initial URL");
        }

        Context context = getContext();
        Intent intent = new Intent(context, AccountBrowserActivity.class);
        intent.putExtra(AccountBrowserActivity.EXTRA_PROFILE_NAME, profileName);
        intent.putExtra(AccountBrowserActivity.EXTRA_ACCOUNT_ID, accountId);
        intent.putExtra(AccountBrowserActivity.EXTRA_ACCOUNT_NAME, accountName);
        intent.putExtra(AccountBrowserActivity.EXTRA_URL, url);
        // Optional login autofill (only ever typed into empty Starlink login fields, never logged).
        String loginEmail = options.getString("loginEmail");
        String loginPassword = options.getString("loginPassword");
        if (loginEmail != null && !loginEmail.trim().isEmpty()) intent.putExtra(AccountBrowserActivity.EXTRA_LOGIN_EMAIL, loginEmail);
        if (loginPassword != null && !loginPassword.isEmpty()) intent.putExtra(AccountBrowserActivity.EXTRA_LOGIN_PASSWORD, loginPassword);
        String mailPassword = options.getString("mailPassword");
        if (mailPassword != null && !mailPassword.isEmpty()) intent.putExtra(AccountBrowserActivity.EXTRA_MAIL_PASSWORD, mailPassword);
        String[] mailSuggestions = stringArray(options, "mailSuggestions");
        if (mailSuggestions.length > 0) intent.putExtra(AccountBrowserActivity.EXTRA_MAIL_SUGGESTIONS, mailSuggestions);
        // 💱 the app's rates for the balance strip's أوقية / سيفا (numbers only, nothing secret)
        String balanceRates = options.getString("balanceRates");
        if (balanceRates != null && !balanceRates.isEmpty() && balanceRates.length() < 20000) intent.putExtra(AccountBrowserActivity.EXTRA_BALANCE_RATES, balanceRates);
        // ⏳ the device's last charge (price + currency) for «شحن بانتظار الفاتورة»
        String chargeDefault = options.getString("chargeDefault");
        if (chargeDefault != null && !chargeDefault.isEmpty() && chargeDefault.length() < 200) intent.putExtra(AccountBrowserActivity.EXTRA_CHARGE_DEFAULT, chargeDefault);
        // 📸 the device's customer, for the ready messages with a screenshot (his name and number only)
        String customerName = options.getString("customerName");
        String customerPhone = options.getString("customerPhone");
        if (customerName != null && !customerName.trim().isEmpty()) intent.putExtra(AccountBrowserActivity.EXTRA_CUSTOMER_NAME, customerName.trim());
        if (customerPhone != null && !customerPhone.trim().isEmpty()) intent.putExtra(AccountBrowserActivity.EXTRA_CUSTOMER_PHONE, customerPhone.trim());
        // 📨 his ready messages as edited in Settings (the browser falls back to ShotMessages)
        String customerMessages = options.getString("customerMessages");
        if (customerMessages != null && customerMessages.length() < 60000) intent.putExtra(AccountBrowserActivity.EXTRA_CUSTOMER_MESSAGES, customerMessages);
        // 🚨 the device's persistent alerts (ids, texts, authors) and a rep's phone (read-only, no 🛑 STOP)
        String deviceAlerts = options.getString("deviceAlerts");
        if (deviceAlerts != null && !deviceAlerts.isEmpty() && deviceAlerts.length() < 20000) intent.putExtra(AccountBrowserActivity.EXTRA_DEVICE_ALERTS, deviceAlerts);
        if (Boolean.TRUE.equals(options.getBoolean("repMode", false))) intent.putExtra(AccountBrowserActivity.EXTRA_REP_MODE, true);
        String mailRecovery = options.getString("mailRecoveryEmail");
        if (mailRecovery != null && !mailRecovery.trim().isEmpty()) intent.putExtra(AccountBrowserActivity.EXTRA_MAIL_RECOVERY, mailRecovery.trim());
        // A distinct Uri per account (never loaded/navigated to - AccountBrowserActivity only
        // ever reads EXTRA_URL for that) is what makes each account its own separate "document"
        // task in Recents (see documentLaunchMode="intoExisting" on this Activity in the
        // manifest) - two different accounts get two independently split-screenable windows,
        // while reopening the SAME account brings its own already-open one back to front instead
        // of spawning a duplicate (the already-open one gets onNewIntent). Never add
        // FLAG_ACTIVITY_MULTIPLE_TASK here: it makes a NEW window on every launch - several sessions
        // of one device at once (his Dec 2026 report).
        intent.setData(Uri.parse("starnet-account://" + Uri.encode(accountId)));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_DOCUMENT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        // 🤖 The Starlink sign-in pressed through by itself (after the automatic mailbox sign-in).
        if (options.optBoolean("autoLogin", false)) intent.putExtra(AccountBrowserActivity.EXTRA_AUTO_LOGIN, true);
        // 🛑 «إلغاء الاشتراك» (the operator pressed the card's button and confirmed).
        String cancelReason = options.getString("cancelSubscriptionReason");
        if (cancelReason != null && !cancelReason.trim().isEmpty()) intent.putExtra(AccountBrowserActivity.EXTRA_CANCEL_REASON, cancelReason.trim());
        // 🔄 «تحديث من Starlink» / «مزامنة الآن»: «مزامنة» by itself, then back to the app.
        if (options.optBoolean("autoSync", false)) {
            intent.putExtra(AccountBrowserActivity.EXTRA_AUTO_SYNC, true);
            String autoSyncLabel = options.getString("autoSyncLabel");
            if (autoSyncLabel != null) intent.putExtra(AccountBrowserActivity.EXTRA_AUTO_SYNC_LABEL, autoSyncLabel);
            if (options.optBoolean("autoSyncHomeOnly", false)) intent.putExtra(AccountBrowserActivity.EXTRA_AUTO_SYNC_HOME_ONLY, true);
        }
        JSObject activation = options.getJSObject("activation");
        if (activation != null) {
            intent.putExtra(AccountBrowserActivity.EXTRA_ACTIVATION_KIT, activation.getString("kit"));
            intent.putExtra(AccountBrowserActivity.EXTRA_ACTIVATION_FIRST_NAME, activation.getString("firstName"));
            intent.putExtra(AccountBrowserActivity.EXTRA_ACTIVATION_LAST_NAME, activation.getString("lastName"));
            intent.putExtra(AccountBrowserActivity.EXTRA_ACTIVATION_EMAIL, activation.getString("email"));
            intent.putExtra(AccountBrowserActivity.EXTRA_ACTIVATION_PHONE, activation.getString("phone"));
        }
        return intent;
    }

    /** 📧 البريد: the device's own mailbox in its own isolated profile (MailBrowserActivity). */
    @PluginMethod
    public void openMailBrowser(PluginCall call) {
        String accountId = call.getString("accountId");
        if (accountId == null || accountId.trim().isEmpty()) {
            call.reject("accountId is required");
            return;
        }
        // 👆 a repeated tap on «البريد» opens one mailbox, not one per tap (LaunchGate)
        if (!LaunchGate.mayOpen("mail:" + accountId, SystemClock.elapsedRealtime())) {
            call.resolve();
            return;
        }
        if (!isMultiProfileSupported()) {
            call.reject("هذا الجهاز لا يدعم المتصفحات المستقلة", ERROR_CODE_UNSUPPORTED);
            return;
        }
        try {
            JSObject signup = call.getObject("signup");
            if (signup == null) {
                // 🤖 With `auto`: signs in by itself, then `then` (the device's Starlink browser).
                JSObject then = call.getObject("then");
                MailBrowserActivity.open(getActivity(), accountId, call.getString("accountName", accountId),
                    call.getString("email"), call.getString("password"), stringArray(call.getData(), "suggestions"),
                    call.getString("recoveryEmail"), Boolean.TRUE.equals(call.getBoolean("auto", false)),
                    then != null ? accountBrowserIntent(accountId, then) : null);
            } else {
                // 🆕 «إنشاء حساب جديد»: Microsoft's signup instead of the inbox, then «تفعيل Starlink».
                Intent intent = MailBrowserActivity.intentFor(getActivity(), accountId, call.getString("accountName", accountId),
                    call.getString("email"), call.getString("password"));
                JSObject then = call.getObject("then");
                MailBrowserActivity.asSignup(intent, signup.getString("firstName"), signup.getString("lastName"), signup.getString("recoveryEmail"),
                    then != null ? accountBrowserIntent(accountId, then) : null);
                getActivity().startActivity(intent);
            }
        } catch (RuntimeException ex) {
            call.reject("تعذر فتح البريد: " + ex.getMessage());
            return;
        }
        call.resolve();
    }

    // ---- 💳 KAST card mail (KastWatch) ----

    /** The devices' expected Starlink amounts and cards, for guessing which device a refused
     * payment was; also starts the hourly check. */
    @PluginMethod
    public void kastSetDevices(PluginCall call) {
        com.getcapacitor.JSArray devices = call.getArray("devices");
        KastWatch.setDevices(getContext(), devices == null ? "[]" : devices.toString());
        KastWatchWorker.schedule(getContext());
        call.resolve();
    }

    /** One check now (the app just opened). */
    @PluginMethod
    public void kastCheckNow(PluginCall call) {
        KastWatchWorker.checkNow(getContext());
        call.resolve();
    }

    /** 💳 Whether «Notification access» is on (the KAST app's notifications are read). */
    @PluginMethod
    public void kastNotificationsStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("enabled", KastNotificationListener.isEnabled(getContext()));
        ret.put("connected", KastNotificationListener.isConnected());
        ret.put("lastSeenAt", KastNotificationListener.lastSeenAt(getContext()));
        BankWatchService.refresh(getContext());
        call.resolve(ret);
    }

    /** ⏯️ «قراءة إشعارات KAST»: {on} sets it, nothing only asks. The banks and WhatsApp are never touched by it. */
    @PluginMethod
    public void kastReading(PluginCall call) {
        Boolean on = call.getBoolean("on");
        if (on != null) KastWatch.setReading(getContext(), on);
        JSObject ret = new JSObject();
        ret.put("on", KastWatch.reading(getContext()));
        call.resolve(ret);
    }

    /** 🔄 «أعد تشغيل القارئ»: turns the notification reader off and on, then says after 3 s
     * whether Android bound it again. */
    @PluginMethod
    public void restartNotificationReader(PluginCall call) {
        final android.content.Context context = getContext();
        KastNotificationListener.forceRebind(context);
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            KastNotificationListener.rescan(context);
            JSObject ret = new JSObject();
            ret.put("enabled", KastNotificationListener.isEnabled(context));
            ret.put("connected", KastNotificationListener.isConnected());
            ret.put("lastSeenAt", KastNotificationListener.lastSeenAt(context));
            call.resolve(ret);
        }, 3000L);
    }

    /** Opens Android's «Notification access» screen, where the operator turns it on. */
    @PluginMethod
    public void openKastNotificationAccess(PluginCall call) {
        try {
            Intent intent = new Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("تعذر فتح إعدادات الإشعارات");
        }
    }

    /** The KAST events (dollars received, Starlink payments) the app hasn't saved yet. */
    @PluginMethod
    public void kastPendingDeposits(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ret.put("deposits", new com.getcapacitor.JSArray(KastWatch.pendingDeposits(getContext()).toString()));
        } catch (org.json.JSONException e) {
            ret.put("deposits", new com.getcapacitor.JSArray());
        }
        call.resolve(ret);
    }

    /** The app saved these deposits (in its own store) - forget them here. */
    @PluginMethod
    public void kastAckDeposits(PluginCall call) {
        java.util.Set<String> ids = new java.util.HashSet<>(java.util.Arrays.asList(stringArray(call.getData(), "ids")));
        KastWatch.ackDeposits(getContext(), ids);
        call.resolve();
    }

    // ---- 💳 payment cards for filling Starlink's card form (CardFillController) ----

    /** The operator's cards as the device browser's picker shows them: [{label, payload}]. */
    @PluginMethod
    public void setFillCards(PluginCall call) {
        com.getcapacitor.JSArray cards = call.getArray("cards");
        CardFillStore.save(getContext(), cards == null ? new org.json.JSONArray() : cards);
        call.resolve();
    }

    // ---- 🏦 bank / wallet notifications (BankNotice) ----

    /** The bank / wallet notifications the app hasn't saved as suggestions yet, oldest first. */
    @PluginMethod
    public void bankPendingNotices(PluginCall call) {
        // The app is open: make sure the reader is connected, pick up the bank notifications still
        // on the screen, and keep the permanent «يقرأ إشعارات البنوك» notification running.
        KastNotificationListener.rescan(getContext());
        BankWatchService.refresh(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("notices", new com.getcapacitor.JSArray(BankNoticeStore.pending(getContext()).toString()));
        } catch (org.json.JSONException e) {
            ret.put("notices", new com.getcapacitor.JSArray());
        }
        call.resolve(ret);
    }

    /** The app saved these (in its own store) - forget them here. */
    @PluginMethod
    public void bankAckNotices(PluginCall call) {
        java.util.Set<String> ids = new java.util.HashSet<>(java.util.Arrays.asList(stringArray(call.getData(), "ids")));
        BankNoticeStore.ack(getContext(), ids);
        call.resolve();
    }

    // ---- 💬 WhatsApp Business (WhatsAppMessage / WhatsAppStore) ----

    /** The customers' messages with an email the app hasn't made devices of yet, oldest first. */
    @PluginMethod
    public void whatsappPending(PluginCall call) {
        KastNotificationListener.ensureConnected(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("messages", new com.getcapacitor.JSArray(WhatsAppStore.pending(getContext()).toString()));
        } catch (org.json.JSONException e) {
            ret.put("messages", new com.getcapacitor.JSArray());
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void whatsappAck(PluginCall call) {
        java.util.Set<String> ids = new java.util.HashSet<>(java.util.Arrays.asList(stringArray(call.getData(), "ids")));
        WhatsAppStore.ack(getContext(), ids);
        call.resolve();
    }

    /** Each registered customer's ready answer ({"20000001": "…"}) and whether answering is on. */
    @PluginMethod
    public void whatsappSetup(PluginCall call) {
        String answers = call.getString("answers");
        WhatsAppStore.setup(getContext(), answers, Boolean.TRUE.equals(call.getBoolean("enabled", false)));
        call.resolve();
    }

    // ---- 🤖 «وكيل واتساب» (WhatsAppAgentRules) ----

    /** On, everyone or only his test numbers, and the reps' numbers (never answered). */
    @PluginMethod
    public void whatsappAgentSetup(PluginCall call) {
        com.getcapacitor.JSArray numbers = call.getArray("numbers");
        com.getcapacitor.JSArray reps = call.getArray("repKeys");
        WhatsAppStore.agentSetup(getContext(), Boolean.TRUE.equals(call.getBoolean("on", false)), Boolean.TRUE.equals(call.getBoolean("everyone", false)),
            numbers == null ? null : numbers.toString(), reps == null ? null : reps.toString());
        call.resolve();
    }

    /** The messages waiting for the agent's answer, oldest first. */
    @PluginMethod
    public void whatsappAgentPending(PluginCall call) {
        KastNotificationListener.ensureConnected(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("messages", new com.getcapacitor.JSArray(WhatsAppStore.agentInbox(getContext()).toString()));
        } catch (org.json.JSONException e) {
            ret.put("messages", new com.getcapacitor.JSArray());
        }
        call.resolve(ret);
    }

    /** 🤖 The agent's pack for answering while the app is closed (WhatsAppAgentNative) - phone-only. */
    @PluginMethod
    public void whatsappAgentPack(PluginCall call) {
        WhatsAppStore.agentSetPack(getContext(), call.getString("pack", ""));
        call.resolve();
    }

    /** 🤖 «I'm here»: the app answers the waiting messages itself for the next few seconds. */
    @PluginMethod
    public void whatsappAgentHeartbeat(PluginCall call) {
        // `away`: the app left the screen - the reader answers from now on
        WhatsAppStore.agentHeartbeat(getContext(), Boolean.TRUE.equals(call.getBoolean("away", false)) ? 0L : System.currentTimeMillis());
        call.resolve();
    }

    /** 🤖 What the reader answered while the app was closed - taken (and forgotten here). */
    @PluginMethod
    public void whatsappAgentTakeNative(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ret.put("entries", new com.getcapacitor.JSArray(WhatsAppStore.agentTakeNativeLog(getContext()).toString()));
        } catch (org.json.JSONException e) {
            ret.put("entries", new com.getcapacitor.JSArray());
        }
        call.resolve(ret);
    }

    /** 🔍 The last WhatsApp message the reader saw and why the agent took / left it (null `seen` = none yet). */
    @PluginMethod
    public void whatsappAgentLastSeen(PluginCall call) {
        JSObject ret = new JSObject();
        // 🔋 a locked phone answers only when Android lets STAR NET run without battery limits
        ret.put("batteryUnrestricted", isIgnoringBatteryOptimizations());
        org.json.JSONObject seen = WhatsAppStore.agentLastSeen(getContext());
        if (seen != null) {
            try {
                ret.put("seen", JSObject.fromJSONObject(seen));
            } catch (org.json.JSONException ignored) {
                // no line
            }
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void whatsappAgentAck(PluginCall call) {
        java.util.Set<String> ids = new java.util.HashSet<>(java.util.Arrays.asList(stringArray(call.getData(), "ids")));
        WhatsAppStore.agentAck(getContext(), ids);
        call.resolve();
    }

    /** The agent's answer to one message, through its notification's «رد». */
    @PluginMethod
    public void whatsappAgentReply(PluginCall call) {
        boolean sent = KastNotificationListener.agentReply(getContext(), call.getString("id", ""), call.getString("key"), call.getString("text", ""));
        JSObject ret = new JSObject();
        ret.put("sent", sent);
        call.resolve(ret);
    }

    /** Reading on, answering on, and the last answers sent. */
    @PluginMethod
    public void whatsappStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("access", KastNotificationListener.isEnabled(getContext()));
        ret.put("enabled", WhatsAppStore.enabled(getContext()));
        try {
            ret.put("log", new com.getcapacitor.JSArray(WhatsAppStore.log(getContext()).toString()));
        } catch (org.json.JSONException e) {
            ret.put("log", new com.getcapacitor.JSArray());
        }
        call.resolve(ret);
    }

    /** The devices whose mailbox (📧 البريد) is signed in on this phone - id, email, since when. */
    @PluginMethod
    public void listMailSessions(PluginCall call) {
        com.getcapacitor.JSArray sessions = new com.getcapacitor.JSArray();
        for (java.util.Map.Entry<String, String[]> entry : MailSessionStore.all(getContext()).entrySet()) {
            JSObject item = new JSObject();
            item.put("accountId", entry.getKey());
            item.put("email", entry.getValue()[1]);
            long at = 0;
            try {
                at = Long.parseLong(entry.getValue()[0]);
            } catch (NumberFormatException ignored) {
                // an unreadable time stays 0
            }
            item.put("signedInAt", at);
            sessions.put(item);
        }
        JSObject ret = new JSObject();
        ret.put("sessions", sessions);
        call.resolve(ret);
    }

    @PluginMethod
    public void deleteAccountSession(PluginCall call) {
        String accountId = call.getString("accountId");
        if (accountId == null || accountId.trim().isEmpty()) {
            call.reject("accountId is required");
            return;
        }

        if (!isMultiProfileSupported()) {
            JSObject ret = new JSObject();
            ret.put("deleted", false);
            call.resolve(ret);
            return;
        }

        String profileName;
        try {
            profileName = ProfileNaming.profileNameFor(accountId);
        } catch (RuntimeException ex) {
            call.reject("Invalid accountId: " + ex.getMessage());
            return;
        }

        mainHandler.post(() -> {
            // The device's mailbox profile (📧 البريد) goes with it - best effort, it may never
            // have been opened.
            MailSessionStore.markSignedOut(getContext(), accountId);
            try {
                ProfileStore.getInstance().deleteProfile(ProfileNaming.mailProfileNameFor(accountId));
            } catch (RuntimeException ignored) {
                // never opened / still open
            }
            boolean deleted;
            try {
                deleted = ProfileStore.getInstance().deleteProfile(profileName);
            } catch (RuntimeException ex) {
                // Profile never existed, is the (unreachable, per ProfileNaming) default profile,
                // or still has a live WebView attached. Report "nothing deleted" instead of
                // crashing - the account is already gone from STAR NET either way by then.
                deleted = false;
            }
            JSObject ret = new JSObject();
            ret.put("deleted", deleted);
            call.resolve(ret);
        });
    }

    /**
     * Every "تحديث من Starlink" result not yet acknowledged by the web UI, oldest first. Callers
     * are expected to drain this on app open and on every resume - not just rely on the live
     * accountDataSynced event, which is lost whenever this Activity's Bridge/WebView wasn't
     * attached and resumed at the moment AccountBrowserActivity fired it.
     */
    /** 🔄 Background sync needs «الظهور فوق التطبيقات» (BackgroundSyncService). */
    @PluginMethod
    public void backgroundSyncStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("canRun", BackgroundSyncService.canRun(getContext()));
        call.resolve(ret);
    }

    /** Opens Android's «الظهور فوق التطبيقات» page for STAR NET. */
    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        try {
            Intent intent = new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("تعذر فتح الإعدادات");
        }
    }

    /** 🔄 «مزامنة الآن» in the background: these devices, one after another (BackgroundSyncService). */
    @PluginMethod
    public void startBackgroundSync(PluginCall call) {
        JSArray accounts = call.getArray("accounts");
        if (accounts == null || accounts.length() == 0) {
            call.reject("لا أجهزة");
            return;
        }
        String[] ids = new String[accounts.length()];
        String[] names = new String[accounts.length()];
        for (int i = 0; i < accounts.length(); i++) {
            JSONObject account = accounts.optJSONObject(i);
            ids[i] = account != null ? account.optString("accountId", null) : null;
            names[i] = account != null ? account.optString("accountName", "") : "";
        }
        JSObject ret = new JSObject();
        if (!BackgroundSyncService.canRun(getContext())) {
            ret.put("started", false);
            call.resolve(ret);
            return;
        }
        BackgroundSyncService.start(getContext(), ids, names, call.getString("label", ""), Boolean.TRUE.equals(call.getBoolean("travelCheck", false)));
        ret.put("started", true);
        call.resolve(ret);
    }

    /**
     * 🔑 «أعد تسجيل الدخول تلقائيًا» (SignInRunService). `accounts`: [{accountId, accountName, email, password}] - kept in memory for the run,
     * never written or logged. `started` false with `reason`: overlay (the «الظهور فوق التطبيقات» permission), gmail («بريد الرموز» not linked),
     * domain (an address is not on his domain), unsupported, busy (a run is on).
     */
    @PluginMethod
    public void startSignInRun(PluginCall call) {
        JSArray accounts = call.getArray("accounts");
        List<SignInRunService.Job> jobs = new ArrayList<>();
        String reason = null;
        for (int i = 0; accounts != null && i < accounts.length(); i++) {
            JSONObject one = accounts.optJSONObject(i);
            if (one == null) continue;
            String id = one.optString("accountId", "");
            String email = one.optString("email", "");
            String password = one.optString("password", "");
            if (id.isEmpty() || email.isEmpty() || password.isEmpty()) continue;
            if (!ForwardedMail.isForwarded(getContext(), email)) reason = "domain";
            jobs.add(new SignInRunService.Job(id, one.optString("accountName", ""), email, password));
        }
        if (jobs.isEmpty()) {
            call.reject("لا أجهزة");
            return;
        }
        if (!isMultiProfileSupported()) reason = "unsupported";
        else if (!BackgroundSyncService.canRun(getContext())) reason = "overlay";
        else if (GmailCodeFetcher.linkedEmail(getContext()) == null) reason = "gmail";
        else if (SignInRunService.isRunning()) reason = "busy";
        JSObject ret = new JSObject();
        if (reason != null) {
            ret.put("started", false);
            ret.put("reason", reason);
            call.resolve(ret);
            return;
        }
        boolean trial = Boolean.TRUE.equals(call.getBoolean("trial", false));
        String extra = call.getString("extra", "");
        mainHandler.post(() -> {
            try {
                SignInRunService.start(getContext(), jobs, trial, extra);
                ret.put("started", true);
            } catch (RuntimeException refused) {
                ret.put("started", false);
                ret.put("reason", "refused");
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void stopSignInRun(PluginCall call) {
        SignInRunService.stopRun(getContext());
        call.resolve();
    }

    /** Where the run is, each device's end, and the devices signed in lately - as one JSON text (SignInRunStore.json). */
    @PluginMethod
    public void signInRun(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("json", SignInRunStore.json(getContext()));
        call.resolve(ret);
    }

    static final String EVENT_SIGN_IN_RUN = "signInRun";

    /** The run moved (a device ended, a rest, the end): the open app reads signInRun() again. */
    static void emitSignInRun() {
        LocalBrowserPlugin instance = activeInstance != null ? activeInstance.get() : null;
        if (instance != null) instance.notifyListeners(EVENT_SIGN_IN_RUN, new JSObject());
    }

    /** 📮 «بريد على نطاقي»: the domain whose addresses are forwarded to «بريد الرموز» ("" = none). */
    @PluginMethod
    public void setMailDomain(PluginCall call) {
        ForwardedMail.setDomain(getContext(), call.getString("domain", ""));
        JSObject ret = new JSObject();
        ret.put("domain", ForwardedMail.domain(getContext()));
        call.resolve(ret);
    }

    /** ⏰ «مزامنات مجدولة»: his choices from the settings; (re)schedules the morning and night runs. */
    @PluginMethod
    public void setLinkBackground(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        if (on) LinkBackgroundService.start(getContext());
        else LinkBackgroundService.stop(getContext());
        JSObject ret = new JSObject();
        ret.put("running", on && LinkBackgroundService.isRunning());
        call.resolve(ret);
    }

    @PluginMethod
    public void setScheduledSyncs(PluginCall call) {
        ScheduledSyncStore.save(
            getContext(),
            Boolean.TRUE.equals(call.getBoolean("morning", false)),
            call.getInt("morningHour", ScheduledSyncStore.DEFAULT_MORNING_HOUR),
            Boolean.TRUE.equals(call.getBoolean("payment", false)),
            Boolean.TRUE.equals(call.getBoolean("retry", false)),
            Boolean.TRUE.equals(call.getBoolean("night", false)),
            call.getInt("nightHour", ScheduledSyncStore.DEFAULT_NIGHT_HOUR)
        );
        ScheduledSyncWorker.apply(getContext());
        call.resolve();
    }

    /** 🔁 The visible chain stopped on a 429: these devices are tried again by themselves after the
     * cooldown (in the background). `minutes` = when, or 0 when it isn't retried. */
    @PluginMethod
    public void scheduleSyncRetry(PluginCall call) {
        JSArray accounts = call.getArray("accounts");
        String label = call.getString("label", "");
        String mode = Boolean.TRUE.equals(call.getBoolean("travelCheck", false)) ? ScheduledSyncStore.MODE_TRAVEL : ScheduledSyncStore.MODE_SYNC;
        List<ScheduledSyncStore.Pending> left = new ArrayList<>();
        if (accounts != null) {
            for (int i = 0; i < accounts.length(); i++) {
                JSONObject account = accounts.optJSONObject(i);
                String id = account != null ? account.optString("accountId", "") : "";
                if (!id.isEmpty()) left.add(new ScheduledSyncStore.Pending(id, account.optString("accountName", ""), mode, label));
            }
        }
        long delay = ScheduledSyncWorker.scheduleRetry(getContext(), left);
        JSObject ret = new JSObject();
        ret.put("minutes", delay < 0 ? 0 : (int) ((delay + 59_999) / 60_000));
        call.resolve(ret);
    }

    /** ⏳ A charge recorded before its invoice came down: the device is synced in the background
     * after each delay (ms) until the app fills its D (web lib/awaitingBill.ts). */
    @PluginMethod
    public void scheduleBillCheck(PluginCall call) {
        String id = call.getString("accountId", "");
        JSArray delays = call.getArray("delaysMs");
        if (id == null || id.isEmpty() || delays == null) {
            call.reject("accountId and delaysMs are required");
            return;
        }
        long[] ms = new long[delays.length()];
        for (int i = 0; i < ms.length; i++) ms[i] = delays.optLong(i, 0);
        ScheduledSyncWorker.scheduleBillChecks(getContext(), id, call.getString("accountName", ""), ms);
        call.resolve();
    }

    @PluginMethod
    public void cancelBillCheck(PluginCall call) {
        String id = call.getString("accountId", "");
        if (id != null && !id.isEmpty()) ScheduledSyncWorker.cancelBillChecks(getContext(), id);
        call.resolve();
    }

    @PluginMethod
    public void stopBackgroundSync(PluginCall call) {
        Intent intent = new Intent(getContext(), BackgroundSyncService.class).setAction(BackgroundSyncService.ACTION_STOP);
        try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) getContext().startForegroundService(intent);
            else getContext().startService(intent);
        } catch (RuntimeException ignored) {
            // not running
        }
        call.resolve();
    }

    /** 🔄 How each auto-sync ended since the last call (AutoSyncResults) - and forgets them. */
    @PluginMethod
    public void takeAutoSyncResults(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("results", AutoSyncResults.take(getContext()));
        call.resolve(ret);
    }

    /** 🔑 The devices' details «بوت الأكواد» sends with each code: {devices: {accountId: {name, client, email, kit}}}. */
    @PluginMethod
    public void setCodeDevices(PluginCall call) {
        JSObject devices = call.getObject("devices");
        TelegramStore.setCodeDevices(getContext(), devices == null ? "{}" : devices.toString());
        call.resolve();
    }

    /** 🔑 «الأكواد»: the verification codes the app read from mailboxes, newest first (CodeLogStore). */
    @PluginMethod
    public void listVerificationCodes(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("codes", CodeLogStore.list(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void clearVerificationCodes(PluginCall call) {
        CodeLogStore.clear(getContext());
        call.resolve();
    }

    @PluginMethod
    public void listPendingAccountSyncs(PluginCall call) {
        JSONArray pending = PendingSyncStore.listPending(getContext());
        JSObject ret = new JSObject();
        ret.put("syncs", pending);
        call.resolve(ret);
    }

    /**
     * Marks the given syncIds as delivered so PendingSyncStore stops returning them. Callers must
     * only call this AFTER the corresponding result has actually been merged and saved on the web
     * side - acking first and failing to save after would lose the result permanently. Resolves
     * with `acked: false` (never rejects) when the underlying write didn't reach disk - the
     * caller must treat that as "still pending" and retry the ack later, not as delivered.
     */
    @PluginMethod
    public void ackPendingAccountSyncs(PluginCall call) {
        JSArray syncIdsArray = call.getArray("syncIds");
        List<String> syncIds = new ArrayList<>();
        if (syncIdsArray != null) {
            for (int i = 0; i < syncIdsArray.length(); i++) {
                try {
                    syncIds.add(syncIdsArray.getString(i));
                } catch (JSONException ignored) {
                    // Not a string entry - skip it rather than failing the whole ack call.
                }
            }
        }
        boolean acked = PendingSyncStore.ack(getContext(), syncIds);
        JSObject ret = new JSObject();
        ret.put("acked", acked);
        call.resolve(ret);
    }

    /**
     * Replaces (never merges into) the list of accounts AutoSyncWorker visits on its next
     * scheduled periodic run, and schedules/cancels that job accordingly - an empty list cancels
     * it entirely, since a periodic job with nothing to do should never keep running. The web UI
     * is expected to call this every time its own account list changes (added/edited/removed), so
     * a closed/killed app's next background run always reflects the current list. This never logs
     * an account in itself: an account whose isolated profile has no session yet just yields no
     * fields each run, exactly like a manual "تحديث من Starlink" tap on a logged-out page - so
     * unlike openAccountBrowser, this never rejects for an unsupported device, it just persists
     * nothing to actually run (isMultiProfileSupported() is re-checked by AutoSyncWorker itself
     * before it does anything, same defensive-recheck pattern as AccountBrowserActivity).
     */
    @PluginMethod
    public void setAutoSyncAccountIds(PluginCall call) {
        JSArray accountsArray = call.getArray("accounts");
        List<AutoSyncAccountStore.Entry> entries = new ArrayList<>();
        if (accountsArray != null) {
            for (int i = 0; i < accountsArray.length(); i++) {
                JSONObject obj = accountsArray.optJSONObject(i);
                if (obj == null) {
                    continue;
                }
                String accountId = obj.optString("accountId", null);
                if (accountId == null || accountId.trim().isEmpty()) {
                    continue;
                }
                String url = obj.optString("url", DEFAULT_URL);
                entries.add(new AutoSyncAccountStore.Entry(
                    accountId,
                    obj.optString("accountName", null),
                    url,
                    obj.optString("renewalDate", null),
                    obj.optString("serviceStatus", null),
                    obj.optString("representativeId", null),
                    obj.optBoolean("limited", false)
                ));
            }
        }

        boolean saved = AutoSyncAccountStore.save(getContext(), entries);
        if (saved) {
            SyncPacing.recordListPushed(getContext(), System.currentTimeMillis());
            if (entries.isEmpty()) {
                AutoSyncScheduler.cancel(getContext());
            } else if (isMultiProfileSupported()) {
                AutoSyncScheduler.schedule(getContext());
            }
        }

        JSObject ret = new JSObject();
        ret.put("saved", saved);
        call.resolve(ret);
    }

    /**
     * "مزامنة الآن": runs the same headless sync AutoSyncWorker does on its hourly schedule, right
     * now instead of waiting. Resolves once the job has been handed to WorkManager - not once the
     * sync itself has finished; actual results still flow through the existing accountDataSynced
     * event / listPendingAccountSyncs pipeline. Rejects (never silently no-ops) on an unsupported
     * device or when there are no accounts registered yet - an account only becomes syncable after
     * opening it once via openAccountBrowser, and the caller should tell the user that plainly
     * rather than the button appearing to do nothing.
     */
    /**
     * المزامنة التلقائية on/off (الإعدادات). Stored natively so it survives the app being closed;
     * applied right away. Off leaves "مزامنة الآن" and each card's "تحديث" working.
     */
    @PluginMethod
    public void setAutoSyncEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", true);
        SyncPacing.setEnabled(getContext(), enabled == null || enabled);
        if (!AutoSyncAccountStore.load(getContext()).isEmpty() && isMultiProfileSupported()) {
            AutoSyncScheduler.schedule(getContext());
        }
        JSObject ret = new JSObject();
        ret.put("enabled", SyncPacing.isEnabled(getContext()));
        call.resolve(ret);
    }

    // ---- Telegram bots (TelegramStore / TelegramClient / TelegramSendWorker) ----
    // Every method takes `bot`: "owner" (default - the operator's own bot and chat) or "reps" (the
    // representatives' bot; messages only ever go to a rep chat the operator linked).

    private static boolean isRepsBot(PluginCall call) {
        return TelegramStore.isRepBot(call.getString("bot"));
    }

    /** The rep bot this call goes out through (money / alerts fall back to the devices bot). */
    private String repBot(PluginCall call) {
        return TelegramStore.repBotFor(getContext(), call.getString("bot"));
    }

    /**
     * Connects a bot. Owner: checks the token (getMe), finds the private chat that sent the bot a
     * message (the operator's own "/start"), stores both and says hello there. Reps: checks the
     * token only - each rep then presses Start and the operator links him in الإعدادات.
     * Rejects with a plain Arabic reason the settings screen shows as-is.
     */
    @PluginMethod
    public void telegramConnect(PluginCall call) {
        String raw = call.getString("token");
        if (raw == null || raw.trim().isEmpty()) {
            call.reject("الصق مفتاح البوت أولاً");
            return;
        }
        String token = raw.trim();
        boolean reps = isRepsBot(call);
        String extra = TelegramStore.isExtraBot(call.getString("bot")) ? call.getString("bot") : null;
        telegramExecutor.execute(() -> {
            try {
                JSONObject me = TelegramClient.call(token, "getMe", new LinkedHashMap<>());
                String botName = me.getJSONObject("result").optString("username", "");
                if (extra != null) {
                    // 💰 / 🔔: a separate bot of its own - never one already used for something else.
                    if (!token.equals(TelegramStore.extraToken(getContext(), extra)) && TelegramStore.allTokens(getContext()).contains(token)) {
                        call.reject("هذا المفتاح مستعمل لبوت آخر - أنشئ بوتاً جديداً من @BotFather");
                        return;
                    }
                    if (TelegramStore.CODES.equals(extra) && TelegramStore.chatId(getContext()) == null) {
                        call.reject("اربط بوتك الشخصي أولاً - رموز الأكواد تصل إلى محادثتك أنت");
                        return;
                    }
                    if (!TelegramStore.saveExtraBot(getContext(), extra, token, botName)) {
                        call.reject("تعذر حفظ الربط على الهاتف");
                        return;
                    }
                    if (TelegramStore.CODES.equals(extra)) {
                        // 🔑 It writes to him: he must have pressed «ابدأ» in this bot first.
                        try {
                            TelegramClient.sendMessage(token, TelegramStore.chatId(getContext()), CodeBotText.CONNECTED);
                        } catch (TelegramClient.TelegramError notStarted) {
                            TelegramStore.clearExtraBot(getContext(), extra);
                            call.reject("افتح البوت @" + botName + " في تيليغرام واضغط «ابدأ»، ثم اضغط «ربط» مرة أخرى");
                            return;
                        }
                    }
                    TelegramReplyService.refresh(getContext());
                    JSObject ret = new JSObject();
                    ret.put("botName", botName);
                    ret.put("chatName", "");
                    call.resolve(ret);
                    return;
                }
                if (reps) {
                    if (token.equals(TelegramStore.token(getContext()))) {
                        call.reject("هذا مفتاح بوتك الشخصي - أنشئ بوتاً ثانياً للمندوبين من @BotFather");
                        return;
                    }
                    if (!TelegramStore.saveReps(getContext(), token, botName)) {
                        call.reject("تعذر حفظ الربط على الهاتف");
                        return;
                    }
                    TelegramReplyService.refresh(getContext());
                    JSObject ret = new JSObject();
                    ret.put("botName", botName);
                    ret.put("chatName", "");
                    call.resolve(ret);
                    return;
                }
                if (token.equals(TelegramStore.repsToken(getContext()))) {
                    call.reject("هذا مفتاح بوت المندوبين - استعمل بوتاً آخر لنفسك");
                    return;
                }
                Map<String, String> params = new LinkedHashMap<>();
                params.put("timeout", "0");
                JSONArray updates = TelegramClient.call(token, "getUpdates", params).getJSONArray("result");
                String chatId = null;
                String chatName = null;
                long lastUpdate = 0;
                for (int i = 0; i < updates.length(); i++) {
                    JSONObject update = updates.getJSONObject(i);
                    lastUpdate = Math.max(lastUpdate, update.optLong("update_id"));
                    JSONObject message = update.optJSONObject("message");
                    JSONObject chat = message != null ? message.optJSONObject("chat") : null;
                    if (chat == null || !"private".equals(chat.optString("type"))) continue;
                    chatId = String.valueOf(chat.optLong("id"));
                    chatName = chat.optString("first_name", "");
                }
                if (chatId == null) {
                    call.reject("افتح البوت @" + botName + " في تيليغرام واضغط «ابدأ» (أو أرسل له /start)، ثم اضغط «ربط» مرة أخرى");
                    return;
                }
                if (lastUpdate > 0) {
                    // The "/start" is not a command for the app - mark everything so far as read.
                    Map<String, String> ack = new LinkedHashMap<>();
                    ack.put("offset", String.valueOf(lastUpdate + 1));
                    ack.put("timeout", "0");
                    TelegramClient.call(token, "getUpdates", ack);
                }
                if (!TelegramStore.save(getContext(), token, chatId, chatName, botName)) {
                    call.reject("تعذر حفظ الربط على الهاتف");
                    return;
                }
                TelegramClient.sendMessage(token, chatId, "✅ تم ربط STAR NET بهذه المحادثة.\nستصلك هنا إشعارات الأجهزة المتوقفة والدفعات والملخصات.\nاكتب «مساعدة» لترى الأوامر (تُجاب والتطبيق مفتوح).");
                TelegramReplyService.refresh(getContext());
                JSObject ret = new JSObject();
                ret.put("botName", botName);
                ret.put("chatName", chatName);
                call.resolve(ret);
            } catch (TelegramClient.TelegramError e) {
                call.reject(e.code == 401 || e.code == 404 ? "المفتاح غير صحيح - انسخه من جديد من @BotFather" : "رفض تيليغرام الطلب: " + e.getMessage());
            } catch (Exception e) {
                // Only the failure's kind - its message could carry the request URL, which holds the token.
                call.reject("تعذر الاتصال بتيليغرام - تأكد من الإنترنت ثم حاول مجدداً (" + e.getClass().getSimpleName() + ")");
            }
        });
    }

    @PluginMethod
    public void telegramStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("configured", TelegramStore.isConfigured(getContext()));
        ret.put("botName", TelegramStore.botName(getContext()));
        ret.put("chatName", TelegramStore.chatName(getContext()));
        ret.put("stoppedEnabled", TelegramStore.isStoppedEnabled(getContext()));
        ret.put("repsConfigured", TelegramStore.isRepsConfigured(getContext()));
        ret.put("repsBotName", TelegramStore.repsBotName(getContext()));
        ret.put("moneyConfigured", TelegramStore.extraToken(getContext(), TelegramStore.MONEY) != null);
        ret.put("moneyBotName", TelegramStore.extraBotName(getContext(), TelegramStore.MONEY));
        ret.put("alertsConfigured", TelegramStore.extraToken(getContext(), TelegramStore.ALERTS) != null);
        ret.put("alertsBotName", TelegramStore.extraBotName(getContext(), TelegramStore.ALERTS));
        ret.put("codesConfigured", TelegramStore.extraToken(getContext(), TelegramStore.CODES) != null);
        ret.put("codesBotName", TelegramStore.extraBotName(getContext(), TelegramStore.CODES));
        ret.put("instant", TelegramStore.isInstantEnabled(getContext()));
        ret.put("instantRunning", TelegramReplyService.isPolling());
        ret.put("batteryUnrestricted", isIgnoringBatteryOptimizations());
        JSObject diag = new JSObject();
        for (String key : new String[] {"startedAt", "startError", "pollAt", "pollError", "replyAt", "sendError"}) {
            String value = TelegramStore.diagValue(getContext(), key);
            if (value != null) diag.put(key, value);
        }
        diag.put("device", android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL + " · Android " + android.os.Build.VERSION.RELEASE);
        diag.put("appVisible", TelegramReplyService.appVisible);
        ret.put("diagnostics", diag);
        call.resolve(ret);
    }

    @PluginMethod
    public void telegramDisconnect(PluginCall call) {
        if (TelegramStore.isExtraBot(call.getString("bot"))) {
            TelegramStore.clearExtraBot(getContext(), call.getString("bot"));
        } else if (isRepsBot(call)) {
            TelegramStore.clearReps(getContext());
        } else {
            TelegramSendWorker.cancel(getContext(), "morning");
            TelegramSendWorker.cancel(getContext(), "evening");
            TelegramStore.clear(getContext());
        }
        TelegramReplyService.refresh(getContext());
        call.resolve();
    }

    /** Whether the background sync also sends "⛔ توقف" (to the operator / to each rep). */
    @PluginMethod
    public void telegramSetOptions(PluginCall call) {
        Boolean stopped = call.getBoolean("stopped");
        if (stopped != null) TelegramStore.setStoppedEnabled(getContext(), stopped);
        Boolean repsStopped = call.getBoolean("repsStopped");
        if (repsStopped != null) TelegramStore.setRepsStoppedEnabled(getContext(), repsStopped);
        call.resolve();
    }

    /** The reps the operator linked: {chatReps: {chatId: repId}} (a rep may have several phones) -
     * replaces the previous map. */
    @PluginMethod
    public void telegramSetRepChats(PluginCall call) {
        JSObject chats = call.getObject("chatReps", new JSObject());
        Map<String, String> map = new LinkedHashMap<>();
        Iterator<String> keys = chats.keys();
        while (keys.hasNext()) {
            String chatId = keys.next();
            String repId = chats.optString(chatId, "");
            if (!repId.isEmpty() && !chatId.isEmpty()) map.put(chatId, repId);
        }
        TelegramStore.setChatReps(getContext(), map);
        for (String chatId : map.keySet()) TelegramStore.forgetRequested(getContext(), chatId);
        call.resolve();
    }

    private boolean isIgnoringBatteryOptimizations() {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.M) return true;
        android.os.PowerManager power = (android.os.PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return power != null && power.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    /** Asks Android (one system dialog) to let STAR NET run in the background without limits - what
     * keeps the bot answering with the app closed on phones that stop background apps. */
    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestBatteryUnrestricted(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (RuntimeException noDialog) {
            try {
                Intent list = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                list.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(list);
            } catch (RuntimeException ignored) {
                call.reject("افتح إعدادات البطارية يدوياً");
                return;
            }
        }
        call.resolve();
    }

    /** The phone maker's own "app launch / autostart" screen (HONOR, Huawei, Xiaomi, Oppo, Vivo,
     * Tecno/Infinix), where background running must be allowed by hand; the app's details page
     * when the maker has none. Resolves with which one opened. */
    @PluginMethod
    public void openAutostartSettings(PluginCall call) {
        String[][] screens = {
            {"com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
            {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
            {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
            {"com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"},
            {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
            {"com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity"},
        };
        for (String[] screen : screens) {
            try {
                Intent intent = new Intent();
                intent.setComponent(new android.content.ComponentName(screen[0], screen[1]));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                JSObject ret = new JSObject();
                ret.put("opened", "maker");
                call.resolve(ret);
                return;
            } catch (RuntimeException notOnThisPhone) {
                // try the next maker
            }
        }
        try {
            Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(details);
            JSObject ret = new JSObject();
            ret.put("opened", "app");
            call.resolve(ret);
        } catch (RuntimeException ignored) {
            call.reject("افتح إعدادات الهاتف ← التطبيقات ← STAR NET يدوياً");
        }
    }

    /** A link request the operator dismissed: if that person writes again he's answered again. */
    @PluginMethod
    public void telegramForgetRequest(PluginCall call) {
        String chatId = call.getString("chatId");
        if (chatId != null) TelegramStore.forgetRequested(getContext(), chatId);
        call.resolve();
    }

    /** A rep's ✏️ decided in the app: its ✅/❌ in the owner's bot then says the request is over. */
    @PluginMethod
    public void telegramResolveEdit(PluginCall call) {
        String id = call.getString("id");
        if (id != null) TelegramStore.removeEdit(getContext(), id);
        call.resolve();
    }

    /** An ⚡ activation decided in the app: its ✅/❌ in the owner's bot then says it's over. */
    @PluginMethod
    public void telegramResolveActivation(PluginCall call) {
        String id = call.getString("id");
        if (id != null) TelegramStore.removeActivation(getContext(), id);
        call.resolve();
    }

    /** Answers with the app closed (TelegramReplyService, with its permanent notification). */
    @PluginMethod
    public void telegramSetInstant(PluginCall call) {
        TelegramStore.setInstantEnabled(getContext(), Boolean.TRUE.equals(call.getBoolean("enabled", true)));
        TelegramReplyService.refresh(getContext());
        call.resolve();
    }

    /** The answers prepared by the app for when it's closed (JSON, see TelegramReplies.Snapshot). */
    @PluginMethod
    public void telegramSetReplies(PluginCall call) {
        String snapshot = call.getString("snapshot");
        if (snapshot == null || snapshot.length() > 2_000_000) {
            call.reject("invalid replies");
            return;
        }
        TelegramStore.setReplies(getContext(), snapshot);
        call.resolve();
    }

    /** Messages TelegramReplyService left for the app (then removed). */
    @PluginMethod
    public void telegramTakeInbox(PluginCall call) {
        TelegramReplyService.lastDrainAt = System.currentTimeMillis();
        JSONArray inbox = TelegramReplyService.takeInbox(getContext());
        JSArray messages = new JSArray();
        for (int i = 0; i < inbox.length(); i++) {
            JSONObject item = inbox.optJSONObject(i);
            if (item == null) continue;
            JSObject out = new JSObject();
            out.put("bot", item.optString("bot", TelegramStore.OWNER));
            out.put("chatId", item.optString("chatId", ""));
            out.put("name", item.optString("name", ""));
            out.put("username", item.optString("username", ""));
            out.put("text", item.optString("text", ""));
            out.put("replied", item.optBoolean("replied", false));
            if (item.has("fileId")) {
                out.put("fileId", item.optString("fileId", ""));
                out.put("fileName", item.optString("fileName", ""));
            }
            if (item.has("kind")) {
                out.put("kind", item.optString("kind", ""));
                out.put("data", item.optString("data", ""));
            }
            messages.put(out);
        }
        JSObject ret = new JSObject();
        ret.put("messages", messages);
        ret.put("running", TelegramReplyService.isPolling());
        call.resolve(ret);
    }

    /** Downloads a device file a rep sent the reps bot (a few KB of encrypted JSON) as text. */
    @PluginMethod
    public void telegramDownloadFile(PluginCall call) {
        String fileId = call.getString("fileId");
        String token = TelegramStore.repsToken(getContext());
        if (token == null || fileId == null || fileId.isEmpty()) {
            call.reject("not configured");
            return;
        }
        telegramExecutor.execute(() -> {
            try {
                JSObject ret = new JSObject();
                ret.put("text", TelegramClient.downloadText(token, fileId, 2_000_000));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("download failed: " + e.getClass().getSimpleName());
            }
        });
    }

    /** 📸 A payment photo a rep sent the reps or money bot, as a data: URL (jpeg / png). */
    @PluginMethod
    public void telegramDownloadImage(PluginCall call) {
        String fileId = call.getString("fileId");
        String bot = call.getString("bot", TelegramStore.REPS);
        String token = TelegramStore.MONEY.equals(bot) ? TelegramStore.extraToken(getContext(), TelegramStore.MONEY) : TelegramStore.repsToken(getContext());
        if (token == null || fileId == null || fileId.isEmpty()) {
            call.reject("not configured");
            return;
        }
        telegramExecutor.execute(() -> {
            try {
                byte[] bytes = TelegramClient.downloadBytes(token, fileId, 6_000_000);
                boolean png = bytes.length > 3 && (bytes[0] & 0xff) == 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G';
                JSObject ret = new JSObject();
                ret.put("dataUrl", "data:image/" + (png ? "png" : "jpeg") + ";base64," + android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("download failed: " + e.getClass().getSimpleName());
            }
        });
    }

    /**
     * Queues a text message (sent once there's a network, even if the app closes). Reps bot: to
     * `chatId`, which must be a linked rep - or, with `reply: true`, a one-off answer right now to
     * someone who just wrote to the bot (the "waiting to be linked" reply).
     */
    @PluginMethod
    public void telegramSend(PluginCall call) {
        String text = call.getString("text");
        JSObject ret = new JSObject();
        if (text == null || text.trim().isEmpty()) {
            ret.put("queued", false);
            call.resolve(ret);
            return;
        }
        if (!isRepsBot(call)) {
            boolean configured = TelegramStore.isConfigured(getContext());
            if (configured) TelegramSendWorker.enqueue(getContext(), text);
            ret.put("queued", configured);
            call.resolve(ret);
            return;
        }
        String chatId = call.getString("chatId");
        if (!TelegramStore.isRepsConfigured(getContext()) || chatId == null) {
            ret.put("queued", false);
            call.resolve(ret);
            return;
        }
        String markup = call.getString("replyMarkup");
        if (TelegramStore.isLinkedRepChat(getContext(), chatId)) {
            TelegramSendWorker.enqueueToRepBot(getContext(), repBot(call), chatId, text, markup, Boolean.TRUE.equals(call.getBoolean("html", false)));
            ret.put("queued", true);
            call.resolve(ret);
            return;
        }
        if (!Boolean.TRUE.equals(call.getBoolean("reply", false))) {
            ret.put("queued", false);
            call.resolve(ret);
            return;
        }
        telegramExecutor.execute(() -> {
            try {
                TelegramClient.sendMessage(TelegramStore.repsToken(getContext()), chatId, text, markup);
                ret.put("queued", true);
            } catch (Exception e) {
                ret.put("queued", false);
            }
            call.resolve(ret);
        });
    }

    /** Schedules the text for `at` (epoch ms), replacing the previous one under `key`. */
    @PluginMethod
    public void telegramSchedule(PluginCall call) {
        String key = call.getString("key");
        String text = call.getString("text");
        Long at = call.getLong("at");
        boolean reps = isRepsBot(call);
        String chatId = call.getString("chatId");
        if (key == null || !key.matches("[a-z0-9_-]{1,60}") || at == null) {
            call.reject("invalid schedule");
            return;
        }
        boolean ready = reps
            ? TelegramStore.isRepsConfigured(getContext()) && TelegramStore.isLinkedRepChat(getContext(), chatId)
            : TelegramStore.isConfigured(getContext());
        if (!ready || text == null || text.trim().isEmpty()) {
            TelegramSendWorker.cancel(getContext(), key);
        } else {
            TelegramSendWorker.schedule(getContext(), key, at, text, reps ? repBot(call) : TelegramStore.OWNER, reps ? chatId : null, reps ? call.getString("replyMarkup") : null);
        }
        call.resolve();
    }

    @PluginMethod
    public void telegramCancel(PluginCall call) {
        String key = call.getString("key");
        if (key != null && key.matches("[a-z0-9_-]{1,60}")) TelegramSendWorker.cancel(getContext(), key);
        call.resolve();
    }

    /** Sends a PDF (base64) right away - to the operator, or to a linked rep (reps bot). With
     * `photo: true` it's a jpeg / png shown as a picture (a transfer screenshot to a rep). */
    /** 📥 The file last opened with STAR NET (SharedFileActivity), once - then forgotten. */
    @PluginMethod
    public void takeSharedFile(PluginCall call) {
        java.io.File file = new java.io.File(getContext().getFilesDir(), SharedFileActivity.FILE_NAME);
        JSObject result = new JSObject();
        if (!file.exists()) {
            result.put("text", null);
            call.resolve(result);
            return;
        }
        try {
            byte[] bytes = new byte[(int) file.length()];
            try (java.io.FileInputStream in = new java.io.FileInputStream(file)) {
                int offset = 0;
                while (offset < bytes.length) {
                    int read = in.read(bytes, offset, bytes.length - offset);
                    if (read < 0) break;
                    offset += read;
                }
            }
            result.put("text", new String(bytes, java.nio.charset.StandardCharsets.UTF_8));
        } catch (Exception e) {
            result.put("text", null);
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
        call.resolve(result);
    }

    @PluginMethod
    public void telegramSendDocument(PluginCall call) {
        String base64 = call.getString("base64");
        String fileName = call.getString("fileName", "document.pdf");
        String caption = call.getString("caption");
        boolean reps = isRepsBot(call);
        String chatId = reps ? call.getString("chatId") : TelegramStore.chatId(getContext());
        String token = reps ? TelegramStore.tokenFor(getContext(), repBot(call)) : TelegramStore.token(getContext());
        if (token == null || chatId == null || (reps && !TelegramStore.isLinkedRepChat(getContext(), chatId))) {
            call.reject(reps ? "المندوب غير مربوط ببوت المندوبين" : "اربط تيليغرام أولاً من الإعدادات");
            return;
        }
        if (base64 == null || base64.isEmpty()) {
            call.reject("الملف فارغ");
            return;
        }
        telegramExecutor.execute(() -> {
            try {
                byte[] file = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
                if (Boolean.TRUE.equals(call.getBoolean("photo", false))) {
                    String type = fileName.toLowerCase(java.util.Locale.ROOT).endsWith(".png") ? "image/png" : "image/jpeg";
                    TelegramClient.sendPhoto(token, chatId, fileName, type, file, caption);
                } else {
                    String contentType = call.getString("contentType", "application/pdf");
                    TelegramClient.sendDocument(token, chatId, fileName, contentType, file, caption);
                }
                call.resolve();
            } catch (TelegramClient.TelegramError e) {
                call.reject("رفض تيليغرام الملف: " + e.getMessage());
            } catch (Exception e) {
                call.reject("تعذر الإرسال - تأكد من الإنترنت");
            }
        });
    }

    /**
     * Reads new messages sent to a bot (while the app is open - the app answers commands itself,
     * since the data lives only on this phone). Owner: only the connected chat. Reps: every private
     * chat, with its id and name, so the app can answer linked reps and list the others as link
     * requests. Pass back `nextOffset` next time to mark these as read.
     */
    @PluginMethod
    public void telegramPoll(PluginCall call) {
        boolean reps = isRepsBot(call);
        String token = reps ? TelegramStore.repsToken(getContext()) : TelegramStore.token(getContext());
        if (token == null || (!reps && !TelegramStore.isConfigured(getContext()))) {
            call.reject("not configured");
            return;
        }
        Long offset = call.getLong("offset");
        telegramExecutor.execute(() -> {
            try {
                Map<String, String> params = new LinkedHashMap<>();
                params.put("timeout", "0");
                params.put("allowed_updates", "[\"message\"]");
                if (offset != null && offset > 0) params.put("offset", String.valueOf(offset));
                JSONArray updates = TelegramClient.call(token, "getUpdates", params).getJSONArray("result");
                String ownerChat = TelegramStore.chatId(getContext());
                long next = offset != null ? offset : 0;
                JSArray messages = new JSArray();
                for (int i = 0; i < updates.length(); i++) {
                    JSONObject update = updates.getJSONObject(i);
                    next = Math.max(next, update.optLong("update_id") + 1);
                    JSONObject message = update.optJSONObject("message");
                    JSONObject chat = message != null ? message.optJSONObject("chat") : null;
                    if (chat == null || !"private".equals(chat.optString("type"))) continue;
                    String chatId = String.valueOf(chat.optLong("id"));
                    if (!reps && !chatId.equals(ownerChat)) continue;
                    String text = message.optString("text", "");
                    JSONObject document = reps ? message.optJSONObject("document") : null;
                    boolean deviceFile = document != null && TelegramReplies.isDeviceFile(document.optString("file_name", ""));
                    if (text.isEmpty() && !deviceFile) continue;
                    JSObject item = new JSObject();
                    item.put("text", text);
                    if (deviceFile) {
                        item.put("fileId", document.optString("file_id", ""));
                        item.put("fileName", document.optString("file_name", ""));
                    }
                    item.put("chatId", chatId);
                    String first = chat.optString("first_name", "");
                    String last = chat.optString("last_name", "");
                    item.put("name", (first + " " + last).trim());
                    item.put("username", chat.optString("username", ""));
                    messages.put(item);
                }
                JSObject ret = new JSObject();
                ret.put("messages", messages);
                ret.put("nextOffset", next);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("poll failed");
            }
        });
    }

    @PluginMethod
    public void syncNow(PluginCall call) {
        if (!isMultiProfileSupported()) {
            call.reject("هذا الجهاز لا يدعم المتصفحات المستقلة", ERROR_CODE_UNSUPPORTED);
            return;
        }
        List<AutoSyncAccountStore.Entry> stored = AutoSyncAccountStore.load(getContext());
        if (stored.isEmpty()) {
            call.reject("لا توجد حسابات للمزامنة - افتح كل حساب مرة واحدة أولًا", ERROR_CODE_NO_ACCOUNTS);
            return;
        }

        // Optional: scope this run to one card's own "تحديث" tap instead of the whole list.
        String accountId = call.getString("accountId");
        if (accountId != null && !accountId.trim().isEmpty()) {
            boolean known = false;
            for (AutoSyncAccountStore.Entry entry : stored) {
                if (entry.accountId.equals(accountId)) {
                    known = true;
                    break;
                }
            }
            if (!known) {
                call.reject("لم يتم فتح هذا الحساب من قبل - افتحه أولًا بزر \"فتح\"", ERROR_CODE_NO_ACCOUNTS);
                return;
            }
        }

        AutoSyncScheduler.triggerNow(getContext(), accountId);
        call.resolve();
    }

    /**
     * Reads the raw session cookies for each given accountId's isolated profile, for a small
     * fixed set of known Starlink hosts (SessionCookies.URLS) - used only as an in-memory
     * pass-through to the web layer, which is responsible for encrypting it with a user-chosen
     * password before it ever touches disk (see apps/web/src/lib/backupCrypto.ts). This method
     * itself never writes anything to a file and never logs the values it reads or returns.
     *
     * An id whose profile was never created (never opened via openAccountBrowser) is simply
     * absent from the result, not an error - there is nothing to export for it. Only cookies are
     * captured, with no attributes (expiry/secure/domain - android.webkit.CookieManager's public
     * API exposes none of those; importSessionCookies re-derives them) and no localStorage/
     * IndexedDB, so this is a best-effort session snapshot, not a byte-for-byte profile clone.
     */
    /** Prefix of the second key a device carries when its Outlook mailbox travels with it. */
    private static final String MAIL_SESSION_PREFIX = "mail:";

    @PluginMethod
    public void exportSessionCookies(PluginCall call) {
        boolean withMailbox = Boolean.TRUE.equals(call.getBoolean("mailbox", false));
        JSArray accountIdsArray = call.getArray("accountIds");
        List<String> accountIds = new ArrayList<>();
        if (accountIdsArray != null) {
            for (int i = 0; i < accountIdsArray.length(); i++) {
                try {
                    String accountId = accountIdsArray.getString(i);
                    if (accountId != null && !accountId.trim().isEmpty()) {
                        accountIds.add(accountId);
                    }
                } catch (JSONException ignored) {
                    // Not a string entry - skip it.
                }
            }
        }
        if (accountIds.isEmpty() || !isMultiProfileSupported()) {
            JSObject ret = new JSObject();
            ret.put("sessions", new JSObject());
            call.resolve(ret);
            return;
        }
        // 🩺 His Dec 2 2026 «النسخة / رفع Drive تعلّق التطبيق»: this loop reads ~30 cookie URLs for EVERY device on the UI thread; with hundreds
        // of devices that is many seconds in one go = «STAR NET لا يستجيب». It now reads a few devices per turn and lets the screen
        // breathe in between (EXPORT_CHUNK), then answers once.
        JSObject sessions = new JSObject();
        exportSessionChunk(accountIds, 0, withMailbox, sessions, call);
    }

    /** Devices read per UI-thread turn by exportSessionCookies. */
    private static final int EXPORT_CHUNK = 8;

    private void exportSessionChunk(List<String> accountIds, int from, boolean withMailbox, JSObject sessions, PluginCall call) {
        mainHandler.post(() -> {
            try {
                int to = Math.min(accountIds.size(), from + EXPORT_CHUNK);
                for (String accountId : accountIds.subList(from, to)) {
                    if (SessionCookies.existing(accountId) == null) {
                        continue;
                    }
                    JSONObject cookiesByUrl = SessionCookies.read(accountId);
                    if (cookiesByUrl != null) {
                        sessions.put(accountId, cookiesByUrl);
                    }
                    // The device's Outlook mailbox, when asked for (a rep sending a device that
                    // he also signed the mailbox into) - under its own "mail:" key.
                    if (withMailbox) {
                        CookieManager mailCookies = mailCookieManager(accountId);
                        if (mailCookies != null) {
                            JSObject mailByUrl = new JSObject();
                            for (String url : MailUrl.MAIL_COOKIE_URLS) {
                                String cookie = mailCookies.getCookie(url);
                                if (cookie != null && !cookie.isEmpty()) {
                                    mailByUrl.put(url, cookie);
                                }
                            }
                            if (mailByUrl.length() > 0) {
                                sessions.put(MAIL_SESSION_PREFIX + accountId, mailByUrl);
                            }
                        }
                    }
                }
                if (to < accountIds.size()) {
                    exportSessionChunk(accountIds, to, withMailbox, sessions, call);
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("sessions", sessions);
                call.resolve(ret);
            } catch (JSONException | RuntimeException ex) {
                call.reject("تعذر قراءة جلسات الدخول");
            }
        });
    }

    /**
     * Restores cookies previously read by exportSessionCookies into each account's isolated
     * profile (created if it doesn't exist yet). Rejects on an unsupported device rather than
     * silently importing nothing. Restored cookies are persistent (they survive the app being
     * closed) and domain-wide where the apex saw them - see CookieStringUtil#buildRestoreCookies.
     * Only allow-listed Starlink URLs from the backup are ever written. Never establishes a login
     * beyond what the cookies themselves carry: if Starlink already invalidated the session, this
     * restores a dead one - checkSession is how the caller finds out.
     */
    @PluginMethod
    public void importSessionCookies(PluginCall call) {
        if (!isMultiProfileSupported()) {
            call.reject("هذا الجهاز لا يدعم المتصفحات المستقلة", ERROR_CODE_UNSUPPORTED);
            return;
        }
        JSObject sessions = call.getObject("sessions");
        if (sessions == null) {
            JSObject ret = new JSObject();
            ret.put("importedCount", 0);
            call.resolve(ret);
            return;
        }
        // 🩺 like exportSessionCookies: hundreds of devices in one UI-thread turn (a profile each, a flush each) froze the app - a few per turn
        List<String> keys = new ArrayList<>();
        Iterator<String> all = sessions.keys();
        while (all.hasNext()) keys.add(all.next());
        importSessionChunk(keys, 0, 0, sessions, call);
    }

    /** Devices restored per UI-thread turn by importSessionCookies. */
    private static final int IMPORT_CHUNK = 5;

    private void importSessionChunk(List<String> keys, int from, int importedSoFar, JSObject sessions, PluginCall call) {
        mainHandler.post(() -> {
            try {
                int importedCount = importedSoFar;
                int to = Math.min(keys.size(), from + IMPORT_CHUNK);
                for (String accountId : keys.subList(from, to)) {
                    if (accountId == null || accountId.trim().isEmpty()) {
                        continue;
                    }
                    JSONObject cookiesByUrlJson = sessions.optJSONObject(accountId);
                    if (cookiesByUrlJson == null) {
                        continue;
                    }
                    // A "mail:<id>" entry restores the device's Outlook mailbox (its own profile
                    // and allow-list); anything else is the Starlink session.
                    boolean isMail = accountId.startsWith(MAIL_SESSION_PREFIX);
                    String deviceId = isMail ? accountId.substring(MAIL_SESSION_PREFIX.length()) : accountId;
                    if (deviceId.trim().isEmpty()) {
                        continue;
                    }
                    if (!isMail) {
                        if (SessionCookies.put(deviceId, cookiesByUrlJson)) importedCount++;
                        continue;
                    }
                    Map<String, String> cookiesByUrl = new LinkedHashMap<>();
                    Iterator<String> urls = cookiesByUrlJson.keys();
                    while (urls.hasNext()) {
                        String url = urls.next();
                        if (MailUrl.isAllowed(url)) {
                            cookiesByUrl.put(url, cookiesByUrlJson.optString(url, null));
                        }
                    }
                    if (SessionCookies.restore(ProfileNaming::mailProfileNameFor, deviceId, cookiesByUrl, MailUrl.MAIL_COOKIE_APEX_HOST)) {
                        importedCount++;
                        // The restored mailbox is signed in - the green «📧 البريد» and the
                        // «البريد المسجّل» page reflect it (the email comes from the account).
                        MailSessionStore.markSignedIn(getContext(), deviceId, "");
                    }
                }
                if (to < keys.size()) {
                    importSessionChunk(keys, to, importedCount, sessions, call);
                    return;
                }
                JSObject ret = new JSObject();
                ret.put("importedCount", importedCount);
                call.resolve(ret);
            } catch (RuntimeException ex) {
                call.reject("تعذر استعادة جلسات الدخول");
            }
        });
    }

    /**
     * "فحص الجلسة": opens the account's Starlink home page in a hidden WebView on its own isolated
     * profile - exactly what "فتح" would show - and reports whether it lands on the logged-in
     * portal or on a sign-in page (see SessionProbe; nothing from the page is read or returned
     * beyond that). Resolves `status`:
     *   "loggedIn" | "loginRequired" | "none" (no profile / no cookies at all) | "unknown"
     * (offline, a load error, or no clear answer before the timeout). Rejects only on an
     * unsupported device. Never logs anything in or out; one account per call.
     */
    @PluginMethod
    public void checkSession(PluginCall call) {
        String accountId = call.getString("accountId");
        if (accountId == null || accountId.trim().isEmpty()) {
            call.reject("accountId is required");
            return;
        }
        if (!isMultiProfileSupported()) {
            call.reject("هذا الجهاز لا يدعم المتصفحات المستقلة", ERROR_CODE_UNSUPPORTED);
            return;
        }
        String profileName;
        try {
            profileName = ProfileNaming.profileNameFor(accountId);
        } catch (RuntimeException ex) {
            call.reject("Invalid accountId: " + ex.getMessage());
            return;
        }
        Context context = getContext().getApplicationContext();
        mainHandler.post(() -> {
            try {
                SessionCheck.run(context, mainHandler, accountId, profileName, DEFAULT_URL, status -> resolveSessionStatus(call, status));
            } catch (RuntimeException ex) {
                resolveSessionStatus(call, SessionProbe.STATUS_UNKNOWN);
            }
        });
    }

    private static void resolveSessionStatus(PluginCall call, String status) {
        JSObject ret = new JSObject();
        ret.put("status", status);
        call.resolve(ret);
    }

    /** The cookie manager of a device's Outlook mailbox profile, or null if it was never opened. */
    private static CookieManager mailCookieManager(String accountId) {
        String profileName;
        try {
            profileName = ProfileNaming.mailProfileNameFor(accountId);
        } catch (RuntimeException ex) {
            return null;
        }
        Profile profile = ProfileStore.getInstance().getProfile(profileName);
        return profile == null ? null : profile.getCookieManager();
    }

    /**
     * Opens this app's own OS-level notification settings screen, rather than building a second,
     * redundant in-app toggle for sync/reminder notifications: SyncNotifier.java already checks
     * NotificationManagerCompat#areNotificationsEnabled() before posting anything, so the one
     * switch that actually controls both notification kinds is the one Android itself already
     * provides. Never rejects - on the rare device where this screen doesn't exist, the intent
     * simply won't resolve to anything and the call still completes.
     */
    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        call.resolve();
    }

    /** 🎙️ The floating assistant button: is it allowed, and is it showing right now. */
    @PluginMethod
    public void assistantStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("canOverlay", FloatingAssistantService.canOverlay(getContext()));
        ret.put("running", FloatingAssistantService.isRunning());
        call.resolve(ret);
    }

    /** 🎙️ Shows the floating button. `started` false when the «الظهور فوق التطبيقات» permission is missing. */
    @PluginMethod
    public void assistantStart(PluginCall call) {
        JSObject ret = new JSObject();
        Context context = getContext();
        if (!FloatingAssistantService.canOverlay(context)) {
            ret.put("started", false);
            call.resolve(ret);
            return;
        }
        FloatingAssistantService.want(context, true);
        Intent intent = new Intent(context, FloatingAssistantService.class);
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
        ret.put("started", true);
        call.resolve(ret);
    }

    /** 🎙️ Removes the floating button. */
    @PluginMethod
    public void assistantStop(PluginCall call) {
        FloatingAssistantService.want(getContext(), false);
        getContext().stopService(new Intent(getContext(), FloatingAssistantService.class));
        call.resolve();
    }

    /** 🎤 One spoken command in Arabic, recognized ON THE PHONE ONLY (his Dec 28 2026 privacy rule: no sound leaves the
     * phone). Android 12+ on-device recognizer; anything else answers "offline-unavailable" and never falls back to a network
     * recognizer. Resolves { text } or { error }: offline-unavailable | language-unavailable | permission | no-speech | busy |
     * stopped | failed. Never rejects. */
    @PluginMethod
    public void listenVoice(PluginCall call) {
        Context context = getContext();
        if (!onDeviceVoiceAvailable(context)) {
            resolveVoice(call, null, "offline-unavailable");
            return;
        }
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            resolveVoice(call, null, "permission");
            return;
        }
        if (voiceCall != null) {
            resolveVoice(call, null, "busy");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            resolveVoice(call, null, "failed");
            return;
        }
        voiceCall = call;
        call.setKeepAlive(true);
        activity.runOnUiThread(() -> startVoice(activity));
    }

    /** 🎤 «⏹ أوقف الاستماع» (or the sheet closed): stops now; what was said so far is still recognized. */
    @PluginMethod
    public void stopVoice(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                SpeechRecognizer recognizer = voiceRecognizer;
                if (recognizer != null) {
                    try {
                        recognizer.stopListening();
                    } catch (RuntimeException e) {
                        finishVoice(null, "stopped");
                    }
                }
            });
        }
        call.resolve();
    }

    /** 📚 His lessons (taught in a device's browser) for «كلاص»: names, steps and his answers («why»), never a typed value. */
    @PluginMethod
    public void listLessons(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("lessons", LessonFiles.list(getContext().getFilesDir()));
        call.resolve(ret);
    }

    /** 📷 One lesson step's small picture (JPEG, base64) for «كلاص» to look at; none for a secret page (never saved). */
    @PluginMethod
    public void lessonPicture(PluginCall call) {
        byte[] bytes = LessonFiles.picture(getContext().getFilesDir(), call.getString("id"), call.getString("image"));
        JSObject ret = new JSObject();
        if (bytes != null) ret.put("data", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP));
        call.resolve(ret);
    }

    /** 🎤 Whether this phone recognizes speech on the phone itself (Android 12+ and an on-device recognizer installed). */
    @PluginMethod
    public void voiceCapability(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("onDevice", onDeviceVoiceAvailable(getContext()));
        ret.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(ret);
    }

    /** Only the phone's own recognizer counts: SpeechRecognizer.createSpeechRecognizer can send the sound to a network service. */
    private static boolean onDeviceVoiceAvailable(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false;
        try {
            return SpeechRecognizer.isOnDeviceRecognitionAvailable(context);
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Opens STAR NET's own page in Android settings (to allow the microphone). */
    @PluginMethod
    public void openAppDetails(PluginCall call) {
        Context context = getContext();
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.getPackageName()));
        details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(details);
        call.resolve();
    }

    /** The one voice request in progress (a second one is "busy"). */
    private PluginCall voiceCall;
    private SpeechRecognizer voiceRecognizer;

    /** Runs on the UI thread: starts one recognition in Arabic, free speech. */
    private void startVoice(Activity activity) {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                finishVoice(null, "offline-unavailable");
                return;
            }
            // the phone's own recognizer only - never createSpeechRecognizer (it may use a network service)
            voiceRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity);
            voiceRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onResults(Bundle results) {
                    ArrayList<String> heard = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    String text = heard == null || heard.isEmpty() ? null : heard.get(0);
                    finishVoice(text, text == null ? "no-speech" : null);
                }

                @Override
                public void onError(int error) {
                    String code;
                    if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) code = "no-speech";
                    else if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) code = "permission";
                    else if (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE) code = "language-unavailable";
                    else if (error == SpeechRecognizer.ERROR_CLIENT) code = "stopped";
                    else code = "failed";
                    finishVoice(null, code);
                }

                @Override
                public void onReadyForSpeech(Bundle params) {}

                @Override
                public void onBeginningOfSpeech() {}

                @Override
                public void onRmsChanged(float rmsdB) {}

                @Override
                public void onBufferReceived(byte[] buffer) {}

                @Override
                public void onEndOfSpeech() {}

                @Override
                public void onPartialResults(Bundle partialResults) {}

                @Override
                public void onEvent(int eventType, Bundle params) {}
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar");
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            voiceRecognizer.startListening(intent);
        } catch (RuntimeException e) {
            finishVoice(null, "failed");
        }
    }

    /** Ends the one request: frees the recognizer and answers the waiting call. */
    private void finishVoice(String text, String error) {
        PluginCall call = voiceCall;
        voiceCall = null;
        SpeechRecognizer recognizer = voiceRecognizer;
        voiceRecognizer = null;
        if (recognizer != null) recognizer.destroy();
        if (call == null) return;
        resolveVoice(call, text, error);
        getBridge().releaseCall(call);
    }

    private static void resolveVoice(PluginCall call, String text, String error) {
        JSObject ret = new JSObject();
        if (text != null) ret.put("text", text);
        if (error != null) ret.put("error", error);
        call.resolve(ret);
    }

    // ---- 📝 Recipes: taught in one app, replayed by the accessibility service ----

    /** The service's progress, to the web: stage = started | step | approve | done | failed | stopped | recording | recorded. */
    public static void emitRecipeEvent(String stage, String detail, int index, int total) {
        LocalBrowserPlugin instance = activeInstance != null ? activeInstance.get() : null;
        if (instance == null) {
            return;
        }
        JSObject event = new JSObject();
        event.put("stage", stage);
        event.put("detail", detail == null ? "" : detail);
        event.put("index", index);
        event.put("total", total);
        instance.notifyListeners("recipeEvent", event);
    }

    /** Is the STAR NET accessibility service switched on, and is it connected right now. */
    @PluginMethod
    public void recipeServiceStatus(PluginCall call) {
        Context context = getContext();
        ComponentName me = new ComponentName(context, AssistantAccessibilityService.class);
        String enabled = Settings.Secure.getString(context.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        boolean switchedOn = enabled != null && (enabled.contains(me.flattenToString()) || enabled.contains(me.flattenToShortString()));
        JSObject ret = new JSObject();
        ret.put("enabled", switchedOn);
        ret.put("connected", AssistantAccessibilityService.isConnected());
        call.resolve(ret);
    }

    /** Opens Android's accessibility list, where he switches STAR NET on. */
    @PluginMethod
    public void openAccessibilitySettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    /** The apps he can teach a recipe in: the ones with a launcher icon, by name, not STAR NET itself. */
    @PluginMethod
    public void launchableApps(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN);
        main.addCategory(Intent.CATEGORY_LAUNCHER);
        java.util.Map<String, String> byPackage = new java.util.HashMap<>();
        for (ResolveInfo info : pm.queryIntentActivities(main, 0)) {
            if (info.activityInfo == null) continue;
            String pkg = info.activityInfo.packageName;
            if (pkg == null || pkg.equals(getContext().getPackageName())) continue;
            if (!byPackage.containsKey(pkg)) byPackage.put(pkg, String.valueOf(info.loadLabel(pm)));
        }
        java.util.List<java.util.Map.Entry<String, String>> list = new ArrayList<>(byPackage.entrySet());
        list.sort((a, b) -> a.getValue().compareToIgnoreCase(b.getValue()));
        JSArray apps = new JSArray();
        for (java.util.Map.Entry<String, String> entry : list) {
            JSObject app = new JSObject();
            app.put("package", entry.getKey());
            app.put("label", entry.getValue());
            apps.put(app);
        }
        JSObject ret = new JSObject();
        ret.put("apps", apps);
        call.resolve(ret);
    }

    /** Starts teaching: opens the app he chose, and records the taps he makes in it. */
    @PluginMethod
    public void recipeRecordStart(PluginCall call) {
        String pkg = call.getString("package");
        JSObject ret = new JSObject();
        if (pkg == null || pkg.isEmpty()) {
            call.reject("اختر التطبيق أولا");
            return;
        }
        boolean started = AssistantAccessibilityService.startRecording(pkg);
        if (started) {
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
            if (launch != null) {
                // from its first page: a run starts there too
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                getContext().startActivity(launch);
            }
        }
        ret.put("started", started);
        call.resolve(ret);
    }

    /** Stops teaching; resolves { steps } - the taps recorded. */
    @PluginMethod
    public void recipeRecordStop(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("steps", AssistantAccessibilityService.stopRecording());
        call.resolve(ret);
    }

    /** The steps of a recording that ended while the app was closed (the floating button stopped it), once. */
    @PluginMethod
    public void recipeTakeRecording(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("steps", AssistantAccessibilityService.takeRecording());
        call.resolve(ret);
    }

    /** Runs a recipe: { name, package, steps } - the app opens and the steps are taken one by one. */
    @PluginMethod
    public void recipeRun(PluginCall call) {
        String error = AssistantAccessibilityService.startRun(call.getString("name"), call.getString("package"), call.getArray("steps"));
        JSObject ret = new JSObject();
        ret.put("started", error == null);
        if (error != null) ret.put("error", error);
        call.resolve(ret);
    }

    /** He approved the money tap the run is waiting at. */
    @PluginMethod
    public void recipeApprove(PluginCall call) {
        AssistantAccessibilityService.approveRun();
        call.resolve();
    }

    /** He stopped the run. */
    @PluginMethod
    public void recipeStop(PluginCall call) {
        AssistantAccessibilityService.stopRun();
        call.resolve();
    }

    /** Where the run is now (the app may have been closed while it ran): state idle | running | waiting. */
    @PluginMethod
    public void recipeState(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("state", AssistantAccessibilityService.runState);
        ret.put("name", AssistantAccessibilityService.runName);
        ret.put("index", AssistantAccessibilityService.runIndex);
        ret.put("total", AssistantAccessibilityService.runTotal);
        ret.put("detail", AssistantAccessibilityService.runDetail);
        call.resolve(ret);
    }

    private boolean isMultiProfileSupported() {
        return WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
    }
}
