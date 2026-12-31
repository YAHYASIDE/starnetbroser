package com.starnetbroser.localbrowser;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.os.Build;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 🩺 «STAR NET لا يستجيب» (his Dec 2 2026 report: the app hangs all the time, on every phone - even in the safe mode): Android 11+ keeps
 * the reason each app process ended, and for a hang («not responding») the stack of the main thread at that moment. This reads the last
 * ones so the app can show WHICH code was running (our Java, or the web page's JavaScript). Only class / method names - no data.
 */
final class AnrReport {

    private AnrReport() {}

    /** [{at, reason, text, stack}] newest first; empty before Android 11. */
    static JSONArray last(Context context, int max) {
        JSONArray out = new JSONArray();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return out;
        try {
            ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
            List<ApplicationExitInfo> list = am.getHistoricalProcessExitReasons(context.getPackageName(), 0, max);
            for (ApplicationExitInfo info : list) {
                JSONObject o = new JSONObject();
                o.put("at", info.getTimestamp());
                o.put("reason", reasonName(info.getReason()));
                o.put("process", info.getProcessName());
                String why = info.getDescription();
                o.put("text", why == null ? "" : why);
                if (info.getReason() == ApplicationExitInfo.REASON_ANR) o.put("stack", mainThread(info));
                // 💥 a Java crash: Android keeps no stack - the one the app saved itself (CrashNote)
                if (info.getReason() == ApplicationExitInfo.REASON_CRASH) {
                    String crash = CrashNote.near(context, info.getTimestamp());
                    if (!crash.isEmpty()) o.put("stack", crash);
                }
                out.put(o);
            }
        } catch (Exception ignored) {
            // nothing to show
        }
        return out;
    }

    static String reasonName(int reason) {
        switch (reason) {
            case 1: return "exit";
            case 2: return "killedByOS";
            case 3: return "crashJava";
            case 4: return "crashNative";
            case 5: return "lowMemory";
            case 6: return "anr";
            case 7: return "initFailure";
            case 8: return "permissionChange";
            case 9: return "excessiveResource";
            case 10: return "userRequested";
            case 11: return "userStopped";
            case 12: return "dependencyDied";
            case 13: return "other";
            default: return "reason" + reason;
        }
    }

    /** The first lines of the «main» thread in the ANR trace (where the UI thread was stuck). */
    private static String mainThread(ApplicationExitInfo info) {
        try (InputStream in = info.getTraceInputStream()) {
            if (in == null) return "";
            BufferedReader r = new BufferedReader(new InputStreamReader(in));
            List<String> keep = new ArrayList<>();
            boolean inMain = false;
            String line;
            int read = 0;
            while ((line = r.readLine()) != null && read++ < 20000) {
                if (line.startsWith("\"main\"")) {
                    inMain = true;
                } else if (inMain && line.startsWith("\"")) {
                    break;
                }
                if (inMain && keep.size() < 45) keep.add(line);
            }
            return join(keep);
        } catch (Exception e) {
            return "";
        }
    }

    static String join(List<String> lines) {
        StringBuilder b = new StringBuilder();
        for (String l : lines) b.append(l).append('\n');
        return b.toString();
    }
}
