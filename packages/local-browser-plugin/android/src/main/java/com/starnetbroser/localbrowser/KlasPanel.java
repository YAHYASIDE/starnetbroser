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

        void onPhoto();

        void onTurnOn();

        void onAppInfo();

        void onClose();
    }

    private static final int CARD = Color.parseColor("#F50F1630");
    private static final int FIELD = Color.parseColor("#1B2547");
    private static final int LINE = Color.parseColor("#33406B");
    private static final int DIM = Color.parseColor("#A9B5D3");
    private static final int BLUE = Color.parseColor("#2F7BF5");
    private static final int GREEN = Color.parseColor("#1E9E5A");

    private final Context context;
    private final Listener listener;
    private final float density;
    private LinearLayout tabs;
    private LinearLayout body;
    private boolean devicesShown;

    private List<ScreenRead.Item> items;
    private DeviceIndex.Found found;
    private boolean photo;
    private boolean off;
    private String busy;

    KlasPanel(Context context, Listener listener) {
        this.context = context;
        this.listener = listener;
        this.density = context.getResources().getDisplayMetrics().density;
    }

    /** The screen could not be read: Android has the reading switched off. */
    KlasPanel off() {
        off = true;
        return this;
    }

    KlasPanel busy(String words) {
        busy = words;
        return this;
    }

    /** `found` null = the devices' list has not come from the app yet. `photo`: read from the picture. */
    KlasPanel show(List<ScreenRead.Item> items, DeviceIndex.Found found, boolean photo) {
        this.items = items;
        this.found = found;
        this.photo = photo;
        return this;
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
        final int most = Math.round(context.getResources().getDisplayMetrics().heightPixels * 0.58f);
        ScrollView page = new ScrollView(context) {
            @Override
            protected void onMeasure(int width, int height) {
                super.onMeasure(width, MeasureSpec.makeMeasureSpec(most, MeasureSpec.AT_MOST));
            }
        };
        page.addView(body);
        card.addView(page, wide(6));
        root.addView(card);
        draw();
        return root;
    }

    private void draw() {
        tabs.removeAllViews();
        body.removeAllViews();
        boolean ready = busy == null && !off;
        int devices = found == null ? 0 : found.devices.size();
        if (ready) {
            tabs.addView(chip("النصوص " + (items == null ? 0 : items.size()), !devicesShown, BLUE, v -> turn(false)), gap());
            tabs.addView(chip("الأجهزة " + devices, devicesShown, devices > 0 ? GREEN : BLUE, v -> turn(true)), gap());
            if (ScreenPhoto.can()) tabs.addView(chip("📷 صورة", false, BLUE, v -> listener.onPhoto()), gap());
        }
        TextView talk = chip(ready ? "🎙️" : "🎙️ كلّمه", false, BLUE, v -> listener.onRoute("/?action=voice"));
        talk.setContentDescription("كلّم كلاص");
        tabs.addView(talk, gap());
        if (busy != null) body.addView(text(busy, 15, Color.WHITE, true), wide(6));
        else if (off) turnedOff();
        else if (devicesShown) devices();
        else texts();
    }

    private void turn(boolean toDevices) {
        devicesShown = toDevices;
        draw();
    }

    private void turnedOff() {
        body.addView(text("كلاص لا يستطيع رؤية الشاشة بعد.", 16, Color.WHITE, true), wide(4));
        body.addView(text("اضغط الزر، ثم اختر «STAR NET» وشغّله. يقرأ الشاشة فقط عندما تضغط عليه أنت، ولا يرسل ما يقرؤه إلى أي مكان.", 14, DIM, false), wide(6));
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
        if (photo) body.addView(text("قُرئت من الصورة: راجع الحروف المتشابهة مثل O و0 قبل استعمالها.", 12, DIM, false), wide(8));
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
