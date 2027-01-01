package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 🖼️ «أرسل له كشف حسابه» over any app, right after an operation he wrote there is in the books (his Jan 1 2027 ask). The app's background page says who
 * it goes to and makes the picture (lib/moneyLineRun.ts); a tap opens that WhatsApp chat with it attached - he presses send himself. Tapped before the
 * picture came, it waits for it a little, then STAR NET opens on the same offer. One at a time, and it goes by itself. Main thread only.
 * Never FLAG_SECURE. Nothing is logged.
 */
final class StatementOffer {

    static final long SHOW_MS = 25_000L;
    static final long WAIT_MS = 12_000L;
    /** A picture is kept this long: WhatsApp reads it after he chose, and a new one never takes the place of another customer's. */
    private static final long KEEP_MS = 24 * 60 * 60_000L;
    private static final String FILE = "offer-";

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static StatementOffer live;

    private final Context context;
    private final String id;
    private final String name;
    private final JSONArray sends;
    private final String route;
    private final Runnable over = this::close;
    private final Runnable late = this::openApp;
    private LinearLayout card;
    private File picture;
    /** The number he chose ("" = none), while the picture is still being made; null = he chose nothing. */
    private String chosen;
    private String app;

    private StatementOffer(Context context, JSONObject offer) {
        this.context = context;
        id = offer.optString("id");
        name = offer.optString("name");
        sends = offer.optJSONArray("sends") == null ? new JSONArray() : offer.optJSONArray("sends");
        route = offer.optString("route");
    }

    /** `offer` = {id, name, sends: [{label, phone?}], route}. Any thread. */
    static void show(Context context, JSONObject offer) {
        final Context app = context.getApplicationContext();
        MAIN.post(() -> {
            if (live != null) live.close();
            if (!FloatingAssistantService.canOverlay(app)) return;
            StatementOffer one = new StatementOffer(app, offer);
            if (one.sends.length() > 0 && one.open()) live = one;
        });
    }

    /** The picture of that offer, or null: it could not be made. Any thread. */
    static void picture(Context context, String id, String base64) {
        final File made = base64 == null || base64.isEmpty() ? null : keep(context.getApplicationContext(), base64);
        MAIN.post(() -> {
            if (live == null || !live.id.equals(id)) return;
            live.picture = made;
            if (live.chosen == null) return;
            if (made == null) live.openApp();
            else live.send();
        });
    }

    static void hide() {
        MAIN.post(() -> {
            if (live != null) live.close();
        });
    }

    private static File keep(Context context, String base64) {
        try {
            File dir = new File(context.getCacheDir(), "starnet_share");
            if (!dir.exists() && !dir.mkdirs()) return null;
            File[] old = dir.listFiles((d, n) -> n.startsWith(FILE));
            for (int i = 0; old != null && i < old.length; i++) if (System.currentTimeMillis() - old[i].lastModified() > KEEP_MS) old[i].delete();
            File file = File.createTempFile(FILE, ".png", dir);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(base64, Base64.DEFAULT));
            }
            return file;
        } catch (IOException | IllegalArgumentException e) {
            return null;
        }
    }

    // ---- the bar ----

    private boolean open() {
        card = new LinearLayout(context);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        card.setPadding(dp(14), dp(10), dp(14), dp(14));
        card.setBackground(box(Color.parseColor("#F20B1B33"), dp(18), Color.parseColor("#2EE59D")));
        offer();
        WindowManager.LayoutParams at = new WindowManager.LayoutParams(
            context.getResources().getDisplayMetrics().widthPixels - dp(20),
            WindowManager.LayoutParams.WRAP_CONTENT,
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT);
        at.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        at.y = dp(76);
        try {
            windows().addView(card, at);
        } catch (RuntimeException refused) {
            card = null; // the permission was taken back meanwhile
            return false;
        }
        MAIN.postDelayed(over, SHOW_MS);
        return true;
    }

    private void offer() {
        head("✅ سُجّلت · " + name);
        for (int i = 0; i < sends.length(); i++) {
            final JSONObject to = sends.optJSONObject(i);
            if (to != null) card.addView(button(to.optString("label"), v -> choose(to.optString("phone"))), tall());
        }
    }

    private void head(String words) {
        card.removeAllViews();
        LinearLayout top = new LinearLayout(context);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = text(words, 15);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        top.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        TextView x = text("✕", 18);
        x.setGravity(Gravity.CENTER);
        x.setContentDescription("إغلاق");
        x.setOnClickListener(v -> close());
        top.addView(x, new LinearLayout.LayoutParams(dp(44), dp(44)));
        card.addView(top);
    }

    private void choose(String phone) {
        chosen = phone;
        String saved = WhatsAppChoice.get(context);
        if ("ask".equals(saved) && WhatsAppChoice.installed(context, WhatsAppShare.PACKAGES[0]) && WhatsAppChoice.installed(context, WhatsAppShare.PACKAGES[1])) {
            // 💬 his Nov 27 2026 choice: two WhatsApps and none saved → asked by name
            chosen = null;
            MAIN.removeCallbacks(over);
            MAIN.postDelayed(over, SHOW_MS);
            head("💬 أي واتساب؟");
            card.addView(button("💬 واتساب", v -> go(phone, "personal")), tall());
            card.addView(button("💼 واتساب الأعمال", v -> go(phone, "business")), tall());
            return;
        }
        go(phone, saved);
    }

    private void go(String phone, String which) {
        chosen = phone;
        app = which;
        MAIN.removeCallbacks(over);
        if (picture != null) {
            send();
            return;
        }
        head("⏳ جارِ تجهيز الصورة…");
        MAIN.postDelayed(late, WAIT_MS);
    }

    private void send() {
        File file = picture;
        String phone = chosen;
        String which = app;
        close();
        try {
            Uri uri = androidx.core.content.FileProvider.getUriForFile(context, context.getPackageName() + CaptureFileProvider.AUTHORITY_SUFFIX, file);
            Intent send = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            String jid = WhatsAppShare.jid(phone);
            for (String pkg : WhatsAppShare.packagesFor(which)) {
                Intent direct = new Intent(send).setPackage(pkg);
                if (jid != null) direct.putExtra("jid", jid);
                if (direct.resolveActivity(context.getPackageManager()) == null) continue;
                context.startActivity(direct);
                return;
            }
            context.startActivity(Intent.createChooser(send, "أرسل الكشف").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException refused) {
            Toast.makeText(context, "تعذّر فتح واتساب", Toast.LENGTH_LONG).show();
        }
    }

    /** No picture here: STAR NET shows the same offer and makes it itself. */
    private void openApp() {
        close();
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (open == null) return;
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra(PhoneShortcuts.EXTRA_ROUTE, route);
        try {
            context.startActivity(open);
        } catch (RuntimeException refused) {
            Toast.makeText(context, "افتح STAR NET لإرسال الكشف", Toast.LENGTH_LONG).show();
        }
    }

    private void close() {
        MAIN.removeCallbacks(over);
        MAIN.removeCallbacks(late);
        if (live == this) live = null;
        if (card == null) return;
        try {
            windows().removeView(card);
        } catch (IllegalArgumentException gone) {
            // already away
        }
        card = null;
    }

    // ---- pieces ----

    private WindowManager windows() {
        return (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
    }

    private int dp(float v) {
        return Math.round(v * context.getResources().getDisplayMetrics().density);
    }

    private TextView text(String words, int size) {
        TextView t = new TextView(context);
        t.setText(words);
        t.setTextSize(size);
        t.setTextColor(Color.WHITE);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private TextView button(String words, View.OnClickListener tap) {
        TextView b = text(words, 16);
        b.setGravity(Gravity.CENTER);
        b.setPadding(dp(8), 0, dp(8), 0);
        b.setBackground(box(Color.parseColor("#0E7A3D"), dp(12), 0));
        b.setOnClickListener(tap);
        return b;
    }

    private LinearLayout.LayoutParams tall() {
        LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(50));
        at.topMargin = dp(6);
        return at;
    }

    private GradientDrawable box(int color, float round, int edge) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(round);
        if (edge != 0) g.setStroke(dp(1), edge);
        return g;
    }
}
