package com.starnetbroser.localbrowser;

import android.webkit.CookieManager;
import androidx.webkit.Profile;
import androidx.webkit.ProfileStore;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🔐 One device's Starlink sign-in (its isolated browser's cookies): read and put back. Used by the plugin (the app on the screen) and by
 * LinkBackgroundService (the app closed - his Dec 26 2026 «حتى والتطبيق مغلق»), so both do exactly the same. Main thread only; no value is
 * ever logged or written to a file.
 */
final class SessionCookies {

    // The only hosts a session cookie is ever read from - matches AllowedUrl's own allow-listed
    // domain. android.webkit.CookieManager has no "list every cookie in this profile" API;
    // querying by URL is the only bulk-read it offers, so this fixed, small list is what makes
    // exportSessionCookies possible at all without guessing at arbitrary subdomains. The apex
    // comes first: what it sees is restored domain-wide (see CookieStringUtil#buildRestoreCookies).
    static final String APEX_HOST = "starlink.com";
    static final String[] URLS = {
        "https://starlink.com",
        "https://www.starlink.com",
        "https://api.starlink.com",
        "https://auth.starlink.com",
        // 🔑 His Nov 15 2026 report («كل المسؤولين والمندوبين… تأتي الجلسة غير مسجّلة»): a cookie kept under a deeper
        // path or on another sign-in host was never read, so never sent. getCookie(url) only returns the cookies whose
        // path covers the url - these add Starlink's api / auth paths and its other sign-in hosts (restored host-only,
        // keeping their path - CookieStringUtil).
        "https://starlink.com/api",
        "https://www.starlink.com/api",
        "https://starlink.com/auth",
        "https://www.starlink.com/auth",
        "https://api.starlink.com/auth",
        "https://account.starlink.com",
        "https://accounts.starlink.com",
        "https://login.starlink.com",
        "https://sso.starlink.com",
        "https://id.starlink.com",
    };

    private SessionCookies() {}

    /** The account's isolated profile's CookieManager, or null when the profile was never created
     * (never opened) - never creates one. */
    static CookieManager existing(String accountId) {
        String profileName;
        try {
            profileName = ProfileNaming.profileNameFor(accountId);
        } catch (RuntimeException ex) {
            return null;
        }
        Profile profile = ProfileStore.getInstance().getProfile(profileName);
        return profile == null ? null : profile.getCookieManager();
    }

    static boolean any(CookieManager cookieManager) {
        for (String url : URLS) {
            String cookie = cookieManager.getCookie(url);
            if (cookie != null && !cookie.isEmpty()) return true;
        }
        return false;
    }

    /** The device holds a sign-in ticket. */
    static boolean hasTicket(String accountId) {
        CookieManager cookieManager = existing(accountId);
        if (cookieManager == null) return false;
        for (String url : URLS) if (SignInStep.hasTicket(cookieManager.getCookie(url))) return true;
        return false;
    }

    /** Address → its cookie line; null when the device was never opened here or holds nothing. */
    static JSONObject read(String accountId) throws JSONException {
        CookieManager cookieManager = existing(accountId);
        if (cookieManager == null) return null;
        JSONObject byUrl = new JSONObject();
        for (String url : URLS) {
            String cookie = cookieManager.getCookie(url);
            if (cookie != null && !cookie.isEmpty()) byUrl.put(url, cookie);
        }
        return byUrl.length() > 0 ? byUrl : null;
    }

    /** Puts a Starlink session into the device's browser (its profile is made when missing). Only allow-listed addresses are written. */
    static boolean put(String accountId, JSONObject byUrl) {
        if (accountId == null || accountId.trim().isEmpty() || byUrl == null) return false;
        Map<String, String> cookiesByUrl = new LinkedHashMap<>();
        Iterator<String> urls = byUrl.keys();
        while (urls.hasNext()) {
            String url = urls.next();
            if (AllowedUrl.isAllowed(url)) cookiesByUrl.put(url, byUrl.optString(url, null));
        }
        return restore(ProfileNaming::profileNameFor, accountId, cookiesByUrl, APEX_HOST);
    }

    /** minSdk is below java.util.function's API 24. */
    interface Naming {
        String profileFor(String accountId);
    }

    static boolean restore(Naming naming, String deviceId, Map<String, String> cookiesByUrl, String apexHost) {
        List<CookieStringUtil.RestoreCookie> cookies = CookieStringUtil.buildRestoreCookies(cookiesByUrl, apexHost);
        if (cookies.isEmpty()) return false;
        String profileName;
        try {
            profileName = naming.profileFor(deviceId);
        } catch (RuntimeException ex) {
            return false;
        }
        CookieManager cookieManager = ProfileStore.getInstance().getOrCreateProfile(profileName).getCookieManager();
        for (CookieStringUtil.RestoreCookie cookie : cookies) cookieManager.setCookie(cookie.url, cookie.cookie);
        cookieManager.flush();
        return true;
    }
}
