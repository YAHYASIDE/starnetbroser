package com.starnetbroser.localbrowser;

import java.util.List;
import java.util.regex.Pattern;

/**
 * 💬 Which reply of «كلاص» may go by itself and which waits for his «نعم» (his Dec 31 2026 answer: «البسيط وحده والمهم بعد موافقتي»). Held here and not
 * in the model's words. It leans to asking: a reply goes alone only when nothing in it, in its Arabic translation, or in the question it answers, is
 * about money, stopping something, agreeing or promising, or a secret. Pure.
 */
final class ReplyRules {
    private static final int CI = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final int LONG = 350;
    /** The last lines before the box: what is being answered. */
    private static final int TAIL = 12;

    /** Words that stand alone (with «و», «ال»… before them) / stems found inside any word. */
    private static Pattern p(String arabicWords, String arabicStems, String latin) {
        return Pattern.compile("(?<![\\u0621-\\u064A])(?:و|ف)?(?:ال|لل|ل|ب)?(?:" + arabicWords + ")(?![\\u0621-\\u064A])|(?:" + arabicStems + ")|(?<![\\p{L}])(?:" + latin + ")(?![\\p{L}])", CI);
    }

    private static final Pattern MONEY = p(
            "مال|مالك|مالي|دين|دينك|ديون|سعر|سعره|ثمن|ثمنه|خصم|مجانا|مجاني",
            "اوقي|سيفا|دولار|فرانك|يورو|درهم|مبلغ|دفع|سداد|تسديد|تخفيض|فاتور|رصيد|تحويل|استرجاع|استرداد|تعويض|حساب(?:ك|كم)? البنك|بنكيل|مصرفي",
            "usd|mru|xof|fcfa|cfa|eur|euros?|dollars?|pric\\p{L}*|pay\\p{L}*|paid|refund\\p{L}*|credit\\p{L}*|invoice\\p{L}*|discount\\p{L}*|free of charge|fees?|charg\\p{L}*|bill\\p{L}*|cost\\p{L}*|money|compensat\\p{L}*|prix|pai(?:e|er|ement|ements|é|ée)s?|rembours\\p{L}*|factur\\p{L}*|remise|gratuit\\p{L}*|argent|precio|pag(?:o|os|ar|ado|amento)|reembols\\p{L}*|descuento|gratis|dinero|preço|fatura|desconto|dinheiro");
    private static final Pattern STOP = p(
            "الغ|فصل|افصل",
            "الغاء|الغي|يلغي|تلغي|نلغي|ايقاف|اوقف|توقيف|حذف|ارجاع الجهاز",
            "cancel\\p{L}*|terminat\\p{L}*|suspend\\p{L}*|paus\\p{L}*|delet\\p{L}*|clos(?:e|ing) (?:my |the |this )?(?:account|ticket|case)|stop (?:my |the )?(?:service|subscription|plan)|return the|résili\\p{L}*|annul\\p{L}*|supprim\\p{L}*|eliminar|dar de baja|encerrar");
    private static final Pattern AGREE = p(
            "نعم|ايوه|موافق|موافقون|اوافق|نوافق|اقبل|نقبل|اتفقنا|اكيد|غدا|بكره|سا(?:رسل|دفع|عطي|رجع|صلح|صل|بدل|فعل|شحن|جدد|تي|حضر|سلم)\\p{L}*|سن(?:رسل|دفع|عطي|رجع|صلح|صل|بدل|فعل|شحن|جدد|اتي|حضر|سلم)\\p{L}*",
            "اعدك|نعدك|وعد|اضمن|نضمن|ضمان|اؤكد|نؤكد|تعهد|التزم",
            "yes|yeah|yep|agree\\p{L}*|accept\\p{L}*|approv\\p{L}*|confirm\\p{L}*|proceed|go ahead|please do|do it|sure|of course|promis\\p{L}*|guarant\\p{L}*|commit\\p{L}*|deal|(?:i|we)(?:'|’)?ll (?:send|pay|give|ship|replace|fix|do|take|buy|return)|(?:i|we) will (?:send|pay|give|ship|replace|fix|do|take|buy|return)|option|oui|d(?:'|’)accord|accepte\\p{L}*|confirme\\p{L}*|promet\\p{L}*|garanti\\p{L}*|sí|vale|de acuerdo|acepto|confirmo|prometo|sim|concordo|aceito");
    private static final Pattern FIRST_WORD = Pattern.compile("^[^\\p{L}\\p{N}]*(?:لا|طيب|تمام|حسنا|ok|okay|no|non|não|si|bien|fine)(?![\\p{L}])", CI);
    private static final Pattern SECRET = p(
            "رمز|رمزك|كود|كودك|بطاقه|هويه|هويتي|جواز",
            "كلمه (?:ال)?(?:سر|مرور)|كلمات (?:ال)?(?:سر|مرور)|رقم الحساب|رقم سري",
            "passwords?|passcode|pin|otp|codes?|cvv|cvc|cards?|iban|account number|passport|id card|mot de passe|carte|passeport|contraseña|tarjeta|pasaporte|senha|cartão");
    private static final Pattern NUMBER = Pattern.compile("\\d(?:[ .,-]?\\d){2,}|[$€£%٪]");
    private static final Pattern LINK = Pattern.compile("https?://|www\\.|\\S@\\S", CI);
    private static final Pattern ASKED = Pattern.compile("[?؟]");
    private static final Pattern OTHER_LETTERS = Pattern.compile("[\\p{L}&&[^\\p{IsLatin}\\p{IsArabic}]]");

    private ReplyRules() {}

    /** Why this reply waits for him, in his words; null = it is ordinary and goes by itself. `page` = the conversation's lines. */
    static String why(String text, String arabic, List<String> page) {
        String both = digits(PhoneEyes.fold(text) + "\n" + PhoneEyes.fold(arabic));
        if (SECRET.matcher(both).find()) return "فيه كلمة سر أو بطاقة أو رمز";
        if (MONEY.matcher(both).find()) return "فيه مال";
        if (STOP.matcher(both).find()) return "فيه إلغاء أو إيقاف";
        if (AGREE.matcher(both).find() || FIRST_WORD.matcher(PhoneEyes.fold(text)).find() || FIRST_WORD.matcher(PhoneEyes.fold(arabic)).find()) return "فيه موافقة أو وعد أو رفض";
        if (NUMBER.matcher(both).find()) return "فيه رقم";
        if (LINK.matcher(both).find()) return "فيه رابط أو بريد";
        if (arabic.trim().isEmpty() || OTHER_LETTERS.matcher(text).find()) return "بلا ترجمة مؤكدة";
        if (text.length() > LONG || arabic.length() > LONG) return "رد طويل";
        // «Would you like us to cancel?»: even plain words may be the answer to it
        for (int i = Math.max(0, page.size() - TAIL); i < page.size(); i++) {
            String line = PhoneEyes.fold(page.get(i));
            if (ASKED.matcher(line).find() && (MONEY.matcher(line).find() || STOP.matcher(line).find())) return "يجيب عن سؤال فيه مال أو إلغاء";
        }
        return null;
    }

    /** ٣٠٠ → 300 */
    private static String digits(String s) {
        StringBuilder b = new StringBuilder(s.length());
        for (char c : s.toCharArray()) b.append(c >= '\u0660' && c <= '\u0669' ? (char) ('0' + c - '\u0660') : c >= '\u06F0' && c <= '\u06F9' ? (char) ('0' + c - '\u06F0') : c);
        return b.toString();
    }
}
