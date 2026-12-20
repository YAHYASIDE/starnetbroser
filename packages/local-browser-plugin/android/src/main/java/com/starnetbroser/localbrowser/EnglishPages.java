package com.starnetbroser.localbrowser;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * 🇬🇧 His Dec 20 2026 ask: the account browser opened Starlink in Spanish on one phone, Arabic on another and English on a third
 * (the page follows the phone's language). Every Starlink page is now asked for in English whatever the phone's language:
 * the request says «Accept-Language: en-US» (each main-frame load and redirect), and the page's own `navigator.language` answers en-US.
 * The sync still switches a page that stays foreign by the language picker (language.ts). Pure - EnglishPagesTest.
 */
final class EnglishPages {

    static final String ACCEPT_LANGUAGE = "en-US,en;q=0.9";
    static final Set<String> ORIGINS = new java.util.HashSet<>(java.util.Arrays.asList("https://starlink.com", "https://*.starlink.com"));
    static final String LANGUAGE_SCRIPT =
        "(function(){try{var l=Object.freeze(['en-US','en']);"
            + "Object.defineProperty(navigator,'language',{get:function(){return 'en-US'},configurable:true});"
            + "Object.defineProperty(navigator,'languages',{get:function(){return l},configurable:true});}catch(e){}})();";

    private EnglishPages() {}

    /** The headers every Starlink page load carries. */
    static Map<String, String> headers() {
        Map<String, String> out = new HashMap<>();
        out.put("Accept-Language", ACCEPT_LANGUAGE);
        return out;
    }

    /** Only Starlink's own pages are asked for in English (a bank's 3-D Secure page keeps its own language). */
    static boolean wants(String url) {
        return AllowedUrl.isAllowed(url);
    }

    /** True when this request already asks for English (a load we issued ourselves) - it must not be re-issued. */
    static boolean alreadyEnglish(Map<String, String> requestHeaders) {
        if (requestHeaders == null) return false;
        for (Map.Entry<String, String> e : requestHeaders.entrySet()) {
            if ("Accept-Language".equalsIgnoreCase(e.getKey()) && e.getValue() != null && e.getValue().toLowerCase(java.util.Locale.ROOT).startsWith("en")) return true;
        }
        return false;
    }

    /** A main-frame GET to Starlink that does not yet ask for English: re-issued with the header. */
    static boolean shouldReissue(String url, String method, boolean mainFrame, Map<String, String> requestHeaders) {
        return mainFrame && "GET".equalsIgnoreCase(method) && wants(url) && !alreadyEnglish(requestHeaders);
    }

    static Set<String> origins() {
        return Collections.unmodifiableSet(ORIGINS);
    }
}
