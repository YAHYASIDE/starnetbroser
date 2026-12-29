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
 * 📚 His lessons on disk (`files/starnet_lessons/<id>/lesson.json` + `step-N.jpg`), read for «كلاص» in the app: the steps
 * with his answers («why»), and one step's picture. Pure java.io - no Android - so it is unit-tested.
 */
final class LessonFiles {
    static final String DIR = "starnet_lessons";
    private static final int MAX_PICTURE_BYTES = 400_000;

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

    /** One step's picture, or null (unknown lesson, bad name, missing, too big). */
    static byte[] picture(File filesDir, String id, String name) {
        if (!LessonText.safeId(id) || name == null || !name.matches("step-\\d+\\.jpg")) return null;
        File file = new File(new File(new File(filesDir, DIR), id), name);
        if (!file.exists() || file.length() > MAX_PICTURE_BYTES) return null;
        try (InputStream in = new FileInputStream(file)) {
            return readAll(in);
        } catch (IOException e) {
            return null;
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }
}
