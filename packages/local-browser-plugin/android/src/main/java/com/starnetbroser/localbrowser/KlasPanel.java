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
    private static final int RED = Color.parseColor("#C62F3E");
    private static final int ORANGE = Color.parseColor("#B8650A");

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
    private boolean fromList;
    /** 💬 There is a conversation to answer. */
    private boolean replies;
    /** The operations ticked on a list page: all that came to him, at first. */
    private final java.util.LinkedHashSet<ReceiptRead.Receipt> ticked = new java.util.LinkedHashSet<>();
    private LinearLayout foot;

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

    /** 💬 There may be a conversation under it (not STAR NET's own pages). */
    KlasPanel replies(boolean replies) {
        this.replies = replies;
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
    KlasPanel records(String place, boolean fromList) {
        this.place = place;
        this.fromList = fromList;
        for (int i = 0; place != null && i < receipt.ops.size(); i++) if (came(i) && canTick(i)) ticked.add(receipt.ops.get(i));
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
        boolean ready = busy == null && !off;
        int devices = found == null ? 0 : found.devices.size();
        if (ready) {
            tabs.addView(chip("النصوص " + (items == null ? 0 : items.size()), !devicesShown, BLUE, v -> turn(false)), gap());
            tabs.addView(chip("الأجهزة " + devices, devicesShown, devices > 0 ? GREEN : BLUE, v -> turn(true)), gap());
            if (ScreenPhoto.can()) tabs.addView(chip("📷 صورة", false, BLUE, v -> listener.onPhoto()), gap());
            tabs.addView(chip("🧾 إيصال", false, BLUE, v -> listener.onReceipt()), gap());
        }
        if (!ready) tabs.addView(chip("🎙️ كلّمه", false, BLUE, v -> listener.onRoute("/?action=voice")), gap());
        if (busy != null) body.addView(text(busy, 15, Color.WHITE, true), wide(6));
        else if (off) turnedOff();
        else if (devicesShown) devices();
        else texts();
        if (ready && replies) body.addView(wideButton("💬 رد عليه", GREEN, v -> listener.onReply()), high(12));
        if (ready) body.addView(wideButton("🎙️ قل له ماذا يعمل هنا", BLUE, v -> listener.onTalk()), high(12));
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
        else if (known.used != null) banner("🔁 مستعمل من قبل", RED, known.used + (known.checked == null ? "" : "\n" + known.checked) + warned);
        else if (known.checked != null) banner("🔁 فُحص من قبل", ORANGE, known.checked + "\nلم تُسجَّل به دفعة في STAR NET" + warned);
        else if (known.twin != null) banner("🟠 يشبه إيصالًا آخر", ORANGE, "رقمه في نفس الثانية مع إيصال آخر: " + known.twin + warned);
        else if (ReceiptRead.WARN.equals(verdict.level)) banner(verdict.old == 1 ? "🟠 إيصال أمس، ليس إيصال اليوم" : verdict.old > 1 ? "🟠 إيصال قديم: قبل " + ReceiptRead.days(verdict.old) : "🟠 انتبه قبل أن تقبله", ORANGE, why);
        else if (ReceiptRead.OK.equals(verdict.level)) banner("✅ سليم، ولم يُفحص من قبل", GREEN, why);
        else banner("ℹ️ لم يُفحص من قبل", BLUE, why);
        if (fake && known.used != null) body.addView(text("🔁 " + known.used, 14, Color.WHITE, true), wide(6));
        else if (fake && known.checked != null) body.addView(text("🔁 " + known.checked, 14, Color.WHITE, true), wide(6));

        facts();

        if (known.bank != null && known.bankAmount == 0) body.addView(text("🏦 " + known.bank, 14, Color.parseColor("#7BE0A6"), true), wide(8));
        else if (!fake) body.addView(text("وصول المال يثبته إشعار البنك، لا الصورة.", 13, DIM, false), wide(8));
        if (receipt.to != null && !known.mine && !known.left && !fake) body.addView(wideButton("✅ هذا رقمي أو حسابي", FIELD, v -> listener.onRoute("/transfers?mine=" + receipt.to)), high(8));
        if (!fake && known.bankAmount == 0 && known.used == null) record();
        again();
        body.addView(text(team(), 12, DIM, false), wide(8));
    }

    /** 💸 His Dec 31 2026 «إضافة المبلغ بعد الفحص إلى بنكيلي أو لزبون أو إزالته عن زبون»: came to him = off a customer's debt, or only into the bank; went to another = on a customer. */
    private void record() {
        if (place == null) {
            if (!known.left) body.addView(wideButton("💵 سجّل دفعة زبون", GREEN, v -> listener.onRoute(payRoute(receipt))), high(8));
            return;
        }
        List<ReceiptRead.Receipt> one = java.util.Collections.singletonList(receipt);
        boolean to = known.mine || receipt.in;
        boolean away = !to && (known.left || receipt.to != null);
        if (!away) buttons(body, true, one);
        if (!to && away) buttons(body, false, one);
    }

    private void buttons(LinearLayout where, boolean came, List<ReceiptRead.Receipt> list) {
        boolean many = list.size() > 1;
        if (came) {
            where.addView(wideButton(many ? "👤 كلها من زبون واحد · ينقص دينه" : "👤 دفعة من زبون · ينقص دينه", GREEN, v -> listener.onMoney("client", list)), high(8));
            where.addView(wideButton("➕ أضِف إلى " + place + " فقط", BLUE, v -> listener.onMoney("in", list)), high(6));
        } else {
            where.addView(wideButton(many ? "📈 كلها على زبون واحد · يزيد دينه" : "📈 على زبون · يزيد دينه", ORANGE, v -> listener.onMoney("debt", list)), high(8));
            where.addView(wideButton("➖ مصروف من " + place, BLUE, v -> listener.onMoney("out", list)), high(6));
        }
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
        if (receipt.ref != null) facts.addView(text("🔢 \u2066" + receipt.ref + "\u2069", 14, Color.WHITE, false), wide(3));
        if (receipt.on != null) facts.addView(text("📅 \u2066" + receipt.on.replace('T', ' ') + "\u2069", 14, Color.WHITE, false), wide(3));
        if (receipt.from != null) facts.addView(text("📤 المرسل \u2066" + receipt.from + "\u2069", 14, Color.WHITE, false), wide(3));
        if (receipt.to != null) facts.addView(text("👤 المستلم \u2066" + receipt.to + "\u2069" + (known.mine ? " · ✅ أنت" : ""), 14, Color.WHITE, false), wide(3));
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
            card.setBackground(box(FIELD, 14, k.used != null ? RED : k.checked != null ? ORANGE : LINE));
            card.setPadding(dp(12), dp(8), dp(12), dp(10));
            String way = op.credit ? "شحن رصيد" : op.in || k.mine ? "⬇️ وصلت" : k.left ? "⬆️ خرجت" : "";
            card.addView(text((op.amount > 0 ? money(op.amount, op.unit) : "المبلغ غير مقروء") + (way.isEmpty() ? "" : " · " + way), 16, Color.WHITE, true));
            String who = op.in || k.mine ? op.from : op.to;
            card.addView(text((op.on == null ? "" : "\u2066" + op.on.substring(8, 10) + "/" + op.on.substring(5, 7) + (op.on.length() > 10 ? " " + op.on.substring(11, 16) : "") + "\u2069 · ") + (who == null ? "" : (op.in || k.mine ? "من " : "إلى ") + "\u2066" + who + "\u2069"), 13, DIM, false), wide(3));
            String before = k.used != null ? k.used : k.checked;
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
