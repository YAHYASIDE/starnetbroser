package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.PowerManager;
import java.io.IOException;
import java.util.ArrayList;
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
 * 🔑 Reads the KAST / RedotPay codes (CardCode) from every Gmail he linked for them, while «كلاص» is on: every 20 seconds, at once when a mail's
 * notification comes, and every few seconds while the card's own app is open. Read-only; only a card's mail is opened, of the others the sender and the
 * subject are looked at. A code lives in memory for 5 minutes and is never written on the phone.
 * 👥 (his later ask the same day) The managers' other phones see it too (CardCodeCloud): the phone with the mails looks also while its screen is off, and
 * the others ask the server only when a code is wanted - «كلاص» was tapped, a card's app or a shop's page waits for one.
 * ✍️ And it is written where it is asked for: the card's app (CodePaste), the payment page of a device's browser (PaymentCodeInbox).
 */
final class CardCodeWatch {

    /** «كلاص»: shows the code over the screen. Any thread. */
    interface Screen {
        /** `copy`: it is his last copied text too (not one of another phone that nothing here waits for). */
        void code(CardCode.Found found, boolean copy);

        /** It was written in the card's app by itself. */
        void written(CardCode.Found found);
    }

    private static final String PREFS = "starnet_card_codes";
    private static final String KEY_EMAILS = "emails";
    private static final String KEY_LOST = "lost";
    private static final String KEY_SHARE = "share";
    /** When a code of this phone went to the others; 0 = it was removed there. */
    private static final String KEY_TOLD = "told";
    private static final long CALM_MS = 20_000;
    private static final long KEEN_MS = 4_000;
    private static final long HURRY_FOR_MS = 60_000;
    private static final long NO_NET_MS = 45_000;
    /** The screen is off: he may be away while another manager needs the code. */
    private static final long DARK_MS = 30_000;
    /** The others' codes are asked for this long after a tap on «كلاص». */
    private static final long ASKED_MS = 20_000;
    /** A code sent this long before its page showed is still the one asked for. */
    private static final long BEFORE_PAGE_MS = 45_000;
    /** Away from the code's page (to read the mail) and back: the same page. */
    private static final long SAME_PAGE_MS = 150_000;
    private static final int WRITE_TRIES = 3;
    private static final long PAGE_MS = 3 * 60_000L;
    private static final long TOKEN_MS = 10 * 60_000;

    private static volatile CardCodeWatch live;
    /** The newest of each kind. */
    private static final Map<String, CardCode.Found> recent = new HashMap<>();
    /** What was shown in the last minutes: the same code comes by the notification and by the mail. */
    private static final Map<String, CardCode.Found> shown = new HashMap<>();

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

    /** 👥 The other managers see this phone's codes (on unless he turned it off). */
    static boolean isShared(Context context) {
        return prefs(context).getBoolean(KEY_SHARE, true);
    }

    static void share(Context context, boolean on) {
        prefs(context).edit().putBoolean(KEY_SHARE, on).apply();
        wake();
    }

    /** A code can come here by itself: from this phone's mails or another manager's. */
    static boolean helps(Context context) {
        return live != null && (!emails(context).isEmpty() || CardCodeCloud.can(context));
    }

    /** The codes still worth something, the newest first. */
    static synchronized List<CardCode.Found> recent(long now) {
        for (java.util.Iterator<CardCode.Found> it = recent.values().iterator(); it.hasNext(); ) {
            CardCode.Found f = it.next();
            if (now - f.at > CardCode.KEEP_MS || now < f.at - CardCode.KEEP_MS) it.remove();
        }
        List<CardCode.Found> out = new ArrayList<>(recent.values());
        java.util.Collections.sort(out, (x, y) -> Long.compare(y.sent, x.sent));
        return out;
    }

    /** One was found. False = it was shown already, or «كلاص» is off. */
    static boolean offer(CardCode.Found found, Screen screen) {
        return offer(found, screen, true);
    }

    private static boolean offer(CardCode.Found found, Screen screen, boolean copy) {
        if (found == null || screen == null) return false;
        synchronized (CardCodeWatch.class) {
            for (java.util.Iterator<CardCode.Found> it = shown.values().iterator(); it.hasNext(); ) if (Math.abs(found.at - it.next().at) > 2 * CardCode.KEEP_MS) it.remove();
            if (shown.containsKey(found.code)) return false;
            shown.put(found.code, found);
            CardCode.Found had = recent.get(found.kind());
            if (had == null || had.sent <= found.sent || found.at - had.at > CardCode.KEEP_MS) recent.put(found.kind(), found);
        }
        if (found.payment) PaymentCodeInbox.offerCode(found.code, found.sent);
        screen.code(found, copy);
        return true;
    }

    /** It opens the card's own app: never a shop's page (his report: KAST's code on the payment page, «incorrect»). */
    static synchronized boolean isCardsOwn(String code) {
        CardCode.Found f = shown.get(code);
        return f != null && !f.payment;
    }

    /** 💳 A payment's page waits in a device's browser: what came since, and what comes now, is written there. */
    static void askPayment(long since) {
        for (CardCode.Found f : recent(System.currentTimeMillis())) if (f.payment && f.sent >= since && PaymentCodeInbox.offerCode(f.code, f.sent)) return;
        CardCodeWatch watch = live;
        if (watch != null) watch.payUntil = System.currentTimeMillis() + PAGE_MS;
        asked();
    }

    static synchronized void clear() {
        recent.clear();
        shown.clear();
    }

    /** A notification came (KastNotificationListener): the code may be written in it; if not, a mail that came is looked for at once. */
    static void notice(String pkg, boolean chat, String title, String text, long when) {
        CardCodeWatch watch = live;
        if (watch == null || emails(watch.context).isEmpty()) return;
        long now = System.currentTimeMillis();
        CardCode.Found found = CardCode.inNotice(pkg, chat, title, text, now);
        if (found != null) found = found.sentAt(when > 0 ? Math.min(when, now) : now);
        boolean came = offer(found, watch.screen);
        if (came) watch.tell(found);
        String app = pkg == null ? "" : pkg.toLowerCase(Locale.ROOT);
        if (came || app.equals("com.google.android.gm") || app.contains("mail") || !CardCode.appOf(app).isEmpty()) {
            watch.stayAwake();
            hurry();
        }
    }

    // ---- the reading ----

    private final Context context;
    private final Screen screen;
    private final ScheduledExecutorService work = Executors.newSingleThreadScheduledExecutor();
    private ScheduledFuture<?> next;
    private volatile long hurryUntil;
    private volatile long askedUntil;
    /** A payment's page is looked after this long; left open, it does not keep asking. */
    private volatile long payUntil;
    /** The next calm look at the mails; a mail server or ours that did not answer is left alone until then. */
    private volatile long mailsAt;
    private volatile long mailsRest;
    private long cloudRest;
    /** The card's app shows its code page: which, since when, and when it was last seen. */
    private String pageOf = "";
    private long pageFrom;
    private long pageSeen;
    private final Map<String, Integer> writes = new HashMap<>();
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
        live.forgetOld();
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
        watch.mailsRest = 0;
        watch.again(0);
    }

    /** He looks for a code («كلاص» tapped, a payment's page): the others' phones are asked too. */
    static void asked() {
        CardCodeWatch watch = live;
        if (watch == null) return;
        watch.askedUntil = System.currentTimeMillis() + ASKED_MS;
        hurry();
    }

    /** A mail came while the screen is off, and another manager may be waiting for its code. */
    private void stayAwake() {
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (power == null || power.isInteractive() || !sharing()) return;
        try {
            power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "starnet:cardcode").acquire(25_000);
        } catch (RuntimeException refused) {
            // it is read when the phone wakes
        }
    }

    private boolean sharing() {
        return isShared(context) && CardCodeCloud.can(context);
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
        long wait = KEEN_MS;
        ScheduledFuture<?> mine;
        synchronized (this) {
            mine = next;
        }
        try {
            Set<String> emails = emails(context);
            boolean others = CardCodeCloud.can(context);
            PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            boolean lit = power == null || power.isInteractive();
            // nothing to read, or the screen is off and nobody else needs it: wake(), hurry() and link() start it again
            if ((emails.isEmpty() && !others) || (!lit && (emails.isEmpty() || !sharing()))) return;
            long now = System.currentTimeMillis();
            AssistantAccessibilityService eyes = lit ? AssistantAccessibilityService.live() : null;
            String card = eyes == null ? "" : CodePaste.cardOnScreen(eyes);
            boolean page = !card.isEmpty() && CodePaste.asks(eyes);
            if (page) {
                if (!card.equals(pageOf) || now - pageSeen > SAME_PAGE_MS) {
                    pageFrom = now;
                    askedUntil = Math.max(askedUntil, now + ASKED_MS);
                }
                pageOf = card;
                pageSeen = now;
            }
            boolean paying = now < payUntil && PaymentCodeInbox.isWaiting();
            boolean keen = now < hurryUntil || !card.isEmpty() || paying;
            if (!emails.isEmpty() && now >= mailsRest && (keen || now >= mailsAt)) {
                boolean reached = true;
                for (String email : emails) reached &= over || look(email);
                mailsAt = now + (lit ? CALM_MS : DARK_MS);
                if (!reached) mailsRest = now + NO_NET_MS;
            }
            if (lit && others && now >= cloudRest && (now < askedUntil || (emails.isEmpty() && (paying || (page && now - pageFrom < PAGE_MS))))) {
                List<CardCode.Found> theirs = CardCodeCloud.read(context, System.currentTimeMillis());
                if (theirs == null) cloudRest = now + CALM_MS;
                else for (CardCode.Found f : theirs) if (!over) offer(f, screen, page || paying);
            }
            if (page && !over) write(eyes, card);
            wait = lit || now < hurryUntil ? KEEN_MS : DARK_MS;
        } catch (RuntimeException | LinkageError e) {
            android.util.Log.e("StarNet", "card codes not read");
            wait = NO_NET_MS;
        }
        synchronized (this) {
            // asked again while it was looking: that turn stands
            if (next == mine) again(wait);
        }
    }

    /** ✍️ The code its page waits for: one sent for this page, once. */
    private void write(AssistantAccessibilityService eyes, String card) {
        for (CardCode.Found f : recent(System.currentTimeMillis())) {
            if (!card.equals(f.own()) || f.sent < pageFrom - BEFORE_PAGE_MS) continue;
            int tries = writes.containsKey(f.code) ? writes.get(f.code) : 0;
            // the newest one only: an older one no longer works
            if (tries >= WRITE_TRIES) return;
            boolean done = CodePaste.write(eyes, f.code);
            writes.put(f.code, done ? WRITE_TRIES : tries + 1);
            if (done && !over) screen.written(f);
            return;
        }
    }

    // ---- 👥 the other managers' phones ----

    private void tell(CardCode.Found found) {
        tell(found, 3);
    }

    private void tell(CardCode.Found found, int tries) {
        if (over || !sharing()) return;
        try {
            work.execute(() -> {
                prefs(context).edit().putLong(KEY_TOLD, System.currentTimeMillis()).apply();
                try {
                    if (CardCodeCloud.put(context, found, System.currentTimeMillis())) work.schedule(() -> untell(found), CardCode.KEEP_MS, TimeUnit.MILLISECONDS);
                    else if (tries > 1) work.schedule(() -> tell(found, tries - 1), KEEN_MS, TimeUnit.MILLISECONDS);
                } catch (java.util.concurrent.RejectedExecutionException stopped) {
                    // removed at the next start
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException stopped) {
            // «كلاص» was closed a moment ago
        }
    }

    /** Its 5 minutes are over: it leaves the server, unless a newer one took its place. */
    private void untell(CardCode.Found found) {
        for (CardCode.Found f : recent(System.currentTimeMillis())) if (f.kind().equals(found.kind()) && !f.code.equals(found.code)) return;
        if (CardCodeCloud.clear(context, found.kind())) prefs(context).edit().remove(KEY_TOLD).apply();
    }

    /** The phone was closed before a code's 5 minutes were over. */
    private void forgetOld() {
        long told = prefs(context).getLong(KEY_TOLD, 0);
        if (told == 0) return;
        try {
            work.schedule(() -> {
                boolean all = true;
                for (String kind : CardCode.Found.KINDS) all &= CardCodeCloud.clear(context, kind);
                if (all) prefs(context).edit().remove(KEY_TOLD).apply();
            }, Math.max(1000, told + CardCode.KEEP_MS - System.currentTimeMillis()), TimeUnit.MILLISECONDS);
        } catch (java.util.concurrent.RejectedExecutionException stopped) {
            // the next start
        }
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
        List<CardCode.Found> came = new ArrayList<>();
        IOException broken = null;
        for (String id : ids) {
            if (known.contains(id)) continue;
            try {
                String head = GmailCodeFetcher.get(GmailCodes.headUrl(id), token);
                // Google's clock, not the phone's: one that is minutes ahead would make every code old
                long age = GmailCodeFetcher.googleNow() - GmailCodes.internalDate(head);
                if (age > CardCode.KEEP_MS) break;
                if (CardCode.worthReading(head)) {
                    long now = System.currentTimeMillis();
                    CardCode.Found found = CardCode.inMail(GmailCodeFetcher.get(GmailCodes.messageUrl(id), token), now);
                    // KAST's code and the shop's may come in the same minute: of each kind the newest (the list comes newest first)
                    if (found != null && !has(came, found.kind())) came.add(0, found.sentAt(now - Math.max(0, age)));
                }
                known.add(id);
            } catch (IOException e) {
                // what was found until here is shown first
                broken = e;
                break;
            }
        }
        for (CardCode.Found f : came) if (!over && offer(f, screen)) tell(f);
        if (broken != null) throw broken;
        known.addAll(ids);
        if (known.size() > 400) known.retainAll(new HashSet<>(ids));
    }

    private static boolean has(List<CardCode.Found> list, String kind) {
        for (CardCode.Found f : list) if (f.kind().equals(kind)) return true;
        return false;
    }

    /** Google wants to ask him again: said once, and shown in the settings and in «كلاص». */
    private void lose(String email) {
        tokens.remove(email);
        if (over || !emails(context).contains(email)) return;
        if (put(context, KEY_LOST, email, true)) AppEventNotifier.post(context, "🔑 توقفت قراءة رموز البطاقات من " + email + ". اضغط هنا ثم «أعد الربط».", "/settings#card-codes");
    }
}
