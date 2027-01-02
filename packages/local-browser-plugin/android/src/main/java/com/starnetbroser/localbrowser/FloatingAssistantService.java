package com.starnetbroser.localbrowser;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 👁 The floating «كلاص» (his Dec 6 2026 button, reworked on Dec 30 2026): a small see-through circle over every app, dragged anywhere and kept there.
 * A tap reads the screen under it and shows what is worth copying and which of his devices it is (KlasPanel); «🎙️ قل له ماذا يعمل هنا» gives it a job in
 * that app (KlasTalk; the thinking is the app's hidden page, components/KlasPhoneRunner.tsx) - a tap then stops it. While a recipe runs a tap stops it; while he teaches one it ends the teaching. Runs as a foreground service (the notification says so), only
 * when «الظهور فوق التطبيقات» is allowed, and comes back by itself after a restart or an update until he turns it off.
 */
public class FloatingAssistantService extends Service {
    private static final String CHANNEL_ID = "starnet_assistant";
    private static final int NOTIFICATION_ID = 7720;
    private static final String PREFS = "starnet_klas";
    private static final int SIZE_DP = 46;
    private static volatile boolean running;
    private static volatile FloatingAssistantService live;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WindowManager windowManager;
    private TextView button;
    private View panel;
    /** A late answer of an older look is not shown. */
    private int look;
    /** When a touch beside the panel closed it: that same touch on the round button does not open it again. */
    private long closedByTouch = -10_000;

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    /** 📚 The names of his recipes, for the list in this window. */
    static void recipeNames(Context context, JSONArray names) {
        prefs(context).edit().putString("recipeNames", names == null ? "[]" : names.toString()).apply();
    }

    static boolean isWanted(Context context) {
        return prefs(context).getBoolean("on", false);
    }

    static void want(Context context, boolean on) {
        prefs(context).edit().putBoolean("on", on).apply();
        if (!on && !MoneyLineService.isWanted(context)) DeviceIndex.clear(context);
        if (!on) ReceiptDesk.clear(context);
    }

    /** After a restart or an update of the app: the button he left on comes back. */
    static void refresh(Context context) {
        if (running || !isWanted(context) || !canOverlay(context)) return;
        try {
            ContextCompat.startForegroundService(context, new Intent(context, FloatingAssistantService.class));
        } catch (RuntimeException refused) {
            // Android said not now: it comes when the app opens
        }
    }

    /** The app's side (lib/screenIndexRun.ts): "" = is the list wanted (this button, or the bank icons' «دفعة زبون»); else the devices. */
    static JSONObject apply(Context context, String arg) {
        if (arg != null && arg.startsWith("{")) return receipts(context, arg);
        boolean on = isWanted(context) || MoneyLineService.isWanted(context);
        boolean list = on && arg != null && !arg.isEmpty();
        boolean saved = list && DeviceIndex.save(context, arg);
        if (!list) refresh(context);
        JSONObject answer = new JSONObject();
        try {
            if (list) answer.put("saved", saved);
            answer.put("on", on);
        } catch (JSONException impossible) {
            // a boolean always goes in
        }
        return answer;
    }

    /** 🧾 The receipts' side (lib/receiptChecksRun.ts): the numbers the team knows come in, what was checked here goes out. */
    private static JSONObject receipts(Context context, String arg) {
        JSONObject answer = new JSONObject();
        try {
            boolean on = isWanted(context);
            JSONObject ask = new JSONObject(arg);
            // 📚 his lessons, whether the button is on or not
            if (ask.has("lessons")) return answer.put("on", on).put("lessons", LessonFiles.apply(context.getFilesDir(), ask.getJSONObject("lessons")));
            if (!on) ask.remove("known");
            ReceiptDesk.apply(context, ask, answer);
            answer.put("on", on);
            if (ask.has("pics")) answer.put("pics", ReceiptShelf.apply(context, ask.getJSONObject("pics")));
            final FloatingAssistantService service = live;
            if (service != null && ask.has("known")) service.main.post(service::receiptNews);
        } catch (JSONException e) {
            // an answer without «on»: the app asks again on its next turn
        }
        return answer;
    }

    /** Is the button showing right now. */
    public static boolean isRunning() {
        return running;
    }

    /** Can the button be shown? (the overlay permission) */
    public static boolean canOverlay(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        CrashNote.install(this);
        // Must call startForeground first, even when we stop right after (Android kills the app otherwise).
        startAsForeground();
        boolean vanished = intent != null && VanishedMoney.ACTION_SHOW.equals(intent.getAction());
        if (!canOverlay(this) || (vanished && !isWanted(this))) {
            if (vanished) openApp("/money");
            stopSelf();
            return START_NOT_STICKY;
        }
        if (button == null) {
            showButton();
            watchCodes();
        }
        if (vanished) showVanished();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopTask();
        if (talk != null) talk.close();
        if (recipeTalk != null) recipeTalk.close();
        closePanel();
        closeMoney();
        closeCode();
        stopCodes();
        main.removeCallbacksAndMessages(null);
        if (button != null && windowManager != null) {
            try {
                windowManager.removeView(button);
            } catch (IllegalArgumentException ignored) {
                // already gone
            }
        }
        button = null;
        running = false;
        live = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void showButton() {
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        button = new TextView(this);
        button.setText("كلاص");
        button.setTextSize(12);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        button.setTextColor(Color.WHITE);
        button.setShadowLayer(4f, 0f, 1f, Color.BLACK);
        button.setGravity(Gravity.CENTER);
        button.setIncludeFontPadding(false);
        button.setContentDescription("كلاص: اضغط ليقرأ الشاشة، واضغط مطولًا ليفحص الإيصال");
        GradientDrawable circle = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] { Color.parseColor("#B32F7BF5"), Color.parseColor("#B37C3AED") });
        circle.setShape(GradientDrawable.OVAL);
        circle.setStroke(dp(1), Color.parseColor("#CCFFFFFF"));
        button.setBackground(circle);
        WindowManager.LayoutParams params = window(dp(SIZE_DP), dp(SIZE_DP), 0);
        params.x = prefs(this).getInt("x", dp(8));
        params.y = prefs(this).getInt("y", dp(220));
        inside(params);
        button.setOnTouchListener(new DragOrTap(params));
        windowManager.addView(button, params);
        running = true;
        live = this;
    }

    private static WindowManager.LayoutParams window(int width, int height, int more) {
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                width,
                height,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | more,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.LEFT;
        return params;
    }

    /** Never outside the screen (a rotation, a smaller screen). */
    private void inside(WindowManager.LayoutParams params) {
        android.util.DisplayMetrics m = getResources().getDisplayMetrics();
        params.x = Math.max(0, Math.min(params.x, m.widthPixels - dp(SIZE_DP)));
        params.y = Math.max(0, Math.min(params.y, m.heightPixels - dp(SIZE_DP)));
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        closePanel();
        // the job goes on: its line is drawn again in the new width
        if (talk != null && talk.isOpen() && working() && question == null) {
            talk.close();
            talk.work("⏳ يعمل…");
        }
        if (button == null) return;
        WindowManager.LayoutParams params = (WindowManager.LayoutParams) button.getLayoutParams();
        inside(params);
        windowManager.updateViewLayout(button, params);
    }

    private void tapped() {
        if (StatementEyes.isRunning()) {
            StatementEyes.stop();
            return;
        }
        if (working()) {
            stopTask();
            return;
        }
        if (talk != null && talk.isOpen()) {
            closeTalk();
            return;
        }
        // While a recipe runs, the button stops it (no app switch).
        if (AssistantAccessibilityService.isRunning()) {
            AssistantAccessibilityService.stopRun();
            return;
        }
        // While he teaches a recipe, the button ends the teaching and opens the recipe review.
        if (AssistantAccessibilityService.isRecording()) {
            // 🔑 a code came for the page he is teaching: it is shown first, and the teaching goes on (his Dec 31 2026 report «عندما أضغط تتوقف الوصفة»)
            List<CardCode.Found> came = codeCard != null ? new java.util.ArrayList<>() : CardCodeWatch.recent(System.currentTimeMillis());
            if (!came.isEmpty()) {
                showCode(came.get(0), true);
                Toast.makeText(this, "📋 نُسخ الرمز، والتعليم مستمر. اضغط مرة ثانية لتنهيه", Toast.LENGTH_LONG).show();
                return;
            }
            AssistantAccessibilityService.stopRecording();
            openApp("/?action=recipes");
            return;
        }
        // 🎓 teaching in a device's browser: the button ends it, as over the other apps
        if (AccountBrowserActivity.isTeaching()) {
            AccountBrowserActivity.endTeaching();
            return;
        }
        if (panel != null || SystemClock.uptimeMillis() - closedByTouch < 600) {
            closePanel();
            return;
        }
        if (!AssistantAccessibilityService.isConnected()) {
            open(withCode(new KlasPanel(this, answers).off()));
            return;
        }
        final int mine = ++look;
        button.setText("…");
        AssistantAccessibilityService.readScreen(lines -> {
            // here, not on the drawing thread: it reads the conversation once more
            person(lines);
            main.post(() -> {
                if (button == null || mine != look) return;
                button.setText("كلاص");
                List<ScreenRead.Item> items = ScreenRead.pick(lines == null ? new java.util.ArrayList<>() : lines);
                // nothing written as text (a picture, a game-like app): it looks at the picture by itself
                if (items.isEmpty() && ScreenPhoto.can()) photo();
                else show(items, false, new java.util.ArrayList<>());
            });
        });
    }

    /** The customer whose conversation is on the screen: only where money is recorded from (his own phone). */
    private List<WhoIsIt.Guess> chatWho = new java.util.ArrayList<>();
    private String talkingIn = "";
    /** ➕ {name, phone} of the one he talks with when they are no customer for sure; null = nobody to add. */
    private String[] newcomer;

    private void person(List<String> lines) {
        chatWho = new java.util.ArrayList<>();
        talkingIn = "";
        newcomer = null;
        AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
        if (eyes == null || lines == null || !MoneyLineService.isWanted(this) || !ChatEyes.isChat(eyes.appOnScreen())) return;
        try {
            WhoIsIt.Clues c = clues(eyes, lines);
            // the list of conversations names many: only inside one of them
            if (c == null || c.title.isEmpty()) return;
            c.mine = ReceiptDesk.mine(this);
            JSONArray index = DeviceIndex.load(this);
            if (index == null) return;
            chatWho = WhoIsIt.guess(index, c);
            talkingIn = c.title;
            if (chatWho.isEmpty() || !chatWho.get(0).sure) newcomer = newcomer(c);
        } catch (RuntimeException | LinkageError | StackOverflowError changed) {
            // the page moved: the texts are shown without it
        }
    }

    private static String[] newcomer(WhoIsIt.Clues c) {
        String title = ScreenRead.latin(c.title).trim();
        // not in the contacts: WhatsApp writes the number itself
        boolean number = title.matches("[\\d\\s+()-]{8,}");
        String phone = number ? title.replaceAll("\\D", "") : c.phones.isEmpty() ? "" : c.phones.get(0);
        return new String[] {number ? "" : WhoIsIt.bare(title), phone};
    }

    private void show(List<ScreenRead.Item> items, boolean fromPhoto, List<String> codes) {
        JSONArray index = DeviceIndex.load(this);
        open(withCode(new KlasPanel(this, answers).show(items, index == null ? null : DeviceIndex.find(index, items).asOf(DeviceIndex.savedAt(this)), fromPhoto).printed(codes).who(chatWho).newcomer(newcomer, false).replies(overConversation())));
    }

    // ---- 🔑 the codes of his cards (CardCodeWatch) ----

    private View codeCard;
    /** It came while the phone was locked: shown when he opens it. */
    private CardCode.Found codeWaits;
    private boolean codeWaitsCopy;
    /** 📋 The code that is his last copied text now. */
    private String codeCopied = "";
    /** On the screen now: KAST's code and the shop's may come together. */
    private final java.util.List<CardCode.Found> codesShown = new java.util.ArrayList<>();
    private final Runnable codeOver = this::closeCode;
    private BroadcastReceiver lit;

    private void watchCodes() {
        CardCodeWatch.start(this, new CardCodeWatch.Screen() {
            @Override
            public void code(CardCode.Found found, boolean copy) {
                main.post(() -> showCode(found, copy));
            }

            @Override
            public void written(CardCode.Found found) {
                main.post(() -> {
                    if (button == null) return;
                    closeCode();
                    Toast.makeText(FloatingAssistantService.this, "✍️ كتب كلاص الرمز", Toast.LENGTH_SHORT).show();
                });
            }
        });
        lit = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                CardCodeWatch.wake();
                CardCode.Found waited = codeWaits;
                if (waited == null || locked()) return;
                codeWaits = null;
                if (System.currentTimeMillis() - waited.at < CardCode.KEEP_MS) showCode(waited, codeWaitsCopy);
            }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        ContextCompat.registerReceiver(this, lit, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    private void stopCodes() {
        CardCodeWatch.stop();
        CardCodeWatch.clear();
        codeWaits = null;
        if (lit == null) return;
        try {
            unregisterReceiver(lit);
        } catch (IllegalArgumentException ignored) {
            // already gone
        }
        lit = null;
    }

    private KlasPanel withCode(KlasPanel next) {
        // he looks for a code: the mails are asked now
        CardCodeWatch.asked();
        return next.codes(CardCodeWatch.recent(System.currentTimeMillis()), !CardCodeWatch.lost(this).isEmpty());
    }

    private boolean locked() {
        android.app.KeyguardManager guard = (android.app.KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        android.os.PowerManager power = (android.os.PowerManager) getSystemService(Context.POWER_SERVICE);
        return (guard != null && guard.isKeyguardLocked()) || (power != null && !power.isInteractive());
    }

    /** Settings → «جرّب الإشعار»: a made-up code, kept nowhere. */
    static boolean tryCode() {
        final FloatingAssistantService service = live;
        if (service == null) return false;
        service.main.post(() -> service.showCode(new CardCode.Found("123456", "KAST", "تجربة فقط", System.currentTimeMillis()), true));
        return true;
    }

    /** One small see-through line over every app (his Dec 31 2026 «خط صغير وشفاف جدا جدا»); after that it is found in «كلاص» for 5 minutes. And it is
     * copied by itself («كأنه آخر شيء نسخته»): where «كلاص» could not write it, he only pastes. */
    private void showCode(CardCode.Found found, boolean copy) {
        if (button == null) return;
        if (locked()) {
            codeWaits = found;
            codeWaitsCopy = copy;
            return;
        }
        java.util.List<CardCode.Found> lines = new java.util.ArrayList<>(codesShown);
        closeCode();
        for (CardCode.Found f : lines) if (!f.kind().equals(found.kind())) codesShown.add(f);
        codesShown.add(found);
        if (copy) copyCode(found);
        android.util.DisplayMetrics m = getResources().getDisplayMetrics();
        WindowManager.LayoutParams params = window(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL);
        codeCard = new KlasPanel(this, answers).banner(codesShown, codeCopied);
        codeCard.measure(View.MeasureSpec.makeMeasureSpec(m.widthPixels - dp(16), View.MeasureSpec.AT_MOST), View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
        params.x = Math.max(0, (m.widthPixels - codeCard.getMeasuredWidth()) / 2);
        params.y = dp(30);
        // while the button is away for a picture of the screen, so is the code
        codeCard.setVisibility(button.getVisibility());
        try {
            windowManager.addView(codeCard, params);
        } catch (RuntimeException refused) {
            // the permission was taken away a moment ago: it is still found in «كلاص»
            codeCard = null;
            codesShown.clear();
            return;
        }
        main.postDelayed(codeOver, CardCode.SHOW_MS);
    }

    private void copyCode(CardCode.Found code) {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard == null) return;
        try {
            clipboard.setPrimaryClip(CodePaste.secret(code.code));
            codeCopied = code.code;
        } catch (RuntimeException refused) {
            // a tap on the line copies it
        }
    }

    private void closeCode() {
        main.removeCallbacks(codeOver);
        codesShown.clear();
        if (codeCard == null) return;
        try {
            windowManager.removeView(codeCard);
        } catch (IllegalArgumentException ignored) {
            // already gone
        }
        codeCard = null;
    }

    /** The button steps aside while the screen's picture is taken, and a code with it: it must never be in a picture that Claude sees. */
    private void aside(boolean away) {
        if (button != null) button.setVisibility(away ? View.INVISIBLE : View.VISIBLE);
        if (codeCard != null) codeCard.setVisibility(away ? View.INVISIBLE : View.VISIBLE);
    }

    /** 📷 Without the panel and the button over the screen, or it would read them. */
    private void photo() {
        closePanel();
        final int mine = ++look;
        aside(true);
        main.postDelayed(() -> AssistantAccessibilityService.readPhoto((lines, codes) -> main.post(() -> {
            if (button == null || mine != look) return;
            aside(false);
            // inside a conversation it knows who it is (or can add them) without the picture
            if (lines == null && talkingIn.isEmpty()) Toast.makeText(this, "هذه الشاشة محمية أو لا يسمح الهاتف بقراءة صورتها", Toast.LENGTH_LONG).show();
            // the window opens all the same: teaching and his recipes start from it
            show(ScreenRead.pick(lines == null ? new java.util.ArrayList<>() : lines), lines != null, codes == null ? new java.util.ArrayList<>() : codes);
        })), 350);
        // whatever happens, the button comes back
        main.postDelayed(() -> {
            aside(false);
        }, 6000);
    }

    // ---- ➕ «إنشاء حساب»: the name, the phone, the email and the KIT of this conversation, in STAR NET's form ----

    private static final long SEEN_MS = 10 * 60_000;
    /** What the form is opened with: kept in memory only, taken once. */
    private static JSONObject seen;
    private static long seenAt;

    static synchronized JSONObject takeSeen() {
        JSONObject was = System.currentTimeMillis() - seenAt < SEEN_MS ? seen : null;
        seen = null;
        return was;
    }

    private static synchronized void keepSeen(JSONObject next) {
        seen = next;
        seenAt = System.currentTimeMillis();
    }

    /** `how`: do | guide | teach | form; null = by itself once he taught it, else teaching. */
    private void account(String how) {
        final String then = how != null ? how : LessonFiles.newAccount(getFilesDir()) != null ? "do" : "teach";
        final int mine = ++look;
        keepSeen(null);
        AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
        final String app = eyes == null ? "" : eyes.appOnScreen();
        // STAR NET's own pages and the banks are full of other people's numbers
        if (app.isEmpty() || app.equals(getPackageName()) || BankNotice.bankInFront(app, PhoneHands.label(this, app)) != null) {
            form(new NewAccountRead.Found(), "", then);
            return;
        }
        button.setText("…");
        AssistantAccessibilityService.readScreen(lines -> {
            NewAccountRead.Found read;
            try {
                List<String> all = new java.util.ArrayList<>();
                ChatEyes.Chat chat = ChatEyes.read(eyes);
                // a picture of the box opened from the conversation: what was written there counts too
                if (chat == null) {
                    chat = ChatEyes.behind(app);
                    if (chat != null) all.addAll(chat.lines);
                }
                if (lines != null) all.addAll(lines);
                read = NewAccountRead.read(all, chat == null ? "" : chat.title, ReceiptDesk.mine(this));
            } catch (RuntimeException | LinkageError | StackOverflowError changed) {
                read = new NewAccountRead.Found();
            }
            final NewAccountRead.Found found = read;
            main.post(() -> {
                if (button == null || mine != look) return;
                button.setText("كلاص");
                if (found.kit != null || !ScreenPhoto.can()) form(found, app, then);
                else kitPhoto(found, app, then, mine);
            });
        });
    }

    /** The KIT is often sent as a picture of its box. */
    private void kitPhoto(NewAccountRead.Found found, String app, String how, int mine) {
        aside(true);
        final boolean[] over = { false };
        final Runnable go = () -> {
            if (over[0]) return;
            over[0] = true;
            aside(false);
            if (button != null && mine == look) form(found, app, how);
        };
        main.postDelayed(() -> AssistantAccessibilityService.readPhoto((lines, codes) -> main.post(() -> {
            if (!over[0]) NewAccountRead.photo(found, lines);
            go.run();
        })), 350);
        // whatever happens, the form opens
        main.postDelayed(go, 6000);
    }

    private void form(NewAccountRead.Found found, String app, String how) {
        if (!found.isEmpty()) {
            try {
                keepSeen(new JSONObject().putOpt("name", found.name).putOpt("phone", found.phone).putOpt("mail", found.mail).putOpt("kit", found.kit)
                        .put("fromPhoto", found.fromPhoto).put("many", found.many).put("ownPhone", found.ownPhone).put("app", PhoneHands.label(this, app)));
            } catch (JSONException impossible) {
                // plain words
            }
        }
        openApp(how.equals("form") ? "/?action=new-account" : "/?action=new-account-" + how);
    }

    // ---- 🧾 a long press: the bank receipt on the screen ----

    /** What the open panel is about, to answer again when the team's news come. */
    private ReceiptRead.Receipt receipt;
    private String receiptId = "";
    private String receiptSaid = "";
    /** The list page an operation was tapped on: he goes back to it. */
    private ReceiptRead.Receipt list;
    private View money;

    private void checkReceipt() {
        if (working()) return;
        closeTalk();
        if (AssistantAccessibilityService.isRunning() || AssistantAccessibilityService.isRecording()) return;
        closePanel();
        if (!AssistantAccessibilityService.isConnected()) {
            open(new KlasPanel(this, answers).off());
            return;
        }
        // 🏦 his own account's page in the bank: checked against «حسابي»; anything else is a receipt
        AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
        if (eyes != null && MoneyLineService.isWanted(this)) readStatement(eyes, false);
        else readReceipt();
    }

    // ---- 🏦 the bank's statement ----

    /** The statement read last, while its window or the money window over it is open. */
    private StatementRead.Page statement;
    /** ⛔ What only he can say of it: a filter on the page, or gone. */
    private List<JSONObject> unsure = new java.util.ArrayList<>();

    /** When it was read: «اجعله مثل البنك» is written from a page just read. */
    private long statementAt;
    private boolean statementDeep;
    private KlasPanel statementPanel;
    private static final long FRESH_MS = 10 * 60_000;

    private void readStatement(AssistantAccessibilityService eyes, boolean deep) {
        if (StatementEyes.isRunning()) return;
        final int mine = ++look;
        button.setText("…");
        final long started = System.currentTimeMillis();
        StatementEyes.read(eyes, deep, new StatementEyes.Host() {
            @Override
            public void step(int read) {
                main.post(() -> {
                    if (button != null && mine == look) button.setText("⏳ " + read);
                });
            }

            @Override
            public void hide(boolean on) {
                main.post(() -> {
                    FloatingAssistantService.this.aside(on);
                });
            }

            @Override
            public void tell(StatementRead.Page page) {
                main.post(() -> {
                    if (button == null || mine != look) return;
                    button.setText("كلاص");
                    if (page == null) {
                        readReceipt();
                        return;
                    }
                    statementAt = started;
                    statementDeep = deep;
                    // what is on the page itself is in the balance above it
                    for (StatementRead.Op op : page.ops) if (op.at < System.currentTimeMillis()) statementAt = Math.max(statementAt, op.at);
                    try {
                        unsure = VanishedMoney.read(FloatingAssistantService.this, page, MoneyLineService.bankRow(FloatingAssistantService.this, page.bank), System.currentTimeMillis());
                        showStatement(page);
                    } catch (RuntimeException | LinkageError | StackOverflowError e) {
                        android.util.Log.e("StarNet", "statement check failed", e);
                        closePanel();
                        Toast.makeText(FloatingAssistantService.this, "تعذّر فحص هذا الكشف. أعد الضغط", Toast.LENGTH_LONG).show();
                    }
                });
            }
        });
    }

    private void showStatement(StatementRead.Page page) {
        showStatement(page, false);
    }

    private void showStatement(StatementRead.Page page, boolean typing) {
        JSONObject row = MoneyLineService.bankRow(this, page.bank);
        boolean waits = MoneyLineService.waits(this);
        JSONArray past = VanishedMoney.past(this, page.bank);
        StatementCheck.Result r = row == null || !row.has("books") ? null : StatementCheck.compare(page, row, ReceiptDesk.recorded(this), MoneyLineService.skipped(this), waits, System.currentTimeMillis(), past);
        // what he wrote a moment ago is not among the records yet: another of the same amount would be taken for it
        if (r != null && !waits) VanishedMoney.settled(this, r);
        List<JSONObject> gone = VanishedMoney.open(this, page.bank);
        // what is told in red above is not told again as «in STAR NET and not in the bank»
        if (r != null && !r.extra.isEmpty() && !gone.isEmpty()) StatementCheck.vanished(r, StatementPast.records(gone, page, row, ReceiptDesk.recorded(this), System.currentTimeMillis(), past).values());
        if (r != null && !r.extra.isEmpty()) for (String bank : new String[] {page.bank, "bankily", "sedad", "orange"}) StatementCheck.elsewhere(r, bank, VanishedMoney.past(this, bank), MoneyLineService.bankRow(this, bank));
        KlasPanel next = new KlasPanel(this, answers).statement(page, r, row, waits).typing(typing).deep(statementDeep).vanished(gone, unsure, StatementPast.unseen(page, ReceiptDesk.sent(this), ReceiptDesk.mine(this), MoneyLineService.skipped(this), System.currentTimeMillis()));
        open(next, typing);
        statementPanel = next;
        statement = page;
        if (waits) whenKept(panel, 0);
        if (r != null) MoneyLineService.setChecked(this, page.bank, System.currentTimeMillis());
    }

    /** ⏳ What he wrote enters «حسابي» in a moment: the comparison comes by itself, never over something he is doing. */
    private void whenKept(View shown, int times) {
        if (kept != null) main.removeCallbacks(kept);
        kept = null;
        if (times >= 60) return;
        kept = () -> {
            if (shown == null || panel != shown || statement == null) return;
            if (!MoneyLineService.waits(this) && statementPanel.idle()) showStatement(statement);
            else whenKept(shown, times + 1);
        };
        main.postDelayed(kept, 2000);
    }

    private Runnable kept;

    /** ⚖️ One correction on that bank, under its own id. */
    private void saveFix(double bank) {
        if (statement == null) return;
        JSONObject row = MoneyLineService.bankRow(this, statement.bank);
        if (row == null) return;
        if (System.currentTimeMillis() - statementAt > FRESH_MS) {
            Toast.makeText(this, "هذا الكشف قديم. أعد الفحص أولًا", Toast.LENGTH_LONG).show();
            return;
        }
        try {
            JSONObject op = new JSONObject().put("id", "quick-" + java.util.UUID.randomUUID()).put("at", System.currentTimeMillis()).put("act", "fix").put("pick", row.optString("id")).put("amount", bank).put("seen", statementAt);
            MoneyLineService.keep(this, java.util.Collections.singletonList(op), "صار " + ReceiptRead.bankLabel(statement.bank) + " مثل البنك: \u2066" + MoneyLineRules.plain(bank) + "\u2069 " + row.optString("unit"));
        } catch (org.json.JSONException impossible) {
            return;
        }
        showStatement(statement);
    }

    /** ⛔ From the notification. */
    private void showVanished() {
        if (working()) return;
        statement = null;
        unsure = new java.util.ArrayList<>();
        List<JSONObject> gone = VanishedMoney.open(this, null);
        if (gone.isEmpty()) {
            closePanel();
            VanishedMoney.tell(this, false);
            return;
        }
        open(new KlasPanel(this, answers).vanished(gone, unsure, new java.util.ArrayList<>()));
    }

    private void saveFees(double amount, List<String> refs) {
        if (statement == null) return;
        JSONObject row = MoneyLineService.bankRow(this, statement.bank);
        if (row == null) return;
        try {
            JSONObject op = new JSONObject().put("id", "quick-" + java.util.UUID.randomUUID()).put("at", System.currentTimeMillis()).put("act", "out").put("pick", row.optString("id")).put("amount", amount).put("cat", "bank-fees").put("fees", new JSONArray(refs)).put("said", new JSONArray());
            MoneyLineService.keep(this, java.util.Collections.singletonList(op), "رسوم البنك \u2066" + MoneyLineRules.plain(amount) + "\u2069 " + row.optString("unit"));
        } catch (org.json.JSONException impossible) {
            return;
        }
        showStatement(statement);
    }

    /** 👤 What is around the receipt: the conversation it is in or was opened from. Null = the bank's own app, or nothing known. */
    private volatile WhoIsIt.Clues around;

    private void readAround() {
        around = null;
        AssistantAccessibilityService.readScreen(lines -> {
            AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
            if (eyes == null || lines == null) return;
            try {
                around = clues(eyes, lines);
            } catch (RuntimeException | LinkageError changed) {
                // the page moved: the receipt is checked without it
            }
        });
    }

    private WhoIsIt.Clues clues(AssistantAccessibilityService eyes, List<String> lines) {
        String app = eyes.appOnScreen();
        if (BankNotice.bankInFront(app, PhoneHands.label(this, app)) != null || app.equals(getPackageName())) return null;
        WhoIsIt.Clues c = new WhoIsIt.Clues();
        c.lines = new java.util.ArrayList<>(lines);
        ChatEyes.Chat chat = ChatEyes.read(eyes);
        // an opened picture: the line over it says when it was sent
        if (chat == null && ChatEyes.isChat(app)) c.over = new java.util.ArrayList<>(lines);
        if (chat == null) chat = ChatEyes.behind(app);
        if (chat != null) {
            c.title = chat.title;
            c.lines.addAll(chat.lines);
            c.before = ChatEyes.before(this, chat.title);
            c.phones = PhoneContacts.phonesOf(this, chat.title);
        }
        return c;
    }

    /** Who the money is from (or for): only a choice made ready. */
    private List<WhoIsIt.Guess> guesses(List<ReceiptRead.Receipt> receipts) {
        try {
            JSONArray index = DeviceIndex.load(this);
            if (index == null || receipts.isEmpty()) return new java.util.ArrayList<>();
            WhoIsIt.Clues c = new WhoIsIt.Clues();
            WhoIsIt.Clues near = statement == null ? around : null;
            if (near != null) {
                c.title = near.title;
                c.lines = near.lines;
                c.before = near.before;
                c.phones = near.phones;
            }
            c.mine = ReceiptDesk.mine(this);
            for (ReceiptRead.Receipt r : receipts) {
                String other = r.in || (r.to != null && ReceiptDesk.look(this, r, receiptId).mine) ? r.from : r.to;
                // several receipts of different people: no number of one of them speaks for all
                if (other == null || (c.number != null && !c.number.equals(other))) {
                    c.number = null;
                    break;
                }
                c.number = other;
            }
            return WhoIsIt.guess(index, c);
        } catch (RuntimeException | LinkageError | StackOverflowError e) {
            android.util.Log.e("StarNet", "no guess", e);
            return new java.util.ArrayList<>();
        }
    }

    private void readReceipt() {
        final int mine = ++look;
        readAround();
        // without the button over the picture, or it would be read
        aside(true);
        main.postDelayed(() -> AssistantAccessibilityService.readReceipt((rows, small) -> main.post(() -> {
            if (button == null || mine != look) return;
            aside(false);
            // a fault in reading one receipt never closes the app and the buttons with it (his Dec 31 2026 report)
            try {
                picture = small;
                judge(rows == null ? new java.util.ArrayList<>() : rows);
                picture = null;
            } catch (RuntimeException | LinkageError | StackOverflowError e) {
                android.util.Log.e("StarNet", "receipt check failed", e);
                closePanel();
                Toast.makeText(this, "تعذّر فحص هذه الشاشة. افتح الإيصال كبيرًا وأعد الضغط", Toast.LENGTH_LONG).show();
            }
        })), 350);
        main.postDelayed(() -> {
            aside(false);
        }, 6000);
    }

    /** 🗂️ The receipt's small picture, while it is judged. */
    private byte[] picture;

    /** Into the archive: a receipt he was sent - not a page of his own bank, whose balance the other managers would see. */
    private void shelve(ReceiptRead.Receipt r, long now) {
        if (picture == null) return;
        String app = AssistantAccessibilityService.live() == null ? "" : AssistantAccessibilityService.live().appOnScreen();
        if (BankNotice.bankInFront(app, PhoneHands.label(this, app)) == null) ReceiptShelf.put(this, r, picture, now);
    }

    private void judge(List<String> rows) {
        list = null;
        statement = null;
        // 🔶 Binance's «جاري معالجة السحب»: the same question as when it is seen by itself, also after he said no
        BinanceWatch.Withdrawal out = !AssistantAccessibilityService.binanceInFront() ? null : BinanceWatch.screen(rows, System.currentTimeMillis());
        if (out != null && MoneyLineService.offer(this, out, true)) return;
        ReceiptRead.Receipt read = ReceiptRead.parse(rows, System.currentTimeMillis());
        if (MasrviRead.marked(read.ref)) read.ref = MasrviRead.dated(read.ref, around == null ? null : around.over, System.currentTimeMillis());
        check(read);
        if (!read.ops.isEmpty()) list = read;
    }

    private void check(ReceiptRead.Receipt r) {
        long now = System.currentTimeMillis();
        receiptId = "";
        if (!r.many && r.ref != null) {
            receiptId = keepNow(r, ReceiptDesk.look(this, r, ""), now);
            shelve(r, now);
            if (!receiptId.isEmpty()) LinkBackgroundService.receiptChecked();
        }
        showReceipt(r, ReceiptDesk.look(this, r, receiptId), now);
    }

    private String keepNow(ReceiptRead.Receipt r, ReceiptDesk.Known known, long now) {
        return ReceiptDesk.keep(this, r, verdict(r, known, now), known, now);
    }

    private ReceiptRead.Verdict verdict(ReceiptRead.Receipt r, ReceiptDesk.Known known, long now) {
        ReceiptRead.Verdict v = ReceiptRead.judge(r, ReceiptDesk.mine(this), now);
        if (known.order != null) ReceiptRead.worse(v, ReceiptRead.WARN, known.order);
        if (known.alike != null) ReceiptRead.worse(v, ReceiptRead.WARN, "إيصال مصرفي بنفس المبلغ: " + known.alike + ". قارن التاريخ والساعة في الصورتين (الأرشيف)");
        if (r.name != null && !known.mine) {
            if (known.named) ReceiptRead.worse(v, ReceiptRead.WARN, "المستلم «\u2068" + r.name + "\u2069» ليس اسمك");
            else v.why.add("المستلم مكتوب بالاسم فقط. إن كان اسمك فاضغط «هذا اسمي» مرة واحدة");
        }
        return v;
    }

    private void showReceipt(ReceiptRead.Receipt r, ReceiptDesk.Known known, long now) {
        List<ReceiptDesk.Known> ops = new java.util.ArrayList<>();
        for (ReceiptRead.Receipt op : r.ops) {
            ReceiptDesk.Known k = ReceiptDesk.look(this, op, "");
            k.fake = ReceiptRead.FAKE.equals(verdict(op, k, now).level);
            ops.add(k);
        }
        JSONObject place = MoneyLineService.bankRow(this, r.ops.isEmpty() ? r.bank : r.ops.get(0).bank);
        open(new KlasPanel(this, answers).receipt(r, verdict(r, known, now), known, LinkBackgroundService.isRunning()).operationsKnown(ops).who(r.ops.isEmpty() && place != null ? guesses(java.util.Collections.singletonList(r)) : new java.util.ArrayList<>()).records(place, list != null && r != list && r.ops.isEmpty()));
        receipt = r;
        receiptSaid = said(known);
    }

    /** 💸 The amount is written in the icons' own small window, on the receipt's bank. */
    private void openMoney(String act, List<ReceiptRead.Receipt> receipts) {
        JSONObject row = MoneyLineService.bankRow(this, receipts.get(0).bank);
        if (row == null) return;
        List<WhoIsIt.Guess> who = guesses(receipts);
        final String chat = statement == null && around != null ? around.title : "";
        closePanel();
        closeMoney();
        money = MoneyLineService.window(this, windowManager, MoneyLineService.state(this), row, new MoneyPanel.Receipts(act, receipts), who, new MoneyPanel.Listener() {
            @Override
            public void onSave(List<JSONObject> ops, String said) {
                closeMoney();
                learn(chat, ops);
                MoneyLineService.keep(FloatingAssistantService.this, ops, said);
                // the others on that page are still to be recorded
                back();
            }

            @Override
            public void onHideAll() {
                closeMoney();
            }

            @Override
            public void onOpenApp() {
                closeMoney();
                openApp("/money");
            }

            @Override
            public void onClose() {
                closeMoney();
                back();
            }

            private void back() {
                if (statement != null) showStatement(statement);
                else if (list != null) backToList();
            }
        });
    }

    /** The next receipt of this conversation finds its customer by itself. */
    private void learn(String chat, List<JSONObject> ops) {
        if (chat.isEmpty() || ops.isEmpty()) return;
        String act = ops.get(0).optString("act");
        if (!"client".equals(act) && !"debt".equals(act)) return;
        String to = ops.get(0).optString("to");
        JSONArray index = DeviceIndex.load(this);
        for (int i = 0; index != null && i < index.length(); i++) {
            JSONObject d = index.optJSONObject(i);
            if (d != null && to.equals(d.optString("id"))) {
                ChatEyes.learned(this, chat, WhoIsIt.owner(d));
                return;
            }
        }
    }

    private void closeMoney() {
        if (money == null) return;
        try {
            windowManager.removeView(money);
        } catch (IllegalArgumentException ignored) {
            // already gone
        }
        money = null;
    }

    private void backToList() {
        receiptId = "";
        showReceipt(list, ReceiptDesk.look(this, list, ""), System.currentTimeMillis());
    }

    private static String said(ReceiptDesk.Known k) {
        return k.used + "|" + k.asked + "|" + k.checked + "|" + k.twin + "|" + k.bank + "|" + k.bankAmount;
    }

    /** The team's news came while the answer is on the screen: another phone may have checked it a moment ago. */
    private void receiptNews() {
        if (panel == null || receipt == null) return;
        ReceiptDesk.Known known = ReceiptDesk.look(this, receipt, receiptId);
        if (!said(known).equals(receiptSaid)) showReceipt(receipt, known, System.currentTimeMillis());
    }

    private void open(KlasPanel next) {
        open(next, false);
    }

    /** `keys`: he writes in it, so the keyboard comes to it. */
    private void open(KlasPanel next, boolean keys) {
        closePanel();
        android.util.DisplayMetrics m = getResources().getDisplayMetrics();
        int width = Math.min(Math.round(m.widthPixels * 0.88f), dp(360));
        // not focusable: the keyboard and what he was typing under it stay as they are
        WindowManager.LayoutParams params = window(width, WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH);
        if (keys) {
            // the keyboard is another window: a touch on it must not close this one
            params.flags = 0;
            params.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE;
        }
        params.x = (m.widthPixels - width) / 2;
        params.y = dp(36);
        panel = next.content();
        windowManager.addView(panel, params);
    }

    private void closePanel() {
        if (panel == null) return;
        try {
            windowManager.removeView(panel);
        } catch (IllegalArgumentException ignored) {
            // already gone
        }
        panel = null;
        receipt = null;
    }

    private final KlasPanel.Listener answers = new KlasPanel.Listener() {
        @Override
        public void onCopy(String text) {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard != null) clipboard.setPrimaryClip(ClipData.newPlainText("كلاص", text));
            codeCopied = "";
        }

        @Override
        public void onRoute(String route) {
            closePanel();
            openApp(route);
        }

        @Override
        public void onTalk() {
            closePanel();
            AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
            String[] device = AccountBrowserActivity.front();
            // over STAR NET's own pages too: he is only here now (his Jan 1 2027 choice), and reads its records without the page
            talk().write(device != null ? device[1] : eyes == null ? "" : PhoneHands.label(FloatingAssistantService.this, eyes.currentPackage()));
        }

        @Override
        public void onTeach(boolean fresh) {
            closePanel();
            if (fresh) {
                account("teach");
                return;
            }
            if (AccountBrowserActivity.teachHere()) return;
            AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
            String front = eyes == null ? "" : eyes.currentPackage();
            // over STAR NET or the phone's home page: which app is asked there
            if (front.isEmpty() || front.equals(getPackageName()) || !AssistantAccessibilityService.teach(FloatingAssistantService.this, front)) openApp("/?action=recipes");
            else Toast.makeText(FloatingAssistantService.this, "🎓 افعل الخطوات ببطء. أعدّ ضغطاتك هنا، واضغطني عندما تنتهي", Toast.LENGTH_LONG).show();
        }

        @Override
        public void onRecipes(boolean show) {
            closePanel();
            if (!show) {
                tapped();
                return;
            }
            JSONArray lessons = new JSONArray();
            JSONArray all = LessonFiles.list(getFilesDir());
            boolean taught = false;
            try {
                for (int i = 0; i < all.length(); i++) {
                    JSONObject l = all.optJSONObject(i);
                    // the new-account one is the first card
                    if (l.optBoolean("newAccount")) {
                        taught = true;
                        continue;
                    }
                    JSONArray steps = l.optJSONArray("steps");
                    lessons.put(new JSONObject().put("id", l.optString("id")).put("name", l.optString("name")).put("steps", steps == null ? 0 : steps.length()));
                }
            } catch (JSONException impossible) {
                // plain words
            }
            JSONArray names;
            try {
                names = new JSONArray(prefs(FloatingAssistantService.this).getString("recipeNames", "[]"));
            } catch (JSONException broken) {
                names = new JSONArray();
            }
            open(new KlasPanel(FloatingAssistantService.this, answers).recipes(taught, lessons, names, AccountBrowserActivity.front() != null));
        }

        @Override
        public void onRun(String kind, String id, String how) {
            closePanel();
            if (kind.equals("new")) account(how);
            else if (kind.equals("recipe")) openApp("/?action=recipes&recipe=" + android.net.Uri.encode(id));
            else if (!AccountBrowserActivity.runHere(id, how.equals("guide"))) Toast.makeText(FloatingAssistantService.this, "افتح متصفح الجهاز، ثم اضغط «كلاص» من هناك", Toast.LENGTH_LONG).show();
        }

        @Override
        public void onAccount() {
            closePanel();
            account(null);
        }

        @Override
        public void onReply() {
            closePanel();
            reply();
        }

        @Override
        public void onPhoto() {
            photo();
        }

        @Override
        public void onOperation(ReceiptRead.Receipt operation) {
            check(operation);
        }

        @Override
        public void onMoney(String act, List<ReceiptRead.Receipt> receipts) {
            openMoney(act, receipts);
        }

        @Override
        public void onPerson(String act, List<WhoIsIt.Guess> who) {
            final String chat = talkingIn;
            closePanel();
            closeMoney();
            money = MoneyLineService.person(FloatingAssistantService.this, windowManager, act, who, new MoneyPanel.Listener() {
                @Override
                public void onSave(List<JSONObject> ops, String said) {
                    closeMoney();
                    learn(chat, ops);
                    MoneyLineService.keep(FloatingAssistantService.this, ops, said);
                }

                @Override
                public void onHideAll() {
                    closeMoney();
                }

                @Override
                public void onOpenApp() {
                    closeMoney();
                    openApp("/money");
                }

                @Override
                public void onClose() {
                    closeMoney();
                }
            });
        }

        @Override
        public void onNewPerson(boolean write) {
            String[] them = newcomer;
            closePanel();
            if (write && them != null) open(new KlasPanel(FloatingAssistantService.this, answers).newcomer(them, true), true);
        }

        @Override
        public void onAddPerson(String name, String phone) {
            final String chat = talkingIn;
            closePanel();
            try {
                JSONObject op = new JSONObject().put("id", "person-" + java.util.UUID.randomUUID()).put("at", System.currentTimeMillis()).put("act", "person").put("pick", "|")
                    .put("name", name).put("phone", phone).put("chat", chat);
                MoneyLineService.keep(FloatingAssistantService.this, java.util.Collections.singletonList(op), "زبون جديد" + (name.isEmpty() ? "" : ": " + name));
            } catch (JSONException impossible) {
                // plain words
            }
            newcomer = null;
        }

        @Override
        public void onFees(double amount, List<String> refs) {
            saveFees(amount, refs);
        }

        @Override
        public void onFix(double bank) {
            saveFix(bank);
        }

        @Override
        public void onType(boolean on) {
            if (statement != null) showStatement(statement, on);
        }

        @Override
        public void onBalance(double printed) {
            if (statement == null) return;
            statement.balance = printed;
            showStatement(statement);
        }

        @Override
        public void onDeeper() {
            AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
            closePanel();
            if (eyes != null) readStatement(eyes, true);
        }

        @Override
        public void onSkip(List<String> refs, boolean on) {
            MoneyLineService.skip(FloatingAssistantService.this, refs, on);
            if (statement != null) showStatement(statement);
        }

        @Override
        public void onVanished(JSONObject one) {
            VanishedMoney.answered(FloatingAssistantService.this, one.optString("bank"), one);
            if (statement != null) showStatement(statement);
            else showVanished();
        }

        @Override
        public void onVanishedSure(List<JSONObject> which) {
            if (statement == null) return;
            VanishedMoney.sure(FloatingAssistantService.this, statement.bank, which, System.currentTimeMillis());
            unsure = new java.util.ArrayList<>();
            showStatement(statement);
        }

        @Override
        public void onList() {
            if (list != null) backToList();
        }

        @Override
        public void onReceipt() {
            checkReceipt();
        }

        @Override
        public void onCode(CardCode.Found code) {
            copyCode(code);
            if (codeCard == null) return;
            main.removeCallbacks(codeOver);
            main.postDelayed(codeOver, 1200);
        }

        @Override
        public void onTurnOn() {
            closePanel();
            go(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        }

        @Override
        public void onAppInfo() {
            closePanel();
            go(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        }

        @Override
        public void onClose() {
            closedByTouch = SystemClock.uptimeMillis();
            main.post(FloatingAssistantService.this::closePanel);
        }
    };

    // ---- 📱 a job in any app (his Dec 30 2026 «الهاتف كله أولًا») ----

    /** One thing he asked for. The page takes it once: a page that started again never does a half-done job twice. */
    private static final class Task {
        final String id = Long.toString(System.currentTimeMillis(), 36);
        final String text;
        /** ↩️ Not a job: take back this record. */
        final String undo;
        /** 💬 «رد عليه», and the device whose Starlink browser was in front. */
        boolean reply;
        String device = "";
        volatile boolean taken;
        volatile boolean stopped;
        volatile boolean over;
        /** The page's last sign of life. */
        volatile long alive = SystemClock.uptimeMillis();

        Task(String text, String undo) {
            this.text = text;
            this.undo = undo;
        }
    }

    interface Answer {
        void tell(JSONObject answer);
    }

    private static final java.util.concurrent.ExecutorService WORK = java.util.concurrent.Executors.newSingleThreadExecutor();
    private static final long START_MS = 40_000;
    /** A hidden page's clock may tick once a minute only. */
    private static final long SILENT_MS = 200_000;
    private static final long QUESTION_MINUTES = 5;
    private volatile Task task;
    private volatile Question question;
    private KlasTalk talk;
    private PhoneHands hands;

    private static final class Question {
        final java.util.concurrent.CountDownLatch wait = new java.util.concurrent.CountDownLatch(1);
        volatile boolean yes;
        /** 💬 What he chose or wrote. */
        volatile String said;
    }

    /** 💬 Something other than STAR NET's own pages is on the screen (a device's browser counts). */
    private boolean overConversation() {
        AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
        return eyes != null && (AccountBrowserActivity.front() != null || !getPackageName().equals(eyes.currentPackage()));
    }

    private void reply() {
        hands = null;
        talk().close();
        talk().work("💬 يقرأ المحادثة…");
        Task t = new Task("رد على هذه المحادثة.", null);
        t.reply = true;
        String[] device = AccountBrowserActivity.front();
        if (device != null) t.device = device[0];
        begin(t);
    }

    // ---- 📝 a recipe (AssistantAccessibilityService): what it says over the app it works in ----

    private KlasTalk recipeTalk;
    private final Runnable recipeOver = () -> {
        if (recipeTalk != null) recipeTalk.close();
    };
    private final KlasTalk.Listener ofRecipe = new KlasTalk.Listener() {
        @Override
        public void onSay(String words) {}

        @Override
        public void onAccount() {}

        @Override
        public void onStop() {
            AssistantAccessibilityService.stopRun();
        }

        @Override
        public void onAnswer(boolean yes) {
            if (yes) AssistantAccessibilityService.approveRun();
            else AssistantAccessibilityService.stopRun();
        }

        @Override
        public void onReply() {}

        @Override
        public void onChoose(String said) {}

        @Override
        public void onUndo(String id) {}

        @Override
        public void onClose() {
            recipeOver.run();
        }
    };

    /** `what`: work | ask | done | failed | close | aside | back. False = the button is off, nothing was shown. Main thread. */
    static boolean recipe(String what, String words) {
        final FloatingAssistantService s = live;
        if (s == null || s.button == null) return false;
        if (s.recipeTalk == null) s.recipeTalk = new KlasTalk(s, s.windowManager, s.ofRecipe);
        KlasTalk t = s.recipeTalk;
        if ("aside".equals(what) || "back".equals(what)) {
            t.aside("aside".equals(what));
            s.aside("aside".equals(what));
            return true;
        }
        s.main.removeCallbacks(s.recipeOver);
        if ("work".equals(what)) {
            if (!t.isWorking()) t.close();
            t.work(words);
        } else if ("ask".equals(what)) {
            t.ask(words);
        } else if ("failed".equals(what)) {
            int line = words.indexOf('\n');
            t.note(words.substring(0, line), words.substring(line + 1) + "\n\n📸 صوّر هذه الورقة وأرسلها.");
        } else if ("done".equals(what)) {
            t.note(words, "تمت كل الخطوات.");
            s.main.postDelayed(s.recipeOver, 3000);
        } else {
            t.close();
        }
        return t.isOpen();
    }

    /** While he teaches, the button counts the taps it has taken: one that does not count was not taught. Below 0 = the teaching ended. Any thread. */
    static void teaching(int taps) {
        final FloatingAssistantService s = live;
        if (s != null) s.main.post(() -> {
            if (s.button != null) s.button.setText(taps < 0 ? "كلاص" : "⏹ " + taps);
        });
    }

    private boolean working() {
        Task t = task;
        return t != null && !t.over && t.undo == null;
    }

    private KlasTalk talk() {
        if (talk == null) talk = new KlasTalk(this, windowManager, talking);
        return talk;
    }

    private void closeTalk() {
        if (talk != null) talk.close();
        LinkBackgroundService.restAfterKlas(this);
    }

    private final KlasTalk.Listener talking = new KlasTalk.Listener() {
        @Override
        public void onSay(String words) {
            hands = null;
            talk().close();
            talk().work("⏳ يفكّر…");
            begin(new Task(words, null));
        }

        @Override
        public void onAccount() {
            closeTalk();
            account(null);
        }

        @Override
        public void onStop() {
            stopTask();
        }

        @Override
        public void onAnswer(boolean yes) {
            answerQuestion(yes);
        }

        @Override
        public void onReply() {
            if (overConversation()) reply();
        }

        @Override
        public void onChoose(String said) {
            Question q = question;
            if (q != null) q.said = said;
            answerQuestion(true);
        }

        @Override
        public void onUndo(String id) {
            begin(new Task("", id));
        }

        @Override
        public void onClose() {
            closeTalk();
        }
    };

    private void begin(Task next) {
        task = next;
        if (LinkBackgroundService.isRunning()) LinkBackgroundService.klasTask();
        else LinkBackgroundService.wakeForKlas(this);
        watch(next);
    }

    /** The page that thinks may never start, or be closed by the phone half way: he is told, not left waiting. */
    private void watch(Task t) {
        main.postDelayed(() -> {
            if (task != t || t.over) return;
            long quiet = SystemClock.uptimeMillis() - t.alive;
            if (!t.taken && quiet > START_MS) finish(t, "لم يبدأ. افتح STAR NET مرة واحدة، ثم أعد من هنا.", null);
            else if (t.taken && question == null && quiet > SILENT_MS) finish(t, "توقف العمل: أغلق الهاتف كلاص في الخلفية. انظر ما تم ثم أعد الطلب.", null);
            else watch(t);
        }, 5000);
    }

    private void stopTask() {
        Task t = task;
        if (t == null || t.over) return;
        t.stopped = true;
        answerQuestion(false);
        LinkBackgroundService.klasStop();
        // the page says what was done until now; when it does not, the line goes away by itself
        if (t.undo == null && talk != null && talk.isOpen()) talk.work("⏹ يتوقف…");
        main.postDelayed(() -> {
            if (task == t && !t.over) finish(t, "أوقفته.", null);
        }, 6000);
    }

    private void answerQuestion(boolean yes) {
        Question q = question;
        if (q == null) return;
        q.yes = yes;
        question = null;
        q.wait.countDown();
        if (talk != null && talk.isOpen()) {
            talk.close();
            talk.work("⏳ يعمل…");
        }
    }

    private void finish(Task t, String words, JSONArray undo) {
        if (t.over) return;
        t.over = true;
        answerQuestion(false);
        talk().answer(words, undo);
    }

    private final PhoneHands.Host host = new PhoneHands.Host() {
        @Override
        public boolean yes(String words) {
            return put(() -> talk().ask(words)).yes && !stopped();
        }

        @Override
        public String choose(JSONObject ask) {
            JSONArray options = ask.optJSONArray("options");
            Question q = put(() -> talk().choose(ask.optString("title"), ask.optString("text"), options == null ? new JSONArray() : options, ask.optString("other")));
            return stopped() ? null : q.said;
        }

        @Override
        public String draft(String text, String arabic, String why) {
            Question q = put(() -> talk().draft(text, arabic, why));
            return stopped() || !q.yes ? null : q.said;
        }

        /** Shows it over the app and waits for him. Not on the main thread. */
        private Question put(Runnable face) {
            final Question q = new Question();
            main.post(() -> {
                Task t = task;
                if (t == null || t.stopped || t.over) {
                    q.wait.countDown();
                    return;
                }
                question = q;
                face.run();
                if (button != null) button.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
            });
            try {
                if (!q.wait.await(QUESTION_MINUTES, java.util.concurrent.TimeUnit.MINUTES)) main.post(() -> answerQuestion(false));
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            Task t = task;
            if (t != null) t.alive = SystemClock.uptimeMillis();
            return q;
        }

        @Override
        public void step(String words) {
            main.post(() -> {
                if (working() && question == null) talk().work(words);
            });
        }

        @Override
        public void aside(boolean away) {
            main.post(() -> {
                if (talk != null) talk.aside(away);
                FloatingAssistantService.this.aside(away);
            });
        }

        @Override
        public boolean stopped() {
            Task t = task;
            return t == null || t.stopped || t.over;
        }
    };

    /** The thinking page's side (lib/klasPhone.ts), through LinkBackgroundService's bridge. Any thread; the answer comes later. */
    static void phone(String arg, Answer done) {
        final FloatingAssistantService service = live;
        JSONObject out = new JSONObject();
        try {
            JSONObject ask = new JSONObject(arg);
            if (service == null) {
                done.tell(out.put("said", PhoneHands.STOPPED).put("stopped", true));
                return;
            }
            service.phone(ask, done);
        } catch (JSONException e) {
            done.tell(out);
        }
    }

    private void phone(JSONObject ask, Answer done) throws JSONException {
        final Task t = task;
        String what = ask.optString("do");
        if ("task".equals(what)) {
            JSONObject out = new JSONObject();
            synchronized (this) {
                if (t != null && !t.taken && !t.stopped && !t.over) {
                    t.taken = true;
                    out.put("id", t.id).put("text", t.text);
                    if (t.undo != null) out.put("undo", t.undo);
                    if (t.reply) out.put("reply", true).put("device", t.device);
                }
            }
            done.tell(out);
            return;
        }
        // an older job's page speaks no more
        if (t == null || !t.id.equals(ask.optString("id")) || t.over) {
            done.tell(new JSONObject().put("said", PhoneHands.STOPPED).put("stopped", true));
            return;
        }
        t.alive = SystemClock.uptimeMillis();
        switch (what) {
            case "alive":
                done.tell(new JSONObject().put("stopped", t.stopped));
                return;
            case "step":
                host.step(ask.optString("text"));
                done.tell(new JSONObject());
                return;
            case "end":
                main.post(() -> {
                    if (task != t) return;
                    if (t.undo == null) finish(t, ask.optString("text"), ask.optJSONArray("undo"));
                    else {
                        t.over = true;
                        if (ask.optBoolean("ok")) talk().undone(t.undo);
                        else Toast.makeText(this, "تعذّر التراجع. افتح STAR NET ← الإعدادات ← على شاشة الهاتف ← 🧠", Toast.LENGTH_LONG).show();
                    }
                });
                done.tell(new JSONObject());
                return;
            case "ask":
                WORK.execute(() -> {
                    boolean yes = host.yes(ask.optString("text"));
                    JSONObject out = new JSONObject();
                    try {
                        out.put("yes", yes);
                    } catch (JSONException impossible) {
                        // a boolean always goes in
                    }
                    done.tell(out);
                });
                return;
            default:
                WORK.execute(() -> {
                    AssistantAccessibilityService eyes = AssistantAccessibilityService.live();
                    JSONObject out;
                    if (eyes == null || AssistantAccessibilityService.isRunning()) {
                        out = new JSONObject();
                        try {
                            out.put("said", eyes == null ? "رؤية الشاشة متوقفة في إعدادات الهاتف. قل له أن يشغّلها." : "وصفة تعمل الآن. انتظر نهايتها.");
                        } catch (JSONException impossible) {
                            // a plain word
                        }
                    } else {
                        if (hands == null) hands = new PhoneHands(eyes, host);
                        out = hands.act(ask);
                    }
                    t.alive = SystemClock.uptimeMillis();
                    done.tell(out);
                });
        }
    }

    private void go(Intent intent) {
        try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            Toast.makeText(this, "افتح إعدادات الهاتف ← إمكانية الوصول ← STAR NET", Toast.LENGTH_LONG).show();
        }
    }

    private void openApp(String route) {
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open == null) {
            Toast.makeText(this, "STAR NET غير موجود", Toast.LENGTH_SHORT).show();
            return;
        }
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra(PhoneShortcuts.EXTRA_ROUTE, route);
        startActivity(open);
    }

    private void startAsForeground() {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "كلاص", NotificationManager.IMPORTANCE_MIN);
            channel.setDescription("الزر العائم «كلاص» فوق التطبيقات");
            manager.createNotificationChannel(channel);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pending = open == null ? null : PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("👁 كلاص يعمل")
                .setContentText("اضغط زره ليقرأ الشاشة، واضغطه مطولًا ليفحص الإيصال")
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setOngoing(true)
                .setContentIntent(pending)
                .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    /** A drag moves the button, and it is kept there; a short touch without movement is a tap; a long one checks the receipt on the screen. */
    private final class DragOrTap implements View.OnTouchListener {
        private final WindowManager.LayoutParams params;
        private int startX, startY;
        private float touchX, touchY;
        private boolean moved;
        private boolean held;
        private static final int SLOP_DP = 8;
        private final Runnable hold = () -> {
            if (button == null) return;
            held = true;
            button.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
            checkReceipt();
        };

        DragOrTap(WindowManager.LayoutParams params) {
            this.params = params;
        }

        @Override
        public boolean onTouch(View view, MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    startX = params.x;
                    startY = params.y;
                    touchX = event.getRawX();
                    touchY = event.getRawY();
                    moved = false;
                    held = false;
                    main.removeCallbacks(hold);
                    main.postDelayed(hold, ViewConfiguration.getLongPressTimeout() + 150L);
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = event.getRawX() - touchX;
                    float dy = event.getRawY() - touchY;
                    if (held) return true;
                    if (!moved && (Math.abs(dx) > dp(SLOP_DP) || Math.abs(dy) > dp(SLOP_DP))) {
                        moved = true;
                        main.removeCallbacks(hold);
                    }
                    if (moved) {
                        params.x = startX + Math.round(dx);
                        params.y = startY + Math.round(dy);
                        windowManager.updateViewLayout(view, params);
                    }
                    return true;
                case MotionEvent.ACTION_CANCEL:
                    main.removeCallbacks(hold);
                    return true;
                case MotionEvent.ACTION_UP:
                    main.removeCallbacks(hold);
                    if (held) return true;
                    if (!moved) {
                        tapped();
                        return true;
                    }
                    inside(params);
                    windowManager.updateViewLayout(view, params);
                    prefs(FloatingAssistantService.this).edit().putInt("x", params.x).putInt("y", params.y).apply();
                    return true;
                default:
                    return false;
            }
        }
    }
}
