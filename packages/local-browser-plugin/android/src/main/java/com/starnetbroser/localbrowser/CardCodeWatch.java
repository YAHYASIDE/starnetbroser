package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.PowerManager;
import java.io.IOException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * 🔑 Reads the KAST / RedotPay codes (CardCode) from every Gmail he linked for them, while «كلاص» is on and the screen is lit: every 20 seconds, at once
 * when a mail's notification comes, and every few seconds while the card's own app is open. Read-only; only a card's mail is opened, of the others the
 * sender and the subject are looked at. A code lives in memory for 5 minutes and is never written anywhere.
 */
final class CardCodeWatch {

    /** «كلاص»: shows the code over the screen. Any thread. */
    interface Screen {
        void code(CardCode.Found found);
    }

    private static final String PREFS = "starnet_card_codes";
    private static final String KEY_EMAILS = "emails";
    private static final String KEY_LOST = "lost";
    private static final long CALM_MS = 20_000;
    private static final long KEEN_MS = 4_000;
    private static final long HURRY_FOR_MS = 60_000;
    private static final long NO_NET_MS = 45_000;
    private static final long TOKEN_MS = 10 * 60_000;

    private static volatile CardCodeWatch live;
    private static CardCode.Found latest;
    /** What was shown in the last minutes: the same code comes by the notification and by the mail. */
    private static final Map<String, Long> shown = new HashMap<>();

    // ---- the linked mails ----

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static Set<String> emails(Context context) {
        return new TreeSet<>(prefs(context).getStringSet(KEY_EMAILS, java.util.Collections.emptySet()));
    }

    /** Those Google no longer lets it read without asking him. */
    static Set<String> lost(Context context) {
        Set<String> lost = new TreeSet<>(prefs(context).getStringSet(KEY_LOST, java.util.Collections.emptySet()));
        lost.retainAll(emails(context));
        return lost;
    }

    static synchronized void link(Context context, String email, boolean on) {
        put(context, KEY_EMAILS, email, on);
        put(context, KEY_LOST, email, false);
        CardCodeWatch watch = live;
        if (watch != null) watch.forget(email);
        hurry();
    }

    private static synchronized boolean put(Context context, String key, String email, boolean in) {
        String e = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
        Set<String> set = new TreeSet<>(prefs(context).getStringSet(key, java.util.Collections.emptySet()));
        if (e.isEmpty() || !(in ? set.add(e) : set.remove(e))) return false;
        prefs(context).edit().putStringSet(key, set).apply();
        return true;
    }

    // ---- the code ----

    /** The last code while it is still worth something, or null. */
    static synchronized CardCode.Found latest(long now) {
        if (latest != null && (now - latest.at > CardCode.KEEP_MS || now < latest.at)) latest = null;
        return latest;
    }

    /** One was found. False = it was shown already, or «كلاص» is off. */
    static boolean offer(CardCode.Found found, Screen screen) {
        if (found == null || screen == null) return false;
        synchronized (CardCodeWatch.class) {
            for (java.util.Iterator<Long> it = shown.values().iterator(); it.hasNext(); ) if (Math.abs(found.at - it.next()) > 2 * CardCode.KEEP_MS) it.remove();
            if (shown.containsKey(found.code)) return false;
            shown.put(found.code, found.at);
            latest = found;
        }
        screen.code(found);
        return true;
    }

    static synchronized void clear() {
        latest = null;
        shown.clear();
    }

    /** A notification came (KastNotificationListener): the code may be written in it; if not, a mail that came is looked for at once. */
    static void notice(String pkg, boolean chat, String title, String text) {
        CardCodeWatch watch = live;
        if (watch == null || emails(watch.context).isEmpty()) return;
        if (offer(CardCode.inNotice(pkg, chat, title, text, System.currentTimeMillis()), watch.screen)) return;
        String app = pkg == null ? "" : pkg.toLowerCase(Locale.ROOT);
        if (app.equals("com.google.android.gm") || app.contains("mail") || app.contains("kast") || app.contains("redotpay")) hurry();
    }

    // ---- the reading ----

    private final Context context;
    private final Screen screen;
    private final ScheduledExecutorService work = Executors.newSingleThreadScheduledExecutor();
    private ScheduledFuture<?> next;
    private volatile long hurryUntil;
    private volatile boolean over;
    private final Map<String, String> tokens = new HashMap<>();
    private final Map<String, Long> tokenAt = new HashMap<>();
    private final Map<String, Integer> refused = new HashMap<>();
    private final Set<String> right = new HashSet<>();
    private final Map<String, Set<String>> seen = new HashMap<>();

    private CardCodeWatch(Context context, Screen screen) {
        this.context = context.getApplicationContext();
        this.screen = screen;
    }

    static synchronized void start(Context context, Screen screen) {
        stop();
        live = new CardCodeWatch(context, screen);
        live.again(500);
    }

    static synchronized void stop() {
        CardCodeWatch watch = live;
        live = null;
        if (watch == null) return;
        watch.over = true;
        watch.work.shutdownNow();
    }

    /** Look now, and often for a minute. */
    static void hurry() {
        CardCodeWatch watch = live;
        if (watch == null) return;
        watch.hurryUntil = System.currentTimeMillis() + HURRY_FOR_MS;
        watch.again(0);
    }

    /** The screen was lit or unlocked. */
    static void wake() {
        CardCodeWatch watch = live;
        if (watch != null) watch.again(0);
    }

    private synchronized void again(long ms) {
        if (over) return;
        if (next != null) next.cancel(false);
        try {
            next = work.schedule(this::turn, ms, TimeUnit.MILLISECONDS);
        } catch (java.util.concurrent.RejectedExecutionException stopped) {
            // «كلاص» was closed a moment ago
        }
    }

    private void turn() {
        long wait = CALM_MS;
        ScheduledFuture<?> mine;
        synchronized (this) {
            mine = next;
        }
        try {
            Set<String> emails = emails(context);
            PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            // the screen is off, or nothing is linked: wake(), hurry() and link() start it again
            if (emails.isEmpty() || (power != null && !power.isInteractive())) return;
            boolean reached = true;
            for (String email : emails) reached &= over || look(email);
            wait = !reached ? NO_NET_MS : System.currentTimeMillis() < hurryUntil || cardAppOpen() ? KEEN_MS : CALM_MS;
        } catch (RuntimeException | LinkageError e) {
            android.util.Log.e("StarNet", "card codes not read");
            wait = NO_NET_MS;
        }
        synchronized (this) {
            // asked again while it was looking: that turn stands
            if (next == mine) again(wait);
        }
    }

    private static boolean cardAppOpen() {
        if (PaymentCodeInbox.isWaiting()) return true;
        AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
        String app = eyes == null ? "" : eyes.currentPackage().toLowerCase(Locale.ROOT);
        return app.contains("kast") || app.contains("redotpay");
    }

    private void forget(String email) {
        String e = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
        try {
            work.execute(() -> {
                tokens.remove(e);
                refused.remove(e);
                right.remove(e);
            });
        } catch (java.util.concurrent.RejectedExecutionException stopped) {
            // nothing is kept of it any more
        }
    }

    /** One mailbox. False = the network did not answer. */
    private boolean look(String email) {
        long now = System.currentTimeMillis();
        String token = tokens.get(email);
        Long at = tokenAt.get(email);
        if (token == null || at == null || now - at > TOKEN_MS) {
            boolean[] ask = new boolean[1];
            token = DriveAuthorizer.tokenInBackground(context, GmailCodes.SCOPE, email, ask);
            if (token == null) {
                if (ask[0]) lose(email);
                return ask[0];
            }
            tokens.put(email, token);
            tokenAt.put(email, now);
        }
        try {
            if (!right.contains(email)) {
                if (!email.equals(GmailCodes.profileEmail(GmailCodeFetcher.get(GmailCodes.PROFILE_URL, token)))) {
                    lose(email);
                    return true;
                }
                right.add(email);
            }
            read(email, token);
            refused.remove(email);
            put(context, KEY_LOST, email, false);
            return true;
        } catch (GmailCodeFetcher.HttpError e) {
            tokens.remove(email);
            if (e.status == 401 || e.status == 403) {
                DriveAuthorizer.dropToken(context, token);
                int times = refused.containsKey(email) ? refused.get(email) + 1 : 1;
                refused.put(email, times);
                if (times >= 3) lose(email);
            }
            return e.status == 401;
        } catch (IOException e) {
            return false;
        }
    }

    private void read(String email, String token) throws IOException {
        Set<String> known = seen.get(email);
        if (known == null) seen.put(email, known = new HashSet<>());
        List<String> ids = GmailCodes.parseIds(GmailCodeFetcher.get(GmailCodes.paymentRecentUrl(), token));
        for (String id : ids) {
            if (known.contains(id)) continue;
            String head = GmailCodeFetcher.get(GmailCodes.headUrl(id), token);
            // Google's clock, not the phone's: one that is minutes ahead would make every code old
            if (GmailCodeFetcher.googleNow() - GmailCodes.internalDate(head) > CardCode.KEEP_MS) break;
            if (CardCode.worthReading(head)) {
                CardCode.Found found = CardCode.inMail(GmailCodeFetcher.get(GmailCodes.messageUrl(id), token), System.currentTimeMillis());
                // the list comes newest first, and only the newest code still works
                if (found != null) {
                    known.addAll(ids);
                    if (!over) offer(found, screen);
                    return;
                }
            }
            known.add(id);
        }
        known.addAll(ids);
        if (known.size() > 400) known.retainAll(new HashSet<>(ids));
    }

    /** Google wants to ask him again: said once, and shown in the settings and in «كلاص». */
    private void lose(String email) {
        tokens.remove(email);
        if (over || !emails(context).contains(email)) return;
        if (put(context, KEY_LOST, email, true)) AppEventNotifier.post(context, "🔑 توقفت قراءة رموز البطاقات من " + email + ". اضغط هنا ثم «أعد الربط».", "/settings#card-codes");
    }
}
