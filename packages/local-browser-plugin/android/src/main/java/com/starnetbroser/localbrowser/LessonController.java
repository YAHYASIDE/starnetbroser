package com.starnetbroser.localbrowser;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🎓 «علّمني خطوات» in a device's browser (his Dec 29 2026 ask: «يرى الشاشة… وأفعل الخطوات فيحفظها», e.g. making a
 * Starlink account and its subscription). His choices: on the Starlink site inside STAR NET; a small picture of each step;
 * and when he runs it, «🧭 أرشدني» (a ring around each button, he presses) or «🤖 افعلها» (it presses, step by step).
 *
 * - Recording: starnetLesson.js (lessonScript.ts) reports each press / box / list - its words, never what he typed; the
 *   page's picture is kept for the step unless the page shows a filled secret or the step is a password / card / code box.
 * - Kept in files/starnet_lessons/<id>/lesson.json + step-N.jpg; the steps are in the backup and with the team too (LessonFiles.apply), the pictures on this phone only.
 * - While teaching it asks after each step (his Jan 1 2027 choice): a box → «ماذا أضع هنا كل مرة؟» (the name, the KIT, a fixed word, his
 *   hand…), a button → why. What he types himself is never kept: only the box's name and his choice.
 * - «🤖 وحدك» presses everything and writes the boxes from the account he opened; a card, a code and what he kept for himself are his. It asks
 *   before every money / subscription step («Pay», «Subscribe», «Place order»…) - every time. «🧭 أرشدني» puts a ring, he presses; the boxes it
 *   knows are written. A step not found for 12 s is left to him with the ring; one not needed today (the next is already there) is passed.
 */
final class LessonController {

    private static final String BRIDGE = "starnetLesson";
    private static final String DIR = "starnet_lessons";
    private static final int PICTURE_WIDTH = 360;
    private static final long NEXT_DELAY_MS = 1800;
    private static final long RETRY_MS = 1000;
    private static final int MAX_RETRIES = 12;
    private static final int RETRIES_BEFORE_SKIP = 4;

    private enum Mode { OFF, RECORDING, GUIDE, DO }

    private final Activity activity;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private WebView webView;
    private JavaScriptReplyProxy page;
    private boolean on;

    private Mode mode = Mode.OFF;
    // recording
    private String lessonId;
    private String startUrl;
    private final List<JSONObject> recorded = new ArrayList<>();
    // running
    private JSONObject lesson;
    private JSONArray steps;
    private int index;
    private int retries;
    private boolean waitingDid;
    /** He said yes to this money step: a retry (the page still loading) keeps his yes. */
    private boolean approvedNow;

    private LinearLayout bar;
    private TextView barText;
    private ImageView barPicture;
    private LinearLayout barButtons;
    /** ❓ His answer to «ما هذا الزر؟ ولماذا ضغطته؟» (his Dec 29 2026 choice: «كلاص» asks after EVERY step, voice or typing). */
    private EditText barInput;
    /** ❓ The choices of the question («الاسم الأول»، «KIT»…), three in a row. */
    private LinearLayout barChoices;
    /** The step the question is about; its answer is kept on it as «why». */
    private JSONObject asking;
    private final StepVoice voice;
    /** ✍️ A box he touched and has not written in yet: it is a step only when something goes in it. */
    private JSONObject box;
    private boolean boxSecret;
    /** The box of the bar takes the fixed words of a box now, not his «why». */
    private boolean askingText;

    /** ✍️ What the account he opened has for the boxes: LessonText.PUTS key → value. Never kept in a lesson. */
    private final java.util.Map<String, String> values = new java.util.HashMap<>();
    /** ➕ This window was opened to make a new account (its page to start from), else null. */
    private String newAccountPage;
    private boolean offered;
    /** Asked from «كلاص» / the new-account form: starts once the page is there. */
    private String plannedHow;

    LessonController(Activity activity) {
        this.activity = activity;
        this.voice = new StepVoice(activity);
    }

    /** Before the first page loads. False when this WebView can't (old WebView): the menu items stay hidden. */
    boolean setUp(WebView webView) {
        this.webView = webView;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return false;
        String script = loadScript();
        if (script == null) return false;
        try {
            WebViewCompat.addWebMessageListener(webView, BRIDGE, Collections.singleton("*"), (view, message, sourceOrigin, isMainFrame, replyProxy) -> {
                if (isMainFrame) onMessage(message.getData(), sourceOrigin, replyProxy);
            });
            WebViewCompat.addDocumentStartJavaScript(webView, script, Collections.singleton("*"));
        } catch (RuntimeException e) {
            return false;
        }
        on = true;
        return true;
    }

    boolean isOn() {
        return on;
    }

    /** Whose account this window is, for the boxes; `newAccount` = its activation page when it was opened to make one. */
    void setAccount(java.util.Map<String, String> account, String newAccount) {
        values.clear();
        for (java.util.Map.Entry<String, String> e : account.entrySet()) if (e.getValue() != null && !e.getValue().trim().isEmpty()) values.put(e.getKey(), e.getValue().trim());
        newAccountPage = newAccount;
        offered = false;
    }

    /** «teach» | «do» | «guide» (the new-account lesson) once the next page is there. */
    void plan(String how) {
        if (!on || how == null || !how.matches("teach|do|guide")) return;
        if (mode != Mode.OFF) stopAll();
        plannedHow = how;
        offered = true;
    }

    /** 🎓 The lesson writes the boxes itself: the activation filler (SignupFill) keeps off. */
    boolean fillsBoxes() {
        return plannedHow != null || mode != Mode.OFF;
    }

    boolean isRecording() {
        return mode == Mode.RECORDING;
    }

    boolean runById(String id, boolean guide) {
        if (!on || webView == null) return false;
        for (JSONObject l : loadLessons()) {
            if (!l.optString("id").equals(id)) continue;
            run(l, guide ? Mode.GUIDE : Mode.DO);
            return true;
        }
        return false;
    }

    private void begin() {
        String how = plannedHow;
        if (how == null || webView == null) return;
        plannedHow = null;
        if ("teach".equals(how)) {
            startRecording();
            return;
        }
        JSONObject found = LessonFiles.newAccount(activity.getFilesDir());
        if (found == null) startRecording(); // not taught yet: this time teaches it
        else run(found, "guide".equals(how) ? Mode.GUIDE : Mode.DO);
    }

    /** ➕ A new account opened from the app's own form: the lesson is offered once, he may also go on by hand. */
    private void offer() {
        if (newAccountPage == null || offered || mode != Mode.OFF || plannedHow != null) return;
        offered = true;
        boolean taught = LessonFiles.newAccount(activity.getFilesDir()) != null;
        showBar(taught ? "➕ أكمل هذا الحساب بالدرس الذي علّمتني؟" : "🎓 علّمني مرة كيف تُكمل الحساب، فأكمله وحدي في المرات القادمة.", null);
        if (taught) {
            addButton("🤖 وحدك", v -> fromStart("do"));
            addButton("🧭 أرشدني", v -> fromStart("guide"));
        } else addButton("🎓 ابدأ التعليم", v -> fromStart("teach"));
        addButton("✖ لا", v -> hideBar());
    }

    private void fromStart(String how) {
        hideBar();
        plan(how);
        webView.loadUrl(newAccountPage, EnglishPages.headers());
    }

    /** A new page: its script says «hello» again. */
    void onNewPage() {
        page = null;
    }

    void release() {
        handler.removeCallbacksAndMessages(null);
        voice.stop();
        if (mode == Mode.RECORDING) FloatingAssistantService.teaching(-1);
        mode = Mode.OFF;
    }

    // ───────────────────────── messages from the page ─────────────────────────

    private void onMessage(String data, Uri origin, JavaScriptReplyProxy proxy) {
        if (data == null || origin == null || !AllowedUrl.isAllowed(origin.toString() + "/")) return;
        JSONObject msg;
        try {
            msg = new JSONObject(data);
        } catch (JSONException e) {
            return;
        }
        String t = msg.optString("t");
        if ("hello".equals(t)) {
            page = proxy;
            if (mode == Mode.RECORDING) send(command("record").put2("on", true));
            if (mode == Mode.GUIDE) sendGuide();
            retries = 0; // a slow page gets its full time
            if (plannedHow != null) handler.postDelayed(this::begin, NEXT_DELAY_MS);
            else if (mode == Mode.OFF) offer();
            return;
        }
        if (proxy != page) page = proxy;
        if ("step".equals(t) && mode == Mode.RECORDING) {
            JSONObject step = msg.optJSONObject("step");
            if (step != null) addStep(step, msg.optBoolean("secret"));
        } else if ("box".equals(t) && mode == Mode.RECORDING) {
            JSONObject step = msg.optJSONObject("step");
            if (step != null) onBox(step, msg.optBoolean("secret"), msg.optBoolean("filled"));
        } else if ("put".equals(t) && mode == Mode.RECORDING) {
            if (!msg.optBoolean("ok")) Toast.makeText(activity, "لم تقبل الخانة الكتابة، فاكتب فيها بيدك", Toast.LENGTH_LONG).show();
        } else if ("guided".equals(t) && running()) {
            handler.postDelayed(this::nextStep, 600);
        } else if ("did".equals(t) && running() && waitingDid) {
            waitingDid = false;
            onDid(msg.optString("result"));
        }
    }

    // ───────────────────────── recording ─────────────────────────

    /** ⋮ «🎓 علّمني خطوات». */
    void startRecording() {
        if (!on || webView == null) return;
        stopAll();
        mode = Mode.RECORDING;
        lessonId = "l" + System.currentTimeMillis();
        startUrl = LessonText.startUrl(webView.getUrl());
        recorded.clear();
        send(command("record").put2("on", true));
        quietFiller();
        asking = null;
        box = null;
        quietBar(LessonText.recordingLine(0));
        FloatingAssistantService.teaching(0);
        Toast.makeText(activity, "🎓 افعل الخطوات الآن - بعد كل خطوة أسألك، ولا أحفظ ما تكتبه في الصفحة", Toast.LENGTH_LONG).show();
    }

    private void recordingButtons() {
        addButton("↩️ احذف آخر خطوة", v -> {
            if (!recorded.isEmpty()) {
                JSONObject last = recorded.remove(recorded.size() - 1);
                if (last == asking) asking = null;
                deletePicture(last.optString("image"));
                box = null;
                quietBar(LessonText.recordingLine(recorded.size()));
            }
        });
        addButton("⏹ أنهِ واحفظ", v -> finishRecording());
    }

    /** ⏹ from «كلاص» (its button ends the teaching, as it does over the other apps). */
    void endRecording() {
        if (mode == Mode.RECORDING) finishRecording();
    }

    /** The small bar between two steps: the page under it stays free. */
    private void quietBar(String line) {
        showBar(line, null);
        showInput(false);
        recordingButtons();
    }

    private static boolean sameBox(JSONObject a, JSONObject b) {
        return "type".equals(a.optString("kind")) && a.optString("label").equals(b.optString("label")) && a.optString("page").equals(b.optString("page"));
    }

    /** The same box earlier on this page (he came back to it): one step, not two. */
    private JSONObject recordedBox(JSONObject step) {
        for (int i = recorded.size() - 1; i >= 0; i--) if (sameBox(recorded.get(i), step)) return recorded.get(i);
        return null;
    }

    /** ✍️ He touched a box: what goes there is asked before he writes; when it is clear and the account has it, it is written at once. */
    private void onBox(JSONObject step, boolean secretPage, boolean filled) {
        if (recordedBox(step) != null || (box != null && sameBox(box, step))) return;
        keepAnswer();
        box = step;
        boxSecret = secretPage;
        String guess = LessonText.guess(step.optString("field"), step.optString("label"));
        if ("card".equals(step.optString("field")) || "code".equals(step.optString("field"))) {
            choosePut(step, "hand");
            return;
        }
        if (!filled && values.containsKey(guess)) choosePut(step, guess);
        else askPut(step, LessonText.askPut(step.optString("label")));
    }

    private void askPut(JSONObject step, String line) {
        asking = step;
        showBar(line, null);
        showInput(false);
        for (String put : LessonText.puts(step.optString("field"), step.optString("label"))) {
            // the saved password is a choice only when this account has one
            if ("password".equals(put) && !values.containsKey("password")) continue;
            addChoice((put.equals(step.optString("put")) ? "✓ " : "") + LessonText.putName(put), () -> choosePut(step, put));
        }
        recordingButtons();
    }

    private void choosePut(JSONObject step, String put) {
        put(step, "put", put);
        String label = step.optString("label");
        if ("fixed".equals(put)) {
            asking = step;
            askingText = true;
            showBar("📝 اكتب النص الذي يوضع في «" + label + "» كل مرة:", null);
            showInput(true);
            barInput.setHint("النص الثابت");
            addButton("💾 احفظ النص", v -> keepText(step));
            return;
        }
        addBox(step);
        if ("hand".equals(put)) {
            quietBar("✋ اكتب في «" + label + "» بيدك الآن. لا أحفظ ما تكتبه.\n" + LessonText.recordingLine(recorded.size()));
            return;
        }
        if (values.containsKey(put)) {
            send(command("put").put2("step", step).put2("value", values.get(put)));
            quietBar(LessonText.wrote(put, label) + "\n" + LessonText.recordingLine(recorded.size()));
            addButton("✏️ ليس هذا", v -> askPut(step, LessonText.askPut(label)));
        } else quietBar("✅ هنا كل مرة: " + LessonText.putName(put) + ". اكتبه الآن بيدك.\n" + LessonText.recordingLine(recorded.size()));
    }

    private void keepText(JSONObject step) {
        String text = LessonText.answer(barInput.getText().toString());
        if (text.isEmpty()) return;
        if (!LessonText.mayKeep(text)) {
            Toast.makeText(activity, "لا أحفظ رقمًا بهذا الطول. اكتبه بيدك في الصفحة كل مرة", Toast.LENGTH_LONG).show();
            askingText = false;
            choosePut(step, "hand");
            return;
        }
        put(step, "text", text);
        askingText = false;
        addBox(step);
        send(command("put").put2("step", step).put2("value", text));
        quietBar("✅ أكتب هنا كل مرة «" + text + "»\n" + LessonText.recordingLine(recorded.size()));
    }

    /** The box becomes a step (once). */
    private void addBox(JSONObject step) {
        if (box == step) box = null;
        if (recordedBox(step) == null) keepStep(step, boxSecret);
    }

    private static void put(JSONObject step, String key, String value) {
        try {
            step.put(key, value);
        } catch (JSONException ignored) {
            // our own key, a plain word
        }
    }

    /** SignupFill already running on this page stops writing: what he does now is the lesson. */
    private void quietFiller() {
        if (webView != null && AllowedUrl.isAllowed(webView.getUrl())) webView.evaluateJavascript("window.__starnetLessonRuns=1", null);
    }

    /** ❓ After each step: what is this button and why did he press it - by voice (🎤) or typing. */
    private void askWhy(JSONObject step) {
        keepAnswer();
        asking = step;
        showBar(LessonText.askLine(recorded.size(), instruction(step)), null);
        showInput(true);
        barInput.setHint("مثلًا: ليفتح صفحة الدفع");
        boolean choice = "choose".equals(step.optString("kind")) || "option".equals(step.optString("role"));
        String same = choice ? "نفس «" + (step.optString("option").isEmpty() ? step.optString("label") : step.optString("option")) + "» كل مرة" : "🤖 تضغطه وحدك";
        String mine = choice ? "✋ أختار أنا كل مرة" : "✋ أضغطه أنا كل مرة";
        boolean hand = "hand".equals(step.optString("put"));
        addChoice((hand ? "" : "✓ ") + same, () -> {
            put(step, "put", "same");
            askWhy(step);
        });
        addChoice((hand ? "✓ " : "") + mine, () -> {
            put(step, "put", "hand");
            askWhy(step);
        });
        if (voice.available()) addButton("🎤 أجب بالكلام", v -> listenWhy());
        addButton("💾 احفظ الجواب", v -> keepAnswer());
        addButton("تخطَّ", v -> quietBar(LessonText.recordingLine(recorded.size())));
        recordingButtons();
    }

    private void listenWhy() {
        if (voice.listening()) {
            voice.stop();
            return;
        }
        barText.setText(LessonText.askLine(recorded.size(), asking == null ? "" : instruction(asking)) + "\n🔴 أستمع… تكلّم");
        voice.listen((text, problem) -> activity.runOnUiThread(() -> {
            if (text != null && barInput != null) {
                barInput.setText(text);
                keepAnswer();
            } else if (problem != null) Toast.makeText(activity, problem, Toast.LENGTH_LONG).show();
        }));
    }

    /** The answer in the box goes on the step it is about. */
    private void keepAnswer() {
        if (askingText) {
            // he went on without the fixed words: this box is his
            askingText = false;
            if (asking == null) return;
            put(asking, "put", "hand");
            addBox(asking);
            return;
        }
        if (asking == null || barInput == null) return;
        String why = LessonText.answer(barInput.getText().toString());
        if (why.isEmpty()) return;
        try {
            asking.put("why", why);
        } catch (JSONException ignored) {
            return;
        }
        quietBar(LessonText.understood(why) + "\n" + LessonText.recordingLine(recorded.size()));
    }

    private void showInput(boolean show) {
        if (barInput == null) return;
        barInput.setVisibility(show ? View.VISIBLE : View.GONE);
        if (!show) barInput.setText("");
    }

    /** A press, a pick, or something he wrote in a box. */
    private void addStep(JSONObject step, boolean secretPage) {
        keepAnswer();
        if ("type".equals(step.optString("kind"))) {
            if (recordedBox(step) != null) return;
            boolean chosen = box != null && sameBox(box, step) && !box.optString("put").isEmpty();
            String guess = LessonText.guess(step.optString("field"), step.optString("label"));
            put(step, "put", chosen ? box.optString("put") : "password".equals(guess) && !values.containsKey("password") || guess.isEmpty() ? "hand" : guess);
            box = null;
            keepStep(step, secretPage);
            if (chosen || "card".equals(step.optString("field")) || "code".equals(step.optString("field"))) quietBar("✋ هذه تكتبها بيدك كل مرة.\n" + LessonText.recordingLine(recorded.size()));
            else askPut(step, LessonText.askPut(step.optString("label")));
            return;
        }
        box = null;
        String list = step.optString("label");
        if ("option".equals(step.optString("role"))) list = recorded.isEmpty() ? "" : recorded.get(recorded.size() - 1).optString("label");
        if (("choose".equals(step.optString("kind")) || "option".equals(step.optString("role"))) && LessonText.changes(list)) put(step, "put", "hand");
        keepStep(step, secretPage);
        askWhy(step);
    }

    private void keepStep(JSONObject step, boolean secretPage) {
        int n = recorded.size() + 1;
        String field = step.optString("field");
        boolean secretStep = "password".equals(field) || "card".equals(field) || "code".equals(field);
        if (!secretPage && !secretStep) {
            String name = "step-" + n + ".jpg";
            if (savePicture(name)) {
                try {
                    step.put("image", name);
                } catch (JSONException ignored) {
                    // the step stays without its picture
                }
            }
        }
        recorded.add(step);
        FloatingAssistantService.teaching(recorded.size());
    }

    private void finishRecording() {
        keepAnswer();
        voice.stop();
        showInput(false);
        asking = null;
        box = null;
        send(command("record").put2("on", false));
        if (recorded.isEmpty()) {
            stopAll();
            deleteLesson(lessonId);
            Toast.makeText(activity, "لم أحفظ شيئًا - لا خطوات", Toast.LENGTH_SHORT).show();
            return;
        }
        EditText name = new EditText(activity);
        name.setHint("مثلًا: إنشاء حساب واشتراك");
        if (newAccountPage != null) name.setText("حساب جديد");
        name.setSingleLine(true);
        new AlertDialog.Builder(activity)
            .setTitle("🎓 " + LessonText.count(recorded.size()) + " - ما اسم الدرس؟")
            .setView(name)
            .setCancelable(false)
            .setPositiveButton("💾 احفظ", (d, w) -> saveRecording(LessonText.lessonName(name.getText().toString(), "درس " + new java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.US).format(new java.util.Date()))))
            .setNeutralButton("🗑 لا تحفظ", (d, w) -> {
                deleteLesson(lessonId);
                stopAll();
            })
            .show();
    }

    private void saveRecording(String name) {
        try {
            JSONObject json = new JSONObject();
            json.put("id", lessonId);
            json.put("name", name);
            json.put("createdAt", System.currentTimeMillis());
            if (newAccountPage != null) json.put("newAccount", true);
            else if (startUrl != null) json.put("start", startUrl);
            JSONArray list = new JSONArray();
            for (JSONObject s : recorded) list.put(s);
            json.put("steps", list);
            File dir = lessonDir(lessonId, true);
            if (dir == null) throw new IOException("dir");
            try (FileOutputStream out = new FileOutputStream(new File(dir, "lesson.json"))) {
                out.write(json.toString().getBytes(StandardCharsets.UTF_8));
            }
            Toast.makeText(activity, "✅ حُفظ «" + name + "». تجده في كلاص ← «📚 وصفاتي»", Toast.LENGTH_LONG).show();
        } catch (JSONException | IOException e) {
            Toast.makeText(activity, "تعذّر حفظ الدرس", Toast.LENGTH_LONG).show();
        }
        stopAll();
    }

    // ───────────────────────── the list ─────────────────────────

    /** ⋮ «📚 دروسي»: his lessons, newest first; each → «🧭 أرشدني» / «🤖 افعلها» / «🗑 احذف». */
    void showLessons() {
        if (!on) return;
        List<JSONObject> lessons = loadLessons();
        if (lessons.isEmpty()) {
            new AlertDialog.Builder(activity)
                .setTitle("📚 دروسي")
                .setMessage("لا دروس بعد.\nمن ⋮ ← «🎓 علّمني خطوات»، ثم افعل الخطوات بنفسك.")
                .setPositiveButton("حسنًا", null)
                .show();
            return;
        }
        String[] names = new String[lessons.size()];
        for (int i = 0; i < lessons.size(); i++) {
            JSONObject l = lessons.get(i);
            JSONArray s = l.optJSONArray("steps");
            names[i] = l.optString("name") + " · " + LessonText.count(s == null ? 0 : s.length());
        }
        new AlertDialog.Builder(activity)
            .setTitle("📚 دروسي")
            .setItems(names, (d, which) -> chooseRun(lessons.get(which)))
            .setNegativeButton("إغلاق", null)
            .show();
    }

    private void chooseRun(JSONObject chosen) {
        new AlertDialog.Builder(activity)
            .setTitle(chosen.optString("name"))
            .setMessage("🤖 افعلها: أضغط وأكتب أنا، وأسألك قبل أي دفع أو اشتراك.\n🧭 أرشدني: أضع إطارًا حول كل زر وأنت تضغط.")
            .setPositiveButton("🧭 أرشدني", (d, w) -> run(chosen, Mode.GUIDE))
            .setNeutralButton("🤖 افعلها", (d, w) -> run(chosen, Mode.DO))
            .setNegativeButton("🗑 احذف", (d, w) -> new AlertDialog.Builder(activity)
                .setMessage("حذف «" + chosen.optString("name") + "» وصوره؟")
                .setPositiveButton("🗑 احذف", (d2, w2) -> {
                    deleteLesson(chosen.optString("id"));
                    Toast.makeText(activity, "حُذف الدرس", Toast.LENGTH_SHORT).show();
                })
                .setNegativeButton("تراجع", null)
                .show())
            .show();
    }

    // ───────────────────────── running ─────────────────────────

    private boolean running() {
        return mode == Mode.GUIDE || mode == Mode.DO;
    }

    /** What goes in this box now; "" = not known (or his). Lessons taught before Jan 2027 have no choice kept: the box's name tells. */
    private String valueOf(JSONObject step) {
        if (!"type".equals(step.optString("kind"))) return "";
        String put = step.optString("put");
        if ("fixed".equals(put)) return step.optString("text");
        String value = values.get(put.isEmpty() ? LessonText.guess(step.optString("field"), step.optString("label")) : put);
        return value == null ? "" : value;
    }

    private void run(JSONObject chosen, Mode how) {
        JSONArray list = chosen.optJSONArray("steps");
        if (list == null || list.length() == 0) return;
        stopAll();
        lesson = chosen;
        steps = list;
        index = 0;
        mode = how;
        quietFiller();
        // 📄 taught from another page: that page first
        String start = LessonText.startUrl(chosen.optString("start"));
        if (start != null && !start.equals(LessonText.startUrl(webView.getUrl()))) {
            page = null;
            webView.loadUrl(start, EnglishPages.headers());
        }
        startStep();
    }

    private JSONObject step() {
        return steps == null ? null : steps.optJSONObject(index);
    }

    private void startStep() {
        JSONObject step = step();
        if (step == null) {
            finishRun();
            return;
        }
        retries = 0;
        approvedNow = false;
        String line = LessonText.guideLine(index, steps.length(), instruction(step));
        // 💬 what he said this button is for, when he taught it
        if (!step.optString("why").isEmpty()) line += "\n💬 " + step.optString("why");
        boolean writes = !valueOf(step).isEmpty();
        if (mode == Mode.GUIDE && !writes) {
            showRunBar(line, step, "⏭ التالي");
            sendGuide();
            return;
        }
        if (step.optBoolean("money") && !"hand".equals(step.optString("put"))) {
            showRunBar(line, step, "⏭ التالي");
            new AlertDialog.Builder(activity)
                .setTitle("⚠️ خطوة دفع أو اشتراك")
                .setMessage("الخطوة التالية تضغط " + "«" + step.optString("label") + "».\nهل أضغطها؟")
                .setCancelable(false)
                .setPositiveButton("✅ نعم، اضغطها", (d, w) -> doStep(true))
                .setNeutralButton("✋ سأضغطها بنفسي", (d, w) -> sendGuide())
                .setNegativeButton("⏹ أوقف", (d, w) -> stopAll())
                .show();
            return;
        }
        // it does this one itself: no picture over the page he watches
        showBar("🤖 " + line, null);
        addButton("⏭ التالي", v -> nextStep());
        addButton("⏹ أوقف", v -> stopAll());
        doStep(false);
    }

    private void doStep(boolean approved) {
        JSONObject step = step();
        if (step == null || !running()) return;
        approvedNow = approved;
        if (page == null) {
            retryLater();
            return;
        }
        waitingDid = true;
        Cmd order = command("do").put2("step", step).put2("approved", approved).put2("value", valueOf(step));
        JSONObject next = steps.optJSONObject(index + 1);
        if (retries >= RETRIES_BEFORE_SKIP && next != null) order.put2("next", next);
        send(order);
        // the page answers at once; no answer (it was loading) → try again
        handler.postDelayed(() -> {
            if (waitingDid && running()) {
                waitingDid = false;
                retryLater();
            }
        }, 1500);
    }

    private void onDid(String result) {
        if ("done".equals(result)) {
            handler.postDelayed(this::nextStep, NEXT_DELAY_MS);
        } else if ("missing".equals(result)) {
            retryLater();
        } else if ("skip".equals(result)) {
            nextStep();
        } else if ("ask".equals(result)) {
            startStep();
        } else {
            his();
        }
    }

    /** ✋ This one is his: the ring on it, and it goes on by itself once he did it. */
    private void his() {
        JSONObject step = step();
        if (step == null) return;
        boolean type = "type".equals(step.optString("kind"));
        showRunBar((type ? "✍️ " : "✋ ") + LessonText.guideLine(index, steps.length(), instruction(step)) + (type ? "\nاكتب، ثم اضغط «✅ تم»." : "\nهذه لك، ثم أكمل وحدي."), step, "✅ تم");
        sendGuide();
    }

    private void retryLater() {
        if (++retries > MAX_RETRIES) {
            JSONObject step = step();
            if (barText != null && step != null) barText.setText("✋ لم أجد " + "«" + step.optString("label") + "» - اضغطه أنت ثم «⏭ التالي».");
            sendGuide();
            return;
        }
        handler.postDelayed(() -> doStep(approvedNow), RETRY_MS);
    }

    private void nextStep() {
        if (!running()) return;
        handler.removeCallbacksAndMessages(null);
        waitingDid = false;
        send(command("clear"));
        index++;
        startStep();
    }

    private void finishRun() {
        String name = lesson == null ? "" : lesson.optString("name");
        stopAll();
        Toast.makeText(activity, "✅ انتهى «" + name + "»", Toast.LENGTH_LONG).show();
    }

    private void sendGuide() {
        JSONObject step = step();
        if (step != null) send(command("guide").put2("step", step));
    }

    private void stopAll() {
        handler.removeCallbacksAndMessages(null);
        voice.stop();
        asking = null;
        askingText = false;
        box = null;
        showInput(false);
        if (mode == Mode.RECORDING) {
            send(command("record").put2("on", false));
            FloatingAssistantService.teaching(-1);
        }
        send(command("clear"));
        mode = Mode.OFF;
        waitingDid = false;
        lesson = null;
        steps = null;
        hideBar();
    }

    // ───────────────────────── the bar at the bottom ─────────────────────────

    private void showRunBar(String line, JSONObject step, String nextLabel) {
        showBar(line, picture(lesson == null ? null : lesson.optString("id"), step.optString("image")));
        addButton(nextLabel, v -> nextStep());
        addButton("⏹ أوقف", v -> stopAll());
    }

    private void showBar(String line, Bitmap picture) {
        if (bar == null) {
            float d = activity.getResources().getDisplayMetrics().density;
            bar = new LinearLayout(activity);
            bar.setOrientation(LinearLayout.VERTICAL);
            bar.setBackgroundColor(Color.parseColor("#F0111827"));
            int pad = Math.round(10 * d);
            bar.setPadding(pad, pad, pad, pad);
            bar.setClickable(true);
            barText = new TextView(activity);
            barText.setTextColor(Color.WHITE);
            barText.setTextSize(15);
            barText.setTextDirection(View.TEXT_DIRECTION_RTL);
            bar.addView(barText);
            barInput = new EditText(activity);
            barInput.setHint("مثلًا: زر التالي ليفتح صفحة الدفع");
            barInput.setTextColor(Color.WHITE);
            barInput.setHintTextColor(Color.parseColor("#9CA3AF"));
            barInput.setTextDirection(View.TEXT_DIRECTION_RTL);
            barInput.setMaxLines(3);
            barInput.setVisibility(View.GONE);
            bar.addView(barInput, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            barPicture = new ImageView(activity);
            barPicture.setAdjustViewBounds(true);
            barPicture.setMaxHeight(Math.round(150 * d));
            barPicture.setScaleType(ImageView.ScaleType.FIT_CENTER);
            bar.addView(barPicture, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            barChoices = new LinearLayout(activity);
            barChoices.setOrientation(LinearLayout.VERTICAL);
            barChoices.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            bar.addView(barChoices);
            barButtons = new LinearLayout(activity);
            barButtons.setOrientation(LinearLayout.VERTICAL);
            barButtons.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            bar.addView(barButtons);
            ViewGroup root = activity.findViewById(android.R.id.content);
            root.addView(bar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        }
        barText.setText(line);
        barPicture.setImageBitmap(picture);
        barPicture.setVisibility(picture == null ? View.GONE : View.VISIBLE);
        barButtons.removeAllViews();
        barChoices.removeAllViews();
        bar.setVisibility(View.VISIBLE);
    }

    private void addButton(String label, View.OnClickListener click) {
        Button b = new Button(activity);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(click);
        b.setTextSize(13);
        // three in a row: none falls off a narrow screen
        LinearLayout row = barButtons.getChildCount() == 0 ? null : (LinearLayout) barButtons.getChildAt(barButtons.getChildCount() - 1);
        if (row == null || row.getChildCount() >= 3) {
            row = new LinearLayout(activity);
            barButtons.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        row.addView(b, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
    }

    /** One choice of the question: big enough for a thumb, three in a row (two when the words are long). */
    private void addChoice(String label, Runnable chosen) {
        float d = activity.getResources().getDisplayMetrics().density;
        LinearLayout row = barChoices.getChildCount() == 0 ? null : (LinearLayout) barChoices.getChildAt(barChoices.getChildCount() - 1);
        if (row == null || row.getChildCount() >= 3 || (label.length() > 14 && row.getChildCount() >= 2)) {
            row = new LinearLayout(activity);
            barChoices.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
        TextView chip = new TextView(activity);
        chip.setText(label);
        chip.setTextSize(14);
        chip.setTextColor(Color.WHITE);
        chip.setGravity(Gravity.CENTER);
        chip.setMinHeight(Math.round(44 * d));
        android.graphics.drawable.GradientDrawable shape = new android.graphics.drawable.GradientDrawable();
        shape.setCornerRadius(12 * d);
        shape.setColor(Color.parseColor(label.startsWith("✓") ? "#047857" : "#374151"));
        chip.setBackground(shape);
        int pad = Math.round(6 * d);
        chip.setPadding(pad, pad, pad, pad);
        chip.setOnClickListener(v -> chosen.run());
        LinearLayout.LayoutParams place = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        place.setMargins(pad / 2, pad / 2, pad / 2, pad / 2);
        row.addView(chip, place);
    }

    private void hideBar() {
        if (bar != null) bar.setVisibility(View.GONE);
    }

    // ───────────────────────── files ─────────────────────────

    private File lessonDir(String id, boolean create) {
        if (!LessonText.safeId(id)) return null;
        File dir = new File(new File(activity.getFilesDir(), DIR), id);
        if (create && !dir.exists() && !dir.mkdirs()) return null;
        return dir;
    }

    /** The page as he sees it, small, as JPEG. */
    private boolean savePicture(String name) {
        if (webView == null) return false;
        File dir = lessonDir(lessonId, true);
        if (dir == null) return false;
        try {
            int w = Math.max(1, webView.getWidth());
            int h = Math.max(1, webView.getHeight());
            float scale = Math.min(1f, (float) PICTURE_WIDTH / w);
            Bitmap bmp = Bitmap.createBitmap(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), Bitmap.Config.RGB_565);
            Canvas canvas = new Canvas(bmp);
            canvas.scale(scale, scale);
            canvas.translate(-webView.getScrollX(), -webView.getScrollY());
            webView.draw(canvas);
            try (FileOutputStream out = new FileOutputStream(new File(dir, name))) {
                bmp.compress(Bitmap.CompressFormat.JPEG, 60, out);
            }
            bmp.recycle();
            return true;
        } catch (IOException | RuntimeException | OutOfMemoryError e) {
            return false;
        }
    }

    private void deletePicture(String name) {
        if (name == null || name.isEmpty() || !name.matches("step-\\d+\\.jpg")) return;
        File dir = lessonDir(lessonId, false);
        if (dir != null) //noinspection ResultOfMethodCallIgnored
            new File(dir, name).delete();
    }

    private Bitmap picture(String id, String name) {
        if (name == null || name.isEmpty() || !name.matches("step-\\d+\\.jpg")) return null;
        File dir = lessonDir(id, false);
        if (dir == null) return null;
        File file = new File(dir, name);
        return file.exists() ? BitmapFactory.decodeFile(file.getAbsolutePath()) : null;
    }

    private List<JSONObject> loadLessons() {
        List<JSONObject> out = new ArrayList<>();
        File[] dirs = new File(activity.getFilesDir(), DIR).listFiles();
        if (dirs == null) return out;
        for (File dir : dirs) {
            File json = new File(dir, "lesson.json");
            if (!json.exists()) continue;
            try (InputStream in = new java.io.FileInputStream(json)) {
                out.add(new JSONObject(readAll(in)));
            } catch (IOException | JSONException ignored) {
                // a broken file is skipped
            }
        }
        Collections.sort(out, (a, b) -> Long.compare(b.optLong("createdAt"), a.optLong("createdAt")));
        return out;
    }

    private void deleteLesson(String id) {
        File dir = lessonDir(id, false);
        if (dir == null || !dir.exists()) return;
        File[] files = dir.listFiles();
        if (files != null) for (File f : files) //noinspection ResultOfMethodCallIgnored
            f.delete();
        //noinspection ResultOfMethodCallIgnored
        dir.delete();
    }

    // ───────────────────────── helpers ─────────────────────────

    private String instruction(JSONObject step) {
        return LessonText.instruction(step.optString("kind"), step.optString("label"), step.optString("option"), step.optString("field"));
    }

    /** A command for the page; `put2` chains without the checked exception. */
    private static Cmd command(String cmd) {
        return new Cmd(cmd);
    }

    private static final class Cmd extends JSONObject {
        Cmd(String cmd) {
            put2("cmd", cmd);
        }

        Cmd put2(String key, Object value) {
            try {
                put(key, value);
            } catch (JSONException ignored) {
                // keys are ours, values plain
            }
            return this;
        }
    }

    private void send(JSONObject message) {
        if (page == null) return;
        try {
            page.postMessage(message.toString());
        } catch (RuntimeException ignored) {
            // the page is gone; its next «hello» brings it back
        }
    }

    private String loadScript() {
        try (InputStream in = activity.getAssets().open("starnetLesson.js")) {
            return readAll(in);
        } catch (IOException e) {
            return null;
        }
    }

    private static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }
}
