package com.starnetbroser.localbrowser;

import java.lang.ref.WeakReference;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 👆 Repeated taps on «افتح» opened the same account's browser again and again: several sessions, then the phone asks
 * to close the app (his Dec 2026 report). No Android types so it can be unit-tested: a request for the same key within
 * {@link #REPEAT_WINDOW_MS} is a repeat. A key whose browser is already open is always let through - the launch brings
 * that same window to the front (no MULTIPLE_TASK flag, so never a second one); blocking it made the button do nothing
 * (his Dec 22 2026 «بكل ضغط يفتح»).
 */
final class LaunchGate {

    static final long REPEAT_WINDOW_MS = 2_000L;

    private static final Map<String, Long> lastRequest = new ConcurrentHashMap<>();
    private static final Map<String, WeakReference<Object>> openNow = new ConcurrentHashMap<>();

    private LaunchGate() {}

    /** True when this launch may go ahead. The caller passes a monotonic clock (SystemClock.elapsedRealtime). */
    static boolean mayOpen(String key, long now) {
        if (key == null) return true;
        if (isOpen(key)) return true;
        final boolean[] allowed = {false};
        lastRequest.compute(key, (k, last) -> {
            if (last != null && now - last < REPEAT_WINDOW_MS) return last;
            allowed[0] = true;
            return now;
        });
        return allowed[0];
    }

    /** Records that the browser for this key is on screen. */
    static void opened(String key, Object activity) {
        if (key != null) openNow.put(key, new WeakReference<>(activity));
    }

    /** Forgets the browser for this key once its activity is destroyed - the next tap opens at once. */
    static void closed(String key, Object activity) {
        if (key == null) return;
        openNow.computeIfPresent(key, (k, ref) -> {
            if (ref.get() != null && ref.get() != activity) return ref;
            lastRequest.remove(k);
            return null;
        });
    }

    static boolean isOpen(String key) {
        WeakReference<Object> ref = openNow.get(key);
        if (ref == null) return false;
        if (ref.get() == null) {
            openNow.remove(key);
            return false;
        }
        return true;
    }

    /** Tests only. */
    static void reset() {
        lastRequest.clear();
        openNow.clear();
    }
}
