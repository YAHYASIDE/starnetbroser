package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * 🆕 «تحديث جديد» inside the app (his Oct 22 2026 report: the update link opened in Edge and never
 * downloaded). The APK is fetched here into the app's cache and handed straight to Android's
 * installer - no browser. A finished file is kept 30 minutes, so coming back from «السماح من هذا
 * المصدر» installs without downloading again.
 */
final class AppUpdateInstaller {

    interface Progress {
        void onPercent(int percent);
    }

    static final String STATUS_INSTALLING = "installing";
    static final String STATUS_NEEDS_PERMISSION = "needsPermission";

    private static final String DIR = "starnet_update";
    private static final String NAME = "STAR-NET-update.apk";
    private static final long KEEP_MS = 30 * 60 * 1000L;
    private static final int TIMEOUT_MS = 30_000;
    private static final int MAX_REDIRECTS = 5;

    private AppUpdateInstaller() {
    }

    /** 📲 The build the ready file was downloaded for (his Nov 3 2026 ask: the update waits ready, one tap installs). */
    private static final String COMMIT_FILE = "STAR-NET-update.commit";

    /** The commit the downloaded file is, or "" (none / unreadable). */
    static String readyCommit(Context context) {
        File apk = new File(new File(context.getCacheDir(), DIR), NAME);
        File tag = new File(new File(context.getCacheDir(), DIR), COMMIT_FILE);
        if (!apk.isFile() || apk.length() == 0 || !tag.isFile()) return "";
        try (InputStream in = new java.io.FileInputStream(tag)) {
            byte[] bytes = new byte[64];
            int n = in.read(bytes);
            return n > 0 ? new String(bytes, 0, n, java.nio.charset.StandardCharsets.UTF_8).trim() : "";
        } catch (IOException e) {
            return "";
        }
    }

    /** ⬇️ Downloads `commit`'s APK in the background (nothing opens) unless it is already here. `wifiOnly`: only on an
     * unmetered network (the manual tap downloads on any). Blocking - off the main thread. True when it is ready.
     * Synchronized with the tap: a tap during the background download waits for it, then installs that file. */
    static synchronized boolean prefetch(Context context, String url, String commit, boolean wifiOnly) throws IOException {
        if (commit == null || commit.isEmpty()) return false;
        if (commit.equals(readyCommit(context))) return true;
        if (wifiOnly) {
            android.net.ConnectivityManager cm = (android.net.ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null || cm.isActiveNetworkMetered()) return false;
        }
        fetch(context, url, commit, percent -> {});
        return true;
    }

    private static void fetch(Context context, String url, String commit, Progress progress) throws IOException {
        File dir = new File(context.getCacheDir(), DIR);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no cache dir");
        File apk = new File(dir, NAME);
        File part = new File(dir, NAME + ".part");
        download(url, part, progress);
        if (apk.exists() && !apk.delete()) throw new IOException("old file");
        if (!part.renameTo(apk)) throw new IOException("rename failed");
        try (OutputStream out = new FileOutputStream(new File(dir, COMMIT_FILE))) {
            out.write((commit == null ? "" : commit).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
    }

    /** Downloads (unless a fresh copy is there) then opens the installer; blocking - off the main thread. */
    static String downloadAndInstall(Context context, String url, Progress progress) throws IOException {
        return downloadAndInstall(context, url, null, progress);
    }

    /** `commit`: the build wanted - a file already downloaded for it (in the background) installs at once, however old. */
    static synchronized String downloadAndInstall(Context context, String url, String commit, Progress progress) throws IOException {
        File dir = new File(context.getCacheDir(), DIR);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no cache dir");
        File apk = new File(dir, NAME);
        boolean ready = commit != null && !commit.isEmpty() && commit.equals(readyCommit(context));
        if (needsFetch(ready, commit != null && !commit.isEmpty(), apk.isFile(), System.currentTimeMillis() - apk.lastModified(), apk.length())) {
            fetch(context, url, commit, progress);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.getPackageManager().canRequestPackageInstalls()) {
            Intent allow = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName()));
            allow.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(allow);
            return STATUS_NEEDS_PERMISSION;
        }
        Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + CaptureFileProvider.AUTHORITY_SUFFIX, apk);
        Intent install = new Intent(Intent.ACTION_VIEW);
        install.setDataAndType(uri, "application/vnd.android.package-archive");
        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(install);
        return STATUS_INSTALLING;
    }

    /**
     * 🩺 His Dec 2 2026 «التثبيت لا يصلح: أنزّل التحديث، أثبّته، أرجع فأجد التطبيق القديم وما زال يطلب تحديثًا»: a file left from an EARLIER
     * download (under 30 minutes old) was installed again as if it were the new one. When a build is wanted (`commit` given) the file is used
     * ONLY when it was downloaded for exactly that build; the age rule is only for a call that names no build. Pure - AppUpdateInstallerTest.
     */
    static boolean needsFetch(boolean readyForCommit, boolean commitGiven, boolean fileExists, long ageMs, long length) {
        if (readyForCommit) return false;
        if (commitGiven) return true;
        return !fileExists || ageMs > KEEP_MS || length == 0;
    }

    /** After the app is running the build whose file was downloaded: the file is no use any more (never installed again by mistake). */
    static void dropIfInstalled(Context context, String runningCommit) {
        if (runningCommit == null || runningCommit.isEmpty()) return;
        String ready = readyCommit(context);
        if (ready.isEmpty() || !ready.equals(runningCommit)) return;
        File dir = new File(context.getCacheDir(), DIR);
        new File(dir, NAME).delete();
        new File(dir, COMMIT_FILE).delete();
    }

    private static void download(String url, File target, Progress progress) throws IOException {
        HttpURLConnection connection = open(url);
        try {
            long total = contentLength(connection);
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(target)) {
                byte[] buffer = new byte[64 * 1024];
                long done = 0;
                int last = -1;
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    done += read;
                    int percent = total > 0 ? (int) Math.min(100, done * 100 / total) : -1;
                    if (percent != last) {
                        last = percent;
                        progress.onPercent(percent);
                    }
                }
                if (total > 0 && done != total) throw new IOException("incomplete");
            }
        } finally {
            connection.disconnect();
        }
    }

    /** The size in bytes, or -1 (getContentLengthLong needs Android 7; the app runs from 5.1). */
    private static long contentLength(HttpURLConnection connection) {
        try {
            return Long.parseLong(connection.getHeaderField("Content-Length").trim());
        } catch (RuntimeException e) {
            return -1;
        }
    }

    /** GitHub's release link redirects to its file host - followed by hand (https only). */
    private static HttpURLConnection open(String url) throws IOException {
        String current = url;
        for (int i = 0; i <= MAX_REDIRECTS; i++) {
            if (!current.startsWith("https://")) throw new IOException("not https");
            HttpURLConnection connection = (HttpURLConnection) new URL(current).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            int status = connection.getResponseCode();
            if (status >= 300 && status < 400) {
                String next = connection.getHeaderField("Location");
                connection.disconnect();
                if (next == null) throw new IOException("redirect without location");
                current = new URL(new URL(current), next).toString();
                continue;
            }
            if (status != 200) {
                connection.disconnect();
                throw new IOException("HTTP " + status);
            }
            return connection;
        }
        throw new IOException("too many redirects");
    }
}
