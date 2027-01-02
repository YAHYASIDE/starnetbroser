package com.starnetbroser.localbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 👁 The WhatsApp conversation a receipt was opened from: once its picture fills the screen, the conversation behind it can be read no more, so what was
 * over and in it is kept in memory for a few minutes (never written, never sent). Only while «كلاص» is on.
 */
final class ChatEyes {

    static final class Chat {
        final String app;
        final String title;
        final List<String> lines;
        final long at;

        Chat(String app, String title, List<String> lines, long at) {
            this.app = app;
            this.title = title;
            this.lines = lines;
            this.at = at;
        }
    }

    private static final long KEEP_MS = 10 * 60_000;
    private static final long REST_MS = 600;
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();
    private static volatile Chat last;
    private static volatile long lookedAt;

    private ChatEyes() {}

    static boolean isChat(CharSequence app) {
        return app != null && (WhatsAppLink.PERSONAL.contentEquals(app) || WhatsAppLink.BUSINESS.contentEquals(app));
    }

    /** A tap in WhatsApp (also the one that opens the picture: the conversation is still there), or a new page of it. */
    static void look(AssistantAccessibilityService service, boolean tap) {
        long now = System.currentTimeMillis();
        if (!FloatingAssistantService.isWanted(service) || (!tap && now - lookedAt < REST_MS)) return;
        lookedAt = now;
        WORK.execute(() -> {
            try {
                read(service);
            } catch (RuntimeException | StackOverflowError changed) {
                // the page went away while it was read: what was known stays
            }
        });
    }

    /** The conversation on the screen now, or null. */
    static Chat read(AssistantAccessibilityService service) {
        AccessibilityNodeInfo root = service.pageOnScreen();
        if (root == null || !isChat(root.getPackageName())) return null;
        String app = root.getPackageName().toString();
        String title = title(root, app + ":id/conversation_contact_name", new int[] { 600 }, 0);
        if (title == null) return null;
        last = new Chat(app, title, service.screenWords(), System.currentTimeMillis());
        return last;
    }

    private static String title(AccessibilityNodeInfo node, String id, int[] left, int depth) {
        if (node == null || left[0]-- <= 0 || depth > 40) return null;
        if (id.equals(node.getViewIdResourceName())) return node.getText() == null ? null : node.getText().toString();
        for (int i = 0; i < node.getChildCount(); i++) {
            String found = title(node.getChild(i), id, left, depth + 1);
            if (found != null) return found;
        }
        return null;
    }

    /** The one a picture on the screen of `app` was opened from. */
    static Chat behind(String app) {
        Chat c = last;
        return c != null && c.app.equals(app) && System.currentTimeMillis() - c.at < KEEP_MS ? c : null;
    }

    static void forget() {
        last = null;
    }

    // ---- who he recorded from a conversation: the name in his phone is often not the one in STAR NET ----

    private static final int MOST = 400;
    /** Two different customers from one conversation (a worker who sends for many): it says nothing. */
    private static final String MANY = "*";

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("starnet_chat_who", Context.MODE_PRIVATE);
    }

    /** «SL-KIT 57» alone is a whole name: two of them are two conversations. */
    private static String key(String title) {
        int code = WhoIsIt.code(title);
        return (code > 0 ? "#" + code + " " : "") + WhoIsIt.name(title);
    }

    static String before(Context context, String title) {
        String key = key(title);
        String who = key.isEmpty() ? null : prefs(context).getString(key, null);
        return who == null || who.equals(MANY) ? null : who;
    }

    static void learned(Context context, String title, String customer) {
        String key = key(title);
        if (key.isEmpty() || customer == null || customer.isEmpty()) return;
        SharedPreferences p = prefs(context);
        String had = p.getString(key, null);
        if (had != null && (had.equals(customer) || had.equals(MANY))) return;
        SharedPreferences.Editor edit = p.edit();
        if (p.getAll().size() >= MOST) edit.clear();
        edit.putString(key, had == null ? customer : MANY).apply();
    }
}
