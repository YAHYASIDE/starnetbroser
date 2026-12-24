package com.starnetbroser.localbrowser;

import android.content.Context;
import com.getcapacitor.JSObject;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONTokener;

/**
 * Loading the bundled script and parsing its result is identical whether the caller is
 * AccountBrowserActivity (a visible, user-initiated "تحديث من Starlink" tap) or AutoSyncWorker (a
 * background, unattended periodic run) - both inject the exact same asset into the exact same
 * kind of isolated per-account WebView and get back the exact same JSON-encoded string. Shared
 * here so the two never drift out of sync with each other.
 *
 * The bundle itself (see injectedScript.ts) only ever DEFINES a handful of `__starnet*` functions
 * on globalThis and runs nothing on its own - every method below appends the one trailing
 * statement that actually invokes a given step (extract the current page, or one of the Stage-2
 * navigation taps in navigation.ts), so a single multi-page sync re-injects the same cached bundle
 * text several times, once per step, each time with a different trailing call.
 */
final class StarlinkExtractorSupport {

    private static volatile String cachedExtractorScript;

    private StarlinkExtractorSupport() {
    }

    /** Reads whatever section of the page is currently open (Stage 1) - the result is a
     * JSON-encoded fields object, parsed with parseExtractedFields. */
    static String loadExtractScript(Context context) throws IOException {
        return loadBundle(context) + "\n__starnetExtract();";
    }

    /** Clicks the `index`th icon (0-based, top to bottom) in the account portal's own right-edge
     * icon rail (see navigation.ts's own doc - e.g. index 1 opens "الاشتراكات", index 3 opens
     * "فوترة"). The result is a bare boolean, parsed with parseBooleanResult. */
    static String loadClickIconRailItemScript(Context context, int index) throws IOException {
        return loadBundle(context) + "\n__starnetClickIconRailItem(" + index + ");";
    }

    /** Opens "الفوترة" - only when the rail is a full-access one (a limited email's 4th icon is
     * "الإعدادات", never billing). Boolean result. */
    static String loadClickBillingRailItemScript(Context context) throws IOException {
        return loadBundle(context) + "\n__starnetClickBillingRailItem();";
    }

    /** Opens "الإعدادات" - the LAST rail icon on any account (full-access or limited). Its
     * Settings → Users table carries the Admin role the operator confirmed is how a "primary"
     * email is truly known. Boolean result. */
    static String loadClickSettingsRailItemScript(Context context) throws IOException {
        return loadBundle(context) + "\n__starnetClickSettingsRailItem();";
    }

    /** Opens "الاشتراكات" - by the rail icon's own aria-label first (reliable on any layout),
     * geometry as fallback. Boolean result. */
    static String loadClickSubscriptionsRailItemScript(Context context) throws IOException {
        return loadBundle(context) + "\n__starnetClickSubscriptionsRailItem();";
    }

    /** Within one multi-page sync run, a page that read the service as stopped (e.g. the Home
     * page's "تم تعطيل خدمتك بسبب..." banner) is never overwritten by a later page of the same run
     * that only shows the plan's "نشط" badge. Returns whether the run has seen "stopped" so far. */
    static boolean keepStoppedWithinRun(JSObject fields, boolean runSawStopped) {
        String status = fields.optString("serviceStatus", "");
        if ("suspended".equals(status) || "canceled".equals(status)) return true;
        if (runSawStopped && ("active".equals(status) || "standby".equals(status))) fields.remove("serviceStatus");
        return runSawStopped;
    }

    /** Within one run, a Home read that showed the "restricted - outside its home country" banner is
     * never undone by a later read of the same run without it. Real, confirmed miss: Starlink
     * prints its banners a moment after the rest of Home, so one read can land before them and
     * see "Home, no banner" (= not restricted). Returns whether the run has seen it so far. */
    static boolean keepRestrictedWithinRun(JSObject fields, boolean runSawRestricted) {
        if (!fields.has("isRestricted")) return runSawRestricted;
        if (fields.optBoolean("isRestricted", false)) return true;
        if (runSawRestricted) fields.remove("isRestricted");
        return runSawRestricted;
    }

    /** Clicks the account's first subscription row on the "الاشتراكات" list page. Boolean result. */
    static String loadClickFirstSubscriptionRowScript(Context context) throws IOException {
        return loadBundle(context) + "\n__starnetClickFirstSubscriptionRow();";
    }

    /** Expands the "الأجهزة" accordion (confirmed always collapsed by default) on the "الاشتراك"
     * detail page, so its device status dots actually render for the next extract step to find.
     * Boolean result. */
    static String loadExpandDevicesSectionScript(Context context) throws IOException {
        return loadBundle(context) + "\n__starnetExpandDevicesSection();";
    }

    /** One tap toward the page in English (language.ts): the result is one of "english",
     * "loading", "clicked", "globe", "menu", "unknown" - parsed with parseStringResult.
     * `menuOpened` = the ☰ was already tapped in this run, so it is never tapped again. */
    static String loadEnsureEnglishScript(Context context, boolean menuOpened) throws IOException {
        return loadBundle(context) + "\n__starnetEnsureEnglish(" + menuOpened + ");";
    }

    /** 🛑 «إلغاء الاشتراك»: how many subscription rows the «الاشتراكات» list shows (a number). */
    static String loadSubscriptionRowCountScript(Context context) throws IOException {
        return loadBundle(context) + "\n__starnetSubscriptionRowCount();";
    }

    /** Opens the `index`th (0-based) subscription row. Boolean result. */
    static String loadClickSubscriptionRowScript(Context context, int index) throws IOException {
        return loadBundle(context) + "\n__starnetClickSubscriptionRow(" + index + ");";
    }

    /** One cancelling step on the open subscription (cancelSubscription.ts) - a string result. */
    static String loadCancelStepScript(Context context, String reason) throws IOException {
        return loadCancelStepScript(context, reason, null);
    }

    /** `describe`: the operator's own words for «Please describe your reason» (null = the reason itself). */
    static String loadCancelStepScript(Context context, String reason, String describe) throws IOException {
        return loadBundle(context) + "\n__starnetCancelStep(" + LoginAutofill.literal(reason) + ", " + LoginAutofill.literal(describe == null ? "" : describe) + ");";
    }

    /** 🧪 The open page's masked structure + colors (snapshot.ts) - a JSON string result. */
    static String loadSnapshotScript(Context context) throws IOException {
        return loadBundle(context) + "\n__starnetSnapshot();";
    }

    private static String loadBundle(Context context) throws IOException {
        String cached = cachedExtractorScript;
        if (cached != null) {
            return cached;
        }
        StringBuilder builder = new StringBuilder();
        try (
            InputStream input = context.getAssets().open("starlinkExtractor.js");
            BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))
        ) {
            String line;
            while ((line = reader.readLine()) != null) {
                builder.append(line).append('\n');
            }
        }
        String script = builder.toString();
        cachedExtractorScript = script;
        return script;
    }

    /**
     * WebView#evaluateJavascript hands back a JSON-encoded string (e.g. a literal newline comes
     * back as the two characters \ and n) - org.json (built into Android since API 1, no extra
     * dependency) decodes that encoding first, then parses the resulting JSON text itself.
     */
    static JSObject parseExtractedFields(String evaluateJavascriptResult) {
        if (evaluateJavascriptResult == null || "null".equals(evaluateJavascriptResult)) {
            return null;
        }
        try {
            Object unquoted = new JSONTokener(evaluateJavascriptResult).nextValue();
            if (!(unquoted instanceof String) || ((String) unquoted).isEmpty()) {
                return null;
            }
            return new JSObject((String) unquoted);
        } catch (JSONException e) {
            return null;
        }
    }

    /** One page read in comparable form for SettleTracker: "" when nothing was found; the dots'
     * diagnostic (dotTrace - its candidate colors shift between reads) is left out. */
    static String settleKey(JSObject fields) {
        if (fields == null || fields.length() == 0) return "";
        try {
            JSObject copy = new JSObject(fields.toString());
            copy.remove("dotTrace");
            return copy.length() == 0 ? "" : copy.toString();
        } catch (JSONException e) {
            return fields.toString();
        }
    }

    /** The devices section has loaded its telemetry: a dish or Wi-Fi dot has a real color. */
    static boolean hasColoredDot(JSObject fields) {
        if (fields == null) return false;
        return isColoredDot(fields.optString("dishStatus", "")) || isColoredDot(fields.optString("wifiStatus", ""));
    }

    /** 🛂 Home has loaded: the travel-registration notice was decided (its banner, or the account line without it). */
    static boolean hasHomeRead(JSObject fields) {
        return fields != null && fields.has("travelRegistrationRequired");
    }

    /** The Billing page's renewal day has loaded (its «Billing Cycle» box comes after the balance). */
    static boolean hasRenewalDate(JSObject fields) {
        return fields != null && !fields.optString("renewalDate", "").trim().isEmpty();
    }

    private static boolean isColoredDot(String status) {
        return "online".equals(status) || "offline".equals(status) || "warning".equals(status);
    }

    /** A JS string result ("\"english\"") unquoted; "" for anything else (null, a non-string). */
    static String parseStringResult(String evaluateJavascriptResult) {
        if (evaluateJavascriptResult == null) return "";
        try {
            Object value = new JSONTokener(evaluateJavascriptResult).nextValue();
            return value instanceof String ? (String) value : "";
        } catch (JSONException e) {
            return "";
        }
    }

    /** evaluateJavascript's completion value for a JS `true`/`false` return is the bare literal
     * string "true"/"false" (never quoted like a string result) - anything else (null, "undefined",
     * a thrown-away value) is treated as false, never as an error to propagate. */
    static boolean parseBooleanResult(String evaluateJavascriptResult) {
        return "true".equals(evaluateJavascriptResult);
    }
}
