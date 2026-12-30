package com.starnetbroser.localbrowser;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 📥 The rules of «لقطات التحويل» that need no Android (his Dec 30 2026 ask: every transfer screenshot that comes on WhatsApp is read
 * by itself). Which pictures are looked at, and who sent one. Pure - JUnit: WhatsAppShotRulesTest.
 */
final class WhatsAppShotRules {

    private WhatsAppShotRules() {}

    /** A picture is saved within seconds of its message; a slow line takes a little longer. */
    static final long NOTE_BEFORE_MS = 3 * 60_000L;
    static final long NOTE_AFTER_MS = 30_000L;

    /** One WhatsApp message that carried a picture. */
    static final class Note {
        final String name;
        final String phone;
        final long at;

        Note(String name, String phone, long at) {
            this.name = name == null ? "" : name.trim();
            this.phone = phone;
            this.at = at;
        }
    }

    /** Only what others sent him: WhatsApp's pictures folder (ordinary or Business) - never «Sent», never stickers, status or his camera. */
    static boolean isReceived(String path) {
        if (path == null) return false;
        String p = path.toLowerCase(Locale.ROOT);
        if (!p.contains("/whatsapp images/") && !p.contains("/whatsapp business images/")) return false;
        return !p.contains("/sent/") && !p.contains("/private/");
    }

    /** WhatsApp writes a picture's message as «📷 صورة» / «📷 Photo» / «📷 <his words>». */
    static boolean isPhotoMessage(String text) {
        if (text == null) return false;
        String t = text.replaceAll("[\u200e\u200f\u202a-\u202e\u2066-\u2069]", "").trim();
        return t.startsWith("\uD83D\uDCF7");
    }

    /** The people whose picture message came just before the picture was saved (one name = him; more = it can't be told apart). */
    static Map<String, Note> sendersOf(List<Note> notes, long savedAt) {
        Map<String, Note> out = new LinkedHashMap<>();
        for (Note n : notes) {
            if (n.at < savedAt - NOTE_BEFORE_MS || n.at > savedAt + NOTE_AFTER_MS) continue;
            String key = n.phone != null && !n.phone.isEmpty() ? n.phone : n.name;
            if (!key.isEmpty()) out.put(key, n);
        }
        return out;
    }

    /** How much smaller to decode, so the longer side stays at or under `max` (a power of two, as Android wants). */
    static int sampleSize(int width, int height, int max) {
        int sample = 1;
        while (Math.max(width, height) / (sample * 2) >= max) sample *= 2;
        return sample;
    }
}
