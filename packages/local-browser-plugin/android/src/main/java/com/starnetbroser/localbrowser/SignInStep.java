package com.starnetbroser.localbrowser;

import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * 🔑 «أعد تسجيل الدخول تلقائيًا» (his Dec 26 2026 ask): what one device's sign-in does next, decided from what its page shows. The page's
 * own scripts type and press (LoginAutofill, StarlinkLoginWatch.AUTO_SCRIPT, StarlinkTwoStep) - only «التالي», «تسجيل الدخول» and
 * «التحقق»; this class only watches, asks for the code, and ends the device: signed in, or why not. A screen it does not know is never
 * touched. Pure, unit-tested.
 */
final class SignInStep {

    static final String OK = "ok";
    /** It was signed in all along. */
    static final String ALREADY = "already";
    static final String WRONG_PASSWORD = "wrongPassword";
    static final String NO_CODE = "noCode";
    static final String CODE_REFUSED = "codeRefused";
    /** «بريد الرموز» can't be read (not linked, or Google took the permission back). */
    static final String MAIL = "mail";
    /** «أنا لست روبوتًا»: never answered, the whole run stops. */
    static final String HUMAN = "human";
    static final String UNKNOWN = "unknown";
    static final String STUCK = "stuck";
    static final String OFFLINE = "offline";
    static final String RATE_LIMITED = "rateLimited";

    /** poll()'s answer when the code must be fetched; null = keep waiting; anything else ends the device. */
    static final String FETCH = "fetch";
    /** Signed in, but Starlink shows a page of its own (an offer to add a passkey…): the account's address is opened, nothing is pressed. */
    static final String HOME = "home";

    static final long POLL_MS = 1500;
    static final long LOAD_LIMIT_MS = 60_000;
    static final long DEVICE_LIMIT_MS = 7 * 60_000;
    /** The account page must stay: Starlink shows it for a moment before its sign-in page. */
    static final int ACCOUNT_POLLS = 3;
    static final int ACCOUNT_POLLS_UNSEEN = 6;
    /** ~21 s on a screen that is neither the sign-in, the code nor the account. */
    static final int UNKNOWN_POLLS = 14;
    /** ~30 s on the sign-in page and nothing gets typed or pressed. */
    static final int IDLE_POLLS = 20;
    /** ~12 s of a human check on the screen while nothing moves. */
    static final int HUMAN_POLLS = 8;
    static final int MAX_FILLS = 2;
    static final long AFTER_FILL_MS = 30_000;

    /**
     * {"h":1 a human check is on the screen, "t": the page's heading}. The invisible «reCAPTCHA» badge every visit carries is not a check.
     * The heading goes into the report («ظهر: …») - never a field's value, and any address in it is cut.
     */
    static final String PAGE_SCRIPT = "(function(){"
        + "function vis(el){var r=el.getBoundingClientRect();if(r.width<200||r.height<50||r.bottom<=0||r.right<=0)return false;"
        + "var s=getComputedStyle(el);return s.visibility!=='hidden'&&s.display!=='none'&&s.opacity!=='0';}"
        + "var h=0,f=document.querySelectorAll('iframe');for(var i=0;i<f.length;i++){"
        + "if(/recaptcha|hcaptcha|turnstile|challenges\\.cloudflare|arkose|funcaptcha/i.test(f[i].src||'')&&!f[i].closest('.grecaptcha-badge')&&vis(f[i])){h=1;break;}}"
        + "var b=((document.body&&document.body.innerText)||'').slice(0,4000);"
        + "if(/لست روبوت|أنك إنسان|not a robot|you are human|you're human|unusual activity/i.test(b))h=1;"
        + "var t='',l=document.querySelectorAll('h1,h2,[role=heading]');for(var j=0;j<l.length&&!t;j++){var r=l[j].getBoundingClientRect();"
        + "if(r.width>0&&r.height>0)t=(l[j].textContent||'').replace(/\\s+/g,' ').trim();}"
        + "if(!t)t=b.replace(/\\s+/g,' ').trim();"
        + "return JSON.stringify({h:h,t:t.replace(/\\S+@\\S+/g,'').trim().slice(0,70)});})()";

    /** What the page shows at one poll. */
    static final class Seen {
        boolean loaded = true;
        /** The page is on starlink.com (nothing is run or typed elsewhere). */
        boolean allowed = true;
        /** SessionProbe: login / account / other. */
        String probe = SessionProbe.PROBE_OTHER;
        StarlinkLoginWatch.State form;
        boolean twoStep;
        boolean human;
        /** The device's cookies carry a sign-in ticket. */
        boolean ticket;
        String heading = "";
    }

    private final long startedAt;
    private boolean sawSignIn;
    private int accountPolls;
    private int unknownPolls;
    private int idlePolls;
    private int humanPolls;
    private long notLoadedSince = -1;
    private String lastKey = "";
    private int fills;
    private long filledAt;
    private boolean fetching;
    private String heading = "";
    private boolean wentHome;

    SignInStep(long now) {
        startedAt = now;
    }

    /** What the page said when it ended («ظهر: …»). */
    String heading() {
        return heading;
    }

    /** The sign-in page (or the code page) was reached: a code asked for now is this sign-in's. */
    boolean sawSignIn() {
        return sawSignIn;
    }

    void codeTyped(long now) {
        fetching = false;
        fills++;
        filledAt = now;
    }

    /** No code came: why the device ends. */
    String codeMissing(boolean mailRefused) {
        fetching = false;
        if (mailRefused) return MAIL;
        return fills > 0 ? CODE_REFUSED : NO_CODE;
    }

    String poll(Seen s, long now) {
        if (s.heading != null && !s.heading.isEmpty()) heading = s.heading;
        if (now - startedAt > DEVICE_LIMIT_MS) return STUCK;
        if (!s.loaded) {
            if (notLoadedSince < 0) notLoadedSince = now;
            return now - notLoadedSince > LOAD_LIMIT_MS ? OFFLINE : null;
        }
        notLoadedSince = -1;
        if (!s.allowed) {
            heading = "خرجت الصفحة من موقع Starlink";
            return unknown();
        }
        StarlinkLoginWatch.State form = s.form;
        boolean email = form != null && form.hasEmailField;
        boolean password = form != null && form.hasPasswordField;
        String note = form == null ? "" : form.note;
        if (form != null && form.wrongPassword) return WRONG_PASSWORD;

        // A step forward starts the human check's count again (some answer themselves).
        String key = (email ? "e" : "") + (password ? "p" : "") + (s.twoStep ? "2" : "") + s.probe;
        if (!key.equals(lastKey)) {
            lastKey = key;
            humanPolls = 0;
            idlePolls = 0;
            unknownPolls = 0;
        }
        if (s.human) {
            if (++humanPolls >= HUMAN_POLLS) return HUMAN;
        } else humanPolls = 0;

        if (s.twoStep) {
            sawSignIn = true;
            accountPolls = 0;
            if (fetching || (fills > 0 && now - filledAt < AFTER_FILL_MS)) return null;
            if (fills >= MAX_FILLS) return CODE_REFUSED;
            fetching = true;
            return FETCH;
        }
        if (email || password) {
            sawSignIn = true;
            accountPolls = 0;
            if (note.startsWith("stuck")) return STUCK;
            if (note.startsWith("next") || note.startsWith("in")) idlePolls = 0;
            else if (++idlePolls >= IDLE_POLLS) return STUCK;
            return null;
        }
        if (SessionProbe.PROBE_ACCOUNT.equals(s.probe)) {
            // never signed in here and no ticket: the account's shell before its sign-in page
            if (!sawSignIn && !s.ticket) return unknown();
            unknownPolls = 0;
            if (++accountPolls >= (sawSignIn ? ACCOUNT_POLLS : ACCOUNT_POLLS_UNSEEN)) return sawSignIn ? OK : ALREADY;
            return null;
        }
        accountPolls = 0;
        String end = unknown();
        if (end != null && sawSignIn && s.ticket && !wentHome) {
            wentHome = true;
            unknownPolls = 0;
            return HOME;
        }
        return end;
    }

    private String unknown() {
        return ++unknownPolls >= UNKNOWN_POLLS ? UNKNOWN : null;
    }

    /** PAGE_SCRIPT's answer into `s`. */
    static void readPage(String evaluateResult, Seen s) {
        try {
            Object unquoted = evaluateResult == null ? null : new JSONTokener(evaluateResult).nextValue();
            if (!(unquoted instanceof String)) return;
            JSONObject o = new JSONObject((String) unquoted);
            s.human = o.optInt("h", 0) == 1;
            s.heading = o.optString("t", "");
        } catch (JSONException unreadable) {
            // the next poll reads it
        }
    }

    /** A cookie line («a=1; b=2») with Starlink's sign-in ticket in it - the same names as the app's sessionTicket.ts. */
    static boolean hasTicket(String cookieLine) {
        if (cookieLine == null) return false;
        for (String part : cookieLine.split(";")) {
            int eq = part.indexOf('=');
            if (eq <= 0) continue;
            String name = part.substring(0, eq).trim().toLowerCase(java.util.Locale.ROOT);
            String value = part.substring(eq + 1).trim();
            if (value.isEmpty()) continue;
            if (name.startsWith("starlink.com.access") || name.startsWith("starlink.com.sso") || value.length() >= 1000) return true;
        }
        return false;
    }
}
