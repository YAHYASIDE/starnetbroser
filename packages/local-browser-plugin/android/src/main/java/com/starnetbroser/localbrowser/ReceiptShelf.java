package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 🗂️ The pictures of the receipts «كلاص» checked (his Jan 1 2027 ask: «أن تحفظ في مكان… أرشيف فيه اليوم والشهر… حتى لو بعد شهر أو شهرين»): a small
 * picture as a file on the phone for a month; sealed to the other managers' phones through their own server, where it stays a week; and a copy in his
 * Google Drive, in the folder of its month and day, where the older ones are opened from. All of it on a thread of its own, none of it through the web page.
 * A picture is named by its transaction number; what was printed on it and who checked it is the check itself (lib/receiptChecks.ts). Never on a rep's phone.
 */
final class ReceiptShelf {

    private ReceiptShelf() {}

    private static final String PREFS = "starnet_receipt_shelf";
    private static final String COL = "t/receiptPics";
    private static final long DAY = 86_400_000L;
    /** «شهر واحد» on the phone - once it is in Drive. */
    private static final long KEEP_MS = 30 * DAY;
    /** With no Drive linked here nothing else may hold it: longer, but not for ever. */
    private static final long KEEP_ALONE_MS = 90 * DAY;
    private static final long SERVER_MS = 7 * DAY;
    private static final long EVERY_MS = 10 * 60_000L;
    private static final int UP_AT_ONCE = 25;
    private static final int TIMEOUT_MS = 20_000;
    /** Sealed it grows by three quarters, and the server takes 1.2 million letters. */
    private static final int BIGGEST = 600_000;

    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();
    /** Keys being brought from Drive now, and why one could not be. */
    private static final Set<String> coming = new HashSet<>();
    private static final Map<String, String> failed = new HashMap<>();

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static File shelf(Context context) {
        File dir = new File(context.getNoBackupFilesDir(), "receipt-pics");
        if (!dir.isDirectory() && !dir.mkdirs()) android.util.Log.w("StarNet", "no place for the receipts' pictures");
        return dir;
    }

    /** Brought back from Drive to be looked at: the phone may clean it. */
    private static File borrowed(Context context) {
        File dir = new File(context.getCacheDir(), "receipt-pics");
        if (!dir.isDirectory()) dir.mkdirs();
        return dir;
    }

    /** The transaction number as a file's name (lib/receiptArchive.ts picKey). */
    static String name(String ref) {
        return ReceiptRead.key(ref).replaceAll("[^A-Z0-9]", "_");
    }

    // ---- kept here ----

    /** One checked receipt's picture; the first picture of a number stays. */
    static void put(Context from, ReceiptRead.Receipt r, byte[] jpeg, long now) {
        final Context context = from.getApplicationContext();
        final String key = name(r.ref);
        // a rep's phone never hears «on» from the app
        if (key.length() < 6 || jpeg == null || jpeg.length == 0 || jpeg.length > BIGGEST || !prefs(context).getBoolean("on", false)) return;
        final JSONObject about = new JSONObject();
        try {
            about.put("key", key).put("at", now).put("bank", r.bank == null ? "" : r.bank);
            if (r.amount > 0) about.put("amount", r.amount).put("unit", r.unit == null ? "" : r.unit);
        } catch (JSONException impossible) {
            return;
        }
        run(() -> {
            if (new File(shelf(context), key + ".jpg").exists()) return;
            if (keep(context, key, about, jpeg)) work(context);
        });
    }

    private static boolean keep(Context context, String key, JSONObject about, byte[] jpeg) {
        // what it is first: a picture without it would never leave
        return write(new File(shelf(context), key + ".json"), about.toString().getBytes(StandardCharsets.UTF_8)) && write(new File(shelf(context), key + ".jpg"), jpeg);
    }

    private static boolean write(File to, byte[] bytes) {
        File next = new File(to.getPath() + ".new");
        try (FileOutputStream out = new FileOutputStream(next)) {
            out.write(bytes);
        } catch (IOException full) {
            next.delete();
            return false;
        }
        return next.renameTo(to);
    }

    private static List<JSONObject> all(Context context) {
        List<JSONObject> out = new ArrayList<>();
        File[] files = shelf(context).listFiles((dir, n) -> n.endsWith(".json"));
        if (files == null) return out;
        for (File f : files) {
            try {
                JSONObject o = new JSONObject(new String(bytes(new FileInputStream(f)), StandardCharsets.UTF_8));
                if (new File(shelf(context), o.optString("key") + ".jpg").exists()) out.add(o);
                else if (System.currentTimeMillis() - f.lastModified() > DAY) f.delete();
            } catch (IOException | JSONException broken) {
                f.delete();
            }
        }
        out.sort((a, b) -> Long.compare(a.optLong("at"), b.optLong("at")));
        return out;
    }

    private static void mark(Context context, JSONObject o, String what) throws JSONException {
        write(new File(shelf(context), o.optString("key") + ".json"), o.put(what, true).toString().getBytes(StandardCharsets.UTF_8));
    }

    private static void drop(Context context, String key) {
        new File(shelf(context), key + ".jpg").delete();
        new File(shelf(context), key + ".json").delete();
        new File(borrowed(context), key + ".jpg").delete();
    }

    private static byte[] bytes(InputStream from) throws IOException {
        try (InputStream in = from) {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] part = new byte[16_384];
            for (int n; (n = in.read(part)) > 0; ) all.write(part, 0, n);
            return all.toByteArray();
        }
    }

    /** A fault here never closes the app and the buttons with it. */
    private static void run(Runnable work) {
        WORK.execute(() -> {
            try {
                work.run();
            } catch (RuntimeException | LinkageError | OutOfMemoryError e) {
                android.util.Log.e("StarNet", "receipts' pictures", e);
            }
        });
    }

    // ---- the app's side ----

    /**
     * `ask.do`: «round» {email, slow, now?} = the usual turn · «where» {keys} = which are here, as files · «get» {key} = bring it from Drive ·
     * «remove» {key}. Answers at once: {files: {key: path}, wait: [keys], why: {key: words}, drive}.
     */
    static JSONObject apply(Context from, JSONObject ask) throws JSONException {
        final Context context = from.getApplicationContext();
        JSONObject answer = new JSONObject();
        String what = ask.optString("do");
        if (what.equals("round")) {
            final boolean slow = ask.optBoolean("slow");
            prefs(context).edit().putBoolean("on", true).putString("email", ask.optString("email")).putBoolean("slow", slow).apply();
            long last = prefs(context).getLong("turn", 0);
            long now = System.currentTimeMillis();
            if (ask.optBoolean("now") || now - last >= EVERY_MS || now < last) {
                prefs(context).edit().putLong("turn", now).apply();
                run(() -> work(context));
            }
        } else if (what.equals("where")) {
            JSONObject files = new JSONObject();
            JSONArray wait = new JSONArray();
            JSONObject why = new JSONObject();
            JSONArray keys = ask.optJSONArray("keys");
            for (int i = 0; keys != null && i < keys.length(); i++) {
                String key = name(keys.optString(i));
                File f = new File(shelf(context), key + ".jpg");
                if (!f.exists()) f = new File(borrowed(context), key + ".jpg");
                if (f.exists()) files.put(key, f.getAbsolutePath());
                synchronized (coming) {
                    if (coming.contains(key)) wait.put(key);
                    else if (failed.containsKey(key)) why.put(key, failed.get(key));
                }
            }
            answer.put("files", files).put("wait", wait).put("why", why);
        } else if (what.equals("get")) {
            final String key = name(ask.optString("key"));
            synchronized (coming) {
                failed.remove(key);
                if (!coming.add(key)) return answer;
            }
            run(() -> {
                String words = "تعذر جلب الصورة. أعد المحاولة";
                try {
                    words = fromDrive(context, key);
                } finally {
                    synchronized (coming) {
                        coming.remove(key);
                        if (words != null) failed.put(key, words);
                    }
                }
            });
        } else if (what.equals("remove")) {
            final String key = name(ask.optString("key"));
            run(() -> {
                drop(context, key);
                JSONObject door = AlertWatch.teamDoor(context);
                if (door == null) return;
                try {
                    tell(door, new JSONObject().put("op", "del").put("col", COL).put("id", key));
                } catch (IOException | JSONException later) {
                    // it goes by itself in a week
                }
            });
        }
        answer.put("drive", !prefs(context).getString("email", "").isEmpty());
        return answer;
    }

    // ---- the turn ----

    private static void work(Context context) {
        List<JSONObject> mine = all(context);
        team(context, mine);
        if (!prefs(context).getBoolean("slow", false)) drive(context, mine);
        tidy(context, all(context));
    }

    /** To the other managers' phones, and from them. */
    private static void team(Context context, List<JSONObject> mine) {
        JSONObject door = AlertWatch.teamDoor(context);
        if (door == null) return;
        long now = System.currentTimeMillis();
        try {
            int up = 0;
            for (JSONObject o : mine) {
                if (o.optBoolean("team") || now - o.optLong("at") > SERVER_MS) continue;
                if (up++ >= UP_AT_ONCE) break;
                String key = o.optString("key");
                JSONObject about = new JSONObject(o.toString());
                about.remove("drive");
                about.put("jpeg", android.util.Base64.encodeToString(bytes(new FileInputStream(new File(shelf(context), key + ".jpg"))), android.util.Base64.NO_WRAP));
                String[] sealed = AlertCrypto.seal(about.toString(), door.optString("key"));
                if (sealed == null) return;
                JSONObject f = new JSONObject().put("sealed", new JSONObject().put("iv", sealed[0]).put("data", sealed[1]).toString());
                if (!tell(door, new JSONObject().put("op", "put").put("col", COL).put("id", key).put("f", f))) return;
                mark(context, o, "team");
            }
            if (now - prefs(context).getLong("pruned", 0) > DAY) {
                SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
                iso.setTimeZone(TimeZone.getTimeZone("UTC"));
                if (tell(door, new JSONObject().put("op", "prune").put("col", COL).put("before", iso.format(new Date(now - SERVER_MS))))) prefs(context).edit().putLong("pruned", now).apply();
            }
            String team = door.optString("url") + "|" + door.optString("me");
            long after = team.equals(prefs(context).getString("team", "")) ? prefs(context).getLong("after", 0) : 0;
            for (int page = 0; page < 20; page++) {
                JSONObject got = post(door, door.optString("read"), new JSONObject().put("after", new JSONArray().put(new JSONObject().put("col", COL).put("seq", after))).put("not", door.optString("me")));
                if (got == null) return;
                JSONArray docs = got.optJSONArray("docs");
                for (int i = 0; docs != null && i < docs.length(); i++) {
                    JSONObject o = AlertWatch.openSealed(new JSONObject(docs.getJSONObject(i).optString("f")), door.optString("key"));
                    String key = o == null ? "" : name(o.optString("key"));
                    if (key.length() < 6 || new File(shelf(context), key + ".jpg").exists()) continue;
                    byte[] jpeg = android.util.Base64.decode(o.optString("jpeg"), android.util.Base64.DEFAULT);
                    o.remove("jpeg");
                    // no room on this phone: asked for again on the next turn
                    if (jpeg.length > 0 && !keep(context, key, o.put("team", true).put("key", key), jpeg)) return;
                }
                after = got.optLong("seq", after);
                prefs(context).edit().putString("team", team).putLong("after", after).apply();
                if (!got.optBoolean("more")) return;
            }
        } catch (IOException | JSONException offline) {
            // the next turn
        }
    }

    private static boolean tell(JSONObject door, JSONObject op) throws IOException, JSONException {
        return post(door, door.optString("write"), new JSONObject().put("by", door.optString("me")).put("ops", new JSONArray().put(op))) != null;
    }

    private static JSONObject post(JSONObject door, String path, JSONObject body) throws IOException, JSONException {
        Answer a = http("POST", door.optString("url") + path, door.optString("secret"), "application/json", body.toString().getBytes(StandardCharsets.UTF_8));
        return a.status == 200 ? new JSONObject(new String(a.body, StandardCharsets.UTF_8)) : null;
    }

    /** What is old goes: after a month when it is in Drive. */
    private static void tidy(Context context, List<JSONObject> mine) {
        long now = System.currentTimeMillis();
        boolean linked = !prefs(context).getString("email", "").isEmpty();
        for (JSONObject o : mine) {
            long age = now - o.optLong("at");
            if (age > KEEP_MS && o.optBoolean("drive") || age > KEEP_ALONE_MS && !linked) drop(context, o.optString("key"));
        }
        File[] seen = borrowed(context).listFiles();
        for (int i = 0; seen != null && i < seen.length; i++) if (now - seen[i].lastModified() > 2 * DAY) seen[i].delete();
    }

    // ---- ☁️ Google Drive: STARNET / إيصالات / 2027-01 / 2027-01-31 ----

    private static final String API = "https://www.googleapis.com/drive/v3/files";
    private static final String FOLDER = "application/vnd.google-apps.folder";

    /** The token is no longer good, or a folder is gone: the next turn starts anew. */
    private static final class Again extends IOException {
        Again(String words) {
            super(words);
        }
    }

    private static void drive(Context context, List<JSONObject> mine) {
        String email = prefs(context).getString("email", "");
        if (email.isEmpty()) return;
        List<JSONObject> waits = new ArrayList<>();
        for (JSONObject o : mine) if (!o.optBoolean("drive") && waits.size() < UP_AT_ONCE) waits.add(o);
        if (waits.isEmpty()) return;
        String token = DriveAuthorizer.tokenInBackground(context, DriveAuthorizer.DRIVE_FILE_SCOPE, email);
        if (token == null) return;
        try {
            for (JSONObject o : waits) {
                String key = o.optString("key");
                // another phone of his on the same Google account put it there
                if (find(token, key) == null) send(context, token, folderOf(context, token, email, o.optLong("at")), o);
                mark(context, o, "drive");
            }
        } catch (Again stale) {
            prefs(context).edit().remove("folders").apply();
            DriveAuthorizer.dropToken(context, token);
        } catch (IOException | JSONException offline) {
            // the next turn
        }
    }

    private static String folderOf(Context context, String token, String email, long at) throws IOException, JSONException {
        String day = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(at));
        JSONObject known = new JSONObject(prefs(context).getString("folders", "{}"));
        if (!email.equals(known.optString("email"))) known = new JSONObject().put("email", email);
        String parent = "";
        String path = "";
        for (String name : new String[] { "STARNET", "إيصالات", day.substring(0, 7), day }) {
            path += "/" + name;
            String id = known.optString(path);
            if (id.isEmpty()) {
                id = first(token, "name = '" + name + "' and mimeType = '" + FOLDER + "' and trashed = false" + (parent.isEmpty() ? "" : " and '" + parent + "' in parents"));
                if (id == null) {
                    JSONObject made = new JSONObject().put("name", name).put("mimeType", FOLDER);
                    if (!parent.isEmpty()) made.put("parents", new JSONArray().put(parent));
                    id = ok(http("POST", API + "?fields=id", token, "application/json; charset=UTF-8", made.toString().getBytes(StandardCharsets.UTF_8))).getString("id");
                }
                known.put(path, id);
                prefs(context).edit().putString("folders", known.toString()).apply();
            }
            parent = id;
        }
        return parent;
    }

    private static String find(String token, String key) throws IOException, JSONException {
        return first(token, "appProperties has { key='starnetReceipt' and value='" + key + "' } and trashed = false");
    }

    private static String first(String token, String query) throws IOException, JSONException {
        JSONArray files = ok(http("GET", API + "?spaces=drive&pageSize=1&fields=files(id)&q=" + java.net.URLEncoder.encode(query, "UTF-8"), token, null, null)).optJSONArray("files");
        return files == null || files.length() == 0 ? null : files.getJSONObject(0).getString("id");
    }

    private static void send(Context context, String token, String folder, JSONObject o) throws IOException, JSONException {
        String key = o.optString("key");
        String amount = o.optDouble("amount", 0) > 0 ? String.format(Locale.US, "%,.0f ", o.optDouble("amount")) + o.optString("unit") + " · " : "";
        String name = new SimpleDateFormat("HH-mm", Locale.US).format(new Date(o.optLong("at"))) + " · " + amount + o.optString("bank") + " · " + key + ".jpg";
        JSONObject about = new JSONObject().put("name", name).put("parents", new JSONArray().put(folder)).put("mimeType", "image/jpeg").put("appProperties", new JSONObject().put("starnetReceipt", key));
        String line = "starnet" + Long.toHexString(System.nanoTime());
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write(("--" + line + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + about + "\r\n--" + line + "\r\nContent-Type: image/jpeg\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(bytes(new FileInputStream(new File(shelf(context), key + ".jpg"))));
        body.write(("\r\n--" + line + "--\r\n").getBytes(StandardCharsets.UTF_8));
        ok(http("POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", token, "multipart/related; boundary=" + line, body.toByteArray()));
    }

    /** Null = it is here now; else why not, in his words. */
    private static String fromDrive(Context context, String key) {
        String email = prefs(context).getString("email", "");
        if (email.isEmpty()) return "هذه الصورة في Google Drive، وهذا الهاتف غير مربوط به. اربط حساب Google نفسه من الإعدادات";
        String token = DriveAuthorizer.tokenInBackground(context, DriveAuthorizer.DRIVE_FILE_SCOPE, email);
        if (token == null) return "تعذر الاتصال بـ Google Drive. تأكد من الإنترنت ومن الربط في الإعدادات";
        try {
            String id = find(token, key);
            if (id == null) return "لا توجد صورة لهذا الإيصال";
            Answer a = http("GET", API + "/" + id + "?alt=media", token, null, null);
            if (a.status != 200) ok(a);
            return write(new File(borrowed(context), key + ".jpg"), a.body) ? null : "لا مساحة في الهاتف";
        } catch (Again stale) {
            DriveAuthorizer.dropToken(context, token);
            return "انتهى الدخول إلى Google. أعد المحاولة";
        } catch (IOException | JSONException offline) {
            return "لا إنترنت الآن. أعد المحاولة";
        }
    }

    private static JSONObject ok(Answer a) throws IOException, JSONException {
        if (a.status == 401 || a.status == 404) throw new Again("status " + a.status);
        if (a.status < 200 || a.status >= 300) throw new IOException("status " + a.status);
        return new JSONObject(new String(a.body, StandardCharsets.UTF_8));
    }

    // ---- the line ----

    static final class Answer {
        final int status;
        final byte[] body;

        Answer(int status, byte[] body) {
            this.status = status;
            this.body = body;
        }
    }

    /** In its own seam, so the tests answer for the server. */
    interface Line {
        Answer ask(String method, String url, String bearer, String type, byte[] body) throws IOException;
    }

    static Line line = ReceiptShelf::online;

    private static Answer http(String method, String url, String bearer, String type, byte[] body) throws IOException {
        return line.ask(method, url, bearer, type, body);
    }

    private static Answer online(String method, String url, String bearer, String type, byte[] body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setRequestMethod(method);
            c.setConnectTimeout(TIMEOUT_MS);
            c.setReadTimeout(TIMEOUT_MS);
            c.setRequestProperty("Authorization", "Bearer " + bearer);
            if (body != null) {
                c.setRequestProperty("Content-Type", type);
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(body.length);
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body);
                }
            }
            int status = c.getResponseCode();
            InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            return new Answer(status, in == null ? new byte[0] : bytes(in));
        } finally {
            c.disconnect();
        }
    }
}
