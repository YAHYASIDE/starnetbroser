package com.starnetbroser.localbrowser;

import android.accessibilityservice.AccessibilityService;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * 🔑 Writes a card's own code where its app asks for it (his Dec 31 2026 ask: «يلصق الرموز تلقائيًا بدون تدخل مني فقط عندما أكون في المكان»): KAST's code in
 * KAST, RedotPay's in RedotPay, only on the page that says a code was sent, and nothing is pressed after it. A purchase's code goes to the page of the
 * device's browser instead (CardFillController). Off the main thread.
 */
final class CodePaste {

    private CodePaste() {}

    /** «Verification code sent to your email» - never the app's own passcode page. */
    static final Pattern CODE_PAGE = Pattern.compile(
        "verification code|security code|code (?:was |has been |we )?sent|sent (?:you )?(?:a |an |the )?(?:\\S{1,12} )?(?:code|otp)|enter (?:the |your )?(?:\\d.?digit )?(?:code|otp)|رمز التحقق|أدخل الرمز|أرسلنا.{0,20}رمز",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern PASTE = Pattern.compile("\\s*(?:paste|paste code|لصق|الصق)\\s*", Pattern.CASE_INSENSITIVE);

    /** «kast» / «redot» for that card's app, else "". */
    static String cardInFront(String app) {
        String a = app == null ? "" : app.toLowerCase(Locale.ROOT);
        return a.contains("redotpay") ? "redot" : a.contains("kast") ? "kast" : "";
    }

    /** The card's app on the screen now. Not «the active window»: a touch on our own line over the app makes ours the active one. */
    static String cardOnScreen(AccessibilityService service) {
        try {
            for (AccessibilityWindowInfo window : service.getWindows()) {
                AccessibilityNodeInfo root = window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION ? window.getRoot() : null;
                String card = root == null ? "" : cardInFront(String.valueOf(root.getPackageName()));
                if (!card.isEmpty()) return card;
            }
        } catch (RuntimeException changing) {
            // the next look
        }
        return "";
    }

    private static final class Page {
        final List<AccessibilityNodeInfo> boxes = new ArrayList<>();
        final StringBuilder words = new StringBuilder();
        AccessibilityNodeInfo paste;

        boolean asks() {
            return CODE_PAGE.matcher(words).find();
        }

        /** The digits standing in the boxes, or drawn beside a hidden one. */
        boolean has(String code) {
            StringBuilder typed = new StringBuilder();
            for (AccessibilityNodeInfo b : boxes) if (b.getText() != null) typed.append(b.getText());
            return typed.toString().replaceAll("\\s", "").contains(code) || words.toString().replaceAll("\\s", "").contains(code);
        }
    }

    private static Page page(AccessibilityService service) {
        Page page = new Page();
        int[] left = { 3000 };
        for (AccessibilityWindowInfo window : service.getWindows()) {
            if (window.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) continue;
            AccessibilityNodeInfo root = window.getRoot();
            if (root != null && !cardInFront(String.valueOf(root.getPackageName())).isEmpty()) collect(root, page, left, 0);
        }
        return page;
    }

    private static void collect(AccessibilityNodeInfo node, Page page, int[] left, int depth) {
        if (node == null || depth > 80 || left[0]-- <= 0) return;
        // such an app often keeps one unseen box under six drawn squares
        boolean box = AssistantAccessibilityService.isEditable(node);
        if (box) page.boxes.add(node);
        if (!box && !node.isVisibleToUser()) return;
        String text = node.getText() == null ? "" : node.getText().toString();
        String desc = node.getContentDescription() == null ? "" : node.getContentDescription().toString();
        if (!box) page.words.append(text.isEmpty() ? desc : text).append('\n');
        if (page.paste == null && (PASTE.matcher(text).matches() || PASTE.matcher(desc).matches())) page.paste = node;
        for (int i = 0; i < node.getChildCount(); i++) collect(node.getChild(i), page, left, depth + 1);
    }

    /** The app in front asks for its code now. */
    static boolean asks(AccessibilityService service) {
        try {
            return page(service).asks();
        } catch (RuntimeException changing) {
            return false;
        }
    }

    /** True = the code stands there, or the app took it and went on. */
    static boolean write(AccessibilityService service, String code) {
        try {
            Page page = page(service);
            if (!page.asks()) return false;
            if (page.has(code)) return true;
            if (type(page.boxes, code) && taken(service, code)) return true;
            page = page(service);
            if (!page.asks() || page.paste == null) return false;
            ClipboardManager clipboard = (ClipboardManager) service.getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard == null) return false;
            clipboard.setPrimaryClip(secret(code));
            AccessibilityNodeInfo press = page.paste;
            while (press != null && !press.isClickable()) press = press.getParent();
            return press != null && press.performAction(AccessibilityNodeInfo.ACTION_CLICK) && taken(service, code);
        } catch (RuntimeException changing) {
            return false;
        }
    }

    private static boolean type(List<AccessibilityNodeInfo> boxes, String code) {
        if (boxes.isEmpty()) return false;
        if (boxes.size() >= code.length()) {
            boolean all = true;
            for (int i = 0; i < code.length(); i++) all &= set(boxes.get(i), code.substring(i, i + 1));
            return all;
        }
        AccessibilityNodeInfo to = null;
        for (AccessibilityNodeInfo b : boxes) if (b.isFocused()) to = b;
        // two boxes and none chosen: which one is a guess
        if (to == null && boxes.size() == 1) to = boxes.get(0);
        return to != null && set(to, code);
    }

    private static boolean set(AccessibilityNodeInfo box, String text) {
        box.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        Bundle args = new Bundle();
        args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        return box.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
    }

    private static boolean taken(AccessibilityService service, String code) {
        try {
            Thread.sleep(700);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        Page now = page(service);
        return !now.asks() || now.has(code);
    }

    /** A copied code: Android's own little preview of what was copied does not write it out. */
    static ClipData secret(String code) {
        ClipData clip = ClipData.newPlainText("كلاص", code);
        if (Build.VERSION.SDK_INT >= 24) {
            android.os.PersistableBundle hidden = new android.os.PersistableBundle();
            hidden.putBoolean("android.content.extra.IS_SENSITIVE", true);
            clip.getDescription().setExtras(hidden);
        }
        return clip;
    }
}
