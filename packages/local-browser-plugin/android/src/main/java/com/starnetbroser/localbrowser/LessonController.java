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
 * - Kept on this phone only: files/starnet_lessons/<id>/lesson.json + step-N.jpg (not in the backup, never sent).
 * - «🤖 افعلها» never types (he types each box himself and presses «تم») and asks him before every money / subscription
 *   step («Pay», «Subscribe», «Place order»…) - every time. A step it can't find for 12 s is left to him with the ring.
 */
final class LessonController {

    private static final String BRIDGE = "starnetLesson";
    private static final String DIR = "starnet_lessons";
    private static final int PICTURE_WIDTH = 360;
    private static final long NEXT_DELAY_MS = 1800;
    private static final long RETRY_MS = 1000;
    private static final int MAX_RETRIES = 12;

    private enum Mode { OFF, RECORDING, GUIDE, DO }

    private final Activity activity;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private WebView webView;
    private JavaScriptReplyProxy page;
    private boolean on;

    private Mode mode = Mode.OFF;
    // recording
    private String lessonId;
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
    /** The step the question is about; its answer is kept on it as «why». */
    private JSONObject asking;
    private final StepVoice voice;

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

    /** A new page: its script says «hello» again. */
    void onNewPage() {
        page = null;
    }

    void release() {
        handler.removeCallbacksAndMessages(null);
        voice.stop();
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
            return;
        }
        if (proxy != page) page = proxy;
        if ("step".equals(t) && mode == Mode.RECORDING) {
            JSONObject step = msg.optJSONObject("step");
            if (step != null) addStep(step, msg.optBoolean("secret"));
        } else if ("guided".equals(t) && mode == Mode.GUIDE) {
            handler.postDelayed(this::nextStep, 600);
        } else if ("guided".equals(t) && mode == Mode.DO) {
            handler.postDelayed(this::nextStep, 600);
        } else if ("did".equals(t) && mode == Mode.DO && waitingDid) {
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
        recorded.clear();
        send(command("record").put2("on", true));
        asking = null;
        showBar(LessonText.recordingLine(0), null);
        recordingButtons();
        Toast.makeText(activity, "🎓 افعل الخطوات الآن - بعد كل زر أسألك عنه، ولا أحفظ ما تكتبه في الصفحة", Toast.LENGTH_LONG).show();
    }

    private void recordingButtons() {
        addButton("↩️ احذف آخر خطوة", v -> {
            if (!recorded.isEmpty()) {
                JSONObject last = recorded.remove(recorded.size() - 1);
                if (last == asking) asking = null;
                deletePicture(last.optString("image"));
                showInput(false);
                barText.setText(LessonText.recordingLine(recorded.size()));
            }
        });
        addButton("⏹ أنهِ واحفظ", v -> finishRecording());
    }

    /** ❓ After each step: what is this button and why did he press it - by voice (🎤) or typing. */
    private void askWhy(JSONObject step) {
        keepAnswer();
        asking = step;
        showBar(LessonText.askLine(recorded.size(), instruction(step)), null);
        showInput(true);
        if (voice.available()) addButton("🎤 أجب بالكلام", v -> listenWhy());
        addButton("💾 احفظ الجواب", v -> keepAnswer());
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
        if (asking == null || barInput == null) return;
        String why = LessonText.answer(barInput.getText().toString());
        if (why.isEmpty()) return;
        try {
            asking.put("why", why);
        } catch (JSONException ignored) {
            return;
        }
        barInput.setText("");
        barText.setText(LessonText.understood(why) + "\n" + LessonText.recordingLine(recorded.size()));
    }

    private void showInput(boolean show) {
        if (barInput == null) return;
        barInput.setVisibility(show ? View.VISIBLE : View.GONE);
        if (!show) barInput.setText("");
    }

    private void addStep(JSONObject step, boolean secretPage) {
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
        askWhy(step);
    }

    private void finishRecording() {
        keepAnswer();
        voice.stop();
        showInput(false);
        asking = null;
        send(command("record").put2("on", false));
        if (recorded.isEmpty()) {
            stopAll();
            deleteLesson(lessonId);
            Toast.makeText(activity, "لم أحفظ شيئًا - لا خطوات", Toast.LENGTH_SHORT).show();
            return;
        }
        EditText name = new EditText(activity);
        name.setHint("مثلًا: إنشاء حساب واشتراك");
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
            JSONArray list = new JSONArray();
            for (JSONObject s : recorded) list.put(s);
            json.put("steps", list);
            File dir = lessonDir(lessonId, true);
            if (dir == null) throw new IOException("dir");
            try (FileOutputStream out = new FileOutputStream(new File(dir, "lesson.json"))) {
                out.write(json.toString().getBytes(StandardCharsets.UTF_8));
            }
            Toast.makeText(activity, "✅ حُفظ «" + name + "» - من ⋮ ← «📚 دروسي»", Toast.LENGTH_LONG).show();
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
            .setMessage("🧭 أرشدني: أضع إطارًا حول كل زر وأنت تضغط.\n🤖 افعلها: أضغط أنا، وتكتب أنت كل خانة، وأسألك قبل أي دفع أو اشتراك.")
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

    private void run(JSONObject chosen, Mode how) {
        JSONArray list = chosen.optJSONArray("steps");
        if (list == null || list.length() == 0) return;
        stopAll();
        lesson = chosen;
        steps = list;
        index = 0;
        mode = how;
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
        if (mode == Mode.GUIDE) {
            showRunBar(line, step, "⏭ التالي");
            sendGuide();
            return;
        }
        // 🤖 افعلها
        if ("type".equals(step.optString("kind"))) {
            showRunBar("✍️ " + line + "\nثم اضغط «✅ تم».", step, "✅ تم");
            sendGuide();
            return;
        }
        if (step.optBoolean("money")) {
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
        showRunBar("🤖 " + line, step, "⏭ التالي");
        doStep(false);
    }

    private void doStep(boolean approved) {
        JSONObject step = step();
        if (step == null || mode != Mode.DO) return;
        approvedNow = approved;
        if (page == null) {
            retryLater();
            return;
        }
        waitingDid = true;
        send(command("do").put2("step", step).put2("approved", approved));
        // the page answers at once; no answer (it was loading) → try again
        handler.postDelayed(() -> {
            if (waitingDid && mode == Mode.DO) {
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
        } else if ("ask".equals(result)) {
            startStep();
        } else {
            sendGuide();
        }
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
        if (mode != Mode.GUIDE && mode != Mode.DO) return;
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
        showInput(false);
        if (mode == Mode.RECORDING) send(command("record").put2("on", false));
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
            barButtons = new LinearLayout(activity);
            barButtons.setOrientation(LinearLayout.HORIZONTAL);
            barButtons.setGravity(Gravity.END);
            bar.addView(barButtons);
            ViewGroup root = activity.findViewById(android.R.id.content);
            root.addView(bar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        }
        barText.setText(line);
        barPicture.setImageBitmap(picture);
        barPicture.setVisibility(picture == null ? View.GONE : View.VISIBLE);
        barButtons.removeAllViews();
        bar.setVisibility(View.VISIBLE);
    }

    private void addButton(String label, View.OnClickListener click) {
        Button b = new Button(activity);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(click);
        barButtons.addView(b);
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
