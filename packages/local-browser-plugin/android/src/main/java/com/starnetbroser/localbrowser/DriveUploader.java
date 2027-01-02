package com.starnetbroser.localbrowser;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * ☁️ Uploads one backup file to Google Drive by STREAMING it from the phone's disk (his Dec 2 2026 report: the backup to Drive closes the
 * app; the file was built in memory and sent as one string through the web bridge, several copies at once). Resumable upload, the body read
 * from the file in small pieces, so the app never holds the whole file. Errors carry the HTTP status for the caller (a 401 = token dropped).
 */
final class DriveUploader {

    private DriveUploader() {}

    static final String UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name";
    private static final int TIMEOUT_MS = 60_000;

    /** Thrown with the HTTP status (or -1 for a network error). */
    static final class UploadError extends IOException {
        final int status;

        UploadError(String message, int status) {
            super(message);
            this.status = status;
        }
    }

    /** Told how many bytes have gone up so far (about every 512 KB, and once at the end). */
    interface Progress {
        void onBytes(long sent, long total);
    }

    private static final long REPORT_EVERY = 512L * 1024;

    /** Uploads `file` as `name` into `folderId`; returns the Drive file id. */
    static String upload(String token, String folderId, String name, File file) throws IOException {
        return upload(token, folderId, name, file, null);
    }

    /** Same as {@link #upload(String, String, String, File)}, reporting progress as the bytes go up. */
    static String upload(String token, String folderId, String name, File file, Progress progress) throws IOException {
        long length = file.length();
        if (length <= 0) throw new UploadError("الملف فارغ", -1);
        String location = startSession(token, folderId, name, length);
        HttpURLConnection put = (HttpURLConnection) new URL(location).openConnection();
        put.setRequestMethod("PUT");
        put.setConnectTimeout(TIMEOUT_MS);
        put.setReadTimeout(TIMEOUT_MS);
        put.setDoOutput(true);
        put.setFixedLengthStreamingMode(length);
        put.setRequestProperty("Content-Type", "application/octet-stream");
        put.setRequestProperty("Content-Length", String.valueOf(length));
        try (InputStream in = new FileInputStream(file); OutputStream out = put.getOutputStream()) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            long sent = 0;
            long reported = 0;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
                sent += read;
                if (progress != null && sent - reported >= REPORT_EVERY) {
                    reported = sent;
                    progress.onBytes(sent, length);
                }
            }
            if (progress != null) progress.onBytes(sent, length);
        }
        int status = put.getResponseCode();
        String body = read(status >= 400 ? put.getErrorStream() : put.getInputStream());
        put.disconnect();
        if (status != 200 && status != 201) throw new UploadError("Drive رفض الرفع (" + status + ")", status);
        try {
            return new JSONObject(body).optString("id", "");
        } catch (org.json.JSONException e) {
            throw new UploadError("رد Drive غير مفهوم", status);
        }
    }

    private static String startSession(String token, String folderId, String name, long length) throws IOException {
        HttpURLConnection post = (HttpURLConnection) new URL(UPLOAD_URL).openConnection();
        post.setRequestMethod("POST");
        post.setConnectTimeout(TIMEOUT_MS);
        post.setReadTimeout(TIMEOUT_MS);
        post.setDoOutput(true);
        post.setRequestProperty("Authorization", "Bearer " + token);
        post.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
        post.setRequestProperty("X-Upload-Content-Type", "application/octet-stream");
        post.setRequestProperty("X-Upload-Content-Length", String.valueOf(length));
        JSONObject meta = new JSONObject();
        try {
            meta.put("name", name);
            meta.put("parents", new org.json.JSONArray().put(folderId));
            meta.put("mimeType", "application/octet-stream");
        } catch (org.json.JSONException e) {
            throw new UploadError("بيانات الملف غير صالحة", -1);
        }
        byte[] bytes = meta.toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream out = post.getOutputStream()) {
            out.write(bytes);
        }
        int status = post.getResponseCode();
        String location = post.getHeaderField("Location");
        String body = read(status >= 400 ? post.getErrorStream() : post.getInputStream());
        post.disconnect();
        if (status != 200 || location == null || location.isEmpty()) {
            throw new UploadError("Drive لم يبدأ الرفع (" + status + ") " + body, status);
        }
        return location;
    }

    private static String read(InputStream in) throws IOException {
        if (in == null) return "";
        try (InputStream s = in) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = s.read(buf)) != -1 && out.size() < 64 * 1024) out.write(buf, 0, n);
            return out.toString("UTF-8");
        }
    }
}
