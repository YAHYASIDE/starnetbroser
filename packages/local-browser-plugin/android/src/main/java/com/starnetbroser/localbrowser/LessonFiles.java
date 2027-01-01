package com.starnetbroser.localbrowser;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 📚 His lessons on disk (`files/starnet_lessons/<id>/lesson.json` + `step-N.jpg`), read for the list in «كلاص»'s window
 * and for the new-account run: the steps with his answers. Pure java.io - no Android - so it is unit-tested.
 */
final class LessonFiles {
    static final String DIR = "starnet_lessons";

    private LessonFiles() {}

    /** Every lesson, newest first. A broken file is skipped. */
    static JSONArray list(File filesDir) {
        JSONArray out = new JSONArray();
        File[] dirs = new File(filesDir, DIR).listFiles();
        if (dirs == null) return out;
        java.util.List<JSONObject> found = new java.util.ArrayList<>();
        for (File dir : dirs) {
            File json = new File(dir, "lesson.json");
            if (!LessonText.safeId(dir.getName()) || !json.exists()) continue;
            try (InputStream in = new FileInputStream(json)) {
                found.add(new JSONObject(new String(readAll(in), StandardCharsets.UTF_8)));
            } catch (IOException | JSONException ignored) {
                // skipped
            }
        }
        java.util.Collections.sort(found, (a, b) -> Long.compare(b.optLong("createdAt"), a.optLong("createdAt")));
        for (JSONObject l : found) out.put(l);
        return out;
    }

    /** ➕ The lesson «حساب جديد» runs: the newest he taught while opening a new account; null = not taught yet. */
    static JSONObject newAccount(File filesDir) {
        JSONArray all = list(filesDir);
        for (int i = 0; i < all.length(); i++) if (all.optJSONObject(i).optBoolean("newAccount")) return all.optJSONObject(i);
        return null;
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }
}
