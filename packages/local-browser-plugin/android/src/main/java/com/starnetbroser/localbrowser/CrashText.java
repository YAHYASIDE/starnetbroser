package com.starnetbroser.localbrowser;

/**
 * 💥 What a Java crash leaves for «🩺 فحص التعليق» (his Dec 31 2026 report: «crashJava» twice with no cause shown - Android keeps no stack for
 * a Java crash). Pure text work, no android.* (JUnit: CrashTextTest): the exception's kinds and the app's own lines of its stack, never data -
 * a message is cut short and long numbers in it are hidden.
 */
final class CrashText {
    static final int MAX_LINES = 24;
    static final int MAX_MESSAGE = 120;
    /** A saved crash belongs to an exit Android reported within this time. */
    static final long NEAR_MS = 60_000;

    private CrashText() {}

    static String of(String thread, Throwable error) {
        StringBuilder out = new StringBuilder();
        out.append("thread ").append(thread == null ? "?" : thread);
        int lines = 1;
        Throwable e = error;
        for (int depth = 0; e != null && depth < 4 && lines < MAX_LINES; depth++, e = e.getCause()) {
            out.append('\n').append(depth == 0 ? "" : "caused by ").append(e.getClass().getName());
            String message = message(e.getMessage());
            if (!message.isEmpty()) out.append(": ").append(message);
            lines++;
            int shown = 0;
            for (StackTraceElement frame : e.getStackTrace()) {
                if (lines >= MAX_LINES) break;
                // the app's own lines first; a few of the others around the top give the place
                boolean ours = frame.getClassName().startsWith("com.starnetbroser");
                if (!ours && shown >= 3) continue;
                out.append("\n  at ").append(frame.getClassName()).append('.').append(frame.getMethodName());
                if (frame.getLineNumber() > 0) out.append(':').append(frame.getLineNumber());
                lines++;
                shown++;
            }
        }
        return out.toString();
    }

    static String message(String raw) {
        if (raw == null) return "";
        String one = raw.replace('\n', ' ').replaceAll("\\d{5,}", "•••");
        return one.length() > MAX_MESSAGE ? one.substring(0, MAX_MESSAGE) + "…" : one;
    }

    /** The saved crash nearest to an exit's time (each entry: its time, its text), or "" when none is close enough. */
    static String near(long[] times, String[] texts, long exitAt) {
        String best = "";
        long bestGap = NEAR_MS + 1;
        for (int i = 0; i < times.length && i < texts.length; i++) {
            long gap = Math.abs(times[i] - exitAt);
            if (gap < bestGap) {
                bestGap = gap;
                best = texts[i];
            }
        }
        return bestGap <= NEAR_MS ? best : "";
    }
}
