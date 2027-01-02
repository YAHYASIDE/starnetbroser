package com.starnetbroser.localbrowser;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 👁 What «كلاص» opens over any app (his Dec 30 2026 ask): the emails, codes, numbers and names of the screen, each with a copy button, and beside them
 * his STAR NET devices those belong to, with their card's lines and «افتح الجهاز».
 */
final class KlasPanel {

    interface Listener {
        void onCopy(String text);

        void onRoute(String route);

        /** 📱 He wants to give it a job on this screen. */
        void onTalk();

        /** 💬 Answer the conversation on the screen. */
        void onReply();

        void onPhoto();

        /** 🧾 Check the receipt on the screen (again). */
        void onReceipt();

        /** 🧾 One operation of a list page was chosen. */
        void onOperation(ReceiptRead.Receipt operation);

        /** 💸 Record these on their bank: `act` as in MoneyPanel. */
        void onMoney(String act, List<ReceiptRead.Receipt> receipts);

        /** Back to the page's list. */
        void onList();

        /** 🏦 «موافق» on the line of the bank's fees. */
        void onFees(double amount, List<String> refs);

        /** ⚖️ «اجعله مثل البنك الآن», after his yes: `bank` = the balance on the page, in the place's unit. */
        void onFix(double bank);

        /** ✏️ The page has no balance: he writes it (`on` = the window takes the keyboard), or `onBalance` = he wrote it. */
        void onType(boolean on);

        void onBalance(double printed);

        /** 🔍 Read the page to older days. */
        void onDeeper();

        /** «تجاهل» on operations of the statement, or bring them back. */
        void onSkip(List<String> refs, boolean on);

        /** ⛔ «راجعتها» on an operation that vanished from the bank. */
        void onVanished(org.json.JSONObject one);

        /** «لا فلتر، اختفت فعلًا»: these are told until he looks at them. */
        void onVanishedSure(List<org.json.JSONObject> which);

        /** 👤 The conversation's customer, with no receipt: «client» = they paid, «debt» = on them. */
        void onPerson(String act, List<WhoIsIt.Guess> who);

        /** ➕ «زبون جديد»: the window with the keyboard, or back from it. */
        void onNewPerson(boolean write);

        /** They are a customer now. */
        void onAddPerson(String name, String phone);

        /** 🎓 «علّمني»: he shows steps, it records and asks. `fresh` = a new Starlink account. */
        void onTeach(boolean fresh);

        /** 📚 «وصفاتي», or back from it. */
        void onRecipes(boolean open);

        /** ▶️ One of them: `kind` = "new" (a new account) | "lesson" (in a device's browser) | "recipe" (in another app); `how` = "do" | "guide" | "form". */
        void onRun(String kind, String id, String how);

        /** ➕ «إنشاء حساب»: the form, with what this screen says already in it. */
        void onAccount();

        /** 🔑 «نسخ» on a card's code. */
        void onCode(CardCode.Found code);

        void onTurnOn();

        void onAppInfo();

        void onClose();
    }

    private static final int CARD = Color.parseColor("#C40F1630");
    /** 🔑 The code's thin line: about a tenth of a background. */
    private static final int THIN_BACK = Color.parseColor("#590F1630");
    private static final int THIN_WORDS = Color.parseColor("#F2FFFFFF");
    private static final int THIN_SHADE = Color.parseColor("#FF000000");
    private static final int FIELD = Color.parseColor("#991B2547");
    private static final int LINE = Color.parseColor("#9933406B");
    private static final int DIM = Color.parseColor("#C9D3EC");
    private static final int BLUE = Color.parseColor("#D92F7BF5");
    private static final int GREEN = Color.parseColor("#D91E9E5A");
    private static final int RED = Color.parseColor("#E0C62F3E");
    private static final int ORANGE = Color.parseColor("#E0B8650A");
    /** «صغّره واجعله شفافًا» (his Jan 1 2027 words): everything in it at this size. */
    static final float SMALL = 0.82f;

    private final Context context;
    private final Listener listener;
    private final float density;
    private LinearLayout tabs;
    private LinearLayout body;
    private boolean devicesShown;

    private List<ScreenRead.Item> items;
    private DeviceIndex.Found found;
    private boolean photo;
    /** What the squares and bars printed in the picture say. */
    private List<String> codes = new ArrayList<>();
    private boolean off;
    private String busy;
    private ReceiptRead.Receipt receipt;
    private ReceiptRead.Verdict verdict;
    private ReceiptDesk.Known known;
    private List<ReceiptDesk.Known> knownOps = new java.util.ArrayList<>();
    private boolean inTouch;
    /** The place the receipt's bank is («🟢 بنكيلي»), when this phone records on it; else null. */
    private String place;
    /** 💱 USDT is bought from it. */
    private boolean buys;
    private boolean fromList;
    /** 📚 {lessons, recipes} when that list is open. */
    private org.json.JSONArray[] recipes;
    private boolean taught;
    private boolean browser;
    /** 💬 There is a conversation to answer. */
    private boolean replies;
    /** The operations ticked on a list page: all that came to him, at first. */
    private final java.util.LinkedHashSet<ReceiptRead.Receipt> ticked = new java.util.LinkedHashSet<>();
    private LinearLayout foot;
    /** 🔑 The cards' codes of the last minutes, the newest first, and whether a linked mail stopped answering. */
    private List<CardCode.Found> cardCodes = new ArrayList<>();
    private boolean mailLost;
    private StatementRead.Page page;
    private StatementCheck.Result checked;
    private boolean waits;
    /** ⚖️ He pressed it, and is asked before it is written. */
    private boolean fixing;
    private boolean typing;
    private boolean deep;
    private List<WhoIsIt.Guess> who = new ArrayList<>();
    private String[] newcomer;
    private boolean adding;
    /** ⛔ Seen in the bank before and there no more; those only he can say; and the receipts he checked that are not on the page. */
    private List<org.json.JSONObject> gone;
    private List<org.json.JSONObject> unsure = new ArrayList<>();
    private List<ReceiptRead.Receipt> unseen = new ArrayList<>();
    private final java.util.LinkedHashSet<StatementRead.Op> chosen = new java.util.LinkedHashSet<>();

    KlasPanel(Context context, Listener listener) {
        this.context = context;
        this.listener = listener;
        this.density = context.getResources().getDisplayMetrics().density * SMALL;
    }

    /** The screen could not be read: Android has the reading switched off. */
    KlasPanel off() {
        off = true;
        return this;
    }

    /** 💬 There may be a conversation under it (not STAR NET's own pages). */
    KlasPanel replies(boolean replies) {
        this.replies = replies;
        return this;
    }

    /** 🔑 Empty = none in the last 5 minutes. */
    KlasPanel codes(List<CardCode.Found> last, boolean mailLost) {
        cardCodes = last.size() > 2 ? last.subList(0, 2) : last;
        this.mailLost = mailLost;
        return this;
    }

    KlasPanel busy(String words) {
        busy = words;
        return this;
    }

    KlasPanel printed(List<String> said) {
        codes = said;
        return this;
    }

    /** `found` null = the devices' list has not come from the app yet. `photo`: read from the picture. */
    KlasPanel show(List<ScreenRead.Item> items, DeviceIndex.Found found, boolean photo) {
        this.items = items;
        this.found = found;
        this.photo = photo;
        return this;
    }

    /** 🧾 The receipt on the screen. `inTouch`: the background page runs, so the team hears of it now. */
    KlasPanel receipt(ReceiptRead.Receipt receipt, ReceiptRead.Verdict verdict, ReceiptDesk.Known known, boolean inTouch) {
        this.receipt = receipt;
        this.verdict = verdict;
        this.known = known;
        this.inTouch = inTouch;
        return this;
    }

    /** `place`: see above. `fromList`: it was tapped on a list page. */
    KlasPanel records(JSONObject row, boolean fromList) {
        from(row);
        this.fromList = fromList;
        for (int i = 0; place != null && i < receipt.ops.size(); i++) if (came(i) && canTick(i) && knownOps.get(i).asked == null) ticked.add(receipt.ops.get(i));
        return this;
    }

    /** 🏦 The bank's statement beside «حسابي». `r` null = nothing to compare with (`place` null = the bank is not in «حسابي»). */
    KlasPanel statement(StatementRead.Page page, StatementCheck.Result r, JSONObject row, boolean waits) {
        this.page = page;
        this.checked = r;
        from(row);
        this.waits = waits;
        return this;
    }

    /** ✏️ He writes the bank's balance. */
    KlasPanel typing(boolean on) {
        typing = on;
        return this;
    }

    /** 🔍 It was read to the oldest day «حسابي» sends. */
    KlasPanel deep(boolean on) {
        deep = on;
        return this;
    }

    /** Nothing of his is half done in it: it may be drawn again by itself. */
    boolean idle() {
        return !fixing && !typing && chosen.isEmpty();
    }

    /** On the bank's window, or alone (from the notification). */
    KlasPanel vanished(List<org.json.JSONObject> gone, List<org.json.JSONObject> unsure, List<ReceiptRead.Receipt> unseen) {
        this.gone = gone;
        this.unsure = unsure;
        this.unseen = unseen;
        return this;
    }

    /** 👤 Who it is likely from, the best first. */
    KlasPanel who(List<WhoIsIt.Guess> who) {
        this.who = who;
        return this;
    }

    /** ➕ The one he talks with is no customer: {name, phone} as known here (either may be empty); `write` = the window to add them is open. */
    KlasPanel newcomer(String[] them, boolean write) {
        newcomer = them;
        adding = write && them != null;
        return this;
    }

    /** 📚 What he taught: `taught` = a lesson for new accounts exists; lessons {id, name, steps}; recipes {id, name, app}; `browser` = a device's
     * browser is in front, where a lesson can run now. */
    KlasPanel recipes(boolean taught, org.json.JSONArray lessons, org.json.JSONArray recipes, boolean browser) {
        this.recipes = new org.json.JSONArray[] {lessons, recipes};
        this.taught = taught;
        this.browser = browser;
        return this;
    }

    /** What may be written on that place from this phone. */
    private org.json.JSONArray acts;

    private boolean can(String act) {
        return MoneyPanel.has(acts, act);
    }

    private void from(JSONObject row) {
        place = row == null ? null : row.optString("name");
        JSONObject form = row == null ? null : row.optJSONObject("form");
        acts = form == null ? null : form.optJSONArray("acts");
        buys = can("usdt");
    }

    private int dp(float v) {
        return Math.round(v * density);
    }

    View content() {
        FrameLayout root = new FrameLayout(context) {
            @Override
            public boolean dispatchTouchEvent(MotionEvent event) {
                // a touch anywhere else goes to the app under it, and closes this
                if (event.getActionMasked() == MotionEvent.ACTION_OUTSIDE) {
                    listener.onClose();
                    return true;
                }
                return super.dispatchTouchEvent(event);
            }
        };
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        LinearLayout card = column();
        card.setPadding(dp(12), dp(8), dp(12), dp(12));
        card.setBackground(box(CARD, 18, BLUE));

        LinearLayout head = line();
        tabs = line();
        head.addView(scroll(tabs), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView close = text("✕", 17, DIM, true);
        close.setGravity(Gravity.CENTER);
        close.setContentDescription("إغلاق");
        close.setOnClickListener(v -> listener.onClose());
        head.addView(close, new LinearLayout.LayoutParams(dp(44), dp(44)));
        card.addView(head);

        body = column();
        final int most = Math.round(context.getResources().getDisplayMetrics().heightPixels * (receipt != null && place != null && !receipt.ops.isEmpty() ? 0.48f : 0.58f)); // the list's buttons stay in sight under it
        ScrollView page = new ScrollView(context) {
            @Override
            protected void onMeasure(int width, int height) {
                super.onMeasure(width, MeasureSpec.makeMeasureSpec(most, MeasureSpec.AT_MOST));
            }
        };
        page.addView(body);
        card.addView(page, wide(6));
        foot = column();
        card.addView(foot);
        root.addView(card);
        draw();
        return root;
    }

    private void draw() {
        tabs.removeAllViews();
        body.removeAllViews();
        foot.removeAllViews();
        if (receipt != null) {
            tabs.addView(text("🧾 فحص الإيصال", 16, Color.WHITE, true), gap());
            receipt();
            return;
        }
        if (page != null) {
            String bank = ReceiptRead.bankLabel(page.bank);
            tabs.addView(text("🏦 كشف " + bank, 16, Color.WHITE, true), gap());
            if (typing) {
                type();
                return;
            }
            if (fixing && checked != null && !Double.isNaN(checked.bank)) {
                fix(checked);
                return;
            }
            gone();
            statement();
            return;
        }
        if (gone != null) {
            tabs.addView(text("⛔ اختفت من البنك", 16, Color.WHITE, true), gap());
            gone();
            return;
        }
        if (adding) {
            tabs.addView(text("➕ زبون جديد", 16, Color.WHITE, true), gap());
            add();
            return;
        }
        if (recipes != null) {
            tabs.addView(text("📚 وصفاتي", 16, Color.WHITE, true), gap());
            recipes();
            return;
        }
        boolean ready = busy == null && !off;
        int devices = found == null ? 0 : found.devices.size();
        if (ready) {
            tabs.addView(chip("النصوص " + (items == null ? 0 : items.size()), !devicesShown, BLUE, v -> turn(false)), gap());
            tabs.addView(chip("الأجهزة " + devices, devicesShown, devices > 0 ? GREEN : BLUE, v -> turn(true)), gap());
            if (ScreenPhoto.can()) tabs.addView(chip("📷 صورة", false, BLUE, v -> listener.onPhoto()), gap());
            tabs.addView(chip("🧾 إيصال", false, BLUE, v -> listener.onReceipt()), gap());
        }
        for (CardCode.Found f : cardCodes) {
            LinearLayout box = codeBox(f, System.currentTimeMillis());
            box.setPadding(dp(10), dp(8), dp(10), dp(8));
            box.setBackground(box(FIELD, 14, GREEN));
            body.addView(box, wide(6));
        }
        if (ready && !who.isEmpty()) person();
        if (ready && newcomer != null) body.addView(wideButton("➕ أضفه زبونًا جديدًا", GREEN, v -> listener.onNewPerson(true)), high(8));
        if (mailLost) body.addView(wideButton("⚠️ توقفت قراءة رموز البطاقات. أعد الربط", ORANGE, v -> listener.onRoute("/settings#card-codes")), high(8));
        if (busy != null) body.addView(text(busy, 15, Color.WHITE, true), wide(6));
        else if (off) turnedOff();
        else if (devicesShown) devices();
        else texts();
        if (ready && replies) body.addView(wideButton("💬 رد عليه", GREEN, v -> listener.onReply()), high(12));
        if (ready) body.addView(wideButton("🎙️ قل له ماذا يعمل هنا", BLUE, v -> listener.onTalk()), high(12));
        if (busy != null) return;
        if (ready) foot.addView(wideButton("➕ إنشاء حساب", GREEN, v -> listener.onAccount()), high(8));
        // 🎓 his Jan 1 2027 ask: teaching starts from here, and what he taught is one tap away
        pair(foot, "🎓 علّمني", FIELD, v -> listener.onTeach(false), "📚 وصفاتي", FIELD, v -> listener.onRecipes(true));
    }

    private void pair(LinearLayout into, String one, int color, View.OnClickListener tap, String two, int other, View.OnClickListener tap2) {
        LinearLayout row = line();
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(44), 1);
        half.setMarginEnd(dp(6));
        row.addView(wideButton(one, color, tap), half);
        row.addView(wideButton(two, other, tap2), new LinearLayout.LayoutParams(0, dp(44), 1));
        into.addView(row, wide(8));
    }

    /** «➕ حساب جديد» first (his shortcut), then his lessons on Starlink, then his recipes in other apps. */
    private void recipes() {
        LinearLayout fresh = column();
        fresh.setBackground(box(FIELD, 14, GREEN));
        fresh.setPadding(dp(12), dp(8), dp(12), dp(10));
        fresh.addView(text("➕ حساب جديد", 17, Color.WHITE, true));
        fresh.addView(text(taught ? "تكتب الاسم والرقم والمندوب وKIT، ثم يُكمل في ستارلينك." : "تكتب الاسم والرقم والمندوب وKIT. علّمني مرة كيف تُكمله في ستارلينك، ثم أفعلها وحدي.", 13, DIM, false), wide(2));
        if (taught) {
            pair(fresh, "🤖 افعلها وحدك", GREEN, v -> listener.onRun("new", "", "do"), "🧭 أرشدني", BLUE, v -> listener.onRun("new", "", "guide"));
            fresh.addView(wideButton("🎓 علّمني إياها من جديد", FIELD, v -> listener.onTeach(true)), high(6));
        } else pair(fresh, "🎓 علّمني", GREEN, v -> listener.onTeach(true), "✍️ أكملها بيدي", BLUE, v -> listener.onRun("new", "", "form"));
        body.addView(fresh, wide(6));
        for (int i = 0; i < recipes[0].length(); i++) {
            JSONObject l = recipes[0].optJSONObject(i);
            if (l == null) continue;
            LinearLayout card = column();
            card.setBackground(box(FIELD, 14, LINE));
            card.setPadding(dp(12), dp(8), dp(12), dp(10));
            card.addView(text("🛰️ \u2068" + l.optString("name") + "\u2069 · " + LessonText.count(l.optInt("steps")), 15, Color.WHITE, true));
            String id = l.optString("id");
            if (browser) pair(card, "🤖 وحدك", GREEN, v -> listener.onRun("lesson", id, "do"), "🧭 أرشدني", BLUE, v -> listener.onRun("lesson", id, "guide"));
            else card.addView(text("افتح متصفح الجهاز، ثم اضغط «كلاص» من هناك.", 13, DIM, false), wide(2));
            body.addView(card, wide(8));
        }
        for (int i = 0; i < recipes[1].length(); i++) {
            JSONObject r = recipes[1].optJSONObject(i);
            if (r != null) body.addView(wideButton("▶️ \u2068" + r.optString("name") + "\u2069 · \u2068" + r.optString("app") + "\u2069", BLUE, v -> listener.onRun("recipe", r.optString("id"), "do")), high(8));
        }
        pair(foot, "🎓 علّمني وصفة", FIELD, v -> listener.onTeach(false), "↩️ ارجع", FIELD, v -> listener.onRecipes(false));
    }

    /** «كلاص» over a customer's conversation (his Jan 1 2027 ask): who it is, and their payment or debt in one tap. */
    private void person() {
        for (WhoIsIt.Guess g : who.get(0).sure ? who.subList(0, 1) : who) {
            LinearLayout card = column();
            card.setBackground(box(FIELD, 14, GREEN));
            card.setPadding(dp(12), dp(8), dp(12), dp(10));
            String owes = MoneyPanel.lineOf(g.who, "💰");
            card.addView(text("\u200F👤 " + g.name(), 16, Color.WHITE, true));
            card.addView(text((owes.isEmpty() ? "" : owes + "\n") + "💡 " + g.why, 13, DIM, false), wide(2));
            LinearLayout two = line();
            LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(42), 1);
            half.setMarginEnd(dp(6));
            List<WhoIsIt.Guess> him = java.util.Collections.singletonList(g);
            two.addView(wideButton("👤 دفعة منه", GREEN, v -> listener.onPerson("client", him)), half);
            two.addView(wideButton("📈 دين عليه", ORANGE, v -> listener.onPerson("debt", him)), new LinearLayout.LayoutParams(0, dp(42), 1));
            card.addView(two, wide(6));
            body.addView(card, wide(6));
        }
    }

    /** ➕ His name and number, and no more: the customer's number «SL-KIT» and the contact come by themselves. */
    private void add() {
        final android.widget.EditText name = field("اسم الزبون", newcomer[0], false);
        final android.widget.EditText phone = field("رقم هاتفه", newcomer[1], true);
        body.addView(text("الاسم", 13, DIM, true), wide(6));
        body.addView(name, high(4));
        body.addView(text("رقم الهاتف", 13, DIM, true), wide(8));
        body.addView(phone, high(4));
        final TextView wrong = text("", 13, Color.parseColor("#FFB86B"), true);
        body.addView(wrong, wide(4));
        body.addView(wideButton("✅ أضفه", GREEN, v -> {
            String n = name.getText().toString().trim();
            String p = ScreenRead.latin(phone.getText().toString()).replaceAll("\\D", "");
            if (p.length() > 0 && p.length() < 8) wrong.setText("الرقم ناقص");
            else if (n.isEmpty() && p.isEmpty()) wrong.setText("اكتب الاسم أو الرقم");
            else listener.onAddPerson(n, p);
        }), high(8));
        body.addView(wideButton("↩️ ارجع", FIELD, v -> listener.onNewPerson(false)), high(8));
    }

    private android.widget.EditText field(String hint, String words, boolean number) {
        android.widget.EditText f = new android.widget.EditText(new android.view.ContextThemeWrapper(context, android.R.style.Theme_DeviceDefault));
        f.setHint(hint);
        f.setHintTextColor(DIM);
        f.setTextColor(Color.WHITE);
        f.setTextSize(16);
        f.setSingleLine(true);
        f.setPadding(dp(12), dp(8), dp(12), dp(8));
        f.setBackground(box(FIELD, 12, LINE));
        f.setInputType(number ? android.text.InputType.TYPE_CLASS_PHONE : android.text.InputType.TYPE_CLASS_TEXT);
        if (number) f.setTextDirection(View.TEXT_DIRECTION_LTR);
        f.setGravity(Gravity.RIGHT | Gravity.CENTER_VERTICAL);
        f.setText(words);
        f.setSelection(f.length());
        return f;
    }

    // ---- 🔑 a card's code ----

    /** «KAST · تأكيد الدفع», the code large, «نسخ». */
    private LinearLayout codeBox(CardCode.Found f, long now) {
        LinearLayout all = column();
        long minutes = Math.max(0, now - f.at) / 60_000;
        all.addView(text("🔑 " + (f.card.equals("البطاقة") ? f.card : "\u2066" + f.card + "\u2069") + " · " + f.what + (minutes == 0 ? "" : minutes == 1 ? " · قبل دقيقة" : minutes == 2 ? " · قبل دقيقتين" : " · قبل " + minutes + " دقائق"), 13, DIM, true), wide(0));
        LinearLayout row = line();
        TextView digits = text("\u2066" + f.code + "\u2069", 28, Color.WHITE, true);
        digits.setLetterSpacing(0.12f);
        digits.setSingleLine(true);
        row.addView(digits, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView copy = wideButton("📋 نسخ", GREEN, null);
        copy.setOnClickListener(v -> {
            listener.onCode(f);
            copy.setText("✓ نُسخ");
        });
        row.addView(copy, new LinearLayout.LayoutParams(dp(96), dp(46)));
        all.addView(row, wide(2));
        return all;
    }

    /** The code over any app for a few seconds: one small line, almost only its letters; a tap copies it. `copied`: the one that is copied already. */
    View banner(List<CardCode.Found> found, String copied) {
        LinearLayout all = column();
        all.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        for (CardCode.Found f : found) {
            String who = f.payment ? "الدفع" : f.card.equals("البطاقة") ? f.card : "\u2066" + f.card + "\u2069";
            String words = "🔑 " + who + "  \u2066" + f.code + "\u2069" + (f.code.equals(copied) ? "  ✓ نُسخ" : "");
            TextView line = text(words, 15 / SMALL, THIN_WORDS, true);
            line.setSingleLine(true);
            line.setGravity(Gravity.CENTER);
            // no box to speak of: the letters carry their own shade, so they are read on white too
            line.setShadowLayer(dp(1), 0, 0, THIN_SHADE);
            line.setPadding(dp(12), dp(5), dp(12), dp(5));
            GradientDrawable veil = new GradientDrawable();
            veil.setColor(THIN_BACK);
            veil.setCornerRadius(dp(12));
            line.setBackground(veil);
            line.setContentDescription("نسخ رمز " + who);
            line.setOnClickListener(v -> {
                listener.onCode(f);
                line.setText("✓ نُسخ");
            });
            all.addView(line, wide(0));
        }
        return all;
    }

    // ---- 🧾 the receipt ----

    private void receipt() {
        if (receipt.many && !receipt.ops.isEmpty()) {
            operations();
            return;
        }
        if (receipt.many) {
            banner("❔ أكثر من إيصال في الشاشة", FIELD, "افتح إيصالًا واحدًا كبيرًا، ثم أعد الفحص.");
            again();
            return;
        }
        if (receipt.ref == null) {
            boolean some = receipt.amount > 0 || receipt.to != null;
            banner(some && !verdict.why.isEmpty() ? "❔ لا رقم عملية هنا" : "❔ لم أقرأ رقم العملية", FIELD, some && !verdict.why.isEmpty() ? android.text.TextUtils.join("\n⚠️ ", verdict.why) : "افتح صورة الإيصال كبيرة وواضحة، ثم أعد الفحص.");
            if (some) facts();
            again();
            return;
        }
        boolean fake = ReceiptRead.FAKE.equals(verdict.level);
        String no = "\nانظر في بنكيلي قبل أن ترفضه: قد يخطئ الهاتف في قراءة رقم.";
        String why = android.text.TextUtils.join("\n", verdict.why);
        String warned = ReceiptRead.WARN.equals(verdict.level) || fake ? "\n⚠️ " + why : "";
        if (fake) banner("🔴 غالبًا مزوّر", RED, why + no);
        else if (known.bankAmount > 0) banner("🔴 لا يطابق البنك", RED, "البنك يقول " + money(known.bankAmount, receipt.unit) + " لنفس رقم العملية");
        else if (known.used != null) banner("⛔ مسجّل من قبل", RED, known.used + (known.checked == null ? "" : "\n" + known.checked) + warned);
        else if (known.asked != null) banner("🟠 في طلب ينتظرك", ORANGE, known.asked + "\nإن سجّلته الآن فلا توافق على الطلب، حتى لا يُحسب مرتين." + warned);
        else if (known.checked != null) banner("🔁 فُحص من قبل، ولم يُسجَّل", ORANGE, known.checked + (place != null && !fake && known.bankAmount == 0 ? "\nتستطيع تسجيله من هنا." : "\nلم تُسجَّل به دفعة في STAR NET") + warned);
        else if (known.twin != null) banner("🟠 يشبه إيصالًا آخر", ORANGE, "رقمه في نفس الثانية مع إيصال آخر: " + known.twin + warned);
        else if (ReceiptRead.WARN.equals(verdict.level)) banner(verdict.old == 1 ? "🟠 إيصال أمس، ليس إيصال اليوم" : verdict.old > 1 ? "🟠 إيصال قديم: قبل " + ReceiptRead.days(verdict.old) : "🟠 انتبه قبل أن تقبله", ORANGE, why);
        else if (ReceiptRead.OK.equals(verdict.level)) banner("✅ سليم، ولم يُفحص من قبل", GREEN, why);
        else banner("ℹ️ لم يُفحص من قبل", BLUE, why);
        if (fake && known.used != null) body.addView(text("🔁 " + known.used, 14, Color.WHITE, true), wide(6));
        else if (fake && known.asked != null) body.addView(text("🟠 " + known.asked, 14, Color.WHITE, true), wide(6));
        else if (fake && known.checked != null) body.addView(text("🔁 " + known.checked, 14, Color.WHITE, true), wide(6));

        facts();

        if (known.bank != null && known.bankAmount == 0) body.addView(text("🏦 " + known.bank, 14, Color.parseColor("#7BE0A6"), true), wide(8));
        else if (!fake) body.addView(text("وصول المال يثبته إشعار البنك، لا الصورة.", 13, DIM, false), wide(8));
        if (receipt.to != null && !known.mine && !known.left && !fake) body.addView(wideButton("✅ هذا رقمي أو حسابي", FIELD, v -> listener.onRoute("/transfers?mine=" + receipt.to)), high(8));
        else if (receipt.name != null && !known.mine && !fake) body.addView(wideButton("✅ هذا اسمي", FIELD, v -> listener.onRoute("/transfers?mine=" + android.net.Uri.encode(receipt.name))), high(8));
        if (!fake && known.bankAmount == 0 && known.used == null) record();
        if (known.used != null && PhoneShortcuts.isRoute(known.usedRoute)) body.addView(wideButton("✏️ افتح هذا التسجيل", BLUE, v -> listener.onRoute(known.usedRoute)), high(8));
        again();
        body.addView(text(team(), 12, DIM, false), wide(8));
    }

    /** 💸 His Dec 31 2026 «إضافة المبلغ بعد الفحص إلى بنكيلي أو لزبون أو إزالته عن زبون»: came to him = off a customer's debt, or only into the bank; went to another = on a customer. */
    private void record() {
        if (place == null) {
            if (!known.left) body.addView(wideButton("💵 سجّل دفعة زبون", GREEN, v -> listener.onRoute(payRoute(receipt) + (who.isEmpty() || !who.get(0).sure ? "" : "&who=" + android.net.Uri.encode(who.get(0).id())))), high(8));
            return;
        }
        List<ReceiptRead.Receipt> one = java.util.Collections.singletonList(receipt);
        boolean to = known.mine || receipt.in;
        boolean away = !to && (known.left || receipt.to != null || (receipt.name != null && known.named));
        if (!away) buttons(body, true, one);
        if (!to && away) buttons(body, false, one);
    }

    private void buttons(LinearLayout where, boolean came, List<ReceiptRead.Receipt> list) {
        boolean many = list.size() > 1;
        WhoIsIt.Guess one = many || who.isEmpty() || !who.get(0).sure ? null : who.get(0);
        if (one != null) {
            String owes = MoneyPanel.lineOf(one.who, "💰");
            where.addView(text("\u200F💡 \u2068" + one.name() + "\u2069 · " + one.why + (owes.isEmpty() ? "" : "\n" + owes), 14, Color.WHITE, true), wide(8));
        }
        if (came) {
            where.addView(wideButton(many ? "👤 كلها من زبون واحد · ينقص دينه" : "👤 دفعة من " + (one == null ? "زبون" : "«\u2068" + one.name() + "\u2069»") + " · ينقص دينه", GREEN, v -> listener.onMoney("client", list)), high(8));
            where.addView(wideButton("🧑‍💼 من مندوب · ينقص ما عليه", BLUE, v -> listener.onMoney("repin", list)), high(6));
            if (can("in")) where.addView(wideButton("➕ أضِف إلى " + place + " فقط", BLUE, v -> listener.onMoney("in", list)), high(6));
        } else {
            where.addView(wideButton(many ? "📈 كلها على زبون واحد · يزيد دينه" : "📈 على " + (one == null ? "زبون" : "«\u2068" + one.name() + "\u2069»") + " · يزيد دينه", ORANGE, v -> listener.onMoney("debt", list)), high(8));
            where.addView(wideButton("🧑‍💼 دفعت لمندوب", BLUE, v -> listener.onMoney("repout", list)), high(6));
            if (buys) where.addView(wideButton("💱 اشتريت به USDT · يزيد بينانس", Color.parseColor("#8A6A00"), v -> listener.onMoney("usdt", list)), high(6));
            if (can("out")) where.addView(wideButton("➖ مصروف من " + place, BLUE, v -> listener.onMoney("out", list)), high(6));
        }
    }

    // ---- 🏦 the bank's statement (his Dec 31 2026 «يتأكد من كشوف الحساب إن كانت هناك عملية ناقصة») ----

    private static final int LISTED = 8;

    /** ⛔ First of all: money that was in the bank and is not. */
    private void gone() {
        if (gone != null && !gone.isEmpty()) {
            banner("⛔ " + count(gone.size(), "عملية اختفت من البنك", "عمليتان اختفتا من البنك", "عمليات اختفت من البنك", "عملية اختفت من البنك"), RED, "رأيتها في الكشف من قبل، والآن ليست فيه. ربما استرد صاحبها المال.");
            for (org.json.JSONObject e : gone) {
                LinearLayout card = column();
                card.setBackground(box(FIELD, 14, RED));
                card.setPadding(dp(12), dp(8), dp(12), dp(10));
                if (page == null) card.addView(text("🏦 " + ReceiptRead.bankLabel(e.optString("bank")), 13, DIM, true));
                lostLines(card, e);
                LinearLayout act = line();
                String number = VanishedMoney.number(e) != null ? VanishedMoney.number(e) : e.has("n") ? e.optString("n") : null;
                act.addView(wideButton("✅ راجعتها، أخفِ التنبيه", FIELD, v -> listener.onVanished(e)), new LinearLayout.LayoutParams(0, dp(44), 3));
                if (number != null) {
                    LinearLayout.LayoutParams beside = new LinearLayout.LayoutParams(0, dp(44), 2);
                    beside.setMarginStart(dp(6));
                    act.addView(wideButton("📋 نسخ الرقم", FIELD, v -> listener.onCopy(number)), beside);
                }
                card.addView(act, wide(8));
                body.addView(card, wide(6));
            }
        }
        if (!unsure.isEmpty()) {
            LinearLayout box = column();
            box.setBackground(box(FIELD, 14, ORANGE));
            box.setPadding(dp(12), dp(8), dp(12), dp(10));
            box.addView(text("🟠 " + count(unsure.size(), "عملية رأيتها من قبل لا تظهر الآن", "عمليتان رأيتهما من قبل لا تظهران الآن", "عمليات رأيتها من قبل لا تظهر الآن", "عملية رأيتها من قبل لا تظهر الآن"), 15, Color.WHITE, true));
            box.addView(text(page.twice ? "هل في الصفحة فلتر أو بحث، أو هذا حساب آخر؟" : "لم أكمل القراءة. أعد الفحص لأتأكد.", 14, Color.WHITE, false), wide(3));
            for (org.json.JSONObject e : unsure.subList(0, Math.min(LISTED, unsure.size()))) box.addView(text("• " + VanishedMoney.line(e), 13, DIM, false), wide(4));
            if (unsure.size() > LISTED) box.addView(text("و" + (unsure.size() - LISTED) + " غيرها.", 13, DIM, false), wide(4));
            if (page.twice) box.addView(wideButton("لا فلتر، اختفت فعلًا: ثبّت التنبيه", RED, v -> listener.onVanishedSure(unsure)), high(8));
            body.addView(box, wide(8));
        }
        if (!unseen.isEmpty()) {
            LinearLayout box = column();
            box.setBackground(box(FIELD, 14, ORANGE));
            box.setPadding(dp(12), dp(8), dp(12), dp(10));
            box.addView(text("🧾 " + count(unseen.size(), "إيصال فحصته ولا أجده", "إيصالان فحصتهما ولا أجدهما", "إيصالات فحصتها ولا أجدها", "إيصالًا فحصتها ولا أجدها") + " في هذا الكشف", 15, Color.WHITE, true));
            List<String> refs = new ArrayList<>();
            for (ReceiptRead.Receipt r : unseen) {
                refs.add(ReceiptRead.key(r.ref));
                if (refs.size() <= LISTED) box.addView(text("• " + (r.amount > 0 ? inOuguiya(r.amount, r.unit) + " · " : "") + (r.on == null ? "" : when(r.on) + " · ") + "رقم \u2066" + r.ref + "\u2069", 13, DIM, false), wide(4));
            }
            box.addView(wideButton("🙈 تجاهل", FIELD, v -> listener.onSkip(refs, true)), high(8));
            body.addView(box, wide(8));
        }
        if (page != null && body.getChildCount() > 0) body.addView(text("باقي الكشف:", 14, Color.WHITE, true), wide(12));
    }

    private void lostLines(LinearLayout card, org.json.JSONObject e) {
        card.addView(text(VanishedMoney.line(e), 16, Color.WHITE, true));
        card.addView(text(VanishedMoney.record(e), 14, Color.WHITE, false), wide(4));
        if (VanishedMoney.number(e) != null) card.addView(text("رقم العملية: \u2066" + VanishedMoney.number(e) + "\u2069", 13, DIM, false), wide(3));
    }

    private void statement() {
        if (checked == null) {
            if (place == null) banner("❔ هذا البنك ليس في «حسابي»", FIELD, "أضفه في «حسابي» واربطه بطريقة الدفع، ثم أعد الفحص.");
            else banner("❔ أرقام STAR NET لم تصل بعد", FIELD, "افتح STAR NET مرة واحدة، ثم أعد الفحص.");
            recheck();
            return;
        }
        StatementCheck.Result r = checked;
        boolean gap = StatementCheck.smallGap(r);
        boolean fees = r.feeSum > 0 || gap;
        int n = r.missing.size();
        boolean far = !Double.isNaN(r.rest) && Math.abs(r.rest) >= 0.5 && !gap;
        String read = "قرأت " + count(page.ops.size(), "سطرًا واحدًا", "سطرين", "أسطر", "سطرًا") + since() + ".";
        if (n > 0) banner("⚠️ " + count(n, "عملية واحدة لم تُسجَّل", "عمليتان لم تُسجَّلا", "عمليات لم تُسجَّل", "عملية لم تُسجَّل"), ORANGE, read);
        else if (far) banner("⚖️ الرصيدان مختلفان", ORANGE, because(r) + "\n" + read);
        else if (fees) banner("🧾 لا عملية ناقصة، بقيت الرسوم", BLUE, read);
        else banner(r.extra.isEmpty() ? "✅ كل شيء مسجّل" : "✅ كل ما في البنك مسجّل", GREEN, read);
        if (page.picture) body.addView(text("⚠️ قرأته من صورة الشاشة. راجع المبلغ قبل أن تسجّله.", 13, DIM, false), wide(6));
        balances(r, gap);
        if (fees) fees(r, gap);
        if (n > 0) missing(r);
        if (!r.extra.isEmpty()) extra(r);
        if (!r.twice.isEmpty()) twice(r);
        if (!r.settled.isEmpty()) body.addView(text("✏️ " + count(r.settled.size(), "عملية واحدة", "عمليتان", "عمليات", "عملية") + " قبل آخر تصحيح للرصيد. هي داخلة فيه فلا تُسجَّل.", 13, DIM, false), wide(10));
        if (!r.left.isEmpty()) body.addView(wideButton("↩️ أظهر ما تجاهلته (" + r.left.size() + ")", FIELD, v -> listener.onSkip(refs(r.left), false)), high(10));
        if (Double.isNaN(page.balance) && page.sought) body.addView(text("لم أجد الرصيد في الصفحة الرئيسية. إن كان مخفيًا فأظهره، ثم أعد الفحص.", 13, DIM, false), wide(10));
        if (Double.isNaN(page.balance)) body.addView(wideButton("✏️ اكتب رصيد البنك وأقارنه", BLUE, v -> listener.onType(true)), high(12));
        recheck();
        if (!deep && (!r.extra.isEmpty() || Math.abs(r.older) >= StatementCheck.SMALL)) {
            body.addView(wideButton("🔍 ابحث في أيام أقدم", FIELD, v -> listener.onDeeper()), high(8));
            if (page.from != null) body.addView(text("غيّر أولًا تاريخ «De» في صفحة البنك إلى يوم أقدم.", 13, DIM, false), wide(3));
        }
        choices(r);
    }

    /** Why the two are not the same, in one line. */
    private String because(StatementCheck.Result r) {
        if (r.cause.size() == 1) return "السبب: عملية واحدة عندك ليست في البنك. هي وحدها تساوي الفرق.";
        if (r.cause.size() > 1) return "السبب: " + count(r.cause.size(), "", "عمليتان", "عمليات", "عملية") + " عندك ليست في البنك. مجموعها يساوي الفرق.";
        if (!r.twice.isEmpty() && Math.abs(r.older) < StatementCheck.SMALL && r.extra.isEmpty()) return "السبب: " + count(r.twice.size(), "عملية واحدة محسوبة", "عمليتان محسوبتان", "عمليات محسوبة", "عملية محسوبة") + " مرتين.";
        if (!r.extra.isEmpty() || !r.twice.isEmpty() || r.gone != 0) return "وجدت جزءًا من السبب، والباقي أقدم من هذه الصفحة.";
        return r.left.isEmpty() ? "السبب أقدم من هذه الصفحة: كل ما فيها مسجّل عندك." : "السبب ما تجاهلته، وشيء أقدم من هذه الصفحة.";
    }

    /** «+5,000» as one piece. */
    private String plus(double v) {
        return "\u2066" + (v < 0 ? "\u2212" : "+") + MoneyLineRules.plain(Math.abs(v)) + "\u2069";
    }

    private void part(LinearLayout box, String words, double v) {
        if (Math.abs(v) >= 0.5) box.addView(text(words + ": " + plus(v), 14, Color.WHITE, false), wide(3));
    }

    /** ⚖️ «أو أضغط عليه ليكون نفس الذي في البنك حالًا ليبدأ من جديد»: said in full, then written. */
    private void fix(StatementCheck.Result r) {
        double change = Math.round((r.bank - r.books) * 100) / 100d;
        banner("⚖️ يصير الرصيد " + his(r.bank), BLUE, (change < 0 ? "ينقص " : "يزيد ") + his(Math.abs(change)) + " في STAR NET، ويبدأ العدّ من جديد.");
        if (page.picture) body.addView(text("⚠️ قرأته من صورة الشاشة. تأكد أنه نفس الرقم في أعلى الصفحة.", 14, Color.WHITE, true), wide(8));
        if (!r.missing.isEmpty() || !r.left.isEmpty()) body.addView(text("⚠️ العمليات التي لم تُسجَّل تدخل في هذا الرصيد، ولا ينقص بها دين أي زبون. إن كانت دفعات زبائن فسجّلها أولًا.", 14, Color.WHITE, true), wide(8));
        if (!r.extra.isEmpty() || !r.twice.isEmpty()) body.addView(text("ما سجّلته على الزبائن يبقى كما هو. وإن جاء المال إلى حساب آخر لك، فصحّح العملية نفسها أولًا.", 14, Color.WHITE, false), wide(8));
        body.addView(text("يُكتب سطر واحد «مثل البنك» في كشف هذا الحساب في «حسابي»، وتستطيع حذفه.", 13, DIM, false), wide(8));
        body.addView(wideButton("✅ موافق، اجعله مثل البنك", BLUE, v -> listener.onFix(r.bank)), high(12));
        body.addView(wideButton("↩️ لا، ارجع", FIELD, v -> {
            fixing = false;
            draw();
        }), high(8));
    }

    /** ✏️ The balance was not on the page, nor on the bank's first page. */
    private void type() {
        boolean francs = "CFA".equals(page.unit);
        body.addView(text("اكتب رصيد " + ReceiptRead.bankLabel(page.bank) + " كما تراه في تطبيقه (" + (francs ? "فرانك" : "\u2066MRU\u2069") + "):", 15, Color.WHITE, true), wide(4));
        android.widget.EditText field = new android.widget.EditText(new android.view.ContextThemeWrapper(context, android.R.style.Theme_DeviceDefault));
        field.setKeyListener(android.text.method.DigitsKeyListener.getInstance("0123456789.,٠١٢٣٤٥٦٧٨٩٫"));
        field.setRawInputType(android.text.InputType.TYPE_CLASS_NUMBER | android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL);
        field.setGravity(Gravity.CENTER);
        field.setTextSize(18);
        field.setTextColor(Color.WHITE);
        field.setHint("0");
        field.setHintTextColor(DIM);
        field.setBackground(box(FIELD, 12, LINE));
        LinearLayout.LayoutParams at = wide(8);
        at.height = dp(52);
        body.addView(field, at);
        TextView means = text("", 14, DIM, true);
        body.addView(means, wide(4));
        field.addTextChangedListener(new android.text.TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(android.text.Editable s) {
                double v = typed(s.toString());
                means.setText(Double.isNaN(v) || checked == null ? "" : "= " + his(MoneyLineRules.receiptAmount(v, page.unit, checked.unit)));
            }
        });
        body.addView(wideButton("✅ قارن", BLUE, v -> {
            double printed = typed(field.getText().toString());
            if (Double.isNaN(printed)) means.setText("اكتب الرقم أولًا");
            else listener.onBalance(printed);
        }), high(10));
        body.addView(wideButton("↩️ ارجع", FIELD, v -> listener.onType(false)), high(8));
        field.requestFocus();
    }

    /** 0 is a balance too. */
    private static double typed(String words) {
        return words.trim().matches("[0٠]+") ? 0 : MoneyLineRules.number(words);
    }

    private void recheck() {
        body.addView(wideButton("🔄 أعد الفحص", FIELD, v -> listener.onReceipt()), high(8));
    }

    /** «من 30/12 14:20». */
    private String since() {
        long at = StatementRead.oldest(page);
        for (StatementRead.Op op : page.ops) if (op.at == at) return " من " + when(op.on);
        return "";
    }

    private static String when(String on) {
        return "\u2066" + on.substring(8, 10) + "/" + on.substring(5, 7) + (on.length() > 10 ? " " + on.substring(11, 16) : "") + "\u2069";
    }

    private static String count(int n, String one, String two, String few, String many) {
        return n == 1 ? one : n == 2 ? two : n + " " + (n <= 10 ? few : many);
    }

    private String his(double v) {
        return "\u2066" + MoneyLineRules.plain(v) + "\u2069 " + checked.unit;
    }

    private void balances(StatementCheck.Result r, boolean gap) {
        if (Double.isNaN(r.bank)) {
            if (waits && !Double.isNaN(page.balance)) body.addView(text("⏳ ما سجّلته الآن يدخل الحساب… تظهر المقارنة هنا وحدها.", 13, DIM, false), wide(8));
            return;
        }
        LinearLayout box = column();
        box.setBackground(box(FIELD, 14, LINE));
        box.setPadding(dp(12), dp(8), dp(12), dp(10));
        box.addView(text("🏦 في البنك: " + his(r.bank), 15, Color.WHITE, true));
        box.addView(text("📒 في STAR NET: " + his(r.books), 15, Color.WHITE, true), wide(3));
        double gapNow = Math.round((r.bank - r.books) * 100) / 100d;
        box.addView(text(Math.abs(gapNow) < 0.5 ? "✅ الرصيدان متطابقان" : (gapNow < 0 ? "🔻 البنك أقل بـ " : "🔺 البنك أكثر بـ ") + his(Math.abs(gapNow)), 15, Color.WHITE, true), wide(3));
        if (Math.abs(gapNow) >= 0.5 && !gap && !Double.isNaN(r.rest)) {
            box.addView(text("من أين جاء الفرق؟", 13, DIM, true), wide(6));
            part(box, "⬜ عمليات في البنك لم تُسجَّل", r.coming);
            part(box, "🧾 رسوم لم تُسجَّل", -r.feeSum);
            part(box, "📒 مسجّلة عندك وليست في البنك", r.alone);
            part(box, "✌️ محسوبة مرتين", r.doubled);
            part(box, "⛔ اختفت من البنك", r.gone);
            part(box, Math.abs(r.older) < StatementCheck.SMALL ? "▫️ فرق صغير" : "🕓 أقدم من هذه الصفحة", r.older);
        }
        // «هل سُحبت؟»
        boolean left = false;
        for (StatementRead.Op op : r.missing) left |= op.way <= 0;
        for (StatementRead.Op op : r.left) left |= op.way <= 0;
        if (gapNow <= -0.5 && !gap && !left && !page.picture) box.addView(text("لم يُسحب منه شيء غير مسجّل" + since() + ".", 13, DIM, false), wide(5));
        body.addView(box, wide(8));
    }

    /** «يجمع رسوم الكشف في سطر واحد، وبضغطة موافق تُسجَّل مصروفًا على حساب البنك». */
    private void fees(StatementCheck.Result r, boolean gap) {
        double old = gap ? Math.abs(r.rest) : 0;
        final double all = Math.round((r.feeSum + old) * 100) / 100d;
        LinearLayout box = column();
        box.setBackground(box(FIELD, 14, BLUE));
        box.setPadding(dp(12), dp(8), dp(12), dp(10));
        box.addView(text("🧾 رسوم البنك: " + his(all), 16, Color.WHITE, true));
        if (gap) box.addView(text(r.feeSum > 0 ? "منها " + his(old) + " فرق صغير من رسوم أيام سابقة." : "فرق صغير بين الرصيدين، غالبًا رسوم أيام سابقة.", 13, DIM, false), wide(3));
        box.addView(wideButton("✅ موافق، سجّلها مصروفًا", BLUE, v -> listener.onFees(all, refs(r.fees))), high(8));
        body.addView(box, wide(8));
    }

    private void missing(StatementCheck.Result r) {
        body.addView(text("اختر بالمربع ثم اضغط نوعها في الأسفل:", 14, Color.WHITE, true), wide(10));
        for (StatementRead.Op op : r.missing) {
            LinearLayout row = line();
            TextView tick = text(chosen.contains(op) ? "☑" : "☐", 26, Color.WHITE, true);
            tick.setGravity(Gravity.CENTER);
            row.addView(tick, new LinearLayout.LayoutParams(dp(48), dp(56)));
            LinearLayout card = column();
            card.setBackground(box(FIELD, 14, chosen.contains(op) ? Color.WHITE : LINE));
            card.setPadding(dp(12), dp(8), dp(12), dp(10));
            card.addView(text((op.way > 0 ? "⬇️ وصلت " : op.way < 0 ? "⬆️ خرجت " : "") + his(StatementCheck.amount(op, page, r.unit)), 16, Color.WHITE, true));
            card.addView(text(when(op.on) + (op.credit ? " · شحن رصيد" : "") + (op.who == null ? "" : " · " + (op.way > 0 ? "من " : "إلى ") + "\u2068" + op.who + "\u2069"), 13, DIM, false), wide(3));
            row.addView(card, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            row.setContentDescription("اختر " + MoneyLineRules.plain(op.amount));
            row.setOnClickListener(v -> {
                // what came and what left are not recorded together
                if (!chosen.isEmpty() && chosen.iterator().next().way != op.way) chosen.clear();
                if (!chosen.remove(op)) chosen.add(op);
                draw();
            });
            body.addView(row, wide(6));
        }
    }

    private void extra(StatementCheck.Result r) {
        body.addView(text("📒 في STAR NET ولم أجدها في الكشف:", 14, Color.WHITE, true), wide(12));
        for (int i = 0; i < Math.min(LISTED, r.extra.size()); i++) {
            org.json.JSONObject m = r.extra.get(i);
            doubt(m, r.why.get(m), r.cause.contains(m));
        }
        if (r.extra.size() > LISTED) body.addView(text("و" + (r.extra.size() - LISTED) + " غيرها.", 13, DIM, false), wide(4));
    }

    /** «أو يسألني عن عمليات»: one record of his that the bank does not show; a tap opens it in STAR NET. */
    private void doubt(org.json.JSONObject m, String why, boolean cause) {
        LinearLayout card = column();
        card.setBackground(box(FIELD, 14, cause ? ORANGE : LINE));
        card.setPadding(dp(12), dp(8), dp(12), dp(10));
        card.addView(text((m.optBoolean("in") ? "⬇️ " : "⬆️ ") + his(m.optDouble("v")) + " · \u2068" + m.optString("l") + "\u2069", 15, Color.WHITE, true));
        card.addView(text(when(m.optString("d")) + " · " + (why != null ? why : m.optBoolean("in") ? "هل وصل هذا المال إلى هذا الحساب فعلًا؟" : "هل خرج هذا المال من هذا الحساب فعلًا؟"), 13, DIM, false), wide(3));
        String route = m.optString("o");
        if (PhoneShortcuts.isRoute(route)) {
            card.addView(text("✏️ اضغط لتفتحها وتصحّحها", 13, Color.WHITE, true), wide(4));
            card.setOnClickListener(v -> listener.onRoute(route));
        }
        body.addView(card, wide(6));
    }

    private void twice(StatementCheck.Result r) {
        body.addView(text("✌️ محسوبة مرتين: كانت داخل آخر تصحيح للرصيد، ثم سجّلتها بعده:", 14, Color.WHITE, true), wide(12));
        for (int i = 0; i < Math.min(LISTED, r.twice.size()); i++) {
            org.json.JSONObject m = r.twice.get(i);
            body.addView(text((m.optBoolean("in") ? "⬇️ " : "⬆️ ") + his(m.optDouble("v")) + " · " + when(m.optString("d")) + " · \u2068" + m.optString("l") + "\u2069", 13, DIM, false), wide(4));
        }
        if (r.twice.size() > LISTED) body.addView(text("و" + (r.twice.size() - LISTED) + " غيرها.", 13, DIM, false), wide(4));
        body.addView(text("لا تحذفها، فهي دفعات صحيحة. اضغط «اجعله مثل البنك الآن».", 13, DIM, false), wide(4));
    }

    private static List<String> refs(java.util.Collection<StatementRead.Op> ops) {
        List<String> out = new ArrayList<>();
        for (StatementRead.Op op : ops) out.add(op.ref);
        return out;
    }

    /** What the chosen ones are: nothing is recorded before he says. */
    private void choices(StatementCheck.Result r) {
        chosen.retainAll(r.missing);
        if (chosen.isEmpty()) {
            // always in sight, under the list
            if (!Double.isNaN(r.bank) && Math.abs(r.bank - r.books) >= 0.5) foot.addView(wideButton("⚖️ اجعله مثل البنك الآن", BLUE, v -> {
                fixing = true;
                draw();
            }), high(8));
            return;
        }
        List<ReceiptRead.Receipt> list = new ArrayList<>();
        double sum = 0;
        for (StatementRead.Op op : chosen) {
            list.add(StatementCheck.receipt(op, page));
            sum += StatementCheck.amount(op, page, r.unit);
        }
        int way = chosen.iterator().next().way;
        foot.addView(text("☑️ " + count(list.size(), "عملية واحدة", "عمليتان", "عمليات", "عملية") + " · " + his(sum), 14, Color.WHITE, true), wide(8));
        if (way >= 0) buttons(foot, true, list);
        if (way <= 0) buttons(foot, false, list);
        LinearLayout last = line();
        last.addView(wideButton(way > 0 ? "🔁 من حساب آخر لي" : "🔁 إلى حساب آخر لي", FIELD, v -> listener.onMoney("move", list)), new LinearLayout.LayoutParams(0, dp(44), 3));
        LinearLayout.LayoutParams beside = new LinearLayout.LayoutParams(0, dp(44), 2);
        beside.setMarginStart(dp(6));
        last.addView(wideButton("🙈 تجاهل", FIELD, v -> listener.onSkip(refs(chosen), true)), beside);
        foot.addView(last, wide(6));
    }

    /** What is printed on it. */
    private void facts() {
        LinearLayout facts = column();
        facts.setBackground(box(FIELD, 14, LINE));
        facts.setPadding(dp(12), dp(8), dp(12), dp(10));
        facts.addView(text(receipt.amount > 0 ? money(receipt.amount, receipt.unit) : "⚠️ المبلغ غير مقروء", 20, Color.WHITE, true));
        String his = inOuguiya(receipt.amount, receipt.unit);
        if (!his.isEmpty()) facts.addView(text(his, 14, DIM, true), wide(1));
        String bank = ReceiptRead.bankLabel(receipt.bank);
        if (!bank.isEmpty()) facts.addView(text("🏦 " + bank, 14, Color.WHITE, false), wide(3));
        if (receipt.ref != null) facts.addView(text(MasrviRead.marked(receipt.ref) ? "🔢 بلا رقم عملية" : "🔢 \u2066" + receipt.ref + "\u2069", 14, Color.WHITE, false), wide(3));
        if (receipt.on != null) facts.addView(text("📅 \u2066" + receipt.on.replace('T', ' ') + "\u2069", 14, Color.WHITE, false), wide(3));
        if (receipt.from != null) facts.addView(text("📤 المرسل \u2066" + receipt.from + "\u2069", 14, Color.WHITE, false), wide(3));
        if (receipt.to != null) facts.addView(text("👤 المستلم \u2066" + receipt.to.replaceFirst("^222(?=\\d{8}$)", "") + "\u2069" + (known.mine ? " · ✅ أنت" : ""), 14, Color.WHITE, false), wide(3));
        else if (receipt.name != null || (known.mine && receipt.letters != null)) facts.addView(text("👤 المستلم " + (receipt.name == null ? "" : "\u2068" + receipt.name + "\u2069") + (known.mine ? " · ✅ أنت" : ""), 14, Color.WHITE, false), wide(3));
        else if (!receipt.in) facts.addView(text("👤 لم أقرأ المستلم. تأكد أنه رقمك", 14, Color.WHITE, false), wide(3));
        if (known.came != null) facts.addView(text("📥 " + known.came, 14, Color.WHITE, false), wide(3));
        body.addView(facts, wide(8));
    }

    /** «Notifications» and «Comptes» in the bank's app: many receipts on one page, he taps the one he means. */
    private void operations() {
        banner(receipt.ops.size() == 2 ? "🧾 عمليتان في الشاشة" : "🧾 " + receipt.ops.size() + (receipt.ops.size() > 10 ? " عملية" : " عمليات") + " في الشاشة", FIELD, place == null ? "اضغط العملية التي تريد فحصها." : "اختر بالمربع ما تريد تسجيله، أو اضغط العملية لفحصها وحدها.");
        if (place != null) pickers();
        for (int i = 0; i < receipt.ops.size(); i++) {
            ReceiptRead.Receipt op = receipt.ops.get(i);
            ReceiptDesk.Known k = i < knownOps.size() ? knownOps.get(i) : new ReceiptDesk.Known();
            LinearLayout card = column();
            card.setBackground(box(FIELD, 14, k.used != null ? RED : k.checked != null || k.asked != null ? ORANGE : LINE));
            card.setPadding(dp(12), dp(8), dp(12), dp(10));
            String way = op.credit ? "شحن رصيد" : op.in || k.mine ? "⬇️ وصلت" : k.left ? "⬆️ خرجت" : "";
            card.addView(text((op.amount > 0 ? money(op.amount, op.unit) : "المبلغ غير مقروء") + (way.isEmpty() ? "" : " · " + way), 16, Color.WHITE, true));
            String who = op.in || k.mine ? op.from : op.to;
            card.addView(text((op.on == null ? "" : "\u2066" + op.on.substring(8, 10) + "/" + op.on.substring(5, 7) + (op.on.length() > 10 ? " " + op.on.substring(11, 16) : "") + "\u2069 · ") + (who == null ? "" : (op.in || k.mine ? "من " : "إلى ") + "\u2066" + who + "\u2069"), 13, DIM, false), wide(3));
            String before = k.used != null ? k.used : k.asked != null ? k.asked : k.checked;
            if (before != null) card.addView(text("🔁 " + before, 13, Color.WHITE, true), wide(3));
            if (k.fake) card.addView(text("🔴 غالبًا مزوّر", 13, Color.WHITE, true), wide(3));
            card.setOnClickListener(v -> listener.onOperation(op));
            if (place == null) {
                body.addView(card, wide(8));
                continue;
            }
            LinearLayout row = line();
            row.addView(card, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            row.addView(tick(i), 0, new LinearLayout.LayoutParams(dp(48), dp(56)));
            body.addView(row, wide(8));
        }
        again();
        if (ticked.isEmpty()) return;
        List<ReceiptRead.Receipt> list = new java.util.ArrayList<>(ticked);
        double sum = 0;
        for (ReceiptRead.Receipt r : list) sum += r.amount;
        String his = inOuguiya(sum, list.get(0).unit);
        foot.addView(text("☑️ " + (list.size() == 1 ? "عملية واحدة" : list.size() == 2 ? "عمليتان" : list.size() + (list.size() > 10 ? " عملية" : " عمليات")) + " · " + money(sum, list.get(0).unit) + (his.isEmpty() ? "" : " " + his), 14, Color.WHITE, true), wide(8));
        buttons(foot, came(receipt.ops.indexOf(list.get(0))), list);
    }

    /** It came to one of his numbers. */
    private boolean came(int i) {
        return receipt.ops.get(i).in || (i < knownOps.size() && knownOps.get(i).mine);
    }

    /** Recorded before, forged, not as the bank says, or with no amount: not ticked. */
    private boolean canTick(int i) {
        ReceiptDesk.Known k = i < knownOps.size() ? knownOps.get(i) : new ReceiptDesk.Known();
        ReceiptRead.Receipt op = receipt.ops.get(i);
        return op.ref != null && op.amount > 0 && k.used == null && !k.fake && k.bankAmount == 0;
    }

    private void pickers() {
        int in = 0;
        int out = 0;
        for (int i = 0; i < receipt.ops.size(); i++) {
            if (!canTick(i)) continue;
            if (came(i)) in++;
            else out++;
        }
        LinearLayout chips = line();
        boolean toHim = !ticked.isEmpty() && came(receipt.ops.indexOf(ticked.iterator().next()));
        if (in > 0) chips.addView(chip("⬇️ كل ما وصلني (" + in + ")", toHim && ticked.size() == in, GREEN, v -> tickAll(true)), gap());
        if (out > 0) chips.addView(chip("⬆️ كل ما خرج (" + out + ")", !toHim && ticked.size() == out && out > 0, ORANGE, v -> tickAll(false)), gap());
        if (in + out > 0) body.addView(scroll(chips), wide(8));
    }

    /** The same chip again: none. */
    private void tickAll(boolean came) {
        List<ReceiptRead.Receipt> all = new java.util.ArrayList<>();
        for (int i = 0; i < receipt.ops.size(); i++) if (came(i) == came && canTick(i)) all.add(receipt.ops.get(i));
        boolean had = ticked.size() == all.size() && ticked.containsAll(all);
        ticked.clear();
        if (!had) ticked.addAll(all);
        draw();
    }

    private View tick(int i) {
        ReceiptRead.Receipt op = receipt.ops.get(i);
        boolean can = canTick(i);
        TextView t = text(ticked.contains(op) ? "☑" : can ? "☐" : "·", 26, can ? Color.WHITE : DIM, true);
        t.setGravity(Gravity.CENTER);
        t.setContentDescription(can ? "اختر " + MoneyLineRules.plain(op.amount) : "لا يُسجَّل من هنا");
        if (can) t.setOnClickListener(v -> {
            // what came and what left are not recorded together
            if (!ticked.isEmpty() && came(receipt.ops.indexOf(ticked.iterator().next())) != came(i)) ticked.clear();
            if (!ticked.remove(op)) ticked.add(op);
            draw();
        });
        return t;
    }

    /** «= 28,000 أوقية»: the banks print the new ouguiya, he counts in the old one. */
    private static String inOuguiya(double amount, String unit) {
        double his = "MRU".equals(unit) ? MoneyLineRules.receiptAmount(amount, unit, "أوقية") : 0;
        return his > 0 ? "= \u2066" + MoneyLineRules.plain(his) + "\u2069 أوقية" : "";
    }

    /** What is known of each operation of a list page, in its order. */
    KlasPanel operationsKnown(List<ReceiptDesk.Known> list) {
        this.knownOps = list;
        return this;
    }

    /** The app opens on the customers with the amount ready (app/transfers). */
    static String payRoute(ReceiptRead.Receipt r) {
        return "/transfers?pay=" + android.net.Uri.encode(r.ref) + "&bank=" + r.bank + (r.amount > 0 ? "&amount=" + MoneyLineRules.plain(r.amount).replace(",", "") + "&unit=" + r.unit : "");
    }

    private static String money(double amount, String unit) {
        return "\u2066" + MoneyLineRules.plain(amount) + "\u2069 " + ("CFA".equals(unit) ? "فرانك" : "MRU".equals(unit) ? "MRU" : "");
    }

    private void again() {
        if (fromList) body.addView(wideButton("↩️ ارجع إلى القائمة", FIELD, v -> listener.onList()), high(8));
        body.addView(wideButton("🔄 أعد الفحص", FIELD, v -> listener.onReceipt()), high(8));
    }

    private void banner(String title, int color, String why) {
        LinearLayout b = column();
        b.setBackground(box(color, 14, color == FIELD ? LINE : color));
        b.setPadding(dp(12), dp(10), dp(12), dp(10));
        b.addView(text(title, 18, Color.WHITE, true));
        if (!why.isEmpty()) b.addView(text(why, 14, Color.WHITE, false), wide(4));
        body.addView(b, wide(4));
    }

    /** What «not checked before» is worth: how fresh the team's news are. */
    private String team() {
        if (!known.listed) return "⚠️ فحوص الفريق لم تصل إلى الزر بعد. افتح STAR NET مرة واحدة وانتظر دقيقتين.";
        String told = inTouch ? "" : "\nافتح STAR NET ليصل هذا الفحص إلى الفريق.";
        if (known.synced <= 0) return "حُفظ هذا الفحص." + told;
        long minutes = Math.max(0, (System.currentTimeMillis() - known.synced) / 60_000);
        return "آخر أخبار من الفريق " + (minutes < 2 ? "الآن" : minutes < 120 ? "قبل " + minutes + " دقيقة" : "قبل " + minutes / 60 + " ساعة. فحص زميل بعدها لا يظهر هنا") + told;
    }

    private void turn(boolean toDevices) {
        devicesShown = toDevices;
        draw();
    }

    private void turnedOff() {
        body.addView(text("كلاص لا يستطيع رؤية الشاشة بعد.", 16, Color.WHITE, true), wide(4));
        body.addView(text("اضغط الزر، ثم اختر «STAR NET» وشغّله. يقرأ الشاشة عندما تضغط عليه أنت. وعندما تكلّمه ليعمل، يرسل الشاشة إلى Claude بمفتاحك.", 14, DIM, false), wide(6));
        body.addView(wideButton("⚙️ شغّل رؤية الشاشة", BLUE, v -> listener.onTurnOn()), wide(10));
        body.addView(text("إن كان الخيار رماديًا أو قال «إعداد مقيَّد»: افتح معلومات التطبيق ← النقاط الثلاث ⋮ ← «السماح بالإعدادات المقيَّدة»، ثم أعد المحاولة.", 13, DIM, false), wide(12));
        body.addView(wideButton("ℹ️ معلومات التطبيق", FIELD, v -> listener.onAppInfo()), wide(6));
    }

    private void texts() {
        if (items == null || items.isEmpty()) {
            body.addView(text(photo ? "لم أجد في الصورة إيميلًا أو كودًا أو رقمًا." : "لا إيميل ولا كود ولا رقم هاتف في هذه الشاشة.", 15, Color.WHITE, true), wide(6));
            body.addView(text(photo || !ScreenPhoto.can() ? "حرّك الشاشة حتى يظهر ما تريده، ثم اضغط «كلاص» من جديد." : "إن كان مكتوبًا داخل صورة، اضغط «📷 صورة».", 14, DIM, false), wide(4));
            return;
        }
        for (ScreenRead.Item item : items) {
            LinearLayout row = line();
            row.setBackground(box(FIELD, 12, LINE));
            row.setPadding(dp(6), dp(4), dp(10), dp(4));
            TextView words = text(icon(item.kind) + "  " + ltr(item), 15, Color.WHITE, true);
            row.addView(words, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            row.addView(copy("📋 نسخ", item.text, BLUE), new LinearLayout.LayoutParams(dp(92), dp(44)));
            body.addView(row, wide(6));
        }
        if (items.size() > 1) body.addView(copy("📋 انسخ الكل", ScreenRead.all(items), FIELD), high(8));
        List<String> numbers = new ArrayList<>();
        for (ScreenRead.Item item : items) numbers.add(item.text);
        if (photo && PrintedCode.sure(numbers, codes)) body.addView(text("🔳 الرقم مأخوذ من المربع المطبوع نفسه، فهو مطابق.", 12, DIM, false), wide(8));
        else if (photo) body.addView(text("قُرئت من الصورة: راجع الحروف المتشابهة مثل O و0 قبل استعمالها.", 12, DIM, false), wide(8));
    }

    private void devices() {
        if (found == null) {
            body.addView(text("قائمة أجهزتك لم تصل إلى الزر بعد. افتح STAR NET مرة واحدة وانتظر دقيقتين.", 15, Color.WHITE, true), wide(6));
            return;
        }
        int shown = 0;
        for (JSONObject device : found.devices) {
            if (shown++ >= DeviceIndex.MOST) break;
            body.addView(device(device), wide(6));
        }
        if (found.devices.size() > DeviceIndex.MOST) body.addView(text("و" + (found.devices.size() - DeviceIndex.MOST) + " غيرها. ابحث عنها داخل STAR NET.", 13, DIM, false), wide(6));
        for (ScreenRead.Item item : found.unknown) {
            String key = ScreenRead.key(item);
            String trashed = found.trashed.get(key);
            if (trashed != null) {
                body.addView(text("🗑️ " + ltr(item) + "\nمحذوف: «\u2068" + trashed + "\u2069» في سلة المحذوفات", 14, DIM, true), wide(8));
                continue;
            }
            List<JSONObject> close = found.close.get(key);
            body.addView(text("❔ " + ltr(item) + (close == null ? "\nلم أجده في أجهزتك" : "\nلم أجده، لكن عندك إيميل يشبهه. راجع الحروف:"), 14, close == null ? DIM : Color.WHITE, true), wide(8));
            for (int i = 0; close != null && i < close.size(); i++) {
                JSONObject one = close.get(i);
                body.addView(wideButton("📡 \u2068" + one.optString("n") + "\u2069\n\u2066" + one.optString("mail") + "\u2069", FIELD, v -> listener.onRoute(one.optString("u"))), wide(6));
            }
            if (close == null) body.addView(wideButton("🔎 ابحث عنه داخل STAR NET", FIELD, v -> listener.onRoute("/?q=" + android.net.Uri.encode(item.text))), high(6));
        }
        if (!found.unknown.isEmpty()) body.addView(text("بحثت في " + found.searched + " جهازًا" + age(found.savedAt), 12, DIM, false), wide(8));
        if (found.devices.isEmpty() && found.unknown.isEmpty()) body.addView(text("لا إيميل ولا KIT ولا SN في هذه الشاشة لأبحث عنه.", 15, Color.WHITE, true), wide(6));
    }

    /** How old the list is: an old one explains a device added since on another phone. */
    private static String age(long savedAt) {
        long minutes = (System.currentTimeMillis() - savedAt) / 60_000;
        if (savedAt <= 0 || minutes < 0) return "";
        return " · آخر تحديث للقائمة " + (minutes < 2 ? "الآن" : minutes < 120 ? "قبل " + minutes + " دقيقة" : "قبل " + minutes / 60 + " ساعة. افتح STAR NET لتتحدث");
    }

    private View device(JSONObject device) {
        LinearLayout card = column();
        card.setBackground(box(FIELD, 14, GREEN));
        card.setPadding(dp(12), dp(10), dp(12), dp(10));
        card.addView(text("📡 " + device.optString("n"), 17, Color.WHITE, true));
        JSONArray lines = device.optJSONArray("l");
        for (int i = 0; lines != null && i < lines.length(); i++) card.addView(text(lines.optString(i), 14, Color.WHITE, false), wide(3));
        String renews = renewal(device.optString("r"));
        if (!renews.isEmpty()) card.addView(text(renews, 14, Color.parseColor("#FFD666"), true), wide(3));
        LinearLayout buttons = line();
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(46), 1);
        half.setMarginEnd(dp(6));
        buttons.addView(wideButton("🌐 افتح الجهاز", BLUE, v -> listener.onRoute("/?open=" + android.net.Uri.encode(device.optString("id")))), half);
        buttons.addView(wideButton("🗂️ بطاقته", LINE, v -> listener.onRoute(device.optString("u"))), new LinearLayout.LayoutParams(0, dp(46), 1));
        card.addView(buttons, wide(8));
        return card;
    }

    private static String renewal(String day) {
        String[] parts = day.split("-");
        if (parts.length != 3) return "";
        Calendar today = Calendar.getInstance();
        Calendar then = Calendar.getInstance();
        try {
            then.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1, Integer.parseInt(parts[2]), 12, 0, 0);
        } catch (NumberFormatException e) {
            return "";
        }
        today.set(Calendar.HOUR_OF_DAY, 12);
        today.set(Calendar.MINUTE, 0);
        today.set(Calendar.SECOND, 0);
        long left = Math.round((then.getTimeInMillis() - today.getTimeInMillis()) / 86_400_000d);
        return "📅 التجديد \u2066" + day + "\u2069 · " + ScreenRead.daysLabel(left);
    }

    private static String icon(String kind) {
        switch (kind) {
            case ScreenRead.MAIL: return "📧";
            case ScreenRead.KIT: return "📡";
            case ScreenRead.SERIAL: return "🔢";
            case ScreenRead.PHONE: return "📞";
            case ScreenRead.NAME: return "👤";
            default: return "🔑";
        }
    }

    private static String ltr(ScreenRead.Item item) {
        return ScreenRead.NAME.equals(item.kind) ? "\u2068" + item.text + "\u2069" : "\u2066" + item.text + "\u2069";
    }

    private TextView copy(String words, String what, int color) {
        final TextView t = wideButton(words, color, null);
        t.setOnClickListener(v -> {
            listener.onCopy(what);
            t.setText("✓ نُسخ");
            t.setBackground(box(GREEN, 10, GREEN));
            t.postDelayed(() -> {
                t.setText(words);
                t.setBackground(box(color, 10, color == FIELD ? LINE : color));
            }, 1500);
        });
        return t;
    }

    // ---- the pieces ----

    private TextView wideButton(String words, int color, View.OnClickListener tap) {
        TextView t = text(words, 14, Color.WHITE, true);
        t.setGravity(Gravity.CENTER);
        t.setMinHeight(dp(44));
        t.setPadding(dp(6), 0, dp(6), 0);
        t.setBackground(box(color, 10, color == FIELD ? LINE : color));
        if (tap != null) t.setOnClickListener(tap);
        return t;
    }

    private TextView chip(String words, boolean on, int color, View.OnClickListener tap) {
        TextView t = text(words, 13, Color.WHITE, true);
        t.setGravity(Gravity.CENTER);
        t.setSingleLine(true);
        t.setPadding(dp(8), 0, dp(8), 0);
        t.setMinHeight(dp(40));
        t.setSelected(on);
        t.setBackground(box(on ? color : FIELD, 20, on ? Color.WHITE : color == GREEN ? GREEN : LINE));
        t.setOnClickListener(tap);
        return t;
    }

    private TextView text(String words, float size, int color, boolean bold) {
        TextView t = new TextView(context);
        t.setText(words);
        t.setTextSize(Math.max(10.5f, size * SMALL));
        // read over whatever is behind it
        t.setShadowLayer(3f, 0, 1f, Color.BLACK);
        t.setTextColor(color);
        t.setTextDirection(View.TEXT_DIRECTION_RTL);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private GradientDrawable box(int color, float radius, int edge) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(radius));
        g.setStroke(dp(1), edge);
        return g;
    }

    private LinearLayout column() {
        LinearLayout l = new LinearLayout(context);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    private LinearLayout line() {
        LinearLayout l = new LinearLayout(context);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }

    private HorizontalScrollView scroll(View inside) {
        HorizontalScrollView s = new HorizontalScrollView(context);
        s.setHorizontalScrollBarEnabled(false);
        s.addView(inside);
        return s;
    }

    private LinearLayout.LayoutParams wide(float above) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(above);
        return p;
    }

    private LinearLayout.LayoutParams high(float above) {
        LinearLayout.LayoutParams p = wide(above);
        p.height = dp(44);
        return p;
    }

    private LinearLayout.LayoutParams gap() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(40));
        p.setMarginEnd(dp(5));
        return p;
    }
}
