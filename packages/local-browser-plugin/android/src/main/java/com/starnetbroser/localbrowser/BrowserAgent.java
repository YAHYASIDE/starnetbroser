package com.starnetbroser.localbrowser;

/**
 * 💳 The user agent the account browsers send: the phone's own Chrome-for-Android string without the marks a WebView adds
 * («; wv» in the device part and «Version/4.0 » before «Chrome/»), which card processors and banks read as an embedded browser
 * and decline (his Dec 2 2026 report: the payment fails here and works in Chrome with the same card). Pure - BrowserAgentTest.
 */
final class BrowserAgent {

    private BrowserAgent() {}

    static String chromeLike(String webViewAgent) {
        if (webViewAgent == null || webViewAgent.trim().isEmpty()) return webViewAgent;
        return webViewAgent.replace("; wv)", ")").replace(" Version/4.0", "").replaceAll("Version/\\d+\\.\\d+ ", "");
    }
}
