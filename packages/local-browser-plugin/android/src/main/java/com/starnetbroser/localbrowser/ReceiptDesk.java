package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🧾 The transaction numbers the team already knows, so a receipt is answered with STAR NET closed (lib/receiptChecksRun.ts writes them): who checked it,
 * whether a payment was recorded with it, whether the bank spoke of it. What is checked here waits in a line until a page of the app keeps it for the team.
 */
final class ReceiptDesk {

    private static final String FILE = "klas_receipts.json";
    private static final String PREFS = "starnet_klas_receipts";
    private static final String KEY_WAITING = "waiting";
    private static final String KEY_SYNCED = "synced";
    private static final int MOST_WAITING = 300;

    private ReceiptDesk() {}

    /** What is known of one receipt. */
    static final class Known {
        /** Money was recorded with it: it is never recorded again. And the page where that record is changed. */
        String used;
        String usedRoute;
        /** It is in a rep's request that waits: he is told, and may record it (his Jan 1 2027 rule: only what is recorded is refused). */
        String asked;
        /** It was checked before (or came twice on WhatsApp). */
        String checked;
        /** Another number, made in the very same second. */
        String twin;
        /** Its number does not fit the time of the others (Sedad). */
        String order;
        /** Only told: how it came on WhatsApp. */
        String came;
        String bank;
        /** The bank gave another amount for this number. */
        double bankAmount;
        /** The money went to one of his numbers. */
        boolean mine;
        /** It left one of his numbers, or paid for phone credit: no customer's payment. */
        boolean left;
        /** Its number is not the bank's: not to be recorded (a list page says it on its line). */
        boolean fake;
        /** Another Masrvi receipt of the same amount, when one of the two has no number. */
        String alike;
        /** He wrote a name of his (a receipt that prints only the receiver's name). */
        boolean named;
        /** The list has come from the app. */
        boolean listed;
        /** When this phone last heard from the team (ms; 0 = in no team, or not told). */
        long synced;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static File file(Context context) {
        return new File(context.getNoBackupFilesDir(), FILE);
    }

    static String key(String ref) {
        return ReceiptRead.key(ref);
    }

    // ---- the app's side ----

    /** `ask` = {synced, done: [ids kept], known: {mine, list}} - each optional. Answers what waits here, and whether the list is here. */
    static synchronized void apply(Context context, JSONObject ask, JSONObject answer) throws JSONException {
        if (ask.has("synced")) prefs(context).edit().putLong(KEY_SYNCED, ask.optLong("synced")).apply();
        JSONArray done = ask.optJSONArray("done");
        if (done != null && done.length() > 0) {
            JSONArray left = new JSONArray();
            JSONArray all = waiting(context);
            for (int i = 0; i < all.length(); i++) {
                boolean kept = false;
                for (int k = 0; k < done.length(); k++) kept |= all.getJSONObject(i).optString("id").equals(done.optString(k));
                if (!kept) left.put(all.getJSONObject(i));
            }
            prefs(context).edit().putString(KEY_WAITING, left.toString()).commit();
        }
        JSONObject known = ask.optJSONObject("known");
        if (known != null) answer.put("saved", save(context, known.toString()));
        answer.put("have", file(context).exists());
        answer.put("checks", waiting(context));
    }

    private static boolean save(Context context, String json) {
        try {
            File next = new File(context.getNoBackupFilesDir(), FILE + ".new");
            try (FileOutputStream out = new FileOutputStream(next)) {
                out.write(json.getBytes(StandardCharsets.UTF_8));
            }
            read = null;
            return next.renameTo(file(context));
        } catch (IOException e) {
            return false;
        }
    }

    /** The button is off: the list goes. What was checked and not kept yet stays for the app. */
    static synchronized void clear(Context context) {
        File f = file(context);
        if (f.exists() && !f.delete()) f.deleteOnExit();
    }

    /** The list as it was read last: a page of twenty operations asks for it twenty times. */
    private static java.lang.ref.SoftReference<JSONObject> read;
    private static String readOf = "";

    private static JSONObject load(Context context) {
        try {
            File f = file(context);
            if (!f.exists()) return null;
            String now = f.lastModified() + "/" + f.length();
            JSONObject had = read == null || !now.equals(readOf) ? null : read.get();
            if (had != null) return had;
            ByteArrayOutputStream bytes = new ByteArrayOutputStream((int) f.length());
            try (FileInputStream in = new FileInputStream(f)) {
                byte[] part = new byte[16_384];
                for (int n; (n = in.read(part)) > 0; ) bytes.write(part, 0, n);
            }
            JSONObject all = new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            read = new java.lang.ref.SoftReference<>(all);
            readOf = now;
            return all;
        } catch (JSONException | IOException e) {
            return null;
        }
    }

    private static JSONArray waiting(Context context) {
        try {
            return new JSONArray(prefs(context).getString(KEY_WAITING, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    // ---- one receipt ----

    /** His numbers the money comes to (digits); empty until the app wrote them. */
    static synchronized List<String> mine(Context context) {
        return numbers(load(context));
    }

    private static List<String> numbers(JSONObject all) {
        return texts(all, "mine");
    }

    private static List<String> texts(JSONObject all, String key) {
        List<String> out = new ArrayList<>();
        JSONArray list = all == null ? null : all.optJSONArray(key);
        for (int i = 0; list != null && i < list.length(); i++) out.add(list.optString(i));
        return out;
    }

    /** The numbers money is already recorded with (the app's list, and what waits in the icons' line), for a whole page of the bank at once. */
    static synchronized StatementCheck.Known recorded(Context context) {
        java.util.Set<String> used = new java.util.HashSet<>();
        JSONObject all = load(context);
        JSONArray list = all == null ? null : all.optJSONArray("list");
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject k = list.optJSONObject(i);
            if (k != null && "p".equals(k.optString("k"))) used.add(k.optString("r"));
        }
        return ref -> used.contains(key(ref)) || MoneyLineService.recorded(context, key(ref)) != null;
    }

    /** The receipts the team checked, with the bank, amount and time printed on them (not those found forged): looked for in the bank's statement. */
    static synchronized List<ReceiptRead.Receipt> sent(Context context) {
        List<ReceiptRead.Receipt> out = new ArrayList<>();
        JSONObject all = load(context);
        JSONArray list = all == null ? null : all.optJSONArray("list");
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject k = list.optJSONObject(i);
            if (k != null && "c".equals(k.optString("k")) && k.has("b")) out.add(sent(k, k.optString("r"), k.optString("b"), k.optDouble("a", 0), k.optString("u"), k.optString("o")));
        }
        JSONArray here = waiting(context);
        for (int i = 0; i < here.length(); i++) {
            JSONObject c = here.optJSONObject(i);
            if (c != null && !ReceiptRead.FAKE.equals(c.optString("level"))) out.add(sent(c, c.optString("ref"), c.optString("bank"), c.optDouble("amount", 0), c.optString("unit"), c.optString("on")));
        }
        return out;
    }

    private static ReceiptRead.Receipt sent(JSONObject from, String ref, String bank, double amount, String unit, String on) {
        ReceiptRead.Receipt r = new ReceiptRead.Receipt();
        r.ref = ref;
        r.bank = bank;
        r.amount = amount;
        r.unit = unit;
        r.on = on.length() >= 10 ? on : null;
        r.to = from.has("to") ? from.optString("to") : null;
        return r;
    }

    /** `self` = this very check's id: it is not «before». */
    static synchronized Known look(Context context, ReceiptRead.Receipt r, String self) {
        Known out = new Known();
        out.synced = prefs(context).getLong(KEY_SYNCED, 0);
        String ref = key(r.ref);
        String second = second(ref);
        JSONObject all = load(context);
        out.listed = all != null;
        List<String> his = numbers(all);
        List<String> names = texts(all, "names");
        out.named = !names.isEmpty();
        out.mine = ReceiptRead.isMine(r.to, his) || MasrviRead.isMine(r, names);
        out.left = r.credit || (!r.in && !out.mine && ReceiptRead.isMine(r.from, his));
        JSONArray list = all == null ? null : all.optJSONArray("list");
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject k = list.optJSONObject(i);
            if (k == null) continue;
            String its = k.optString("r");
            String kind = k.optString("k");
            String text = k.optString("t");
            if (out.order == null) out.order = ReceiptRead.outOfOrder(r.ref, r.on, its, k.has("d") ? k.optString("d") : null);
            boolean before = "c".equals(kind) && !k.optString("i").equals(self);
            if (before && "masrvi".equals(r.bank) && "masrvi".equals(k.optString("b")) && MasrviRead.alike(ref, r.on, r.amount, its, k.has("o") ? k.optString("o") : null, k.optDouble("a", 0))) out.alike = text;
            if (its.equals(ref)) {
                if ("p".equals(kind)) {
                    out.used = text;
                    out.usedRoute = k.optString("g");
                } else if ("r".equals(kind)) out.asked = text;
                else if (before || ("m".equals(kind) && out.checked == null)) out.checked = text;
                else if ("w".equals(kind)) out.came = text;
                else if ("b".equals(kind)) {
                    out.bank = text;
                    double a = k.optDouble("a", 0);
                    if (a > 0 && r.amount > 0 && k.optString("u").equals(r.unit) && Math.abs(a - r.amount) >= 1) out.bankAmount = a;
                }
            } else if (second != null && !"b".equals(kind) && !"w".equals(kind) && second.equals(second(its))) out.twin = text;
        }
        JSONArray here = waiting(context);
        for (int i = 0; i < here.length(); i++) {
            JSONObject c = here.optJSONObject(i);
            if (c == null || c.optString("id").equals(self)) continue;
            String its = key(c.optString("ref"));
            if (out.order == null && !ReceiptRead.FAKE.equals(c.optString("level"))) out.order = ReceiptRead.outOfOrder(r.ref, r.on, its, c.has("on") ? c.optString("on") : null);
            String text = "فحصته أنت · " + when(c.optLong("at")) + (ReceiptRead.FAKE.equals(c.optString("level")) ? " · وكان غالبًا مزوّرًا" : "");
            if ("masrvi".equals(r.bank) && "masrvi".equals(c.optString("bank")) && MasrviRead.alike(ref, r.on, r.amount, its, c.has("on") ? c.optString("on") : null, c.optDouble("amount", 0))) out.alike = text;
            if (its.equals(ref)) {
                if (out.checked == null) out.checked = text;
            } else if (second != null && second.equals(second(its)) && out.twin == null) out.twin = text;
        }
        if (out.used == null) out.used = MoneyLineService.recorded(context, ref);
        return out;
    }

    /** The day and the second inside a Bankily number: two receipts never share it by chance with the same kind. */
    private static String second(String ref) {
        return ReceiptRead.stamp(ref) == null ? null : ref.substring(0, 14);
    }

    static String when(long at) {
        return "\u2066" + new SimpleDateFormat("dd/MM HH:mm", Locale.US).format(new Date(at)) + "\u2069";
    }

    /** Keeps this check for the team; returns its id («» = it was known already: the first check stays the one that counts). */
    static synchronized String keep(Context context, ReceiptRead.Receipt r, ReceiptRead.Verdict v, Known known, long now) {
        if (r.ref == null || known.checked != null) return "";
        JSONObject c = new JSONObject();
        String id = UUID.randomUUID().toString();
        try {
            SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            iso.setTimeZone(TimeZone.getTimeZone("UTC"));
            c.put("id", id).put("at", now).put("iso", iso.format(new Date(now)) + ".000Z").put("ref", r.ref).put("bank", r.bank).put("level", v.level).put("why", new JSONArray(v.why));
            if (r.amount > 0) c.put("amount", r.amount).put("unit", r.unit);
            if (r.on != null) c.put("on", r.on);
            if (r.to != null) c.put("to", r.to);
        } catch (JSONException impossible) {
            return "";
        }
        JSONArray all = waiting(context);
        while (all.length() >= MOST_WAITING) all.remove(0);
        prefs(context).edit().putString(KEY_WAITING, all.put(c).toString()).commit();
        return id;
    }
}
