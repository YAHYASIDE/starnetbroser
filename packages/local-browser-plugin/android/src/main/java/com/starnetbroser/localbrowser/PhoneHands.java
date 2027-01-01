package com.starnetbroser.localbrowser;

import android.accessibilityservice.AccessibilityService;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 📱 «كلاص»'s hands over the whole phone (his Dec 30 2026 «الهاتف كله أولًا»): it looks at the app in front, presses, writes, scrolls, goes back and
 * opens apps - one act at a time, on one thread, and only while a job he gave is running (FloatingAssistantService). Every act answers with the screen
 * after it. What may not be seen or pressed is decided in PhoneEyes; what needs his «نعم» waits for it here, so no word of the model gets past it.
 */
final class PhoneHands {
    /** The window over the app: his question, the line of what is being done, and out of the way when needed. */
    interface Host {
        /** Waits for his answer. */
        boolean yes(String question);

        void step(String words);

        /** Our own windows leave the screen (a picture, a touch at a place) and come back. */
        void aside(boolean away);

        boolean stopped();

        /** 💬 What he tapped or wrote; null = nothing. */
        String choose(JSONObject ask);

        /** 💬 The reply as he allows it (he may have changed it); null = no. */
        String draft(String text, String arabic, String why);
    }

    private static final int MOST_NODES = 4000;
    private static final long MOST_MS = 2500;
    static final String STOPPED = "أوقفك هو - لا تكمل.";

    private final AssistantAccessibilityService service;
    private final Host host;
    private PhoneEyes.Seen seen = new PhoneEyes.Seen();
    /** 💬 An ordinary reply is shown this long before it goes: he can stop it. */
    private static final long LAST_LOOK_MS = 3500;
    /** 💬 The reply that may go. Good for the very next press only. */
    private String reply;

    PhoneHands(AssistantAccessibilityService service, Host host) {
        this.service = service;
        this.host = host;
    }

    /** `ask` = {do: look|press|write|scroll|go|open|chat|photo, …}. Never throws. */
    JSONObject act(JSONObject ask) {
        try {
            if (host.stopped()) return new JSONObject().put("said", STOPPED).put("stopped", true);
            KeyguardManager guard = (KeyguardManager) service.getSystemService(Context.KEYGUARD_SERVICE);
            if (guard != null && guard.isKeyguardLocked()) return new JSONObject().put("said", "الهاتف مقفل. لا يمكن العمل حتى يفتحه هو.");
            String what = ask.optString("do");
            if (!"press".equals(what) && !"look".equals(what)) reply = null;
            if ("choose".equals(what)) {
                String chose = host.choose(ask);
                JSONObject out = new JSONObject();
                if (host.stopped()) out.put("said", STOPPED).put("stopped", true);
                else if (chose != null) out.put("chose", chose);
                return out;
            }
            switch (what) {
                case "draft":
                    return draft(ask.optInt("n"), ask.optString("text").trim(), ask.optString("ar").trim());
                case "look":
                    return look("");
                case "press":
                    return press(ask.optInt("n"), ask.optBoolean("hold"));
                case "write":
                    return write(ask.optInt("n"), ask.optString("text"), ask.optBoolean("enter"));
                case "scroll":
                    return scroll(ask.optInt("n"), "up".equals(ask.optString("way")));
                case "go":
                    return go(ask.optString("where"));
                case "open":
                    return open(ask.optString("app"));
                case "chat":
                    return chat(ask.optString("link"));
                case "photo":
                    return photo();
                default:
                    return new JSONObject().put("said", "أمر غير معروف");
            }
        } catch (JSONException | RuntimeException | LinkageError e) {
            JSONObject broken = new JSONObject();
            try {
                broken.put("said", "تغيّرت الشاشة أثناء العمل. انظر من جديد.");
            } catch (JSONException impossible) {
                // a plain word
            }
            return broken;
        }
    }

    // ---------------------------------------------------------------- 👁 the screen

    private JSONObject look(String said) throws JSONException {
        read();
        JSONArray lines = new JSONArray();
        for (String l : seen.lines) lines.put(l);
        return new JSONObject().put("said", said).put("app", seen.app).put("label", label(service, seen.app)).put("lines", lines).put("hid", seen.hid);
    }

    /** After an act: the screen once it stops changing (3.5 s at most). */
    private JSONObject after(String said) throws JSONException {
        long until = System.currentTimeMillis() + 3500;
        List<String> before = null;
        pause(450);
        while (System.currentTimeMillis() < until) {
            read();
            if (seen.lines.equals(before)) break;
            before = new ArrayList<>(seen.lines);
            pause(350);
        }
        return look(said + " الشاشة الآن:");
    }

    private void read() {
        List<PhoneEyes.Node> pages = new ArrayList<>();
        String app = "";
        List<Rect> taken = new ArrayList<>();
        int[] left = { MOST_NODES };
        long until = System.currentTimeMillis() + MOST_MS;
        // from the front to the back: a small window over a page hides the page, two apps side by side are both seen
        for (AccessibilityWindowInfo window : service.getWindows()) {
            if (window.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) continue;
            AccessibilityNodeInfo root = window.getRoot();
            if (root == null) continue;
            Rect at = new Rect();
            window.getBoundsInScreen(at);
            boolean covered = false;
            for (Rect r : taken) if (Rect.intersects(r, at)) covered = true;
            if (covered) continue;
            PhoneEyes.Node page = build(root, left, until, 0);
            String pkg = String.valueOf(root.getPackageName());
            // our own small windows over the apps are not a page
            if (page == null || (page.kids.isEmpty() && pkg.equals(service.getPackageName()))) continue;
            if (app.isEmpty()) app = pkg;
            taken.add(at);
            pages.add(page);
        }
        // 🔒 inside STAR NET only a device's browser is worked on from here: its other pages hold keys and are the app's own «كلاص»'s
        if (app.equals(service.getPackageName()) && AccountBrowserActivity.front() == null) {
            seen = new PhoneEyes.Seen();
            seen.app = app;
            seen.lines.add("صفحة من STAR NET نفسه: لا تُقرأ من هنا. بيانات STAR NET في الأدوات الجاهزة.");
            return;
        }
        if (pages.isEmpty()) {
            AccessibilityNodeInfo root = service.getRootInActiveWindow();
            PhoneEyes.Node page = build(root, left, until, 0);
            if (page != null) {
                app = String.valueOf(root.getPackageName());
                pages.add(page);
            }
        }
        seen = PhoneEyes.look(pages, app);
    }

    static PhoneEyes.Node build(AccessibilityNodeInfo node, int[] left, long until, int depth) {
        if (node == null || depth > 90 || left[0]-- <= 0 || System.currentTimeMillis() > until || !node.isVisibleToUser()) return null;
        PhoneEyes.Node n = new PhoneEyes.Node();
        n.real = node;
        boolean hint = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && node.isShowingHintText();
        n.text = hint || node.getText() == null ? "" : node.getText().toString();
        n.desc = node.getContentDescription() == null ? "" : node.getContentDescription().toString();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && node.getHintText() != null) n.hint = node.getHintText().toString();
        String id = node.getViewIdResourceName();
        n.id = id == null ? "" : id.substring(id.lastIndexOf('/') + 1);
        n.edit = AssistantAccessibilityService.isEditable(node);
        n.press = node.isClickable();
        n.check = node.isCheckable();
        n.on = node.isChecked() || node.isSelected();
        n.scroll = node.isScrollable();
        n.secret = node.isPassword();
        n.off = !node.isEnabled();
        Rect at = new Rect();
        node.getBoundsInScreen(at);
        n.left = at.left;
        n.top = at.top;
        n.right = at.right;
        n.bottom = at.bottom;
        for (int i = 0; i < node.getChildCount(); i++) {
            PhoneEyes.Node kid = build(node.getChild(i), left, until, depth + 1);
            if (kid != null) n.kids.add(kid);
        }
        return n;
    }

    // ---------------------------------------------------------------- 👆 the acts

    /** The thing number n as it is on the screen at this moment; null when it left or another took its place. */
    private AccessibilityNodeInfo live(PhoneEyes.Node n) {
        AccessibilityNodeInfo real = (AccessibilityNodeInfo) n.real;
        if (!real.refresh()) return null;
        PhoneEyes.Node now = build(real, new int[] { MOST_NODES }, System.currentTimeMillis() + MOST_MS, 0);
        return now != null && PhoneEyes.nameOf(now).equals(n.name) ? real : null;
    }

    private JSONObject press(int number, boolean hold) throws JSONException {
        PhoneEyes.Node n = seen.get(number);
        if (n == null) return look("لا يوجد رقم " + number + ". الشاشة الآن:");
        String no = PhoneEyes.never(n, seen);
        if (no != null) return look("لم أضغط «" + n.name + "»: " + no);
        AccessibilityNodeInfo real = live(n);
        if (real == null) return look("تغيّرت الشاشة قبل الضغط على «" + n.name + "»، فلم أضغط. الشاشة الآن:");
        if (n.off) return look("«" + n.name + "» غير متاح الآن، ينقص شيء قبله. الشاشة الآن:");
        String kind = PhoneEyes.asks(n, seen);
        boolean allowed = allowed(n);
        String going = allowed ? reply : null;
        reply = null;
        if (kind != null && !allowed) {
            if (!host.yes(PhoneEyes.question(kind, n, seen, label(service, seen.app)))) return look(host.stopped() ? STOPPED : "قال لا، فلم أضغط «" + n.name + "». لا تعد المحاولة. الشاشة الآن:");
            // he took his time: the same thing must still be there
            real = live(n);
            if (real == null) return look("تغيّرت الشاشة قبل الضغط على «" + n.name + "»، فلم أضغط. الشاشة الآن:");
        }
        host.step("👆 " + (n.name.isEmpty() ? "زر" : n.name));
        boolean done = real.performAction(hold ? AccessibilityNodeInfo.ACTION_LONG_CLICK : AccessibilityNodeInfo.ACTION_CLICK);
        if (!done && !hold) done = touch(real);
        JSONObject out = after(done ? "ضُغط «" + n.name + "»." : "لم يقبل «" + n.name + "» الضغط.");
        return done && going != null ? out.put("sent", going) : out;
    }

    // ---------------------------------------------------------------- 💬 «رد عليه»

    /** Writes a reply in the conversation's box: an ordinary one after a last look, an important one only after his «نعم» (ReplyRules). */
    private JSONObject draft(int number, String text, String arabic) throws JSONException {
        PhoneEyes.Node n = seen.get(number);
        if (n == null) return look("لا يوجد رقم " + number + ". الشاشة الآن:");
        if (text.isEmpty()) return look("الرد فارغ. الشاشة الآن:");
        if (!n.edit) return look("«" + n.name + "» ليست خانة كتابة. الشاشة الآن:");
        String no = PhoneEyes.never(n, seen);
        if (no != null || n.secret || PhoneEyes.isBank(seen.app)) return look(no != null ? no : "ليست خانة محادثة.");
        String why = ReplyRules.why(text, arabic, seen.lines);
        String go = text;
        if (why == null) {
            host.step("📤 رد بسيط، يذهب وحده:\n" + arabic);
            for (long left = LAST_LOOK_MS; left > 0 && !host.stopped(); left -= 250) pause(250);
        } else {
            go = host.draft(text, arabic, why);
        }
        if (host.stopped()) return new JSONObject().put("said", STOPPED).put("stopped", true);
        if (go == null || go.trim().isEmpty()) return look("لم يوافق على هذا الرد. لا ترسل غيره قبل أن تسأله ماذا يغيّر. الشاشة الآن:");
        go = go.trim();
        AccessibilityNodeInfo real = (AccessibilityNodeInfo) n.real;
        if (!real.refresh()) return look("تغيّرت الشاشة قبل الكتابة. الشاشة الآن:");
        real.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, go);
        if (!real.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) return after("لم تقبل «" + n.name + "» الكتابة.");
        JSONObject out = after("كُتب الرد" + (go.equals(text) ? "" : " كما عدّله هو: «" + go + "»") + ". اضغط الآن زر الإرسال في هذه المحادثة، ولا تعمل شيئًا قبله.");
        reply = go;
        return out;
    }

    /** The reply he allowed is still what stands in the box, and this is the conversation's own send button. */
    private boolean allowed(PhoneEyes.Node n) {
        if (reply == null || !PhoneEyes.sendsReply(n, seen)) return false;
        for (PhoneEyes.Node box : seen.nodes) {
            if (!box.edit || !(box.real instanceof AccessibilityNodeInfo) || !((AccessibilityNodeInfo) box.real).refresh()) continue;
            CharSequence now = ((AccessibilityNodeInfo) box.real).getText();
            if (now != null && PhoneEyes.clean(now.toString()).equals(PhoneEyes.clean(reply))) return true;
        }
        return false;
    }

    /** A real touch in its middle, for what does not answer to a press. */
    private boolean touch(AccessibilityNodeInfo real) {
        Rect at = new Rect();
        real.getBoundsInScreen(at);
        DisplayMetrics m = service.getResources().getDisplayMetrics();
        if (at.isEmpty() || m.widthPixels <= 0 || m.heightPixels <= 0) return false;
        host.aside(true);
        pause(150);
        boolean sent = service.tapAt(at.centerX() / (double) m.widthPixels, at.centerY() / (double) m.heightPixels);
        pause(200);
        host.aside(false);
        return sent;
    }

    private JSONObject write(int number, String text, boolean enter) throws JSONException {
        PhoneEyes.Node n = seen.get(number);
        if (n == null) return look("لا يوجد رقم " + number + ". الشاشة الآن:");
        if (!n.edit) return look("«" + n.name + "» ليست خانة كتابة. الشاشة الآن:");
        String no = PhoneEyes.never(n, seen);
        if (no != null) return look(no);
        AccessibilityNodeInfo real = (AccessibilityNodeInfo) n.real;
        if (!real.refresh()) return look("تغيّرت الشاشة قبل الكتابة. الشاشة الآن:");
        host.step("✍️ " + (n.name.isEmpty() ? "خانة" : n.name));
        real.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        boolean done = real.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
        if (!done) return after("لم تقبل «" + n.name + "» الكتابة.");
        if (enter) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return after("كُتب في «" + n.name + "». هذا الهاتف لا يسمح بزر الإدخال، اضغط زرًا على الشاشة.");
            // in a conversation that key sends
            if (PhoneEyes.isChat(seen.app)) {
                n.text = text;
                if (!host.yes(PhoneEyes.question(PhoneEyes.SEND, n, seen, label(service, seen.app)))) return look(host.stopped() ? STOPPED : "كُتب، وقال لا للإرسال. الشاشة الآن:");
            }
            pause(150);
            real.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId());
        }
        return after("كُتب في «" + n.name + "».");
    }

    private JSONObject scroll(int number, boolean up) throws JSONException {
        PhoneEyes.Node n = seen.get(number);
        for (int i = 1; n == null && seen.get(i) != null; i++) if (seen.get(i).scroll) n = seen.get(i);
        AccessibilityNodeInfo real = n == null ? null : (AccessibilityNodeInfo) n.real;
        while (real != null && !real.isScrollable()) real = real.getParent();
        if (real == null) return look("لا شيء يتحرك في هذه الشاشة. الشاشة الآن:");
        host.step(up ? "⬆️ يصعد" : "⬇️ ينزل");
        boolean moved = real.performAction(up ? AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD : AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
        return moved ? after(up ? "صعدت." : "نزلت.") : look("وصلت إلى آخرها، لا شيء بعدها. الشاشة الآن:");
    }

    private JSONObject go(String where) throws JSONException {
        int to = "home".equals(where) ? AccessibilityService.GLOBAL_ACTION_HOME : "recents".equals(where) ? AccessibilityService.GLOBAL_ACTION_RECENTS : AccessibilityService.GLOBAL_ACTION_BACK;
        host.step(to == AccessibilityService.GLOBAL_ACTION_HOME ? "🏠 الشاشة الرئيسية" : to == AccessibilityService.GLOBAL_ACTION_RECENTS ? "🗂️ التطبيقات المفتوحة" : "↩️ رجوع");
        service.performGlobalAction(to);
        return after("تم.");
    }

    private JSONObject open(String wanted) throws JSONException {
        Map<String, String> apps = apps(service);
        String want = PhoneEyes.fold(wanted);
        List<String> same = new ArrayList<>();
        List<String> close = new ArrayList<>();
        for (Map.Entry<String, String> e : apps.entrySet()) {
            String name = PhoneEyes.fold(e.getValue());
            if (name.equals(want) || e.getKey().equals(wanted.trim())) same.add(e.getKey());
            else if (!want.isEmpty() && (name.contains(want) || e.getKey().contains(want))) close.add(e.getKey());
        }
        List<String> found = same.isEmpty() ? close : same;
        if (found.size() != 1) {
            StringBuilder all = new StringBuilder();
            for (Map.Entry<String, String> e : apps.entrySet()) if (found.isEmpty() || found.contains(e.getKey())) all.append(e.getValue()).append(" (").append(e.getKey()).append(")\n");
            return new JSONObject().put("said", (found.isEmpty() ? "لا تطبيق بهذا الاسم. الموجود:\n" : "أكثر من تطبيق، أعد باسم الحزمة:\n") + all);
        }
        Intent launch = service.getPackageManager().getLaunchIntentForPackage(found.get(0));
        if (launch == null) return look("لا يُفتح هذا التطبيق. الشاشة الآن:");
        host.step("📱 " + apps.get(found.get(0)));
        service.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        pause(1300);
        return after("فُتح «" + apps.get(found.get(0)) + "».");
    }

    /** A WhatsApp conversation with the text already in its box; sending it is a press, and asks. */
    private JSONObject chat(String link) throws JSONException {
        if (!WhatsAppLink.isAllowedUrl(link)) return look("رابط غير صحيح. الشاشة الآن:");
        Intent open = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(link)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        // the WhatsApp he is in now, else the phone's own choice
        if (seen.app.startsWith(WhatsAppLink.PERSONAL)) open.setPackage(seen.app);
        host.step("💬 يفتح المحادثة");
        try {
            service.startActivity(open);
        } catch (android.content.ActivityNotFoundException missing) {
            return look("لا يوجد واتساب في هذا الهاتف. الشاشة الآن:");
        }
        pause(1500);
        return after("فُتحت المحادثة والرسالة مكتوبة، لم تُرسل بعد.");
    }

    /** 📷 For what is not written as text. Never of a bank's app, nor when a code or a card's number is in it. */
    private JSONObject photo() throws JSONException {
        read();
        if (PhoneEyes.isBank(seen.app)) return new JSONObject().put("said", "لا صورة من تطبيق بنك.");
        if (seen.hid) return new JSONObject().put("said", "لا صورة: في هذه الشاشة رمز أو بطاقة.");
        host.step("📷 ينظر في الصورة");
        host.aside(true);
        pause(250);
        final CountDownLatch wait = new CountDownLatch(1);
        final JSONObject out = new JSONObject();
        ScreenPhoto.shot(service, (jpeg, lines) -> {
            try {
                if (jpeg == null || lines == null) out.put("said", "هذه الشاشة محمية أو لا يسمح الهاتف بصورتها.");
                else if (PhoneEyes.secretIn(lines)) out.put("said", "لا صورة: في هذه الشاشة رمز أو بطاقة.");
                else out.put("said", "صورة الشاشة الآن").put("jpeg", jpeg);
            } catch (JSONException impossible) {
                // plain words
            }
            wait.countDown();
        });
        boolean came = false;
        try {
            came = wait.await(12, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        host.aside(false);
        return came ? out : new JSONObject().put("said", "تعذّرت الصورة.");
    }

    // ---------------------------------------------------------------- the apps

    /** package → its name on the phone, by name. */
    private static Map<String, String> apps(Context context) {
        PackageManager pm = context.getPackageManager();
        Map<String, String> out = new TreeMap<>();
        for (ResolveInfo info : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            if (info.activityInfo != null && !out.containsKey(info.activityInfo.packageName)) out.put(info.activityInfo.packageName, String.valueOf(info.loadLabel(pm)));
        }
        return out;
    }

    static String label(Context context, String app) {
        if (app == null || app.isEmpty()) return "";
        try {
            PackageManager pm = context.getPackageManager();
            return String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(app, 0)));
        } catch (PackageManager.NameNotFoundException | RuntimeException e) {
            return "";
        }
    }

    private static void pause(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
