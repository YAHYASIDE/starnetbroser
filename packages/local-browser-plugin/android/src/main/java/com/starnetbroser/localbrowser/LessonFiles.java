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

    /**
     * 🔗 The app's side (apps/web lib/klasLessons.ts) keeps a shared copy of each lesson: {do:"list"} → {list, ids} (ids: every lesson that is here, one that cannot be read too), {do:"put", lesson} and {do:"remove", id} → {ok}.
     * A lesson that is here already is never written over, and its pictures stay with it.
     */
    static JSONObject apply(File filesDir, JSONObject ask) throws JSONException {
        JSONObject out = new JSONObject();
        String what = ask.optString("do");
        if ("list".equals(what)) {
            // the folder cannot be read now: no list, so nothing is taken for deleted
            File root = new File(filesDir, DIR);
            if (root.exists() && root.listFiles() == null) return out;
            JSONArray ids = new JSONArray();
            File[] dirs = root.listFiles();
            if (dirs != null) for (File dir : dirs) if (LessonText.safeId(dir.getName()) && new File(dir, "lesson.json").exists()) ids.put(dir.getName());
            return out.put("list", list(filesDir)).put("ids", ids);
        }
        if ("put".equals(what)) return out.put("ok", put(filesDir, ask.optJSONObject("lesson")));
        if ("remove".equals(what)) return out.put("ok", remove(filesDir, ask.optString("id")));
        return out;
    }

    private static boolean put(File filesDir, JSONObject lesson) {
        String id = lesson == null ? "" : lesson.optString("id");
        if (!LessonText.safeId(id) || lesson.optJSONArray("steps") == null) return false;
        File dir = new File(new File(filesDir, DIR), id);
        File json = new File(dir, "lesson.json");
        if (json.exists()) return true;
        if (!dir.isDirectory() && !dir.mkdirs()) return false;
        // whole or not at all
        File part = new File(dir, "lesson.part");
        try (java.io.FileOutputStream file = new java.io.FileOutputStream(part)) {
            file.write(lesson.toString().getBytes(StandardCharsets.UTF_8));
        } catch (IOException full) {
            part.delete();
            return false;
        }
        return part.renameTo(json);
    }

    private static boolean remove(File filesDir, String id) {
        if (!LessonText.safeId(id)) return false;
        File dir = new File(new File(filesDir, DIR), id);
        File[] files = dir.listFiles();
        if (files != null) for (File f : files) f.delete();
        return !dir.exists() || dir.delete();
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }
}
