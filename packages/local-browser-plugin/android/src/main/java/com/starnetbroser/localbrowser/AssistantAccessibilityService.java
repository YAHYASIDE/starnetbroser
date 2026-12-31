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
    private static final long OPEN_WAIT_MS = 1800;
    private static final long RETRY_MS = 600;
    private static final int MAX_TRIES = 12;
    private static final long APPROVAL_TIMEOUT_MS = 3 * 60_000L;

    /** The live service (null while Android has it off). */
    private static volatile AssistantAccessibilityService connected;

    // ---- recording (any thread; guarded by the class lock) ----
    private static volatile boolean recording;
    private static String recordingPackage;
    private static JSONArray recorded = new JSONArray();
    private static JSONArray lastRecording;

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
    private int tries;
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
        recording = true;
        LocalBrowserPlugin.emitRecipeEvent("recording", packageName, 0, 0);
        return true;
    }

    /** Stops recording and keeps the steps until the app takes them. */
    static synchronized JSONArray stopRecording() {
        recording = false;
        lastRecording = recorded;
        recorded = new JSONArray();
        LocalBrowserPlugin.emitRecipeEvent("recorded", "", lastRecording.length(), 0);
        return lastRecording;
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
    static void readReceipt(Words done) {
        AssistantAccessibilityService service = connected;
        if (service == null) {
            done.tell(null);
            return;
        }
        ScreenPhoto.readRows(service, rows -> {
            if (numbered(rows)) done.tell(rows);
            else readScreen(words -> done.tell(numbered(words) || binanceInFront() ? words : rows));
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
        if (!recording || event == null || event.getEventType() != AccessibilityEvent.TYPE_VIEW_CLICKED) return;
        CharSequence pkg = event.getPackageName();
        if (pkg == null || !pkg.toString().equals(recordingPackage)) return;
        JSONObject step = describeClick(event);
        if (step == null) return;
        synchronized (AssistantAccessibilityService.class) {
            if (!recording) return;
            int last = recorded.length() - 1;
            if (last >= 0 && recorded.optJSONObject(last) != null && recorded.optJSONObject(last).toString().equals(step.toString())) return;
            recorded.put(step);
        }
    }

    /** The tap as a step: its visible text, its description, and where it was (fractions of the screen). */
    private JSONObject describeClick(AccessibilityEvent event) {
        String text = join(event.getText());
        CharSequence desc = event.getContentDescription();
        Double x = null;
        Double y = null;
        AccessibilityNodeInfo source = event.getSource();
        if (source != null) {
            if (text.isEmpty() && source.getText() != null) text = source.getText().toString();
            if ((desc == null || desc.length() == 0) && source.getContentDescription() != null) desc = source.getContentDescription();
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
        if (label.isEmpty() && description.isEmpty() && x == null) return null;
        try {
            JSONObject step = new JSONObject();
            step.put("kind", "tap");
            step.put("text", clip(label));
            step.put("desc", clip(description));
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
        tries = 0;
        runName = name == null ? "" : name;
        runIndex = 0;
        runTotal = steps.length();
        runState = "running";
        runDetail = "";
        LocalBrowserPlugin.emitRecipeEvent("started", runName, 0, runTotal);
        schedule(0);
    }

    private void approve() {
        if (running && waitingApproval) approved = true;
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
        LocalBrowserPlugin.emitRecipeEvent(stage, detail, runIndex, runTotal);
    }

    private void schedule(long delayMs) {
        if (tick != null) main.removeCallbacks(tick);
        tick = this::step;
        main.postDelayed(tick, delayMs);
    }

    /** One step of the run (main thread). Each path either moves on, waits, or ends the run. */
    private void step() {
        tick = null;
        if (!running) return;
        if (runIndex >= steps.length()) {
            finish("done", "");
            return;
        }
        JSONObject step = steps.optJSONObject(runIndex);
        String kind = step == null ? "" : step.optString("kind");
        if ("open".equals(kind)) {
            openTargetApp();
            return;
        }
        if ("wait".equals(kind)) {
            advance(Math.max(100, Math.min(10000, step.optLong("ms", 500))));
            return;
        }
        // Everything else acts on the screen: the recipe's app must be on it.
        if (!runPackage.equals(currentPackage())) {
            retry("app-not-open");
            return;
        }
        if ("copy".equals(kind)) {
            copy(step.optString("value"));
            advance(STEP_GAP_MS);
        } else if ("paste".equals(kind)) {
            paste(step.optString("value"));
        } else if ("tap".equals(kind)) {
            tap(step);
        } else {
            finish("failed", "bad-step");
        }
    }

    private void openTargetApp() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(runPackage);
        if (launch == null) {
            finish("failed", "no-app");
            return;
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(launch);
        advance(OPEN_WAIT_MS);
    }

    private void tap(JSONObject step) {
        String text = step.optString("text");
        String desc = step.optString("desc");
        String label = text.isEmpty() ? desc : text;
        if (isMoneyLabel(text + " " + desc) && !approved) {
            askApproval(label);
            return;
        }
        waitingApproval = false;
        approved = false;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        boolean done = false;
        if (root != null) {
            AccessibilityNodeInfo target = findClickable(root, text, desc);
            if (target != null) done = target.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
        if (!done && !step.isNull("x") && !step.isNull("y")) {
            done = tapAt(step.optDouble("x"), step.optDouble("y"));
        }
        if (done) advance(STEP_GAP_MS);
        else retry("not-found: " + label);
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

    /** The first clickable thing that matches the text (or its description), walking up to a clickable parent. */
    private AccessibilityNodeInfo findClickable(AccessibilityNodeInfo root, String text, String desc) {
        String query = text.isEmpty() ? desc : text;
        if (query.isEmpty()) return null;
        List<AccessibilityNodeInfo> found = root.findAccessibilityNodeInfosByText(query);
        if (found == null) return null;
        for (AccessibilityNodeInfo node : found) {
            AccessibilityNodeInfo current = node;
            while (current != null && !current.isClickable()) current = current.getParent();
            if (current != null) return current;
        }
        return null;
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

    private void askApproval(String label) {
        if (!waitingApproval) {
            waitingApproval = true;
            approvalAskedAt = System.currentTimeMillis();
            runState = "waiting";
            runDetail = label;
            // Bring STAR NET to the front so he can approve (or stop) it.
            Intent back = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (back != null) {
                back.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                startActivity(back);
            }
            LocalBrowserPlugin.emitRecipeEvent("approve", label, runIndex, runTotal);
        }
        if (System.currentTimeMillis() - approvalAskedAt > APPROVAL_TIMEOUT_MS) {
            finish("stopped", "approval-timeout");
            return;
        }
        schedule(RETRY_MS);
    }

    private void advance(long delayMs) {
        runIndex++;
        tries = 0;
        waitingApproval = false;
        runState = "running";
        runDetail = "";
        LocalBrowserPlugin.emitRecipeEvent("step", "", runIndex, runTotal);
        if (runIndex >= runTotal) {
            finish("done", "");
            return;
        }
        schedule(delayMs);
    }

    /** Try the same step again a few times (the screen may still be loading), then give up. */
    private void retry(String reason) {
        tries++;
        if (tries >= MAX_TRIES) {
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

    static boolean isMoneyLabel(String label) {
        String lower = label.toLowerCase(Locale.ROOT);
        for (String word : MONEY_WORDS) if (lower.contains(word)) return true;
        return false;
    }
}
