package com.starnetbroser.localbrowser;

import android.app.Activity;
import android.app.Dialog;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.os.PersistableBundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.TimeZone;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 💳 «أضف البطاقة لهذا الجهاز» as a sheet from the bottom (his Dec 26 2026 ask): the last used cards on top, the
 * rarely used ones folded under «بطاقات أخرى» (CardPickList), and «👁 المعلومات» on each card - every part of it
 * with its own «نسخ». A tap on a card adds it to the device, as before. Card data stays on this screen: never logged,
 * and what is copied is marked sensitive, so the phone doesn't show it in its «copied» preview.
 */
final class CardFillSheet {

    interface Listener {
        void onPick(CardFillStore.Card card);

        /** One part of a card is on the clipboard. */
        void onCopy(CardFillStore.Card card, String value, boolean isNumber);

        void onClosed();
    }

    private final Activity activity;
    private final List<CardFillStore.Card> cards;
    private final Listener listener;
    private final boolean dark;
    private final int ink;
    private final int muted;
    private final int surface;
    private final int raised;
    private final int line;
    private final int accent;
    private final int accentSoft;
    private Dialog dialog;
    private LinearLayout page;
    private ScrollView scroll;
    private boolean unfolded;

    CardFillSheet(Activity activity, List<CardFillStore.Card> cards, Listener listener) {
        this.activity = activity;
        this.cards = cards;
        this.listener = listener;
        dark = (activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        ink = dark ? 0xFFF1F5F9 : 0xFF0F172A;
        muted = dark ? 0xFF9AA8BC : 0xFF5B6B82;
        surface = dark ? 0xFF111827 : 0xFFFFFFFF;
        raised = dark ? 0xFF1B2536 : 0xFFF4F7FB;
        line = dark ? 0xFF2C3A50 : 0xFFDDE5EF;
        accent = dark ? 0xFF7DB2FF : 0xFF1D5FD1;
        accentSoft = dark ? 0xFF1E3357 : 0xFFE3EEFF;
    }

    void show() {
        dialog = new Dialog(activity);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setContentView(content());
        dialog.setOnDismissListener(d -> listener.onClosed());
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setGravity(Gravity.BOTTOM);
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            window.setWindowAnimations(android.R.style.Animation_InputMethod);
            // the box he tapped opened the keyboard - it must not cover the list
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        }
        dialog.show();
    }

    /** The whole sheet, on its list. */
    View content() {
        int maxHeight = Math.round(activity.getResources().getDisplayMetrics().heightPixels * 0.82f);
        scroll = new ScrollView(activity) {
            @Override
            protected void onMeasure(int widthSpec, int heightSpec) {
                super.onMeasure(widthSpec, MeasureSpec.makeMeasureSpec(maxHeight, MeasureSpec.AT_MOST));
            }
        };
        float r = dp(22);
        GradientDrawable background = new GradientDrawable();
        background.setColor(surface);
        background.setCornerRadii(new float[] { r, r, r, r, 0, 0, 0, 0 });
        scroll.setBackground(background);
        page = column();
        page.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        page.setPadding(dp(16), dp(16), dp(16), dp(20));
        scroll.addView(page);
        // the phone's own bottom bar never covers the last card
        scroll.setOnApplyWindowInsetsListener((v, insets) -> {
            page.setPadding(dp(16), dp(16), dp(16), dp(20) + insets.getSystemWindowInsetBottom());
            return insets;
        });
        showList();
        return scroll;
    }

    private void showList() {
        page.removeAllViews();
        page.addView(header("💳 أضف البطاقة لهذا الجهاز", "اضغط البطاقة فيضيفها التطبيق وحده", null));
        long now = System.currentTimeMillis();
        Calendar today = Calendar.getInstance();
        List<CardPickList.Row> rows = new ArrayList<>();
        for (int i = 0; i < cards.size(); i++) {
            CardFillStore.Card c = cards.get(i);
            JSONObject d = details(c);
            boolean expired = CardPickList.isExpired(d.optString("expMonth"), d.optString("expYear"), today.get(Calendar.YEAR), today.get(Calendar.MONTH) + 1);
            rows.add(new CardPickList.Row(i, c.usedAt, c.devices, expired));
        }
        CardPickList.Split split = CardPickList.split(rows, now);
        for (CardPickList.Row row : split.top) page.addView(cardRow(row, now), below(10));
        if (split.rest.isEmpty()) return;
        LinearLayout more = column();
        TextView fold = text("", 14, accent, true);
        centered(fold);
        fold.setMinHeight(dp(48));
        fold.setBackground(pressable(surface, 14, line));
        Runnable draw = () -> {
            fold.setText((unfolded ? "▴ إخفاء البطاقات الأخرى" : "▾ بطاقات أخرى") + " (" + split.rest.size() + ")");
            more.setVisibility(unfolded ? View.VISIBLE : View.GONE);
        };
        fold.setOnClickListener(v -> {
            unfolded = !unfolded;
            draw.run();
        });
        for (CardPickList.Row row : split.rest) more.addView(cardRow(row, now), below(10));
        page.addView(fold, below(12));
        page.addView(more);
        draw.run();
    }

    private View cardRow(CardPickList.Row row, long now) {
        CardFillStore.Card card = cards.get(row.index);
        JSONObject d = details(card);
        LinearLayout box = line();
        box.setGravity(Gravity.CENTER_VERTICAL);
        box.setPadding(dp(14), dp(10), dp(10), dp(10));
        box.setBackground(pressable(raised, 16, line));

        LinearLayout words = column();
        words.addView(text(card.name, 16, ink, true));
        LinearLayout numbers = line();
        String number = d.optString("number");
        numbers.addView(latin("•••• " + number.substring(Math.max(0, number.length() - 4)), 15, ink));
        TextView expiry = latin(expiry(d), 13, muted);
        numbers.addView(expiry, beside(12));
        if (row.expired) numbers.addView(text("منتهية", 12, dark ? 0xFFFF9A9A : 0xFFB42318, true), beside(8));
        words.addView(numbers, below(2));
        String used = CardPickList.usedText(card.usedAt, now, TimeZone.getDefault().getOffset(now));
        String devices = CardPickList.devicesText(card.devices);
        if (used != null || devices != null) {
            words.addView(text(used == null ? devices : devices == null ? used : used + " · " + devices, 12, muted, false), below(2));
        }
        box.addView(words, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

        TextView info = button("👁 المعلومات");
        info.setContentDescription("معلومات البطاقة " + card.name);
        info.setOnClickListener(v -> showDetails(card));
        box.addView(info, beside(8));
        box.setOnClickListener(v -> pick(card));
        return box;
    }

    private void showDetails(CardFillStore.Card card) {
        page.removeAllViews();
        page.addView(header(card.name, "اضغط «نسخ» بجانب ما تريد", this::showList));
        JSONObject d = details(card);
        String number = d.optString("number");
        field(card, "رقم البطاقة", CardPickList.grouped(number), number);
        field(card, "الاسم على البطاقة", d.optString("name"), d.optString("name"));
        field(card, "تاريخ الانتهاء", expiry(d), expiry(d));
        field(card, "رمز الأمان (CVV)", d.optString("cvc"), d.optString("cvc"));
        field(card, "الرمز البريدي", d.optString("postal"), d.optString("postal"));
        field(card, "العنوان", d.optString("address"), d.optString("address"));
        String dni = d.optString("dni");
        if (!d.optString("taxId").equals(dni)) field(card, "الجواز / الرقم الضريبي", d.optString("taxId"), d.optString("taxId"));
        field(card, "خانة DNI", dni, dni);
        TextView add = text("💳 أضف هذه البطاقة لهذا الجهاز", 16, dark ? 0xFF0B1220 : Color.WHITE, true);
        centered(add);
        add.setMinHeight(dp(52));
        add.setBackground(pressable(accent, 16, accent));
        add.setOnClickListener(v -> pick(card));
        page.addView(add, below(16));
        scroll.scrollTo(0, 0);
    }

    /** One part of the card and its «نسخ»; an empty part has no line. */
    private void field(CardFillStore.Card card, String title, String shown, String copied) {
        if (shown.trim().isEmpty()) return;
        LinearLayout box = line();
        box.setGravity(Gravity.CENTER_VERTICAL);
        box.setPadding(dp(14), dp(8), dp(10), dp(8));
        GradientDrawable background = new GradientDrawable();
        background.setColor(raised);
        background.setCornerRadius(dp(14));
        box.setBackground(background);
        LinearLayout words = column();
        words.addView(text(title, 12, muted, false));
        TextView value = text(shown, 17, ink, true);
        value.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG_LTR);
        words.addView(value, below(1));
        box.addView(words, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView copy = button("نسخ");
        copy.setContentDescription("نسخ " + title);
        copy.setOnClickListener(v -> {
            if (!copy(copied)) return;
            listener.onCopy(card, copied, copied.equals(details(card).optString("number")));
            copy.setText("✓ نُسخ");
            copy.postDelayed(() -> copy.setText("نسخ"), 2000);
        });
        box.addView(copy, beside(8));
        page.addView(box, below(8));
    }

    private boolean copy(String value) {
        try {
            ClipData clip = ClipData.newPlainText("card", value);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                PersistableBundle extras = new PersistableBundle();
                // ClipDescription.EXTRA_IS_SENSITIVE (Android 13); older phones ignore it
                extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
                ClipDescription description = clip.getDescription();
                description.setExtras(extras);
            }
            ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
            clipboard.setPrimaryClip(clip);
            return true;
        } catch (RuntimeException e) {
            Toast.makeText(activity, "تعذّر النسخ", Toast.LENGTH_SHORT).show();
            return false;
        }
    }

    private void pick(CardFillStore.Card card) {
        if (dialog != null) dialog.dismiss();
        listener.onPick(card);
    }

    // ---- pieces ----

    /** Title and a line under it; ✕, and «رجوع» when there is somewhere to go back to. */
    private View header(String title, String hint, Runnable back) {
        LinearLayout box = line();
        box.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout words = column();
        words.addView(text(title, 18, ink, true));
        words.addView(text(hint, 13, muted, false), below(2));
        box.addView(words, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (back != null) {
            TextView button = button("رجوع");
            button.setOnClickListener(v -> back.run());
            box.addView(button, beside(8));
        }
        TextView close = button("✕");
        close.setContentDescription("إغلاق");
        close.setOnClickListener(v -> {
            if (dialog != null) dialog.dismiss();
        });
        box.addView(close, beside(8));
        return box;
    }

    private TextView button(String label) {
        TextView v = text(label, 13, accent, true);
        centered(v);
        v.setMaxLines(1);
        v.setMinHeight(dp(44));
        v.setMinWidth(dp(44));
        v.setPadding(dp(12), 0, dp(12), 0);
        v.setBackground(pressable(accentSoft, 12, accentSoft));
        return v;
    }

    /** Starts at the right whatever its language: an Arabic name and a Latin one line up. */
    private TextView text(String value, int sp, int color, boolean bold) {
        TextView v = new TextView(activity);
        v.setText(value);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        v.setTextColor(color);
        v.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        if (bold) v.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return v;
    }

    private static void centered(TextView v) {
        v.setTextAlignment(View.TEXT_ALIGNMENT_CENTER);
        v.setGravity(Gravity.CENTER);
    }

    private TextView latin(String value, int sp, int color) {
        TextView v = text(value, sp, color, false);
        v.setTextDirection(View.TEXT_DIRECTION_LTR);
        v.setMaxLines(1);
        return v;
    }

    private RippleDrawable pressable(int fill, int radius, int stroke) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(fill);
        shape.setCornerRadius(dp(radius));
        shape.setStroke(dp(1), stroke);
        return new RippleDrawable(ColorStateList.valueOf(dark ? 0x33FFFFFF : 0x22000000), shape, null);
    }

    private LinearLayout column() {
        LinearLayout v = new LinearLayout(activity);
        v.setOrientation(LinearLayout.VERTICAL);
        return v;
    }

    private LinearLayout line() {
        LinearLayout v = new LinearLayout(activity);
        v.setOrientation(LinearLayout.HORIZONTAL);
        v.setGravity(Gravity.CENTER_VERTICAL);
        return v;
    }

    private LinearLayout.LayoutParams below(int top) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(top);
        return p;
    }

    private LinearLayout.LayoutParams beside(int start) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.setMarginStart(dp(start));
        return p;
    }

    private static String expiry(JSONObject d) {
        return d.optString("expMonth") + "/" + d.optString("expYear");
    }

    private static JSONObject details(CardFillStore.Card card) {
        try {
            return new JSONObject(card.payload);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
