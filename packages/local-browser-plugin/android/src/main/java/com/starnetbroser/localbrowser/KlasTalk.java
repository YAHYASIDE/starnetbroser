package com.starnetbroser.localbrowser;

import android.content.Context;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.text.InputType;
import android.view.ContextThemeWrapper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 🎙️ Talking to «كلاص» over any app (his Dec 30 2026 «الهاتف كله أولًا»): a card at the top where he writes what he wants; while it works, one line
 * saying what it is doing with «⏹ أوقفه»; its question with «نعم / لا»; then its answer, with «↩️ تراجع» for what it recorded. Only while he writes does
 * this window take the keyboard - the rest of the time the app under it keeps it. Main thread only.
 */
final class KlasTalk {
    interface Listener {
        void onSay(String words);

        /** ➕ «إنشاء حساب»: a new Starlink account from what this screen says. */
        void onAccount();

        void onStop();

        void onAnswer(boolean yes);

        /** 💬 «رد عليه». */
        void onReply();

        /** 💬 What he tapped or wrote of a question, or the reply as he allows it. */
        void onChoose(String said);

        void onUndo(String id);

        void onClose();
    }

    private static final int CARD = Color.parseColor("#F70B1B36");
    private static final int FIELD = Color.parseColor("#1B2E4F");
    private static final int LINE = Color.parseColor("#37507F");
    private static final int BLUE = Color.parseColor("#2F7BF5");
    private static final int GREEN = Color.parseColor("#1E8E4F");
    private static final int RED = Color.parseColor("#C8372D");
    private static final int DIM = Color.parseColor("#B9C8E4");
    private static final String[] READY = { "سجّل هذا الزبون", "من هذا وكم عليه؟", "ماذا ترى؟" };

    private final Context context;
    private final WindowManager windows;
    private final Listener listener;
    private final float density;
    private View shown;
    private TextView doing;
    /** What he was writing when the window was drawn again. */
    private String draft = "";
    private String app = "";
    private String answer = "";
    private JSONArray undo = new JSONArray();

    KlasTalk(Context context, WindowManager windows, Listener listener) {
        this.context = new ContextThemeWrapper(context, android.R.style.Theme_DeviceDefault);
        this.windows = windows;
        this.listener = listener;
        density = context.getResources().getDisplayMetrics().density;
    }

    boolean isOpen() {
        return shown != null;
    }

    /** The line with «⏹ أوقفه» is what stands there. */
    boolean isWorking() {
        return shown != null && doing != null;
    }

    void close() {
        if (shown == null) return;
        try {
            windows.removeView(shown);
        } catch (IllegalArgumentException ignored) {
            // already gone
        }
        shown = null;
        doing = null;
    }

    /** Out of the picture / out of the way of a touch, for a moment. */
    void aside(boolean away) {
        if (shown != null) shown.setVisibility(away ? View.INVISIBLE : View.VISIBLE);
    }

    // ---- the four faces ----

    /** `app`: what is under it, in the phone's own words. */
    void write(String app) {
        this.app = app;
        LinearLayout card = card();
        card.addView(head(app.isEmpty() ? "🎙️ كلاص" : "🎙️ كلاص يرى \u2068" + app + "\u2069"));
        final EditText words = field(draft, 5);
        words.setHint("ماذا أعمل هنا؟ اكتب، أو تكلّم من 🎤 لوحة المفاتيح");
        words.addTextChangedListener(new android.text.TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(android.text.Editable s) {
                draft = s.toString();
            }
        });
        card.addView(words, wide(6));
        LinearLayout ready = line();
        ready.addView(chip("➕ إنشاء حساب", v -> account()), gap());
        ready.addView(chip("💬 رد عليه", v -> listener.onReply()), gap());
        for (String r : READY) ready.addView(chip(r, v -> say(r)), gap());
        HorizontalScrollView more = new HorizontalScrollView(context);
        more.setHorizontalScrollBarEnabled(false);
        more.addView(ready);
        card.addView(more, wide(8));
        card.addView(button("▶️ ابدأ", BLUE, v -> say(words.getText().toString())), high(8));
        put(card, true);
        keyboard(words);
    }

    private EditText field(String text, int lines) {
        EditText words = new EditText(context);
        words.setText(text);
        words.setHintTextColor(DIM);
        words.setTextColor(Color.WHITE);
        words.setTextSize(16);
        words.setMaxLines(lines);
        words.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        words.setSelection(text.length());
        words.setGravity(Gravity.TOP | Gravity.START);
        words.setPadding(dp(12), dp(10), dp(12), dp(10));
        words.setBackground(box(FIELD, 12, LINE));
        return words;
    }

    private void keyboard(EditText words) {
        words.requestFocus();
        words.postDelayed(() -> {
            InputMethodManager keys = (InputMethodManager) context.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (keys != null && words.isAttachedToWindow()) keys.showSoftInput(words, 0);
        }, 250);
    }

    private void say(String words) {
        String w = words.trim();
        if (w.isEmpty()) return;
        if (NewAccountRead.asked(w)) {
            account();
            return;
        }
        draft = "";
        listener.onSay(w);
    }

    private void account() {
        draft = "";
        listener.onAccount();
    }

    /** One line at the top: he watches the app under it. */
    void work(String step) {
        if (doing != null) {
            doing.setText(step);
            return;
        }
        LinearLayout card = card();
        LinearLayout row = line();
        TextView words = text("⏳ يفكّر…", 15, Color.WHITE, true);
        words.setText(step);
        words.setMaxLines(5);
        words.setEllipsize(android.text.TextUtils.TruncateAt.END);
        row.addView(words, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(dp(98), dp(46));
        at.setMarginStart(dp(8));
        row.addView(button("⏹ أوقفه", RED, v -> listener.onStop()), at);
        card.addView(row);
        put(card, false);
        doing = words;
    }

    void ask(String question) {
        LinearLayout card = card();
        card.addView(page(text(question, 16, Color.WHITE, true)));
        LinearLayout row = line();
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(50), 1);
        half.setMarginEnd(dp(8));
        row.addView(button("✅ نعم", GREEN, v -> listener.onAnswer(true)), half);
        row.addView(button("✋ لا", FIELD, v -> listener.onAnswer(false)), new LinearLayout.LayoutParams(0, dp(50), 1));
        card.addView(row, wide(10));
        card.addView(button("⏹ أوقف العمل كله", FIELD, v -> listener.onStop()), high(8));
        put(card, false);
    }

    // ---- 💬 «رد عليه» ----

    /** «ماذا نريد؟» and «متى أذكّرك؟»: `text` = where it stands; `other` = he may write his own words (empty = only the buttons). */
    void choose(String title, String text, JSONArray options, String other) {
        LinearLayout card = card();
        LinearLayout list = column();
        list.addView(text(title, 17, Color.WHITE, true));
        if (!text.isEmpty()) list.addView(text(text, 15, DIM, false), wide(4));
        for (int i = 0; i < options.length(); i++) {
            String o = options.optString(i);
            if (!o.isEmpty()) list.addView(option(o, v -> listener.onChoose(o)), wide(8));
        }
        card.addView(page(list));
        if (!other.isEmpty()) card.addView(button(other, FIELD, v -> own(title, text, options, other)), high(8));
        card.addView(button("⏹ أوقف العمل كله", FIELD, v -> listener.onStop()), high(8));
        put(card, false);
    }

    private void own(String title, String text, JSONArray options, String other) {
        LinearLayout card = card();
        card.addView(text(title, 16, Color.WHITE, true));
        EditText words = field("", 5);
        card.addView(words, wide(8));
        two(card, button("✅ تم", GREEN, v -> {
            String w = words.getText().toString().trim();
            if (!w.isEmpty()) listener.onChoose(w);
        }), button("↩️ رجوع", FIELD, v -> choose(title, text, options, other)));
        put(card, true);
        keyboard(words);
    }

    /** 📝 What a recipe ended with. */
    void note(String title, String words) {
        LinearLayout card = card();
        card.addView(head(title));
        card.addView(page(text(words, 15, Color.WHITE, false)), wide(4));
        put(card, false);
    }

    /** An important reply: its words, their Arabic, why it waits. */
    void draft(String reply, String arabic, String why) {
        LinearLayout card = card();
        LinearLayout list = column();
        list.addView(text("💬 أرسل هذا الرد؟", 17, Color.WHITE, true));
        list.addView(text("✋ " + why, 14, Color.parseColor("#FFC95C"), true), wide(2));
        TextView body = text(reply, 16, Color.WHITE, false);
        body.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
        body.setPadding(dp(10), dp(8), dp(10), dp(8));
        body.setBackground(box(FIELD, 12, LINE));
        list.addView(body, wide(8));
        if (!arabic.isEmpty() && !arabic.equals(reply)) list.addView(text("معناه: " + arabic, 15, DIM, false), wide(6));
        card.addView(page(list));
        two(card, button("✅ أرسله", GREEN, v -> listener.onChoose(reply)), button("✋ لا", FIELD, v -> listener.onAnswer(false)));
        card.addView(button("✏️ عدّله", FIELD, v -> change(reply, arabic, why)), high(8));
        put(card, false);
    }

    private void change(String reply, String arabic, String why) {
        LinearLayout card = card();
        card.addView(text("✏️ عدّل الرد", 16, Color.WHITE, true));
        EditText words = field(reply, 8);
        words.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
        card.addView(words, wide(8));
        two(card, button("✅ أرسله هكذا", GREEN, v -> {
            String w = words.getText().toString().trim();
            if (!w.isEmpty()) listener.onChoose(w);
        }), button("↩️ رجوع", FIELD, v -> draft(reply, arabic, why)));
        put(card, true);
        keyboard(words);
    }

    private void two(LinearLayout card, View first, View second) {
        LinearLayout row = line();
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(50), 1);
        half.setMarginEnd(dp(8));
        row.addView(first, half);
        row.addView(second, new LinearLayout.LayoutParams(0, dp(50), 1));
        card.addView(row, wide(10));
    }

    private TextView option(String words, View.OnClickListener tap) {
        TextView t = text(words, 16, Color.WHITE, true);
        t.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        t.setMinHeight(dp(48));
        t.setPadding(dp(14), dp(8), dp(14), dp(8));
        t.setBackground(box(FIELD, 12, BLUE));
        t.setOnClickListener(tap);
        return t;
    }

    /** `undo` = [{id, text}] of what it recorded in STAR NET. */
    void answer(String words, JSONArray undo) {
        answer = words;
        this.undo = undo == null ? new JSONArray() : undo;
        LinearLayout card = card();
        card.addView(head("🎙️ كلاص"));
        LinearLayout said = column();
        TextView body = text(answer, 16, Color.WHITE, false);
        body.setTextIsSelectable(false);
        said.addView(body);
        for (int i = 0; i < this.undo.length(); i++) {
            JSONObject act = this.undo.optJSONObject(i);
            if (act == null) continue;
            LinearLayout row = line();
            row.setBackground(box(FIELD, 12, LINE));
            row.setPadding(dp(10), dp(6), dp(6), dp(6));
            boolean back = act.optBoolean("undone");
            row.addView(text((back ? "↩️ تراجعت: " : "✅ ") + act.optString("text"), 14, back ? DIM : Color.WHITE, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            if (!back && act.optBoolean("can", true)) row.addView(button("↩️ تراجع", LINE, v -> listener.onUndo(act.optString("id"))), new LinearLayout.LayoutParams(dp(92), dp(44)));
            said.addView(row, wide(8));
        }
        card.addView(page(said), wide(4));
        card.addView(button("✍️ قل له شيئًا آخر", BLUE, v -> write(app)), high(10));
        put(card, false);
    }

    void undone(String id) {
        for (int i = 0; i < undo.length(); i++) {
            JSONObject act = undo.optJSONObject(i);
            if (act == null || !act.optString("id").equals(id)) continue;
            try {
                act.put("undone", true);
            } catch (org.json.JSONException impossible) {
                // a boolean always goes in
            }
        }
        answer(answer, undo);
    }

    // ---- the pieces ----

    private void put(View card, boolean typing) {
        close();
        android.util.DisplayMetrics m = context.getResources().getDisplayMetrics();
        int width = Math.min(m.widthPixels - dp(16), dp(440));
        int flags = WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | (typing ? 0 : WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
        WindowManager.LayoutParams at = new WindowManager.LayoutParams(
                width,
                WindowManager.LayoutParams.WRAP_CONTENT,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
                flags,
                PixelFormat.TRANSLUCENT);
        at.gravity = Gravity.TOP | Gravity.LEFT;
        at.x = (m.widthPixels - width) / 2;
        at.y = dp(32);
        at.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
        // it never reads its own words as part of the app
        card.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        try {
            windows.addView(card, at);
            shown = card;
        } catch (RuntimeException refused) {
            // the permission was taken back meanwhile
        }
    }

    private LinearLayout card() {
        LinearLayout card = column();
        card.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        card.setPadding(dp(12), dp(10), dp(12), dp(12));
        card.setBackground(box(CARD, 18, BLUE));
        return card;
    }

    private View head(String title) {
        LinearLayout head = line();
        TextView t = text(title, 16, Color.WHITE, true);
        t.setMaxLines(1);
        t.setEllipsize(android.text.TextUtils.TruncateAt.END);
        head.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView close = text("✕", 17, DIM, true);
        close.setGravity(Gravity.CENTER);
        close.setContentDescription("إغلاق");
        close.setOnClickListener(v -> listener.onClose());
        head.addView(close, new LinearLayout.LayoutParams(dp(44), dp(44)));
        return head;
    }

    private ScrollView page(View inside) {
        final int most = Math.round(context.getResources().getDisplayMetrics().heightPixels * 0.42f);
        ScrollView page = new ScrollView(context) {
            @Override
            protected void onMeasure(int width, int height) {
                super.onMeasure(width, MeasureSpec.makeMeasureSpec(most, MeasureSpec.AT_MOST));
            }
        };
        page.addView(inside);
        return page;
    }

    private TextView button(String words, int color, View.OnClickListener tap) {
        TextView t = text(words, 15, Color.WHITE, true);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(6), 0, dp(6), 0);
        t.setBackground(box(color, 12, color == FIELD ? LINE : color));
        t.setOnClickListener(tap);
        return t;
    }

    private TextView chip(String words, View.OnClickListener tap) {
        TextView t = text(words, 14, Color.WHITE, true);
        t.setGravity(Gravity.CENTER);
        t.setSingleLine(true);
        t.setPadding(dp(12), 0, dp(12), 0);
        t.setBackground(box(FIELD, 20, LINE));
        t.setOnClickListener(tap);
        return t;
    }

    private TextView text(String words, float size, int color, boolean bold) {
        TextView t = new TextView(context);
        t.setText(words);
        t.setTextSize(size);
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

    private LinearLayout.LayoutParams wide(float above) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(above);
        return p;
    }

    private LinearLayout.LayoutParams high(float above) {
        LinearLayout.LayoutParams p = wide(above);
        p.height = dp(48);
        return p;
    }

    private LinearLayout.LayoutParams gap() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(42));
        p.setMarginEnd(dp(6));
        return p;
    }

    private int dp(float v) {
        return Math.round(v * density);
    }
}
