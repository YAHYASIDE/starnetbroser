package com.starnetbroser.localbrowser;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.text.method.DigitsKeyListener;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * ➕ The small window one icon of «خط الرصيد» opens over any app (his Dec 30 2026 ask): an expense, an income, a transfer, «شراء USDT» from بنكيلي and
 * سداد with what came in return, a card top-up, a customer's payment. It only collects what he types into one operation (lib/moneyLineOps.ts writes it); what can be
 * chosen comes ready from the app (lib/moneyLine.ts `lineForm`). It sits at the top so the keyboard never covers it.
 */
final class MoneyPanel {

    interface Listener {
        /** One operation, or one for each receipt. */
        void onSave(List<JSONObject> ops, String said);

        void onHideAll();

        void onOpenApp();

        void onClose();
    }

    private static final int CARD = Color.parseColor("#CC0F1630");
    private static final float SMALL = 0.86f;
    private static final int FIELD = Color.parseColor("#A61B2547");
    private static final int LINE = Color.parseColor("#AA33406B");
    private static final int DIM = Color.parseColor("#C9D3EC");
    private static final int BLUE = Color.parseColor("#2F7BF5");
    private static final int RED = Color.parseColor("#FF6B81");

    /** 🧾 What was checked and is recorded here: one receipt, or several of the same bank. */
    static final class Receipts {
        final String act;
        final List<ReceiptRead.Receipt> list;

        Receipts(String act, List<ReceiptRead.Receipt> list) {
            this.act = act;
            this.list = list;
        }
    }

    private final Context context;
    private final JSONObject state;
    private final Receipts receipts;
    /** 🔶 {v, at}: a withdrawal the phone saw in Binance; it is asked about first (his Dec 31 2026 ask). */
    private final JSONObject offer;
    /** The place it writes on; null until he chooses one («＋»). */
    private JSONObject row;
    private JSONObject form = new JSONObject();
    /** His devices with their customers, and the customers with no device (DeviceIndex), or null. */
    private final JSONArray people;
    private final Listener listener;
    /** 👤 The customers the receipt is likely from, the best first. */
    private List<WhoIsIt.Guess> who = new ArrayList<>();
    private String first = "";
    private final float density;

    private LinearLayout card;
    private LinearLayout head;
    private LinearLayout places;
    private LinearLayout tabs;
    private LinearLayout body;
    private LinearLayout foot;
    /** 🔶 «سينقص بينانس، موافق؟», over the form while he answers. */
    private LinearLayout asking;
    private TextView error;
    private String act = "";
    private String cat = "";
    private String to = "";
    private String toName = "";
    /** The device chosen has no customer: it takes no debt. */
    private boolean nobody;
    private EditText amount;
    private EditText received;
    private EditText note;
    private EditText search;
    private final List<EditText> paid = new ArrayList<>();
    private final List<JSONObject> paidFrom = new ArrayList<>();
    /** The notifications the amounts were taken from, by field. */
    private final List<Object[]> taken = new ArrayList<>();

    MoneyPanel(Context context, JSONObject state, JSONObject row, JSONArray people, Receipts receipts, JSONObject offer, Listener listener) {
        this.offer = offer;
        this.context = context;
        this.state = state;
        this.row = row;
        this.people = people;
        this.receipts = receipts;
        this.listener = listener;
        this.density = context.getResources().getDisplayMetrics().density * SMALL;
    }

    /** `first`: the operation he asked for, or "". */
    MoneyPanel who(List<WhoIsIt.Guess> likely, String first) {
        if (likely != null) who = likely;
        this.first = first;
        return this;
    }

    private int dp(float v) {
        return Math.round(v * density);
    }

    /** The whole window: a tap beside the card closes it while nothing is typed. */
    View content() {
        FrameLayout root = new FrameLayout(context) {
            @Override
            public boolean dispatchKeyEvent(KeyEvent event) {
                if (event.getKeyCode() == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
                    listener.onClose();
                    return true;
                }
                return super.dispatchKeyEvent(event);
            }
        };
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        root.setOnClickListener(v -> {
            if (offer == null && !typed()) listener.onClose();
        });
        card = column();
        card.setPadding(dp(14), dp(12), dp(14), dp(12));
        card.setClickable(true);
        head = line();
        card.addView(head);
        places = line();
        card.addView(scroll(places), wide(dp(4)));

        tabs = column();
        card.addView(scroll(tabs), wide(dp(4)));
        body = column();
        card.addView(body, wide(dp(6)));
        error = text("", 13, RED, true);
        error.setVisibility(View.GONE);
        card.addView(error, wide(dp(6)));

        foot = line();
        if (receipts == null && offer == null) foot.addView(link("🙈 أخفِ الأيقونات", v -> listener.onHideAll()), new LinearLayout.LayoutParams(0, dp(40), 1));
        foot.addView(link("↗️ افتح «حسابي»", v -> listener.onOpenApp()), new LinearLayout.LayoutParams(0, dp(40), 1));
        card.addView(foot, wide(dp(4)));

        ScrollView page = new ScrollView(context);
        page.setVerticalScrollBarEnabled(false);
        page.addView(card);
        int width = Math.min(Math.round(context.getResources().getDisplayMetrics().widthPixels * 0.92f), dp(420));
        FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(width, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        at.topMargin = dp(36);
        root.addView(page, at);

        open(row);
        if (offer != null) left();
        return root;
    }

    /** One of his places: its name, its number, and what can be written on it. Null = he chooses. */
    private void open(JSONObject next) {
        unask();
        row = next;
        JSONObject f = row == null ? null : row.optJSONObject("form");
        form = f == null ? new JSONObject() : f;
        card.setBackground(box(CARD, dp(18), color()));

        head.removeAllViews();
        head.addView(text(row == null ? "＋ على أي حساب؟" : row.optString("name"), 16, Color.WHITE, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (row != null && row.has("text")) head.addView(text("\u2066" + row.optString("text") + "\u2069 " + row.optString("unit"), 16, Color.WHITE, true));
        TextView close = text("✕", 17, DIM, true);
        close.setGravity(Gravity.CENTER);
        close.setContentDescription("إغلاق");
        close.setOnClickListener(v -> listener.onClose());
        head.addView(close, new LinearLayout.LayoutParams(dp(44), dp(40)));

        JSONArray lines = form.optJSONArray("lines");
        places.removeAllViews();
        JSONArray all = state.optJSONArray("rows");
        List<View> chips = new ArrayList<>();
        for (int i = 0; all != null && i < all.length() && lines == null && receipts == null && offer == null; i++) {
            final JSONObject one = all.optJSONObject(i);
            if (one == null || !writes(one)) continue;
            boolean on = row != null && one.optString("id").equals(row.optString("id"));
            TextView chip = chip(one.optString("name"), on, v -> open(one));
            if (on) places.addView(chip, 0, gap());
            else places.addView(chip, gap());
            chips.add(chip);
        }

        if (receipts != null) places.addView(text(receiptWords(), 13, DIM, true));

        toStart(places);
        toStart(tabs);
        clear();
        tabs.removeAllViews();
        body.removeAllViews();
        JSONArray acts = form.optJSONArray("acts");
        if (row == null) {
            // all of them in sight: nothing to pull sideways
            places.removeAllViews();
            LinearLayout pair = null;
            for (int i = 0; i < chips.size(); i++) {
                if (i % 2 == 0) {
                    pair = line();
                    body.addView(pair, wide(dp(6)));
                }
                LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(0, dp(46), 1);
                if (i % 2 == 0) at.setMarginEnd(dp(6));
                pair.addView(chips.get(i), at);
            }
            if (chips.size() % 2 == 1) pair.addView(new View(context), new LinearLayout.LayoutParams(0, dp(46), 1));
        } else if (lines != null) for (int i = 0; i < lines.length(); i++) body.addView(text("\u200F" + lines.optString(i), 15, Color.WHITE, false), wide(dp(6)));
        else if (acts == null || acts.length() == 0) body.addView(text("لا توجد عملية تُكتب من هنا.", 14, DIM, false));
        else pick(receipts != null ? receipts.act : offer != null && has(acts, "topup") ? "topup" : has(acts, first) ? first : acts.optString(0));
    }

    private String receiptWords() {
        int n = receipts.list.size();
        if (n > 1) return "🧾 " + (n == 2 ? "إيصالان" : n + (n > 10 ? " إيصالًا" : " إيصالات")) + "، كل واحد يُسجَّل وحده برقمه";
        ReceiptRead.Receipt r = receipts.list.get(0);
        // the bank showed no number: this one is ours
        if (r.ref.startsWith("ST")) return "🏦 من كشف البنك" + (r.on == null ? "" : " · \u2066" + r.on.replace('T', ' ').substring(0, Math.min(16, r.on.length())) + "\u2069");
        if (MasrviRead.marked(r.ref)) return "🧾 إيصال مصرفي بلا رقم عملية";
        return "🧾 إيصال رقم \u2066" + r.ref + "\u2069";
    }

    /** 🔁 It came into this bank: «نقل» is from another place to here. */
    private boolean back() {
        return receipts != null && receipts.list.get(0).in;
    }

    private double amountOf(ReceiptRead.Receipt r) {
        return MoneyLineRules.receiptAmount(r.amount, r.unit, row.optString("unit"));
    }

    /** From receipts the amount is there; the sum of several is not written over. */
    private EditText amountField(String label, String dir) {
        if (receipts == null) return field(label, said(form.optJSONArray("said"), dir));
        EditText e = field(label, new ArrayList<>());
        double sum = 0;
        for (ReceiptRead.Receipt r : receipts.list) sum += amountOf(r);
        if (sum > 0) e.setText(MoneyLineRules.plain(sum).replace(",", ""));
        if (receipts.list.size() > 1) e.setEnabled(false);
        return e;
    }

    /** A new row of buttons starts from its right end: the one chosen is there. */
    private static void toStart(LinearLayout row) {
        final HorizontalScrollView s = (HorizontalScrollView) row.getParent();
        s.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int l, int t, int right, int b, int ol, int ot, int or, int ob) {
                s.removeOnLayoutChangeListener(this);
                s.scrollTo(Math.max(0, row.getWidth() - s.getWidth()), 0);
            }
        });
    }

    private static boolean writes(JSONObject one) {
        JSONObject f = one.optJSONObject("form");
        JSONArray acts = f == null ? null : f.optJSONArray("acts");
        return acts != null && acts.length() > 0;
    }

    private boolean typed() {
        if (amount != null && amount.length() > 0) return true;
        if (received != null && received.length() > 0) return true;
        if (search != null && search.length() > 0) return true;
        for (EditText e : paid) if (e.length() > 0) return true;
        return false;
    }

    private int color() {
        try {
            return row == null ? BLUE : Color.parseColor(row.optString("color", "#1668E3"));
        } catch (IllegalArgumentException e) {
            return BLUE;
        }
    }

    private static String actName(String a) {
        switch (a) {
            case "out": return "➖ مصروف";
            case "in": return "➕ دخل";
            case "client": return "👤 دفعة زبون";
            case "debt": return "📈 دين على زبون";
            case "repin": return "🧑‍💼 استلمت من مندوب";
            case "repout": return "🧑‍💼 دفعت لمندوب";
            case "move": return "🔁 نقل";
            case "usdt": return "💱 شراء USDT";
            default: return "💳 شحن البطاقة";
        }
    }

    // ---- one kind of operation ----

    private void clear() {
        cat = "";
        to = "";
        toName = "";
        nobody = false;
        amount = null;
        received = null;
        note = null;
        search = null;
        paid.clear();
        paidFrom.clear();
        taken.clear();
        say("");
    }

    private void pick(String next) {
        act = next;
        clear();
        tabs.removeAllViews();
        JSONArray acts = form.optJSONArray("acts");
        List<View> chips = new ArrayList<>();
        for (int i = 0; acts != null && i < acts.length(); i++) {
            final String a = acts.optString(i);
            // 💱 a receipt of what he sent can be a purchase (his Dec 31 2026 ask); what came to him cannot
            if (receipts != null && ("topup".equals(a) || ("usdt".equals(a) && back()))) continue;
            if (offer != null && ("usdt".equals(a) || "in".equals(a) || "client".equals(a) || "repin".equals(a))) continue;
            chips.add(chip(actName(a), a.equals(act), v -> pick(a)));
        }
        // more than four: two rows, so the last ones are not hidden at the far end
        int first = chips.size() > 4 ? (chips.size() + 1) / 2 : chips.size();
        LinearLayout row1 = line();
        LinearLayout row2 = line();
        for (int i = 0; i < chips.size(); i++) (i < first ? row1 : row2).addView(chips.get(i), gap());
        tabs.addView(row1);
        if (first < chips.size()) tabs.addView(row2, wide(dp(4)));
        body.removeAllViews();
        switch (act) {
            case "usdt":
                usdt();
                break;
            case "topup":
                topup();
                break;
            case "client":
                amount = amountField("دفع الزبون (" + row.optString("unit") + ")", "in");
                customer("من الزبون؟");
                noteField();
                save("👤 سجّل الدفعة · ينقص دينه");
                break;
            case "debt":
                amount = amountField("دفعت عن الزبون (" + row.optString("unit") + ")", "out");
                customer("على أي زبون؟");
                noteField();
                save("📈 سجّل الدين · يزيد ما عليه");
                break;
            case "repin":
                amount = amountField("سلّمك المندوب (" + row.optString("unit") + ")", "in");
                reps("من أي مندوب؟");
                noteField();
                save("🧑‍💼 سجّل ما استلمت · ينقص ما عليه");
                break;
            case "repout":
                amount = amountField("دفعت للمندوب (" + row.optString("unit") + ")", "out");
                reps("لأي مندوب؟");
                choices("على ماذا؟", owing(), false);
                noteField();
                save("🧑‍💼 سجّل الدفعة للمندوب");
                break;
            case "move":
                amount = amountField("المبلغ (" + row.optString("unit") + ")", "out");
                choices(back() ? "من أين جاء؟" : "إلى أين؟", form.optJSONArray("to"), true);
                noteField();
                save("🔁 سجّل النقل");
                break;
            default:
                boolean out = "out".equals(act);
                amount = amountField("المبلغ (" + row.optString("unit") + ")", act);
                choices(out ? "نوع المصروف" : "نوع الدخل", state.optJSONArray(out ? "outCats" : "inCats"), false);
                noteField();
                save(out ? "➖ سجّل المصروف" : "➕ سجّل الدخل");
        }
        if (offer != null && amount != null) amount.setText(MoneyLineRules.plain(offer.optDouble("v")).replace(",", ""));
    }

    // ---- 🔶 what the phone saw leaving Binance ----

    private double before() {
        JSONObject asks = form.optJSONObject("asks");
        return asks == null ? row.optDouble("value", 0) : asks.optDouble("has", 0);
    }

    /** Usually it went to the card (his choice «غالبًا KAST ويمكن تغييره»). */
    private void left() {
        final double v = offer.optDouble("v");
        asking = column();
        asking.addView(text("🔶 سحبت من بينانس \u2066" + MoneyLineRules.plain(v) + "\u2069 $", 18, Color.parseColor("#FFD666"), true), wide(0));
        asking.addView(text("\u200F💳 إلى بطاقة KAST، يصلها \u2066" + MoneyLineRules.plain(v - 0.01) + "\u2069 $", 15, Color.WHITE, true), wide(dp(8)));
        asking.addView(text("\u200Fرصيد بينانس: \u2066" + MoneyLineRules.plain(before()) + "\u2069 ← \u2066" + MoneyLineRules.plain(before() - v) + "\u2069 $", 15, Color.WHITE, false), wide(dp(6)));
        String twice = written(v);
        if (!twice.isEmpty()) asking.addView(text("⚠️ " + twice, 14, Color.parseColor("#FFB86B"), true), wide(dp(8)));
        asking.addView(answer("✅ موافق، سجّلها", Color.parseColor("#0E7A3D"), 0, () -> {
            try {
                JSONObject op = new JSONObject().put("id", "binance-" + UUID.randomUUID()).put("at", offer.optLong("at")).put("act", "topup").put("pick", row.optString("id")).put("amount", v).put("ok", true).put("said", new JSONArray());
                listener.onSave(java.util.Collections.singletonList(op), actName("topup"));
            } catch (JSONException impossible) {
                unask();
                say("تعذّر الحفظ");
            }
        }), tall(dp(12)));
        asking.addView(answer("✏️ ذهبت إلى مكان آخر", FIELD, LINE, this::unask), tall(dp(8)));
        asking.addView(answer("🚫 لا تسجّلها", FIELD, LINE, listener::onClose), tall(dp(8)));
        show(View.GONE);
        card.addView(asking, wide(dp(6)));
    }

    /** «سُجّل خروج 45 $ من بينانس قبل 3 دقائق», when the books already have the same amount near it. */
    private String written(double v) {
        JSONObject binance = state.optJSONObject("binance");
        JSONArray outs = binance == null ? null : binance.optJSONArray("outs");
        for (int i = 0; outs != null && i < outs.length(); i++) {
            JSONObject one = outs.optJSONObject(i);
            if (one == null || Math.abs(one.optDouble("v") - v) > 0.02 || Math.abs(one.optLong("at") - offer.optLong("at")) > 6 * 60 * 60_000L) continue;
            return "في STAR NET عملية بنفس المبلغ خرجت من بينانس (" + one.optString("label") + "). إن كانت هي نفسها فلا تسجّلها مرة ثانية.";
        }
        return "";
    }

    private TextView answer(String words, int color, int edge, Runnable then) {
        TextView b = text(words, 16, Color.WHITE, true);
        b.setGravity(Gravity.CENTER);
        b.setBackground(box(color, dp(12), edge));
        b.setOnClickListener(x -> then.run());
        return b;
    }

    private LinearLayout.LayoutParams tall(int top) {
        LinearLayout.LayoutParams at = wide(top);
        at.height = dp(50);
        return at;
    }

    private static final int FOUND_MOST = 6;

    /** What he gives a rep: they owe it (as «سلفة»), or it is their own profit. */
    private static JSONArray owing() {
        JSONArray out = new JSONArray();
        try {
            out.put(new JSONObject().put("id", "owes").put("name", "📈 يزيد ما عليه"));
            out.put(new JSONObject().put("id", "profit").put("name", "💰 من ربحه"));
        } catch (JSONException impossible) {
            // texts always go in
        }
        return out;
    }

    private void reps(String ask) {
        JSONArray all = state.optJSONArray("reps");
        if (all == null || all.length() == 0) body.addView(text("لا مندوب في STAR NET، أو لم تصل القائمة بعد. افتح STAR NET مرة ثم ارجع.", 13, DIM, false), wide(dp(8)));
        else find(ask, "🔍 اسم المندوب أو هاتفه", all);
    }

    /** «دفعة زبون»: he writes a part of the name, the phone, the email or the KIT and taps the device; the payment (or the debt) goes on its customer's account. */
    private void customer(String ask) {
        if (people == null || people.length() == 0) {
            body.addView(text("قائمة الزبائن لم تصل بعد. افتح STAR NET مرة ثم ارجع.", 13, DIM, false), wide(dp(8)));
            return;
        }
        find(ask, "🔍 الاسم أو الهاتف أو الإيميل أو KIT", people);
    }

    /** 👤 One customer with the devices under them, or one line alone (a rep, a device with no customer). */
    private static final class Group {
        JSONObject head;
        final List<JSONObject> devices = new ArrayList<>();
    }

    private List<Group> groups(JSONArray people) {
        java.util.Map<String, Group> all = new java.util.LinkedHashMap<>();
        for (int i = 0; i < people.length(); i++) {
            JSONObject d = people.optJSONObject(i);
            if (d != null && d.optInt("c") == 1) all.computeIfAbsent(d.optString("id"), k -> new Group()).head = d;
        }
        for (int i = 0; i < people.length(); i++) {
            JSONObject d = people.optJSONObject(i);
            if (d == null || d.optInt("c") == 1 || d.optInt("x") == 1 || !lineOf(d, "🗄").isEmpty()) continue; // in the trash, or the archive
            Group his = all.get(d.optString("g"));
            if (his != null) his.devices.add(d);
            else all.computeIfAbsent(d.optString("id"), k -> new Group()).head = d;
        }
        // له or عليه first, then the one with the newest operation
        for (Group g : all.values()) g.devices.sort((a, b) -> a.optInt("o") != b.optInt("o") ? b.optInt("o") - a.optInt("o") : Long.compare(b.optLong("t"), a.optLong("t")));
        return new ArrayList<>(all.values());
    }

    private void find(String ask, String hint, final JSONArray people) {
        body.addView(text(ask, 13, DIM, true), wide(dp(6)));
        search = input(hint);
        search.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        search.setGravity(Gravity.RIGHT | Gravity.CENTER_VERTICAL);
        body.addView(search, wideTall());
        final LinearLayout found = column();
        body.addView(found, wide(0));
        final EditText from = search;
        final List<Group> all = groups(people);
        final java.util.Set<String> unfolded = new java.util.HashSet<>();
        final boolean reps = act.startsWith("rep");
        final Runnable[] draw = new Runnable[1];
        draw[0] = () -> {
            found.removeAllViews();
            String query = from.getText().toString();
            boolean nothing = query.trim().isEmpty();
            int more = 0;
            int shown = 0;
            final int code = MoneyLineRules.codeAsked(query);
            for (Group g : coded(ordered(all, nothing && !reps), code)) {
                String id = g.head.optString("id");
                boolean mine = false;
                for (JSONObject d : g.devices) mine |= to.equals(d.optString("id"));
                boolean his = (nothing && (reps || guess(id) != null)) || MoneyLineRules.matches(query, words(g.head)) || (code > 0 && g.head.optInt("q") == code);
                List<JSONObject> match = new ArrayList<>();
                if (!his) for (JSONObject d : g.devices) if (MoneyLineRules.matches(query, words(d))) match.add(d);
                if (to.isEmpty() ? !his && match.isEmpty() : !mine && !to.equals(id)) continue;
                if (shown >= FOUND_MOST) {
                    more++;
                    continue;
                }
                shown++;
                // what he looked for is a device of theirs: it is in sight
                boolean open = unfolded.contains(id) || mine || (!his && to.isEmpty());
                final boolean chosen = mine || to.equals(id);
                found.addView(person(g, open, v -> {
                    take(chosen ? null : pick(g));
                    draw[0].run();
                }, v -> {
                    if (!unfolded.remove(id)) unfolded.add(id);
                    draw[0].run();
                }), wide(dp(3)));
                if (to.equals(id) && !g.devices.isEmpty() && "client".equals(act)) found.addView(text("على حساب الزبون كله. لجهاز معيّن اضغط 📡", 12, DIM, false), wide(dp(2)));
                if (!open) continue;
                for (JSONObject d : his || !to.isEmpty() || unfolded.contains(id) ? g.devices : match) {
                    boolean on = to.equals(d.optString("id"));
                    if (mine && !on && !unfolded.contains(id)) continue;
                    LinearLayout.LayoutParams in = wide(dp(2));
                    in.setMarginStart(dp(18));
                    found.addView(device(d, on, v -> {
                        take(on ? null : d);
                        draw[0].run();
                    }), in);
                }
            }
            if (more > 0) found.addView(text("و" + more + " غيرهم. اكتب أكثر.", 12, DIM, false), wide(dp(4)));
            else if (shown == 0 && query.trim().length() > 1) found.addView(text("لا أحد بهذا الاسم.", 13, DIM, false), wide(dp(4)));
        };
        if (!reps && !who.isEmpty() && who.get(0).sure) for (Group g : all) if (g.head.optString("id").equals(who.get(0).id())) take(pick(g));
        search.addTextChangedListener(watch(() -> {
            take(null);
            draw[0].run();
        }));
        // the reps are few, and a guess is ready: in sight before he types
        draw[0].run();
    }

    /** A payment of a customer who has one device is that device's; else it is on their own account. */
    private JSONObject pick(Group g) {
        return "client".equals(act) && g.devices.size() == 1 ? g.devices.get(0) : g.head;
    }

    private void take(JSONObject d) {
        to = d == null ? "" : d.optString("id");
        toName = d == null ? "" : d.optString("n");
        nobody = d != null && d.optInt("c") == 0 && lineOf(d, "👤").contains("غير محدد");
        say("");
    }

    private WhoIsIt.Guess guess(String id) {
        for (WhoIsIt.Guess g : who) if (g.id().equals(id)) return g;
        return null;
    }

    /** The guessed ones in their own order, before the rest. */
    private List<Group> ordered(List<Group> all, boolean guesses) {
        if (!guesses || who.isEmpty()) return all;
        List<Group> out = new ArrayList<>();
        for (WhoIsIt.Guess w : who) for (Group g : all) if (g.head.optString("id").equals(w.id())) out.add(g);
        for (Group g : all) if (guess(g.head.optString("id")) == null) out.add(g);
        return out;
    }

    /** «57»: the customer whose number it is stands first. */
    private static List<Group> coded(List<Group> all, int code) {
        for (Group g : all) {
            if (code <= 0 || g.head.optInt("q") != code) continue;
            List<Group> out = new ArrayList<>(all);
            out.remove(g);
            out.add(0, g);
            return out;
        }
        return all;
    }

    /** All it is found by, made once for each device. */
    private String words(JSONObject d) {
        String made = d.optString("_w");
        if (!made.isEmpty()) return made;
        StringBuilder all = new StringBuilder(d.optString("n"));
        for (String key : new String[] {"k", "p"}) {
            JSONArray list = d.optJSONArray(key);
            for (int i = 0; list != null && i < list.length(); i++) all.append(' ').append(list.optString(i));
        }
        all.append(' ').append(lineOf(d, "👤"));
        made = MoneyLineRules.plainWords(all.toString());
        try {
            d.put("_w", made);
        } catch (JSONException impossible) {
            // made again next time
        }
        return made;
    }

    static String lineOf(JSONObject d, String mark) {
        JSONArray lines = d.optJSONArray("l");
        StringBuilder out = new StringBuilder();
        for (int i = 0; lines != null && i < lines.length(); i++) if (lines.optString(i).startsWith(mark)) out.append(out.length() == 0 ? "" : " · ").append(lines.optString(i));
        return out.toString();
    }

    /** The customer with what they owe in all, and beside it the button that unfolds their devices. */
    private View person(Group g, boolean open, View.OnClickListener tap, View.OnClickListener fold) {
        JSONObject d = g.head;
        boolean on = to.equals(d.optString("id"));
        LinearLayout row = line();
        LinearLayout one = column();
        one.setPadding(dp(10), dp(5), dp(10), dp(5));
        one.setMinimumHeight(dp(44));
        one.setGravity(Gravity.CENTER_VERTICAL);
        one.setBackground(box(on ? color() : FIELD, dp(11), on ? Color.WHITE : LINE));
        String owes = lineOf(d, "💰");
        one.addView(text((on ? "✓ " : d.optInt("c") == 2 ? "🧑‍💼 " : d.optInt("c") == 1 ? "👤 " : "📡 ") + d.optString("n") + (on ? "  ·  غيّر" : ""), 14, Color.WHITE, true));
        WhoIsIt.Guess w = guess(d.optString("id"));
        one.addView(text("\u200F" + (owes.isEmpty() ? lineOf(d, "👤") : owes) + (w == null ? "" : "\n\u200F💡 " + w.why), 12, on ? Color.WHITE : DIM, false));
        one.setOnClickListener(tap);
        row.addView(one, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (!g.devices.isEmpty()) {
            TextView b = text("📡 " + g.devices.size() + (open ? " ▴" : " ▾"), 13, Color.WHITE, true);
            b.setGravity(Gravity.CENTER);
            b.setBackground(box(FIELD, dp(11), LINE));
            b.setContentDescription(open ? "اطوِ أجهزته" : "أظهر أجهزته");
            b.setOnClickListener(fold);
            LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(dp(62), ViewGroup.LayoutParams.MATCH_PARENT);
            at.setMarginStart(dp(4));
            row.addView(b, at);
        }
        return row;
    }

    /** One small line: the device, and what is on it. */
    private View device(JSONObject d, boolean on, View.OnClickListener tap) {
        String owes = lineOf(d, "💰").replace("💰 ", "");
        TextView t = text((on ? "✓ " : "📡 ") + d.optString("n") + (owes.isEmpty() ? "" : "  ·  \u2067" + owes + "\u2069"), 13, Color.WHITE, on);
        t.setGravity(Gravity.CENTER_VERTICAL);
        t.setMinHeight(dp(38));
        t.setPadding(dp(10), dp(3), dp(10), dp(3));
        t.setBackground(box(on ? color() : FIELD, dp(10), on ? Color.WHITE : LINE));
        t.setOnClickListener(tap);
        return t;
    }

    private void usdt() {
        JSONObject u = state.optJSONObject("usdt");
        JSONArray from = u == null ? null : u.optJSONArray("from");
        if (from == null) {
            body.addView(text("أضف «محفظة بينانس» وبنكيلي أو سداد في «حسابي» أولًا.", 14, DIM, false));
            return;
        }
        final TextView rate = text("", 14, Color.parseColor("#FFD666"), true);
        final double average = u.optDouble("average", Double.NaN);
        TextWatcher count = watch(() -> {
            say("");
            double sum = receipts == null ? 0 : Math.max(0, MoneyLineRules.number(amount.getText().toString()));
            for (EditText e : paid) {
                double v = MoneyLineRules.number(e.getText().toString());
                if (v > 0) sum += v;
            }
            rate.setText(MoneyLineRules.usdtRate(sum, received == null ? Double.NaN : MoneyLineRules.number(received.getText().toString()), average));
        });
        if (receipts != null) {
            amount = amountField("دفعت من " + row.optString("name") + " (أوقية)", "out");
            amount.addTextChangedListener(count);
        }
        for (int i = 0; i < from.length() && receipts == null; i++) {
            JSONObject a = from.optJSONObject(i);
            if (a == null) continue;
            EditText e = field("دفعت من " + a.optString("name") + " (أوقية)", said(a.optJSONArray("said"), "out"));
            paid.add(e);
            paidFrom.add(a);
            e.addTextChangedListener(count);
        }
        received = field("استلمت في 🔶 بينانس (USDT)", said(u.optJSONArray("said"), "in"));
        received.addTextChangedListener(count);
        body.addView(rate, wide(dp(6)));
        save("💱 سجّل الشراء");
    }

    private void topup() {
        amount = field("خرج من بينانس ($)", said(form.optJSONArray("said"), "in"));
        final TextView gets = text("", 14, Color.parseColor("#FFD666"), true);
        amount.addTextChangedListener(watch(() -> {
            double v = MoneyLineRules.number(amount.getText().toString());
            gets.setText(v > 0.01 ? "يصل البطاقة \u2066" + MoneyLineRules.plain(v - 0.01) + "\u2069 $" : "");
        }));
        body.addView(gets, wide(dp(6)));
        save("💳 سجّل الشحن");
    }

    private void noteField() {
        note = input("ملاحظة (اختياري)");
        note.setInputType(InputType.TYPE_CLASS_TEXT);
        note.setGravity(Gravity.RIGHT | Gravity.CENTER_VERTICAL);
        body.addView(note, wideTall());
    }

    private void save(String label) {
        TextView b = text(label, 16, Color.WHITE, true);
        b.setGravity(Gravity.CENTER);
        b.setBackground(box(BLUE, dp(12), 0));
        b.setOnClickListener(v -> done());
        LinearLayout.LayoutParams at = wide(dp(10));
        at.height = dp(48);
        body.addView(b, at);
    }

    private void done() {
        try {
            JSONObject op = new JSONObject().put("id", "quick-" + UUID.randomUUID()).put("at", System.currentTimeMillis()).put("act", act).put("pick", row.optString("id"));
            String said;
            if ("usdt".equals(act)) {
                JSONArray list = new JSONArray();
                double sum = 0;
                for (int i = 0; i < paid.size(); i++) {
                    if (paid.get(i).length() == 0) continue;
                    double v = MoneyLineRules.number(paid.get(i).getText().toString());
                    if (Double.isNaN(v)) {
                        say("المبلغ المدفوع غير صحيح");
                        return;
                    }
                    sum += v;
                    list.put(new JSONObject().put("place", paidFrom.get(i).optString("id")).put("amount", v));
                }
                if (receipts != null) {
                    sum = MoneyLineRules.number(amount.getText().toString());
                    op.put("amount", sum);
                }
                double got = MoneyLineRules.number(received.getText().toString());
                if (!(sum > 0)) {
                    say("اكتب كم دفعت");
                    return;
                }
                if (Double.isNaN(got)) {
                    say("اكتب كم استلمت من USDT");
                    return;
                }
                if (receipts == null) op.put("paid", list);
                op.put("received", got);
                said = "شراء \u2066" + MoneyLineRules.plain(got) + "\u2069 USDT بـ \u2066" + MoneyLineRules.plain(sum) + "\u2069 أوقية";
            } else {
                double v = MoneyLineRules.number(amount.getText().toString());
                if (Double.isNaN(v) || ("topup".equals(act) && v <= 0.01)) {
                    say("اكتب المبلغ");
                    return;
                }
                if ("move".equals(act) && to.isEmpty()) {
                    say(back() ? "اختر الحساب الذي جاء منه المال" : "اختر الحساب الذي ذهب إليه المال");
                    return;
                }
                if ("client".equals(act) && to.isEmpty()) {
                    say("ابحث عن الزبون واختره");
                    return;
                }
                if ("debt".equals(act) && to.isEmpty()) {
                    say("ابحث عن الزبون واختره");
                    return;
                }
                if (act.startsWith("rep") && to.isEmpty()) {
                    say("اختر المندوب");
                    return;
                }
                if ("repout".equals(act) && cat.isEmpty()) {
                    say("اختر: يزيد ما عليه، أو من ربحه");
                    return;
                }
                if ("debt".equals(act) && nobody) {
                    say("هذا الجهاز بلا زبون. اربطه بزبون في STAR NET أولًا");
                    return;
                }
                op.put("amount", v);
                if ("move".equals(act) && back()) op.put("back", true);
                if (!cat.isEmpty()) op.put("cat", cat);
                if (!to.isEmpty()) op.put("to", to);
                if (note != null && note.length() > 0) op.put("note", note.getText().toString().trim());
                said = actName(act) + " \u2066" + MoneyLineRules.plain(v) + "\u2069 " + ("topup".equals(act) ? "$" : row.optString("unit")) + (to.isEmpty() ? "" : ("client".equals(act) || "debt".equals(act) ? " على " : act.startsWith("rep") ? " · " : back() ? " من " : " إلى ") + toName);
            }
            JSONArray from = new JSONArray();
            for (Object[] t : taken) if (((EditText) t[0]).getText().toString().equals(t[2])) from.put(t[1]);
            op.put("said", from);
            JSONObject asks = form.optJSONObject("asks");
            // 🔶 he already said this much left بينانس, and only told where to
            boolean known = offer != null && op.optDouble("amount", 0) <= offer.optDouble("v") + 0.001;
            if (offer != null) op.put("id", "binance-" + UUID.randomUUID()).put("at", offer.optLong("at"));
            if (known) op.put("ok", true);
            if (!known && asks != null && has(asks.optJSONArray("acts"), act)) ask(asks, op, said);
            else listener.onSave(receipts == null ? java.util.Collections.singletonList(op) : each(op), said);
        } catch (JSONException impossible) {
            say("تعذّر الحفظ");
        }
    }

    static boolean has(JSONArray list, String one) {
        for (int i = 0; list != null && i < list.length(); i++) if (one.equals(list.optString(i))) return true;
        return false;
    }

    /** 🔶 Nothing leaves بينانس without his yes (his Dec 31 2026 rule). «غيّر العملية» is back in the form with all he typed. */
    private void ask(JSONObject asks, final JSONObject op, final String said) {
        unask();
        say("");
        View focus = card.findFocus();
        if (focus != null) {
            InputMethodManager keys = (InputMethodManager) context.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (keys != null) keys.hideSoftInputFromWindow(focus.getWindowToken(), 0);
        }
        double v = op.optDouble("amount", 0);
        double has = asks.optDouble("has", 0);
        String unit = asks.optString("unit");
        asking = column();
        asking.addView(text("🔶 سينقص " + asks.optString("name"), 18, Color.parseColor("#FFD666"), true), wide(0));
        asking.addView(text("\u200F" + said, 15, Color.WHITE, true), wide(dp(8)));
        asking.addView(text("\u200Fالرصيد: \u2066" + MoneyLineRules.plain(has) + "\u2069 ← \u2066" + MoneyLineRules.plain(has - v) + "\u2069 " + unit, 15, Color.WHITE, false), wide(dp(6)));
        if ("topup".equals(act)) asking.addView(text("إن دفعت لجهاز فهذه ليست دفعته. سدّد D الجهاز في STAR NET، فتنقص البطاقة وحدها.", 13, DIM, false), wide(dp(8)));
        asking.addView(answer("✅ موافق، انقص منها", Color.parseColor("#0E7A3D"), 0, () -> {
            try {
                op.put("ok", true);
                listener.onSave(receipts == null ? java.util.Collections.singletonList(op) : each(op), said);
            } catch (JSONException impossible) {
                unask();
                say("تعذّر الحفظ");
            }
        }), tall(dp(12)));
        asking.addView(answer("✏️ لا، غيّر العملية", FIELD, LINE, this::unask), tall(dp(8)));
        show(View.GONE);
        card.addView(asking, wide(dp(6)));
    }

    private void unask() {
        if (asking == null) return;
        card.removeView(asking);
        asking = null;
        show(View.VISIBLE);
    }

    private void show(int how) {
        ((View) places.getParent()).setVisibility(how);
        ((View) tabs.getParent()).setVisibility(how);
        body.setVisibility(how);
        foot.setVisibility(how);
    }

    /** One record for each receipt, with its own number, day and amount. */
    private List<JSONObject> each(JSONObject op) throws JSONException {
        List<JSONObject> out = new ArrayList<>();
        boolean bought = "usdt".equals(op.optString("act"));
        double[] paidBy = new double[receipts.list.size()];
        for (int i = 0; i < paidBy.length; i++) paidBy[i] = paidBy.length > 1 ? amountOf(receipts.list.get(i)) : op.optDouble("amount");
        double[] got = bought ? MoneyLineRules.shares(paidBy, op.optDouble("received")) : null;
        for (ReceiptRead.Receipt r : receipts.list) {
            JSONObject one = new JSONObject(op.toString()).put("id", "quick-" + UUID.randomUUID()).put("ref", r.ref).put("bank", r.bank);
            if (r.on != null) one.put("on", r.on);
            if (receipts.list.size() > 1) one.put("amount", amountOf(r));
            if (bought) one.put("received", got[out.size()]).put("paid", new JSONArray().put(new JSONObject().put("place", row.optString("id").split("\\|")[0]).put("amount", paidBy[out.size()])));
            out.add(one);
        }
        return out;
    }

    private void say(String words) {
        error.setText(words);
        error.setVisibility(words.isEmpty() ? View.GONE : View.VISIBLE);
    }

    // ---- pieces ----

    private static List<JSONObject> said(JSONArray all, String dir) {
        List<JSONObject> out = new ArrayList<>();
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject s = all.optJSONObject(i);
            if (s != null && dir.equals(s.optString("dir"))) out.add(s);
        }
        return out;
    }

    /** A number field, with what the bank said under it: one tap fills it. */
    private EditText field(String label, List<JSONObject> bank) {
        body.addView(text(label, 13, DIM, true), wide(dp(8)));
        final EditText e = input("0");
        e.setKeyListener(DigitsKeyListener.getInstance("0123456789.,٠١٢٣٤٥٦٧٨٩٫"));
        e.setRawInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        e.setGravity(Gravity.CENTER);
        e.setTextSize(20);
        e.setTypeface(Typeface.DEFAULT_BOLD);
        body.addView(e, wideTall());
        if (!bank.isEmpty()) {
            LinearLayout chips = line();
            for (JSONObject s : bank) {
                chips.addView(chip("🏦 " + s.optString("text"), false, v -> {
                    String filled = MoneyLineRules.plain(s.optDouble("amount", 0)).replace(",", "");
                    for (int i = taken.size() - 1; i >= 0; i--) if (taken.get(i)[0] == e) taken.remove(i);
                    taken.add(new Object[] {e, s.optString("id"), filled});
                    e.setText(filled);
                    e.setSelection(filled.length());
                }), gap());
            }
            body.addView(scroll(chips), wide(dp(4)));
        }
        return e;
    }

    private void choices(String label, JSONArray all, boolean where) {
        if (all == null || all.length() == 0) return;
        body.addView(text(label, 13, DIM, true), wide(dp(8)));
        final LinearLayout chips = line();
        final Runnable[] draw = new Runnable[1];
        draw[0] = () -> {
            chips.removeAllViews();
            for (int i = 0; i < all.length(); i++) {
                final JSONObject c = all.optJSONObject(i);
                if (c == null) continue;
                final String id = c.optString("id");
                boolean on = id.equals(where ? to : cat);
                chips.addView(chip(c.optString("name"), on, v -> {
                    if (where) {
                        to = id;
                        toName = c.optString("name");
                        say("");
                    } else {
                        cat = id;
                        say("");
                    }
                    draw[0].run();
                }), gap());
            }
        };
        // what a rep owes and their profit are not the same money: he says which
        if (!where && !"repout".equals(act)) {
            // «أخرى» comes first and is taken unless he picks another
            cat = all.optJSONObject(0) == null ? "" : all.optJSONObject(0).optString("id");
        }
        draw[0].run();
        body.addView(scroll(chips), wide(dp(4)));
    }

    private EditText input(String hint) {
        EditText e = new EditText(context);
        e.setHint(hint);
        e.setHintTextColor(Color.parseColor("#66769C"));
        e.setTextColor(Color.WHITE);
        e.setTextSize(15);
        e.setSingleLine(true);
        e.setPadding(dp(12), 0, dp(12), 0);
        e.setBackground(box(FIELD, dp(12), LINE));
        return e;
    }

    private static TextWatcher watch(Runnable then) {
        return new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(Editable s) {
                then.run();
            }
        };
    }

    private TextView chip(String words, boolean on, View.OnClickListener tap) {
        TextView t = text(words, 14, Color.WHITE, true);
        t.setGravity(Gravity.CENTER);
        t.setSingleLine(true);
        t.setPadding(dp(8), 0, dp(8), 0);
        t.setMinHeight(dp(40));
        t.setSelected(on);
        t.setBackground(box(on ? color() : FIELD, dp(20), on ? Color.WHITE : LINE));
        t.setOnClickListener(tap);
        return t;
    }

    private TextView link(String words, View.OnClickListener tap) {
        TextView t = text(words, 13, DIM, true);
        t.setGravity(Gravity.CENTER);
        t.setOnClickListener(tap);
        return t;
    }

    private HorizontalScrollView scroll(View inside) {
        HorizontalScrollView s = new HorizontalScrollView(context);
        s.setHorizontalScrollBarEnabled(false);
        s.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        s.addView(inside);
        return s;
    }

    private LinearLayout column() {
        LinearLayout l = new LinearLayout(context);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        return l;
    }

    private LinearLayout line() {
        LinearLayout l = new LinearLayout(context);
        l.setGravity(Gravity.CENTER_VERTICAL);
        l.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        return l;
    }

    private TextView text(String words, float size, int color, boolean bold) {
        TextView t = new TextView(context);
        t.setText(words);
        t.setTextSize(Math.max(10.5f, size * SMALL));
        t.setShadowLayer(3f, 0, 1f, Color.BLACK);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private static GradientDrawable box(int fill, int radius, int stroke) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(radius);
        if (stroke != 0) d.setStroke(2, stroke);
        return d;
    }

    private static LinearLayout.LayoutParams wide(int top) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = top;
        return p;
    }

    private LinearLayout.LayoutParams wideTall() {
        LinearLayout.LayoutParams p = wide(dp(4));
        p.height = dp(46);
        return p;
    }

    private LinearLayout.LayoutParams gap() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(40));
        p.setMarginEnd(dp(6));
        return p;
    }
}
