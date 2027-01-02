package com.starnetbroser.localbrowser;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

/**
 * 💳 «أضف البطاقة» in a device's browser, by itself (his choice - the KAST card is kept unfrozen):
 * he picks one of his saved cards (CardFillStore, CardFillSheet) from «💳» or by tapping the empty
 * card-number / name-on-card box (nothing else shows the list - cardFieldTap.ts), and the
 * app opens Billing → Payment Method → Edit, fills the card, taps Save, picks Email on the card
 * company's «Verify transaction», types the code from no-reply's mail (read from the phone's mail
 * notification - PaymentCodeInbox - or from what he copied) and taps Submit, then tells him when
 * Billing shows the card's last 4 and runs «مزامنة». The steps are decided by CardAddFlow.
 * starnetCardFill.js runs at the start of every frame (the card fields are often inside the
 * payment company's frames) and reports what it shows; a card goes only to the secure frames that
 * have card fields, a code only to the frame that shows the code field. Nothing is logged.
 */
final class CardFillController {

    interface Host {
        /** Taps Billing in Starlink's side rail. */
        void openBilling();

        /** The card is on the device: read it into the app («مزامنة»). */
        void cardSaved();
    }

    private static final String BRIDGE = "starnetCardFill";
    /** After a fill the fields get focus again - don't pop the list right back up. */
    private static final long QUIET_AFTER_FILL_MS = 6000;
    /** He closed the list without a card: he wants to type - the next taps don't bring it back at once. */
    private static final long QUIET_AFTER_CLOSE_MS = 15_000;
    /** He copied a part of a card: he is about to tap the box to paste it. */
    private static final long QUIET_AFTER_COPY_MS = 2 * 60_000L;
    private static final long FILL_DEBOUNCE_MS = 800;
    private static final long SAVE_DELAY_MS = 1500;
    private static final long TICK_MS = 5000;
    /** A loose payment-code screen is read once per this long. */
    private static final long LOOSE_MS = 3 * 60_000L;
    /** A code of «كلاص» sent this long before its page showed may be for it (its time is Google's, so little is needed). */
    private static final long CARD_CODE_GRACE_MS = 40_000L;

    private final Activity activity;
    private final Host host;
    private final Handler handler = new Handler(Looper.getMainLooper());
    /** Frames with card fields (only these receive a card). */
    private final List<JavaScriptReplyProxy> cardFrames = new ArrayList<>();
    private boolean on;
    private boolean showing;
    private long filledAt;
    private long quietUntil;
    /** What he copied from a card here - never taken for the payment's code (a security or postal code looks like one). */
    private String copiedFromCard;
    private boolean toldFilled;

    private CardAddFlow flow;
    private String flowPayload;
    private String lastOnFile;
    private JavaScriptReplyProxy paymentEditFrame;
    private JavaScriptReplyProxy otpFrame;
    /** 💳 The codes typed in this run - never typed again (a refused or replaced one). */
    private final java.util.Set<String> sentCodes = new java.util.HashSet<>();
    /** What was on the clipboard when the code field showed - an old copy is never the code. */
    private String clipAtOtp;
    /** 💳 Reads the card company's code from the card's billing Gmail, when linked. */
    private GmailCodeFetcher codeFromGmail;
    private final PaymentCodeInbox.Listener codeListener = code -> new Handler(Looper.getMainLooper()).post(() -> sendCode(code));
    /** 🔑 A payment's code screen outside «أضف البطاقة» (his Oct 30 2026 report: a $83.33 payment's code was never
     * read): its frame, and when it showed (0 = none waiting). */
    private JavaScriptReplyProxy looseOtpFrame;
    private long looseSince;
    private final PaymentCodeInbox.Listener looseListener = code -> new Handler(Looper.getMainLooper()).post(() -> sendLooseCode(code));

    CardFillController(Activity activity, Host host) {
        this.activity = activity;
        this.host = host;
    }

    /** Before the first page loads. False when there are no cards or this WebView can't. */
    boolean setUp(WebView webView) {
        // (no saved card is fine: a payment's code screen is read too - his Oct 30 2026 report)
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return false;
        String script = loadScript();
        if (script == null) return false;
        Set<String> everyOrigin = Collections.singleton("*");
        try {
            WebViewCompat.addWebMessageListener(webView, BRIDGE, everyOrigin, (view, message, sourceOrigin, isMainFrame, replyProxy) ->
                onMessage(message.getData(), sourceOrigin, replyProxy));
            WebViewCompat.addDocumentStartJavaScript(webView, script, everyOrigin);
        } catch (RuntimeException e) {
            return false;
        }
        on = true;
        return true;
    }

    boolean isOn() {
        return on;
    }

    /** A new page in the main frame: the old frames are gone. */
    void onNewPage() {
        cardFrames.clear();
        paymentEditFrame = null;
        otpFrame = null;
        // a waiting payment code keeps waiting; its screen tells its new frame again
        looseOtpFrame = null;
    }

    /** The screen is gone. */
    void release() {
        endLoose();
        endFlow();
        handler.removeCallbacksAndMessages(null);
    }

    /** Back from the mail app: the code he copied («نسخ الرمز»). */
    void onWindowFocus(boolean hasFocus) {
        if (hasFocus && !flowRunning() && looseSince > 0) {
            String clip = readClipboard();
            String code = PaymentCode.fromClipboard(clip);
            if (code != null && !clip.equals(clipAtOtp) && !clip.equals(copiedFromCard) && !CardCodeWatch.isCardsOwn(code)) sendLooseCode(code);
            return;
        }
        if (!hasFocus || !flowRunning() || !flow.awaitingCode()) return;
        String clip = readClipboard();
        String code = PaymentCode.fromClipboard(clip);
        if (code != null && !clip.equals(clipAtOtp) && !clip.equals(copiedFromCard) && !CardCodeWatch.isCardsOwn(code)) sendCode(code);
    }

    private boolean flowRunning() {
        return flow != null && !flow.isOver(System.currentTimeMillis());
    }

    private void onMessage(String data, Uri sourceOrigin, JavaScriptReplyProxy frame) {
        if (sourceOrigin == null || !CardFillMessage.isSecureOrigin(sourceOrigin.getScheme())) return;
        String type = CardFillMessage.type(data);
        if (type == null) return;
        long now = System.currentTimeMillis();
        switch (type) {
            case "ready":
                if (!cardFrames.contains(frame)) cardFrames.add(frame);
                if (flowRunning() && !flow.isFilled()) {
                    flow.formAsked();
                    handler.removeCallbacks(fillNow);
                    handler.postDelayed(fillNow, FILL_DEBOUNCE_MS);
                }
                break;
            case "focus":
                if (!cardFrames.contains(frame)) cardFrames.add(frame);
                if (!flowRunning() && now > quietUntil && now - filledAt > QUIET_AFTER_FILL_MS && !CardFillStore.cards(activity).isEmpty()) showPicker();
                break;
            case "filled":
                onFilled(CardFillMessage.count(data));
                break;
            case "sight":
                onSight(frame, CardAddFlow.Sight.of(data), now);
                break;
            case "clicked":
                onClicked(CardFillMessage.text(data, "what"), now);
                break;
            case "stuck":
                onStuck(CardFillMessage.text(data, "what"));
                break;
            default:
                break;
        }
    }

    private void onFilled(int count) {
        if (count <= 0 || toldFilled) return;
        toldFilled = true;
        if (!flowRunning()) {
            Toast.makeText(activity, "💳 مُلئت بيانات البطاقة - راجعها ثم احفظ", Toast.LENGTH_SHORT).show();
            return;
        }
        CardAddFlow.Action action = flow.filled(count);
        Toast.makeText(activity, "💳 مُلئت البطاقة - يحفظها التطبيق الآن", Toast.LENGTH_SHORT).show();
        if (action == CardAddFlow.Action.SAVE) handler.postDelayed(this::sendSave, SAVE_DELAY_MS);
    }

    private void onSight(JavaScriptReplyProxy frame, CardAddFlow.Sight s, long now) {
        if (s.paymentEdit) {
            paymentEditFrame = frame;
            if (s.onFile != null) lastOnFile = s.onFile;
        }
        if (!flowRunning()) {
            if (s.otp) awaitLooseCode(frame, now);
            return;
        }
        switch (flow.onSight(frame, s, now)) {
            case OPEN_FORM:
                send(frame, "{\"cmd\":\"open-form\"}");
                break;
            case SAVE:
                handler.postDelayed(this::sendSave, SAVE_DELAY_MS);
                break;
            case EMAIL:
                send(frame, "{\"cmd\":\"email\"}");
                break;
            case AWAIT_CODE:
                otpFrame = frame;
                awaitCode();
                break;
            case SAVED:
                Toast.makeText(activity, "✅ البطاقة •••• " + flow.last4 + " صارت على هذا الجهاز", Toast.LENGTH_LONG).show();
                AlertSound.play(activity);
                endFlow();
                host.cardSaved();
                break;
            case NEEDS_VERIFICATION:
                Toast.makeText(activity, "⚠️ Starlink يطلب تحققًا إضافيًا - غالبًا بطاقة KAST مجمّدة: ألغِ تجميدها في KAST ثم أعد «💳»", Toast.LENGTH_LONG).show();
                AlertSound.play(activity);
                endFlow();
                break;
            case DECLINED:
                Toast.makeText(activity, "❌ رُفضت البطاقة - راجع رصيدها وبياناتها", Toast.LENGTH_LONG).show();
                AlertSound.play(activity);
                endFlow();
                break;
            default:
                break;
        }
    }

    private void onClicked(String what, long now) {
        if (!flowRunning() || what == null) return;
        flow.clicked(what, now);
        if ("save".equals(what)) Toast.makeText(activity, "💾 ضُغط Save - ينتظر Starlink", Toast.LENGTH_SHORT).show();
        else if ("email".equals(what)) Toast.makeText(activity, "📧 طُلب الرمز على البريد", Toast.LENGTH_SHORT).show();
        else if ("code".equals(what)) Toast.makeText(activity, "✅ أُدخل رمز no-reply وضُغط Submit", Toast.LENGTH_SHORT).show();
    }

    private void onStuck(String what) {
        if (!flowRunning() || what == null) return;
        String message;
        switch (what) {
            case "save": message = "اضغط «Save» بنفسك - يكمل التطبيق بعدها"; break;
            case "email": message = "اختر «Email» بنفسك - يكمل التطبيق بعدها"; break;
            case "code": message = "أُدخل الرمز - اضغط «Submit» بنفسك"; break;
            case "open-form": message = "افتح «Payment Method» ← «Edit» بنفسك - يكمل التطبيق بعدها"; break;
            default: return;
        }
        Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
    }

    /** The saved cards; the one picked is added to this device by itself. */
    void showPicker() {
        if (showing || activity.isFinishing()) return;
        List<CardFillStore.Card> cards = CardFillStore.cards(activity);
        if (cards.isEmpty()) {
            Toast.makeText(activity, "لا بطاقات للتعبئة - أكمل بيانات بطاقاتك في «ستارلينك والبطاقة»", Toast.LENGTH_LONG).show();
            return;
        }
        showing = true;
        new CardFillSheet(activity, cards, new CardFillSheet.Listener() {
            @Override
            public void onPick(CardFillStore.Card card) {
                CardFillStore.markUsed(activity, card.id, System.currentTimeMillis());
                startFlow(card.payload);
            }

            @Override
            public void onCopy(CardFillStore.Card card, String value, boolean isNumber) {
                copiedFromCard = value;
                quietUntil = System.currentTimeMillis() + QUIET_AFTER_COPY_MS;
                if (isNumber) CardFillStore.markUsed(activity, card.id, System.currentTimeMillis());
            }

            @Override
            public void onClosed() {
                showing = false;
                quietUntil = Math.max(quietUntil, System.currentTimeMillis() + QUIET_AFTER_CLOSE_MS);
            }
        }).show();
    }

    private void startFlow(String payload) {
        endLoose();
        endFlow();
        long now = System.currentTimeMillis();
        flow = new CardAddFlow(PaymentCode.last4OfPayload(payload), now, lastOnFile);
        flowPayload = payload;
        handler.postDelayed(tick, TICK_MS);
        if (!cardFrames.isEmpty()) {
            flow.formAsked();
            fillNow.run();
        } else if (paymentEditFrame != null) {
            flow.formAsked();
            send(paymentEditFrame, "{\"cmd\":\"open-form\"}");
        } else {
            Toast.makeText(activity, "💳 يفتح Billing ← Payment Method…", Toast.LENGTH_SHORT).show();
            host.openBilling();
        }
    }

    private final Runnable fillNow = this::fillCard;

    private void fillCard() {
        if (!flowRunning() || flowPayload == null) return;
        if (cardFrames.isEmpty()) {
            Toast.makeText(activity, "لم تُعرف خانات البطاقة في هذه الصفحة - أرسل «🧪 لقطة تشخيص»", Toast.LENGTH_LONG).show();
            return;
        }
        filledAt = System.currentTimeMillis();
        toldFilled = false;
        String command = "{\"cmd\":\"fill\",\"card\":" + flowPayload + "}";
        for (JavaScriptReplyProxy frame : new ArrayList<>(cardFrames)) send(frame, command);
    }

    private void sendSave() {
        if (!flowRunning()) return;
        Object frame = flow.saveFrame();
        if (frame instanceof JavaScriptReplyProxy) send((JavaScriptReplyProxy) frame, "{\"cmd\":\"save\"}");
        else onStuck("save");
    }

    private void awaitCode() {
        clipAtOtp = readClipboard();
        stopGmail();
        // Only a code mailed for THIS code screen (his Oct 20 2026 report: old codes came back).
        long since = flow.codeSince();
        PaymentCodeInbox.await(since, sentCodes, codeListener);
        // 📧 The surest path: read the code straight from the card's billing Gmail (if linked),
        // since Gmail's notification often hides it inside the mail body.
        boolean gmail = GmailCodeFetcher.cardCodeEmail(activity) != null;
        if (gmail) {
            codeFromGmail = GmailCodeFetcher.forCardPayment(activity, since, sentCodes, new CodeSource.Listener() {
                @Override
                public void onCode(String code) {
                    new Handler(Looper.getMainLooper()).post(() -> sendCode(code));
                }

                // 💳 never silent (his Oct 30 2026 report «لا يجلب الرمز إلا عندما أفتح البريد وأنسخه»)
                @Override
                public void onSignedOut() {
                    new Handler(Looper.getMainLooper()).post(() -> {
                        if (!flowRunning() || !flow.awaitingCode()) return;
                        Toast.makeText(activity, "⚠️ لا يستطيع التطبيق قراءة بريد البطاقة - انتهى إذن Google. الآن: انسخ الرمز وارجع. للمرة القادمة: الإعدادات ← «💳 بريد رمز البطاقة» ← «إعادة الربط»", Toast.LENGTH_LONG).show();
                    });
                }

                @Override
                public void onGiveUp() {
                    new Handler(Looper.getMainLooper()).post(() -> {
                        if (!flowRunning() || !flow.awaitingCode()) return;
                        Toast.makeText(activity, "⌛ لم يصل رمز no-reply إلى بريد البطاقة المربوط - هل يصل إلى بريد آخر؟ انسخ الرمز وارجع، ثم افحص الربط من الإعدادات", Toast.LENGTH_LONG).show();
                    });
                }
            });
            codeFromGmail.start();
        }
        if (gmail || CardCodeWatch.helps(activity)) {
            Toast.makeText(activity, "📧 يقرأ التطبيق رمز no-reply من بريد البطاقة - انتظر قليلاً", Toast.LENGTH_LONG).show();
        } else if (KastNotificationListener.isEnabled(activity)) {
            Toast.makeText(activity, "📧 ينتظر رمز no-reply من البريد - يُدخله التطبيق عند وصوله (أو اربط بريد البطاقة في الإعدادات ليقرأه وحده)", Toast.LENGTH_LONG).show();
        } else {
            Toast.makeText(activity, "📧 انسخ رمز no-reply من البريد وارجع - يُدخله التطبيق (أو اربط بريد البطاقة في الإعدادات ليقرأه وحده)", Toast.LENGTH_LONG).show();
        }
        CardCodeWatch.askPayment(since + CardAddFlow.CODE_GRACE_MS - CARD_CODE_GRACE_MS);
    }

    private void stopGmail() {
        if (codeFromGmail != null) {
            codeFromGmail.stop();
            codeFromGmail = null;
        }
    }

    private void sendCode(String code) {
        if (!flowRunning() || !flow.awaitingCode() || otpFrame == null) return;
        String digits = code.replaceAll("\\D", "");
        if (sentCodes.contains(digits)) return;
        CodeLogStore.record(activity, "", "card", digits);
        PaymentCodeInbox.typed(digits);
        PaymentCodeInbox.stop(codeListener);
        stopGmail();
        sentCodes.add(digits);
        send(otpFrame, "{\"cmd\":\"code\",\"code\":\"" + digits + "\"}");
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (flow == null) return;
            long now = System.currentTimeMillis();
            if (flow.isOver(now)) {
                Toast.makeText(activity, "⌛ انتهت محاولة إضافة البطاقة - افتح Billing وتأكد", Toast.LENGTH_LONG).show();
                endFlow();
                return;
            }
            if (flow.noResultYet(now)) Toast.makeText(activity, "لم يظهر رد Starlink بعد - افتح Billing وتأكد من البطاقة", Toast.LENGTH_LONG).show();
            handler.postDelayed(this, TICK_MS);
        }
    };

    /** 🔑 Any payment's code screen: the code read from the card's Gmail (when linked) or the mail notification, then
     * typed and submitted - or the one he copies. Once per screen; a new screen 3 minutes later is read again. */
    private void awaitLooseCode(JavaScriptReplyProxy frame, long now) {
        looseOtpFrame = frame;
        if (looseSince > 0 && now - looseSince < LOOSE_MS) return;
        looseSince = now;
        clipAtOtp = readClipboard();
        long since = now - CardAddFlow.CODE_GRACE_MS;
        PaymentCodeInbox.await(since, sentCodes, looseListener);
        stopGmail();
        if (GmailCodeFetcher.cardCodeEmail(activity) != null) {
            codeFromGmail = GmailCodeFetcher.forCardPayment(activity, since, sentCodes, new CodeSource.Listener() {
                @Override
                public void onCode(String code) {
                    new Handler(Looper.getMainLooper()).post(() -> sendLooseCode(code));
                }

                @Override
                public void onSignedOut() {
                    new Handler(Looper.getMainLooper()).post(() -> {
                        if (looseSince == 0) return;
                        Toast.makeText(activity, "⚠️ لا يستطيع التطبيق قراءة بريد البطاقة - انتهى إذن Google. انسخ الرمز وارجع، ثم الإعدادات ← «💳 بريد رمز البطاقة» ← «إعادة الربط»", Toast.LENGTH_LONG).show();
                    });
                }

                @Override
                public void onGiveUp() {
                    new Handler(Looper.getMainLooper()).post(() -> {
                        if (looseSince == 0) return;
                        Toast.makeText(activity, "⌛ لم يصل رمز الدفع إلى بريد البطاقة المربوط - انسخه وارجع", Toast.LENGTH_LONG).show();
                    });
                }
            });
            codeFromGmail.start();
        }
        if (codeFromGmail != null || CardCodeWatch.helps(activity)) {
            Toast.makeText(activity, "🔑 صفحة رمز الدفع - يقرأ التطبيق الرمز من بريد البطاقة ويكتبه", Toast.LENGTH_LONG).show();
        } else {
            Toast.makeText(activity, "🔑 صفحة رمز الدفع - انسخ الرمز من البريد وارجع، يكتبه التطبيق (أو اربط بريد البطاقة في الإعدادات ليقرأه وحده)", Toast.LENGTH_LONG).show();
        }
        CardCodeWatch.askPayment(since + CardAddFlow.CODE_GRACE_MS - CARD_CODE_GRACE_MS);
    }

    private void sendLooseCode(String code) {
        if (looseSince == 0 || flowRunning()) return;
        String digits = code.replaceAll("\\D", "");
        if (digits.isEmpty() || sentCodes.contains(digits)) return;
        CodeLogStore.record(activity, "", "card", digits);
        PaymentCodeInbox.typed(digits);
        sentCodes.add(digits);
        JavaScriptReplyProxy frame = looseOtpFrame;
        endLoose();
        if (frame != null) {
            send(frame, "{\"cmd\":\"code\",\"code\":\"" + digits + "\"}");
            Toast.makeText(activity, "✅ كُتب رمز الدفع " + digits + " وضُغط Submit", Toast.LENGTH_LONG).show();
        } else {
            Toast.makeText(activity, "🔑 رمز الدفع: " + digits + " - اكتبه في الصفحة", Toast.LENGTH_LONG).show();
        }
    }

    private void endLoose() {
        looseSince = 0;
        looseOtpFrame = null;
        PaymentCodeInbox.stop(looseListener);
        stopGmail();
    }

    private void endFlow() {
        if (flow != null) flow.finish();
        flow = null;
        flowPayload = null;
        otpFrame = null;
        clipAtOtp = null;
        sentCodes.clear();
        PaymentCodeInbox.stop(codeListener);
        stopGmail();
        handler.removeCallbacks(tick);
        handler.removeCallbacks(fillNow);
    }

    private void send(JavaScriptReplyProxy frame, String command) {
        try {
            frame.postMessage(command);
        } catch (RuntimeException ignored) {
            // that frame is gone
        }
    }

    private String readClipboard() {
        try {
            ClipboardManager clipboard = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
            ClipData clip = clipboard == null ? null : clipboard.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).coerceToText(activity);
            return text == null ? "" : text.toString();
        } catch (RuntimeException e) {
            return "";
        }
    }

    private String loadScript() {
        try (InputStream input = activity.getAssets().open("starnetCardFill.js")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int n;
            while ((n = input.read(buffer)) != -1) out.write(buffer, 0, n);
            return out.toString(StandardCharsets.UTF_8.name());
        } catch (IOException e) {
            return null;
        }
    }
}
