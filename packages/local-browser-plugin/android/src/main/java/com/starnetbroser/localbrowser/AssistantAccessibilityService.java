package com.starnetbroser.localbrowser;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.DisplayMetrics;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 📝 Recipes (his Dec 6 2026 ask): it records the taps he makes in ONE app he chose, and replays
 * them. Rules it keeps:
 * - it acts only inside that app (the app on screen must be the recipe's app), and only steps he taught;
 * - a tap whose text has a money word (دفع، تحويل، تأكيد، إرسال…) waits until he approves it;
 * - he can stop a run at any time (the floating button, or the app's ⏹).
 * 👁 And (his Dec 30 2026 ask) when he taps the floating «كلاص», the words on the screen at that moment, once (ScreenRead picks from them).
 * 📱 And (same day, «الهاتف كله أولًا») it is «كلاص»'s eyes and hands in any app while a job he gave runs (PhoneHands, PhoneEyes).
 * 🔶 And (his Dec 31 2026 ask) while he is in Binance, whether its page is a withdrawal he just made (BinanceWatch): how much, to ask him about it.
 * The money word list is kept the same as MONEY_WORDS in apps/web/src/lib/assistantRecipes.ts.
 */
public class AssistantAccessibilityService extends AccessibilityService {

    static final String[] MONEY_WORDS = {
        "دفع", "ادفع", "تحويل", "حول", "حوّل", "إرسال", "ارسال", "ارسل", "تأكيد", "تاكيد", "موافق", "شراء", "اشتر", "سحب",
        "confirm", "send", "pay", "transfer", "submit", "approve", "buy", "withdraw",
    };
    private static final long STEP_GAP_MS = 500;
    private static final long OPEN_WAIT_MS = 1500;
    private static final long RETRY_MS = 600;
    /** A page may take this long to bring what the next step needs; the app itself, when it opens, longer. */
    private static final long STEP_MS = 15_000L;
    private static final long FIRST_STEP_MS = 40_000L;
    /** Between two looks at a page that is still moving, and how many of them at most (a clock on the page never stops). */
    private static final long LOOK_MS = 350;
    private static final int MOST_LOOKS = 8;
    private static final int MOST_SCROLLS = 8;
    private static final long BLIND_MS = 4_000L;
    /** 🔢 He types his secret number. */
    private static final long HAND_MS = 3 * 60_000L;
    private static final long HAND_COMES_MS = 8_000L;
    private static final long APPROVAL_TIMEOUT_MS = 3 * 60_000L;

    /** The live service (null while Android has it off). */
    private static volatile AssistantAccessibilityService connected;

    // ---- recording (any thread; guarded by the class lock) ----
    private static volatile boolean recording;
    private static String recordingPackage;
    private static JSONArray recorded = new JSONArray();
    private static JSONArray lastRecording;
    private static long recordedAt;
    private static long handAt;

    // ---- the run state, read by the plugin ----
    static volatile String runState = "idle"; // idle | running | waiting
    static volatile String runName = "";
    static volatile int runIndex;
    static volatile int runTotal;
    static volatile String runDetail = "";

    private final Handler main = new Handler(Looper.getMainLooper());
    private JSONArray steps;
    private String runPackage;
    private boolean running;
    private boolean approved;
    private boolean waitingApproval;
    private long approvalAskedAt;
    /** STAR NET was brought over the app to ask him. */
    private boolean away;
    private long stepSince;
    private long handSince;
    private String lastPage = "";
    private int looks;
    private int scrolls;
    private Runnable tick;

    // ---------------------------------------------------------------- static API (plugin, overlay)

    static boolean isConnected() {
        return connected != null;
    }

    /** 📱 The live service for «كلاص»'s hands (PhoneHands); null while Android has it off. */
    static AssistantAccessibilityService live() {
        return connected;
    }

    static boolean isRecording() {
        return recording;
    }

    static boolean isRunning() {
        return !"idle".equals(runState);
    }

    /** Starts recording the taps in this app. False when the service is not connected. */
    static synchronized boolean startRecording(String packageName) {
        AssistantAccessibilityService service = connected;
        if (service == null || packageName == null || packageName.isEmpty()) return false;
        recordingPackage = packageName;
        recorded = new JSONArray();
        recordedAt = 0;
        handAt = 0;
        recording = true;
        FloatingAssistantService.teaching(0);
        LocalBrowserPlugin.emitRecipeEvent("recording", packageName, 0, 0);
        return true;
    }

    /** Stops recording and keeps the steps until the app takes them. */
    static synchronized JSONArray stopRecording() {
        recording = false;
        FloatingAssistantService.teaching(-1);
        lastRecording = recorded;
        lastPackage = recordingPackage;
        recorded = new JSONArray();
        LocalBrowserPlugin.emitRecipeEvent("recorded", "", lastRecording.length(), 0);
        return lastRecording;
    }

    /** The app the last recording was in («كلاص» may have begun it there, with no page of STAR NET open). */
    private static String lastPackage = "";

    static synchronized String takenFrom() {
        return lastPackage == null ? "" : lastPackage;
    }

    /** 🎓 Opens the app from its first page (a run starts there too) and records what he presses. False = not that app, or the screen's sight is off. */
    static boolean teach(android.content.Context context, String packageName) {
        Intent launch = packageName == null || packageName.isEmpty() ? null : context.getPackageManager().getLaunchIntentForPackage(packageName);
        if (launch == null || !startRecording(packageName)) return false;
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        context.startActivity(launch);
        return true;
    }

    /** The steps of the last recording, once (empty when there is none). */
    static synchronized JSONArray takeRecording() {
        JSONArray out = lastRecording == null ? new JSONArray() : lastRecording;
        lastRecording = null;
        return out;
    }

    /** Starts one run. Returns null when it started, else why not ("busy" or "no-service"). */
    static String startRun(String name, String packageName, JSONArray steps) {
        AssistantAccessibilityService service = connected;
        if (service == null) return "no-service";
        if (isRunning()) return "busy";
        if (steps == null || steps.length() == 0) return "no-steps";
        service.begin(name, packageName, steps);
        return null;
    }

    static void approveRun() {
        AssistantAccessibilityService service = connected;
        if (service != null) service.approve();
    }

    static void stopRun() {
        AssistantAccessibilityService service = connected;
        if (service != null) service.finish("stopped", "");
    }

    // ---------------------------------------------------------------- 👁 «كلاص» looks at the screen

    interface Words {
        /** From top to bottom; null = the service is off. */
        void tell(List<String> lines);
    }

    /** What is written on the screen now - off the main thread: a long page takes a moment. */
    static void readScreen(Words done) {
        AssistantAccessibilityService service = connected;
        if (service == null) {
            done.tell(null);
            return;
        }
        new Thread(() -> {
            List<String> lines;
            try {
                lines = service.screenWords();
            } catch (RuntimeException e) {
                lines = new ArrayList<>(); // the page changed while it was read
            }
            done.tell(lines);
        }, "klas-read").start();
    }

    /** The words inside a picture on the screen (ScreenPhoto). */
    static void readPhoto(ScreenPhoto.Read done) {
        AssistantAccessibilityService service = connected;
        if (service == null) done.tell(null, new ArrayList<>());
        else ScreenPhoto.read(service, done);
    }

    /** 🧾 The rows of the receipt on the screen: from its picture, and from the page's own text when there is no number in the picture (a bank's app). */
    static void readReceipt(ScreenPhoto.Page done) {
        AssistantAccessibilityService service = connected;
        if (service == null) {
            done.tell(null, null);
            return;
        }
        ScreenPhoto.readRows(service, (rows, small) -> {
            if (numbered(rows)) done.tell(rows, small);
            else readScreen(words -> done.tell(numbered(words) || binanceInFront() ? words : rows, null));
        });
    }

    private static boolean numbered(List<String> rows) {
        try {
            return rows != null && ReceiptRead.parse(rows, System.currentTimeMillis()).ref != null;
        } catch (RuntimeException | LinkageError | StackOverflowError e) {
            return false;
        }
    }

    private static final int MAX_NODES = 4000;
    private static final long MAX_READ_MS = 2500;

    private static final class Word {
        final String text;
        final int top;

        Word(String text, int top) {
            this.text = text;
            this.top = top;
        }
    }

    List<String> screenWords() {
        List<Word> words = new ArrayList<>();
        int[] left = { MAX_NODES };
        long until = System.currentTimeMillis() + MAX_READ_MS;
        // the apps on the screen - not the keyboard, the status bar or our own icons
        for (AccessibilityWindowInfo window : getWindows()) {
            if (window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION) collect(window.getRoot(), words, left, until, 0);
        }
        if (words.isEmpty()) collect(getRootInActiveWindow(), words, left, until, 0);
        words.sort((a, b) -> Integer.compare(a.top, b.top));
        List<String> lines = new ArrayList<>();
        for (Word w : words) lines.add(w.text);
        return lines;
    }

    private static void collect(AccessibilityNodeInfo node, List<Word> into, int[] left, long until, int depth) {
        if (node == null || depth > 80 || left[0]-- <= 0 || System.currentTimeMillis() > until) return;
        // a password field is never read
        if (!node.isVisibleToUser() || node.isPassword()) return;
        boolean hint = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && node.isShowingHintText();
        CharSequence text = hint ? null : node.getText();
        int children = node.getChildCount();
        if ((text == null || text.length() == 0) && children == 0) text = node.getContentDescription();
        if (text != null && text.length() > 0) {
            Rect bounds = new Rect();
            node.getBoundsInScreen(bounds);
            into.add(new Word(text.toString(), bounds.top));
        }
        for (int i = 0; i < children; i++) collect(node.getChild(i), into, left, until, depth + 1);
    }

    // ---------------------------------------------------------------- 🔶 a withdrawal from Binance

    /** After a tap or a new page in Binance: the withdrawal's page comes a moment later, after its codes. */
    private static final long[] LOOKS_MS = {900, 2500, 5000, 9000};
    private final Runnable look = this::readBinance;

    /** Only on the phone that has the icons on (his own); on any other nothing is read. */
    private void lookAtBinance() {
        if (!MoneyLineService.isWanted(this)) return;
        main.removeCallbacks(look);
        for (long after : LOOKS_MS) main.postDelayed(look, after);
    }

    /** Binance itself, not a picture of its page in a chat. */
    static boolean binanceInFront() {
        AssistantAccessibilityService service = connected;
        if (service == null) return false;
        try {
            for (AccessibilityWindowInfo window : service.getWindows()) {
                AccessibilityNodeInfo root = window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION ? window.getRoot() : null;
                if (root != null && BinanceWatch.isBinance(root.getPackageName())) return true;
            }
        } catch (RuntimeException notNow) {
            // the page is changing: the next look sees it
        }
        return false;
    }

    private void readBinance() {
        if (!binanceInFront()) return;
        readScreen(words -> {
            try {
                BinanceWatch.Withdrawal w = BinanceWatch.screen(words, System.currentTimeMillis());
                if (w == null) return;
                main.post(() -> main.removeCallbacks(look));
                MoneyLineService.offer(getApplicationContext(), w, false);
            } catch (RuntimeException | StackOverflowError e) {
                android.util.Log.e("StarNet", "withdrawal page not read");
            }
        });
    }

    // ---------------------------------------------------------------- service lifecycle

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        CrashNote.install(this);
        connected = this;
    }

    @Override
    public boolean onUnbind(android.content.Intent intent) {
        if (connected == this) connected = null;
        recording = false;
        if (running) finish("stopped", "service-off");
        return super.onUnbind(intent);
    }

    @Override
    public void onInterrupt() {
        if (running) finish("stopped", "interrupted");
    }

    @Override
    public void onDestroy() {
        if (connected == this) connected = null;
        main.removeCallbacks(look);
        super.onDestroy();
    }

    // ---------------------------------------------------------------- recording

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event != null && BinanceWatch.isBinance(event.getPackageName())) lookAtBinance();
        if (event != null && ChatEyes.isChat(event.getPackageName())) ChatEyes.look(this, event.getEventType() == AccessibilityEvent.TYPE_VIEW_CLICKED);
        if (!recording || event == null || event.getEventType() != AccessibilityEvent.TYPE_VIEW_CLICKED) return;
        CharSequence pkg = event.getPackageName();
        if (pkg == null || !pkg.toString().equals(recordingPackage)) return;
        JSONObject step;
        try {
            step = describeClick(event);
        } catch (RuntimeException changed) {
            return; // the page went away while it was read
        }
        if (step == null) return;
        synchronized (AssistantAccessibilityService.class) {
            if (!recording) return;
            long now = SystemClock.uptimeMillis();
            JSONObject last = recorded.optJSONObject(recorded.length() - 1);
            boolean hand = "hand".equals(step.optString("kind"));
            if (hand) handAt = now;
            // one tap is told twice by some apps; «Next» on two pages is two taps
            boolean again = last != null && last.toString().equals(step.toString()) && (hand || now - recordedAt < 300);
            recordedAt = now;
            if (again) return;
            recorded.put(step);
            FloatingAssistantService.teaching(recorded.length());
        }
    }

    /** The tap as a step: its visible text, its description, the app's own name for it, and where it was (fractions of the screen). A key of his
     * secret number is only «he types it»: which one he pressed is kept nowhere. */
    private JSONObject describeClick(AccessibilityEvent event) {
        String text = join(event.getText());
        CharSequence desc = event.getContentDescription();
        Double x = null;
        Double y = null;
        String id = "";
        AccessibilityNodeInfo source = event.getSource();
        if (source != null) {
            if (text.isEmpty() && source.getText() != null) text = source.getText().toString();
            if ((desc == null || desc.length() == 0) && source.getContentDescription() != null) desc = source.getContentDescription();
            PhoneEyes.Node thing = PhoneHands.build(source, new int[] { 300 }, System.currentTimeMillis() + 400, 0);
            if (thing != null) {
                id = thing.id;
                // an icon, or a row whose words are inside it
                if (text.isEmpty() && (desc == null || desc.length() == 0) && !thing.edit) {
                    String name = PhoneEyes.nameOf(thing);
                    if (!name.startsWith("أيقونة ")) text = name;
                }
            }
            Rect bounds = new Rect();
            source.getBoundsInScreen(bounds);
            DisplayMetrics metrics = getResources().getDisplayMetrics();
            if (bounds.width() > 0 && metrics.widthPixels > 0 && metrics.heightPixels > 0) {
                x = bounds.centerX() / (double) metrics.widthPixels;
                y = bounds.centerY() / (double) metrics.heightPixels;
            }
        }
        String label = text.trim();
        String description = desc == null ? "" : desc.toString().trim();
        // what is in a box he typed in is not its name
        if (source != null && (source.isPassword() || isEditable(source))) label = "";
        boolean after;
        synchronized (AssistantAccessibilityService.class) {
            after = SystemClock.uptimeMillis() - handAt < 1500;
        }
        try {
            JSONObject step = new JSONObject();
            if (RecipeEyes.byHand(pageOf(recordingPackage), label.isEmpty() ? description : label, PhoneEyes.isBank(recordingPackage), after)) return step.put("kind", "hand");
            if (label.isEmpty() && description.isEmpty() && x == null) return null;
            if (PhoneEyes.isCard(label)) label = label.replaceAll("\\p{Nd}", "");
            if (PhoneEyes.isCard(description)) description = description.replaceAll("\\p{Nd}", "");
            step.put("kind", "tap");
            step.put("text", clip(label));
            step.put("desc", clip(description));
            step.put("id", clip(id));
            step.put("x", x == null ? JSONObject.NULL : x);
            step.put("y", y == null ? JSONObject.NULL : y);
            return step;
        } catch (org.json.JSONException e) {
            return null;
        }
    }

    private static String join(List<CharSequence> parts) {
        StringBuilder out = new StringBuilder();
        if (parts != null) for (CharSequence part : parts) if (part != null) out.append(part).append(' ');
        return out.toString().trim();
    }

    private static String clip(String text) {
        return text.length() > 120 ? text.substring(0, 120) : text;
    }

    // ---------------------------------------------------------------- running

    private void begin(String name, String packageName, JSONArray list) {
        steps = list == null ? new JSONArray() : list;
        runPackage = packageName;
        running = true;
        approved = false;
        waitingApproval = false;
        away = false;
        fresh();
        runName = name == null ? "" : name;
        runIndex = -1; // first the app itself is opened
        runTotal = steps.length();
        runState = "running";
        runDetail = "";
        LocalBrowserPlugin.emitRecipeEvent("started", runName, 0, runTotal);
        openTargetApp();
    }

    private void fresh() {
        stepSince = SystemClock.uptimeMillis();
        handSince = 0;
        lastPage = "";
        looks = 0;
        scrolls = 0;
    }

    private void approve() {
        if (!running || !waitingApproval) return;
        approved = true;
        waitingApproval = false;
        runState = "running";
        runDetail = "";
        fresh();
        tell();
        if (!away) return;
        // back to the page the app stands on
        away = false;
        Intent back = getPackageManager().getLaunchIntentForPackage(runPackage);
        if (back != null) startActivity(back.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
    }

    /** One line over the app: where it is. */
    private void tell() {
        FloatingAssistantService.recipe("work", "▶️ " + runName + ": " + Math.min(Math.max(runIndex, 0) + 1, runTotal) + " من " + runTotal);
    }

    /** Ends the run. `stage`: done | failed | stopped. */
    private void finish(String stage, String detail) {
        if (tick != null) main.removeCallbacks(tick);
        tick = null;
        running = false;
        waitingApproval = false;
        approved = false;
        runState = "idle";
        runDetail = detail;
        if (runIndex < 0) runIndex = 0;
        if ("failed".equals(stage)) FloatingAssistantService.recipe("failed", whyStopped(detail));
        else FloatingAssistantService.recipe("done".equals(stage) ? "done" : "close", "✅ انتهت «" + runName + "»");
        LocalBrowserPlugin.emitRecipeEvent(stage, detail, runIndex, runTotal);
    }

    /** Said over the app itself: he sees at which step, and what stands there instead. */
    private String whyStopped(String detail) {
        String what;
        if (detail.startsWith("not-found: ")) what = "لم أجد «\u2068" + detail.substring(11) + "\u2069» في هذه الصفحة.";
        else if (detail.startsWith("off: ")) what = "«\u2068" + detail.substring(5) + "\u2069» موجود لكنه غير مفتوح للضغط.";
        else if ("app-not-open".equals(detail)) what = "لم يفتح التطبيق.";
        else if ("no-app".equals(detail)) what = "التطبيق غير موجود في الهاتف.";
        else if ("hand-timeout".equals(detail)) what = "انتظرت أن تكتب رمزك السري 3 دقائق.";
        else if ("no-field".equals(detail) || "paste-failed".equals(detail)) what = "لم أجد خانة مفتوحة أكتب فيها.";
        else what = "خطوة لا أعرفها.";
        PhoneEyes.Node page = pageOf(runPackage);
        String there = page == null ? "" : RecipeEyes.buttons(page);
        return "⛔ توقفت «" + runName + "» عند الخطوة " + Math.min(runIndex + 1, runTotal) + " من " + runTotal + "\n" + what + (there.isEmpty() ? "" : "\n\nالأزرار التي أراها:\n" + there);
    }

    private void schedule(long delayMs) {
        if (tick != null) main.removeCallbacks(tick);
        tick = this::safeStep;
        main.postDelayed(tick, delayMs);
    }

    private void safeStep() {
        try {
            step();
        } catch (RuntimeException changed) {
            // the page changed while it was read: once more
            if (running) retry("not-found: …");
        }
    }

    /** One step of the run (main thread). Each path either moves on, waits, or ends the run. */
    private void step() {
        tick = null;
        if (!running) return;
        if (waitingApproval) {
            if (SystemClock.uptimeMillis() - approvalAskedAt > APPROVAL_TIMEOUT_MS) finish("stopped", "approval-timeout");
            else schedule(RETRY_MS);
            return;
        }
        if (runIndex >= steps.length()) {
            finish("done", "");
            return;
        }
        JSONObject step = steps.optJSONObject(runIndex);
        String kind = step == null ? "" : step.optString("kind");
        if ("open".equals(kind)) {
            advance(0); // it is open since the start
            return;
        }
        if ("wait".equals(kind)) {
            advance(Math.max(100, Math.min(10000, step.optLong("ms", 500))));
            return;
        }
        // Everything else acts on the screen: the recipe's app must be on it.
        PhoneEyes.Node page = pageOf(runPackage);
        if (page == null) {
            retry("app-not-open");
            return;
        }
        if ("copy".equals(kind)) {
            copy(step.optString("value"));
            advance(STEP_GAP_MS);
        } else if ("paste".equals(kind)) {
            paste(step.optString("value"));
        } else if ("hand".equals(kind)) {
            hand(page);
        } else if ("tap".equals(kind)) {
            tap(step, page);
        } else {
            finish("failed", "bad-step");
        }
    }

    /** From its first page, as when he taught it: left open on another page, the first step is not there. */
    private void openTargetApp() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(runPackage);
        if (launch == null) {
            finish("failed", "no-app");
            return;
        }
        startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        advance(OPEN_WAIT_MS);
    }

    /** The app's page as it stands in front; null when another app is there. */
    private PhoneEyes.Node pageOf(String app) {
        if (app == null) return null;
        for (AccessibilityWindowInfo window : getWindows()) {
            AccessibilityNodeInfo root = window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION ? window.getRoot() : null;
            // our own small windows over the app are not a page
            if (root == null || (getPackageName().contentEquals(String.valueOf(root.getPackageName())) && root.getChildCount() == 0)) continue;
            return app.contentEquals(String.valueOf(root.getPackageName())) ? PhoneHands.build(root, new int[] { MAX_NODES }, System.currentTimeMillis() + 1500, 0) : null;
        }
        AccessibilityNodeInfo root = getRootInActiveWindow();
        return root != null && app.contentEquals(String.valueOf(root.getPackageName())) ? PhoneHands.build(root, new int[] { MAX_NODES }, System.currentTimeMillis() + 1500, 0) : null;
    }

    private PhoneEyes.Node find(PhoneEyes.Node page, JSONObject step) {
        DisplayMetrics m = getResources().getDisplayMetrics();
        boolean placed = !step.isNull("x") && !step.isNull("y");
        return RecipeEyes.find(page, step.optString("text"), step.optString("desc"), step.optString("id"), placed ? step.optDouble("x") * m.widthPixels : -1, placed ? step.optDouble("y") * m.heightPixels : -1);
    }

    /** It acts only on a page that has stopped moving: pressed half way, it took the page before for the one it waits for. */
    private boolean moving(PhoneEyes.Node page) {
        String now = RecipeEyes.signature(page);
        if (now.equals(lastPage) || looks >= MOST_LOOKS) return false;
        lastPage = now;
        looks++;
        schedule(LOOK_MS);
        return true;
    }

    private void tap(JSONObject step, PhoneEyes.Node page) {
        String text = step.optString("text");
        String desc = step.optString("desc");
        String label = text.isEmpty() ? desc : text;
        // taught before his number was kept out of the recipes
        if (RecipeEyes.digitKey(label) && (PhoneEyes.isBank(runPackage) || RecipeEyes.secret(page))) {
            hand(page);
            return;
        }
        if (moving(page)) return;
        PhoneEyes.Node target = find(page, step);
        if (target == null && RecipeEyes.secret(page)) {
            waitForHim();
            return;
        }
        handSince = 0;
        long waited = SystemClock.uptimeMillis() - stepSince;
        boolean placed = !step.isNull("x") && !step.isNull("y");
        boolean blind = target == null && label.isEmpty() && placed && waited > BLIND_MS;
        if (target == null && !blind) {
            // it may be lower on the page
            if (!label.isEmpty() && waited > 2500 && scrolls < MOST_SCROLLS && scrollDown(page)) {
                scrolls++;
                stepSince += RETRY_MS;
                lastPage = "";
                looks = 0;
                schedule(RETRY_MS);
                return;
            }
            retry("not-found: " + (label.isEmpty() ? "زر بلا اسم" : label));
            return;
        }
        if (target != null && target.off) {
            retry("off: " + label);
            return;
        }
        String real = target == null ? "" : PhoneEyes.nameOf(target);
        boolean money = isMoneyLabel(text + " " + desc) || (real.length() <= 42 && isMoneyLabel(real)) || (blind && PhoneEyes.isBank(runPackage));
        if (money && !approved) {
            askApproval(!label.isEmpty() ? label : real.isEmpty() ? "زر بلا اسم" : real);
            return;
        }
        approved = false;
        AccessibilityNodeInfo button = target == null ? null : (AccessibilityNodeInfo) target.real;
        if (button != null && target.press && button.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            advance(STEP_GAP_MS);
            return;
        }
        DisplayMetrics m = getResources().getDisplayMetrics();
        double x = target == null ? step.optDouble("x") : (target.left + target.right) / 2.0 / m.widthPixels;
        double y = target == null ? step.optDouble("y") : (target.top + target.bottom) / 2.0 / m.heightPixels;
        // a real touch: our own windows step aside first
        FloatingAssistantService.recipe("aside", "");
        tick = () -> {
            tick = null;
            if (!running) return;
            boolean done = tapAt(x, y);
            main.postDelayed(() -> FloatingAssistantService.recipe("back", ""), 300);
            if (done) advance(STEP_GAP_MS + 300);
            else retry("not-found: " + label);
        };
        main.postDelayed(tick, 150);
    }

    private boolean scrollDown(PhoneEyes.Node page) {
        PhoneEyes.Node list = biggest(page, null);
        return list != null && ((AccessibilityNodeInfo) list.real).performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
    }

    private static PhoneEyes.Node biggest(PhoneEyes.Node n, PhoneEyes.Node best) {
        if (n.scroll && (best == null || (long) (n.right - n.left) * (n.bottom - n.top) > (long) (best.right - best.left) * (best.bottom - best.top))) best = n;
        for (PhoneEyes.Node k : n.kids) best = biggest(k, best);
        return best;
    }

    /** 🔢 His secret number: he types it, and the run goes on by itself when its page is gone. */
    private void hand(PhoneEyes.Node page) {
        JSONObject next = null;
        for (int i = runIndex + 1; i < steps.length() && next == null; i++) {
            JSONObject s = steps.optJSONObject(i);
            if (s != null && "tap".equals(s.optString("kind")) && !RecipeEyes.digitKey(s.optString("text"))) next = s;
        }
        boolean passed = next != null && !RecipeEyes.keypad(page) && !(next.optString("text") + next.optString("desc")).isEmpty() && find(page, next) != null;
        if (!passed && RecipeEyes.secret(page)) waitForHim();
        else if (passed || handSince > 0 || SystemClock.uptimeMillis() - stepSince > HAND_COMES_MS) advance(STEP_GAP_MS);
        else schedule(RETRY_MS);
    }

    private void waitForHim() {
        long now = SystemClock.uptimeMillis();
        if (handSince == 0) {
            handSince = now;
            FloatingAssistantService.recipe("work", "🔢 اكتب رمزك بيدك، وبعدها أكمل وحدي");
        }
        if (now - handSince > HAND_MS) {
            finish("failed", "hand-timeout");
            return;
        }
        stepSince = now;
        lastPage = "";
        looks = 0;
        schedule(RETRY_MS);
    }

    private void paste(String value) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        AccessibilityNodeInfo field = root == null ? null : root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (field == null || !isEditable(field)) {
            retry("no-field");
            return;
        }
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, value);
        if (field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) advance(STEP_GAP_MS);
        else retry("paste-failed");
    }

    private void copy(String value) {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("STAR NET", value));
    }

    /** isEditable() is API 28+; older phones are checked by the field's class. */
    static boolean isEditable(AccessibilityNodeInfo field) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) return field.isEditable();
        return field.getClassName() != null && field.getClassName().toString().contains("EditText");
    }

    boolean tapAt(double x, double y) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false; // gestures are API 24+
        DisplayMetrics metrics = getResources().getDisplayMetrics();
        Path path = new Path();
        path.moveTo((float) (x * metrics.widthPixels), (float) (y * metrics.heightPixels));
        GestureDescription gesture = new GestureDescription.Builder()
                .addStroke(new GestureDescription.StrokeDescription(path, 0, 60))
                .build();
        return dispatchGesture(gesture, null, null);
    }

    /** Over the app itself, so the page stays; only without the floating button does STAR NET come to the front to ask. */
    private void askApproval(String label) {
        waitingApproval = true;
        approvalAskedAt = SystemClock.uptimeMillis();
        runState = "waiting";
        runDetail = label;
        if (!FloatingAssistantService.recipe("ask", "⚠️ «" + runName + "»\nأضغط «\u2068" + label + "\u2069»؟")) {
            away = true;
            Intent back = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (back != null) {
                back.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                startActivity(back);
            }
        }
        LocalBrowserPlugin.emitRecipeEvent("approve", label, runIndex, runTotal);
        schedule(RETRY_MS);
    }

    private void advance(long delayMs) {
        runIndex++;
        fresh();
        waitingApproval = false;
        approved = false;
        runState = "running";
        runDetail = "";
        LocalBrowserPlugin.emitRecipeEvent("step", "", runIndex, runTotal);
        if (runIndex >= runTotal) {
            finish("done", "");
            return;
        }
        tell();
        schedule(delayMs);
    }

    /** Try the same step again for a while (the page may still be loading), then give up. */
    private void retry(String reason) {
        if (SystemClock.uptimeMillis() - stepSince > (runIndex == 0 || "app-not-open".equals(reason) ? FIRST_STEP_MS : STEP_MS)) {
            finish("failed", reason);
            return;
        }
        schedule(RETRY_MS);
    }

    String currentPackage() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || root.getPackageName() == null) return "";
        return root.getPackageName().toString();
    }

    /** The page of the app on the screen, also when our own button or window is the active one; or null. */
    AccessibilityNodeInfo pageOnScreen() {
        AccessibilityNodeInfo active = getRootInActiveWindow();
        if (active != null && active.getPackageName() != null && !getPackageName().contentEquals(active.getPackageName())) return active;
        for (AccessibilityWindowInfo window : getWindows()) {
            AccessibilityNodeInfo root = window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION ? window.getRoot() : null;
            if (root != null && root.getPackageName() != null) return root;
        }
        return null;
    }

    /** The app on the screen, also when the phone names no active window or names our own button. "" = not known. */
    String appOnScreen() {
        String active = currentPackage();
        if (!active.isEmpty() && !active.equals(getPackageName())) return active;
        for (AccessibilityWindowInfo window : getWindows()) {
            AccessibilityNodeInfo root = window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION ? window.getRoot() : null;
            if (root != null && root.getPackageName() != null) return root.getPackageName().toString();
        }
        return active;
    }

    static boolean isMoneyLabel(String label) {
        String lower = label.toLowerCase(Locale.ROOT);
        for (String word : MONEY_WORDS) if (lower.contains(word)) return true;
        return false;
    }
}
