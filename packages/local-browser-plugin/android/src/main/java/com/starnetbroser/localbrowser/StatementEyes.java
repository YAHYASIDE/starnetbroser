package com.starnetbroser.localbrowser;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.SystemClock;
import android.util.DisplayMetrics;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/**
 * 🏦 Reads the bank's statement page while it scrolls it down (his Dec 31 2026 choice «ينزل في الصفحة وحده»): from its top to the operations of
 * yesterday (or of his last check, when that is older), then it stops. It scrolls, and in سداد and أورانج it goes back to the bank's first page for the balance (his Jan 1 2027 ask
 * «عندما يكمل من قراءة الكشف يرجع إلى الورا ليرى المبلغ الإجمالي»): it presses the names of those two pages and nothing else in the bank. What it reads goes to StatementCheck; its operations are remembered on this phone only (VanishedMoney).
 */
final class StatementEyes {

    interface Host {
        /** So many operations read until now. */
        void step(int read);

        /** The button is over the picture that is about to be taken. */
        void hide(boolean on);

        /** Null = no statement on this screen. Not on the main thread. */
        void tell(StatementRead.Page page);
    }

    private static final int SCREENS = 40;
    /** So many moves that bring nothing new = the list has ended. */
    private static final int STILL = 3;
    private static final long PAUSE_MS = 450;
    private static final long SLOW_MS = 700;

    private static volatile boolean running;
    private static volatile boolean stopped;

    private StatementEyes() {}

    static boolean isRunning() {
        return running;
    }

    /** He pressed the button: what was read until now is enough. */
    static void stop() {
        stopped = true;
    }

    /** `deep`: to the oldest day «حسابي» sends. */
    static void read(AssistantAccessibilityService service, boolean deep, Host host) {
        if (running) return;
        running = true;
        stopped = false;
        new Thread(() -> {
            StatementRead.Page page = null;
            try {
                page = new StatementEyes(service, deep, host).all();
            } catch (RuntimeException | LinkageError | StackOverflowError e) {
                android.util.Log.e("StarNet", "statement not read", e);
            } finally {
                running = false;
                host.tell(page);
            }
        }, "klas-statement").start();
    }

    private AssistantAccessibilityService service;
    private Host host;
    private boolean deep;
    private String app = "";
    private String hint;
    /** The bank draws its page as a picture: its words are read from the screen's picture. */
    private boolean picture;

    private StatementEyes(AssistantAccessibilityService service, boolean deep, Host host) {
        this.deep = deep;
        this.service = service;
        this.host = host;
    }

    private StatementRead.Page all() {
        app = service.appOnScreen();
        if (app.equals(service.getPackageName()) || BankNotice.isChat(app.toLowerCase(java.util.Locale.ROOT))) return null;
        hint = BankNotice.bankInFront(app, label());
        StatementRead.Page page = StatementRead.parse(service.screenWords(), hint);
        // on the bank's first page (where the last check left him): the list is opened first
        if (page == null && !Double.isNaN(StatementRead.total(service.screenWords(), hint)) && press(LIST)) page = opened();
        if (page == null && hint != null && ScreenPhoto.can()) {
            picture = true;
            page = look();
        }
        if (page == null) return null;
        hint = page.bank;
        // he may have been in the middle of the list
        boolean up = false;
        for (int i = 0; i < SCREENS && !stopped && move(AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD); i++) {
            up = true;
            SystemClock.sleep(150);
        }
        if (up) {
            SystemClock.sleep(PAUSE_MS);
            StatementRead.Page top = look();
            if (top != null) page = top;
        }
        page.picture = picture;
        host.step(page.ops.size());
        long until = deep ? StatementCheck.day(System.currentTimeMillis(), -StatementCheck.DAYS) : StatementCheck.until(System.currentTimeMillis(), MoneyLineService.checked(service).optLong(page.bank));
        int nothing = 0;
        for (int i = 0; i < SCREENS && !stopped && StatementRead.oldest(page) >= until; i++) {
            // half a page at a time: a line cut by the edge of one screen is whole on the next
            if (!swipe()) move(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
            SystemClock.sleep(PAUSE_MS);
            // he left the bank: what is on the screen now is not the statement
            if (!app.equals(service.appOnScreen())) break;
            int added = more(page);
            if (added == 0) {
                SystemClock.sleep(SLOW_MS);
                added = more(page);
            }
            nothing = added == 0 ? nothing + 1 : 0;
            if (nothing >= STILL) {
                page.end = true;
                break;
            }
            host.step(page.ops.size());
        }
        again(page);
        if (StatementRead.elsewhere(page.bank) && Double.isNaN(page.balance) && !stopped && app.equals(service.appOnScreen())) total(page);
        return page;
    }

    // ---- 💰 the balance is on the bank's first page ----

    /** The only names it presses in a bank: its first page, and its list of operations. */
    private static final String[] HOME = {"الرئيسية", "Accueil"};
    private static final String[] LIST = {"سجل المعاملات", "Mes dernières transactions", "Voir plus"};
    private static final int WAITS = 12;

    private void total(StatementRead.Page page) {
        page.sought = true;
        // where there is no such button, the phone's own «back»: once, from the list
        if (!press(HOME) && !service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK)) return;
        for (int i = 0; i < WAITS && !stopped; i++) {
            SystemClock.sleep(PAUSE_MS);
            if (!app.equals(service.appOnScreen())) return;
            double v = StatementRead.total(service.screenWords(), page.bank);
            // the picture only after the page had its time: it costs more
            if (Double.isNaN(v) && picture && i >= 2 && i % 3 == 0) v = StatementRead.total(rows(), page.bank);
            if (Double.isNaN(v)) continue;
            page.balance = v;
            return;
        }
    }

    private StatementRead.Page opened() {
        for (int i = 0; i < WAITS && !stopped && app.equals(service.appOnScreen()); i++) {
            SystemClock.sleep(PAUSE_MS);
            StatementRead.Page page = StatementRead.parse(service.screenWords(), hint);
            if (page != null) return page;
        }
        return null;
    }

    private boolean press(String[] names) {
        for (String name : names) {
            AccessibilityNodeInfo[] found = new AccessibilityNodeInfo[1];
            int[] left = {3000};
            for (AccessibilityWindowInfo window : service.getWindows()) {
                if (window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION) named(window.getRoot(), name, found, left, 0);
            }
            if (found[0] == null) named(service.getRootInActiveWindow(), name, found, left, 0);
            AccessibilityNodeInfo node = found[0];
            for (int up = 0; node != null && up < 5; up++, node = node.getParent()) if (node.isClickable()) return node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
        return false;
    }

    /** The lowest one of that name: the bar is at the bottom, and a page may have it as its title. */
    private static void named(AccessibilityNodeInfo node, String name, AccessibilityNodeInfo[] found, int[] left, int depth) {
        if (node == null || depth > 80 || left[0]-- <= 0 || !node.isVisibleToUser()) return;
        if ((StatementRead.is(node.getText(), name) || StatementRead.is(node.getContentDescription(), name)) && (found[0] == null || top(node) > top(found[0]))) found[0] = node;
        for (int i = 0; i < node.getChildCount(); i++) named(node.getChild(i), name, found, left, depth + 1);
    }

    private static int top(AccessibilityNodeInfo node) {
        Rect r = new Rect();
        node.getBoundsInScreen(r);
        return r.top;
    }

    /** ⛔ Something he saw here before is not here: the page is read once more before it is said (a line can slip between two screens). */
    private void again(StatementRead.Page page) {
        List<JSONObject> lost = StatementPast.lost(VanishedMoney.past(service, page.bank), page).all();
        if (lost.isEmpty()) {
            page.twice = true;
            return;
        }
        long oldest = StatementRead.oldest(page);
        for (int i = 0; i < SCREENS && !stopped && move(AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD); i++) SystemClock.sleep(150);
        SystemClock.sleep(SLOW_MS);
        String before = "";
        int nothing = 0;
        for (int i = 0; i < 2 * SCREENS && !stopped; i++) {
            if (!app.equals(service.appOnScreen())) return;
            StatementRead.Page screen = look();
            if (screen != null) StatementPast.found(lost, screen, page);
            StringBuilder seen = new StringBuilder();
            if (screen != null) for (StatementRead.Op op : screen.ops) seen.append(op.ref).append(' ');
            nothing = seen.toString().equals(before) ? nothing + 1 : 0;
            before = seen.toString();
            if (lost.isEmpty() || nothing >= STILL || (screen != null && StatementRead.oldest(screen) <= oldest)) {
                page.twice = true;
                return;
            }
            host.step(page.ops.size());
            if (!swipe()) move(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
            SystemClock.sleep(PAUSE_MS);
        }
    }

    /** The name under the app's icon. */
    private String label() {
        try {
            android.content.pm.PackageManager apps = service.getPackageManager();
            return String.valueOf(apps.getApplicationLabel(apps.getApplicationInfo(app, 0)));
        } catch (android.content.pm.PackageManager.NameNotFoundException | RuntimeException unknown) {
            return "";
        }
    }

    private int more(StatementRead.Page page) {
        StatementRead.Page next = look();
        return next == null ? 0 : StatementRead.join(page, next);
    }

    private StatementRead.Page look() {
        return StatementRead.parse(picture ? rows() : service.screenWords(), hint);
    }

    /** The rows of the screen's picture, or none. */
    private List<String> rows() {
        final List<String> out = new ArrayList<>();
        final CountDownLatch done = new CountDownLatch(1);
        host.hide(true);
        SystemClock.sleep(250);
        ScreenPhoto.readRows(service, (rows, picture) -> {
            if (rows != null && done.getCount() > 0) out.addAll(rows);
            done.countDown();
        });
        try {
            if (!done.await(8, TimeUnit.SECONDS)) return new ArrayList<>();
        } catch (InterruptedException e) {
            return new ArrayList<>();
        } finally {
            host.hide(false);
        }
        return out;
    }

    /** The biggest thing on the page that scrolls. */
    private boolean move(int way) {
        AccessibilityNodeInfo[] best = new AccessibilityNodeInfo[1];
        int[] left = {3000};
        for (AccessibilityWindowInfo window : service.getWindows()) {
            if (window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION) biggest(window.getRoot(), best, left, 0);
        }
        if (best[0] == null) biggest(service.getRootInActiveWindow(), best, left, 0);
        return best[0] != null && best[0].performAction(way);
    }

    private static void biggest(AccessibilityNodeInfo node, AccessibilityNodeInfo[] best, int[] left, int depth) {
        if (node == null || depth > 80 || left[0]-- <= 0 || !node.isVisibleToUser()) return;
        if (node.isScrollable() && (best[0] == null || height(node) > height(best[0]))) best[0] = node;
        for (int i = 0; i < node.getChildCount(); i++) biggest(node.getChild(i), best, left, depth + 1);
    }

    private static int height(AccessibilityNodeInfo node) {
        Rect r = new Rect();
        node.getBoundsInScreen(r);
        return r.height();
    }

    /** A finger from the page's lower part up. It shakes in place before it lifts, so the page stops with it. */
    private boolean swipe() {
        DisplayMetrics m = service.getResources().getDisplayMetrics();
        Path path = new Path();
        path.moveTo(m.widthPixels / 2f, m.heightPixels * 0.78f);
        float end = m.heightPixels * 0.38f;
        for (int i = 0; i < 9; i++) path.lineTo(m.widthPixels / 2f, end + (i % 2 == 0 ? 0 : m.density * 6));
        final CountDownLatch done = new CountDownLatch(1);
        final boolean[] made = {false};
        boolean sent = service.dispatchGesture(new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(path, 0, 700)).build(), new AccessibilityService.GestureResultCallback() {
            @Override
            public void onCompleted(GestureDescription gesture) {
                made[0] = true;
                done.countDown();
            }

            @Override
            public void onCancelled(GestureDescription gesture) {
                done.countDown();
            }
        }, null);
        try {
            if (sent) done.await(1200, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
            // it is only a scroll
        }
        return made[0];
    }
}
