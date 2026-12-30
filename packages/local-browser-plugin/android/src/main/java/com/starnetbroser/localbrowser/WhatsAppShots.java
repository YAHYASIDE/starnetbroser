package com.starnetbroser.localbrowser;

import android.Manifest;
import android.app.Activity;
import android.content.ContentUris;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 📥 «لقطات التحويل» (his Dec 30 2026 ask, «تلقائيًا فقط»): the pictures WhatsApp saved on this phone, read by the app - in front
 * (LocalBrowserPlugin#whatsappShots) or closed (LinkBackgroundService's bridge). It only reads: which picture is a transfer, and what is
 * wrong with it, is decided in lib/waReceipts.ts. The text is read on the phone (ML Kit). Needs «الصور» permission. Nothing is logged,
 * nothing is copied, changed or deleted. Every answer is one JSON object.
 */
final class WhatsAppShots {

    private WhatsAppShots() {}

    interface Done {
        void tell(JSONObject answer);
    }

    static final int REQUEST = 7411;
    private static final String PREFS = "starnet_whatsapp_shots";
    private static final String KEY_NOTES = "notes";
    private static final int MAX_NOTES = 80;
    private static final int MAX_BYTES = 15 * 1024 * 1024;
    private static final int READ_SIDE = 2200;
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();

    /** op: status | list {after, afterId, limit} | read {id} | image {id, max} | notices. `done` is called once, on any thread. */
    static void run(Context context, String op, String arg, Done done) {
        final Context app = context.getApplicationContext();
        WORK.execute(() -> {
            try {
                JSONObject in = arg == null || arg.isEmpty() ? new JSONObject() : new JSONObject(arg);
                if ("status".equals(op)) done.tell(status(app));
                else if ("list".equals(op)) done.tell(list(app, in.optLong("after"), in.optLong("afterId"), Math.max(1, Math.min(50, in.optInt("limit", 6)))));
                else if ("read".equals(op)) read(app, in.optLong("id"), done);
                else if ("image".equals(op)) done.tell(image(app, in.optLong("id"), in.optInt("max", 1100)));
                else if ("notices".equals(op)) done.tell(notices(app));
                else done.tell(error("unknown"));
            } catch (Exception | OutOfMemoryError e) {
                done.tell(error(e instanceof SecurityException ? "permission" : "failed"));
            }
        });
    }

    private static JSONObject error(String word) {
        JSONObject o = new JSONObject();
        try {
            o.put("error", word);
        } catch (JSONException impossible) {
            // a plain word
        }
        return o;
    }

    // ---- the permission ----

    private static String permission() {
        return Build.VERSION.SDK_INT >= 33 ? "android.permission.READ_MEDIA_IMAGES" : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    static boolean granted(Context context) {
        return ContextCompat.checkSelfPermission(context, permission()) == PackageManager.PERMISSION_GRANTED;
    }

    static void ask(Activity activity) {
        String[] wanted = Build.VERSION.SDK_INT >= 34
            ? new String[] {permission(), "android.permission.READ_MEDIA_VISUAL_USER_SELECTED"}
            : new String[] {permission()};
        ActivityCompat.requestPermissions(activity, wanted, REQUEST);
    }

    private static JSONObject status(Context context) throws JSONException {
        boolean all = granted(context);
        // Android 14: «some pictures only» - the new WhatsApp ones are then never seen
        boolean some = !all && Build.VERSION.SDK_INT >= 34
            && ContextCompat.checkSelfPermission(context, "android.permission.READ_MEDIA_VISUAL_USER_SELECTED") == PackageManager.PERMISSION_GRANTED;
        return new JSONObject()
            .put("granted", all)
            .put("partial", some)
            .put("closed", LinkBackgroundService.isRunning())
            .put("reader", reader(context));
    }

    private static JSONObject reader(Context context) throws JSONException {
        return new JSONObject()
            .put("enabled", KastNotificationListener.isEnabled(context))
            .put("connected", KastNotificationListener.isConnected())
            .put("lastSeenAt", KastNotificationListener.lastSeenAt(context));
    }

    // ---- the pictures ----

    @SuppressWarnings("deprecation") // DATA: read only, to know the folder (RELATIVE_PATH is missing before Android 10)
    private static JSONObject list(Context context, long after, long afterId, int limit) throws JSONException {
        if (!granted(context)) return error("permission");
        Uri all = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        String[] columns = {MediaStore.Images.Media._ID, MediaStore.Images.Media.DATA, MediaStore.Images.Media.DATE_ADDED};
        String where = "(" + MediaStore.Images.Media.DATE_ADDED + " > ? OR (" + MediaStore.Images.Media.DATE_ADDED + " = ? AND " + MediaStore.Images.Media._ID + " > ?))"
            + " AND " + MediaStore.Images.Media.DATA + " LIKE ?";
        String[] values = {String.valueOf(after), String.valueOf(after), String.valueOf(afterId), "%WhatsApp%Images/%"};
        String order = MediaStore.Images.Media.DATE_ADDED + " ASC, " + MediaStore.Images.Media._ID + " ASC";
        List<WhatsAppShotRules.Note> notes = notes(context);
        JSONArray items = new JSONArray();
        int left = 0;
        try (Cursor c = context.getContentResolver().query(all, columns, where, values, order)) {
            if (c == null) return error("failed");
            while (c.moveToNext()) {
                if (!WhatsAppShotRules.isReceived(c.getString(1))) continue;
                if (items.length() >= limit) {
                    left++;
                    continue;
                }
                long savedAt = c.getLong(2) * 1000L;
                JSONObject item = new JSONObject().put("id", c.getLong(0)).put("added", c.getLong(2));
                Map<String, WhatsAppShotRules.Note> who = WhatsAppShotRules.sendersOf(notes, savedAt);
                JSONArray from = new JSONArray();
                for (WhatsAppShotRules.Note n : who.values()) {
                    JSONObject one = new JSONObject().put("name", n.name);
                    if (n.phone != null) one.put("phone", n.phone);
                    from.put(one);
                }
                items.put(item.put("from", from));
            }
        }
        return new JSONObject().put("items", items).put("left", left);
    }

    private static byte[] bytesOf(Context context, long id) throws IOException {
        Uri uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
        try (InputStream in = context.getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IOException("gone");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[32 * 1024];
            int n;
            while ((n = in.read(buffer)) != -1) {
                out.write(buffer, 0, n);
                if (out.size() > MAX_BYTES) throw new IOException("too big");
            }
            return out.toByteArray();
        }
    }

    private static Bitmap bitmapOf(byte[] bytes, int max) throws IOException {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, o);
        o.inSampleSize = WhatsAppShotRules.sampleSize(o.outWidth, o.outHeight, max);
        o.inJustDecodeBounds = false;
        Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, o);
        if (bitmap == null) throw new IOException("not a picture");
        return bitmap;
    }

    /** {hash, w, h, text, lines: [{t, x, y, w, h}]} */
    private static void read(Context context, long id, Done done) throws IOException, NoSuchAlgorithmException {
        byte[] bytes;
        try {
            bytes = bytesOf(context, id);
        } catch (IOException e) {
            done.tell(error("gone"));
            return;
        }
        final String hash = hex(MessageDigest.getInstance("SHA-256").digest(bytes));
        final Bitmap bitmap = bitmapOf(bytes, READ_SIDE);
        final int width = bitmap.getWidth();
        final int height = bitmap.getHeight();
        final TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        recognizer
            .process(InputImage.fromBitmap(bitmap, 0))
            .addOnSuccessListener(WORK, result -> {
                JSONObject answer;
                try {
                    answer = new JSONObject().put("hash", hash).put("w", width).put("h", height).put("text", result.getText()).put("lines", linesOf(result));
                } catch (JSONException | RuntimeException e) {
                    answer = error("failed");
                }
                recognizer.close();
                done.tell(answer);
            })
            .addOnFailureListener(WORK, e -> {
                recognizer.close();
                done.tell(error("failed"));
            });
    }

    private static JSONArray linesOf(Text result) throws JSONException {
        JSONArray lines = new JSONArray();
        for (Text.TextBlock block : result.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Rect box = line.getBoundingBox();
                if (box == null || lines.length() >= 200) continue;
                lines.put(new JSONObject().put("t", line.getText()).put("x", box.left).put("y", box.top).put("w", box.width()).put("h", box.height()));
            }
        }
        return lines;
    }

    /** {data}: a smaller JPEG (base64) - to show it to him, or to Claude when the picture is in doubt. */
    private static JSONObject image(Context context, long id, int max) throws JSONException {
        try {
            int side = Math.max(300, Math.min(2000, max));
            Bitmap bitmap = bitmapOf(bytesOf(context, id), side);
            int longer = Math.max(bitmap.getWidth(), bitmap.getHeight());
            if (longer > side) {
                float k = (float) side / longer;
                bitmap = Bitmap.createScaledBitmap(bitmap, Math.max(1, Math.round(bitmap.getWidth() * k)), Math.max(1, Math.round(bitmap.getHeight() * k)), true);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out);
            return new JSONObject().put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
        } catch (IOException e) {
            return error("gone");
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for (byte b : bytes) out.append(String.format("%02x", b));
        return out.toString();
    }

    // ---- 🏦 what the bank said ----

    /** The bank notifications still waiting for «حسابي» (read only: «حسابي» takes them as before), and how the reader is. */
    private static JSONObject notices(Context context) throws JSONException {
        KastNotificationListener.rescan(context);
        return new JSONObject().put("notices", BankNoticeStore.pending(context)).put("card", KastWatch.pendingDeposits(context)).put("reader", reader(context));
    }

    // ---- who sent it (from WhatsApp's own notification - KastNotificationListener) ----

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static synchronized List<WhatsAppShotRules.Note> notes(Context context) {
        List<WhatsAppShotRules.Note> out = new ArrayList<>();
        try {
            JSONArray all = new JSONArray(prefs(context).getString(KEY_NOTES, "[]"));
            for (int i = 0; i < all.length(); i++) {
                JSONObject n = all.optJSONObject(i);
                if (n != null) out.add(new WhatsAppShotRules.Note(n.optString("n"), n.has("p") ? n.optString("p") : null, n.optLong("at")));
            }
        } catch (JSONException e) {
            // started again
        }
        return out;
    }

    /** A picture message just came: its sender's name and number, kept only to put a name on the picture. */
    static synchronized void noteSender(Context context, String name, String phone, long at) {
        try {
            JSONArray kept = new JSONArray();
            List<WhatsAppShotRules.Note> before = notes(context);
            for (int i = Math.max(0, before.size() - MAX_NOTES + 1); i < before.size(); i++) kept.put(json(before.get(i)));
            kept.put(json(new WhatsAppShotRules.Note(name, phone, at)));
            prefs(context).edit().putString(KEY_NOTES, kept.toString()).apply();
        } catch (JSONException e) {
            // the picture then has no name
        }
    }

    private static JSONObject json(WhatsAppShotRules.Note n) throws JSONException {
        JSONObject o = new JSONObject().put("n", n.name).put("at", n.at);
        if (n.phone != null) o.put("p", n.phone);
        return o;
    }
}
