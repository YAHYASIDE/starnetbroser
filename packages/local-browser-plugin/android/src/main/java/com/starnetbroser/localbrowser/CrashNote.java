package com.starnetbroser.localbrowser;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 💥 Keeps the cause of a Java crash on the phone (his Dec 31 2026 🩺: «crashJava» with nothing to say why): the app's own handler writes
 * CrashText into a small file, then lets Android close the app as before. AnrReport puts it under the crash's exit in «🩺 فحص التعليق».
 */
final class CrashNote {
    private static final String FILE = "starnet_crashes.json";
    private static final int KEEP = 5;

    private CrashNote() {}

    static void install(Context context) {
        final Context app = context.getApplicationContext();
        final Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        if (before instanceof Keeper) return;
        Thread.setDefaultUncaughtExceptionHandler(new Keeper(app, before));
    }

    private static final class Keeper implements Thread.UncaughtExceptionHandler {
        private final Context app;
        private final Thread.UncaughtExceptionHandler before;

        Keeper(Context app, Thread.UncaughtExceptionHandler before) {
            this.app = app;
            this.before = before;
        }

        @Override
        public void uncaughtException(Thread thread, Throwable error) {
            try {
                save(app, System.currentTimeMillis(), CrashText.of(thread.getName(), error));
            } catch (Throwable ignored) {
                // never in the way of the crash itself
            }
            if (before != null) before.uncaughtException(thread, error);
            else {
                android.os.Process.killProcess(android.os.Process.myPid());
                System.exit(10);
            }
        }
    }

    private static synchronized void save(Context app, long at, String text) throws Exception {
        JSONArray list = read(app);
        JSONArray kept = new JSONArray();
        kept.put(new JSONObject().put("at", at).put("text", text));
        for (int i = 0; i < list.length() && kept.length() < KEEP; i++) kept.put(list.get(i));
        try (FileOutputStream out = new FileOutputStream(new File(app.getFilesDir(), FILE))) {
            out.write(kept.toString().getBytes(StandardCharsets.UTF_8));
        }
    }

    private static JSONArray read(Context app) {
        try {
            File file = new File(app.getFilesDir(), FILE);
            if (!file.exists()) return new JSONArray();
            return new JSONArray(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    /** The saved crash for an exit at this time, or "". */
    static String near(Context context, long exitAt) {
        JSONArray list = read(context.getApplicationContext());
        long[] times = new long[list.length()];
        String[] texts = new String[list.length()];
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            times[i] = o == null ? 0 : o.optLong("at");
            texts[i] = o == null ? "" : o.optString("text");
        }
        return CrashText.near(times, texts, exitAt);
    }
}
