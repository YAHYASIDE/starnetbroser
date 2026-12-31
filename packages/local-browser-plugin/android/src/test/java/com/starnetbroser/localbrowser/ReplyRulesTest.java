package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class ReplyRulesTest {
    private static final List<String> QUIET = Arrays.asList("[1] زر «رجوع»", "السلام عليكم", "الجهاز لا يعمل منذ الصباح");

    private static void alone(String text, String arabic) {
        assertNull(text + " → " + ReplyRules.why(text, arabic, QUIET), ReplyRules.why(text, arabic, QUIET));
    }

    private static void waits(String text, String arabic) {
        assertNotNull(text, ReplyRules.why(text, arabic, QUIET));
    }

    @Test
    public void ordinaryWordsGoByThemselves() {
        alone("وعليكم السلام ورحمة الله، أهلًا بك", "وعليكم السلام ورحمة الله، أهلًا بك");
        alone("شكرًا لك، سأراجع الجهاز وأرد عليك", "شكرًا لك، سأراجع الجهاز وأرد عليك");
        alone("هل الضوء في الطبق يعمل؟ أعد تشغيل الراوتر وانتظر عشر دقائق", "هل الضوء في الطبق يعمل؟ أعد تشغيل الراوتر وانتظر عشر دقائق");
        alone("Hello, the dish is still offline after a restart. The cable is new and the view of the sky is clear.", "مرحبًا، الطبق ما زال متوقفًا بعد إعادة التشغيل. الكابل جديد ورؤية السماء واضحة.");
        alone("Bonjour, l'antenne est toujours hors ligne depuis ce matin.", "مرحبًا، الهوائي ما زال غير متصل منذ الصباح.");
        alone("The app shows Heating and nothing else.", "التطبيق يعرض التسخين فقط ولا شيء آخر.");
    }

    @Test
    public void importantOnesWait() {
        waits("المبلغ وصلني، شكرًا", "المبلغ وصلني، شكرًا");
        waits("سعره ٣٠٠ أوقية", "سعره ٣٠٠ أوقية");
        waits("نعم أوافق", "نعم أوافق");
        waits("سأرسل لك الجهاز غدًا", "سأرسل لك الجهاز غدًا");
        waits("Please refund the last month.", "أعيدوا الشهر الأخير من فضلكم");
        waits("Yes please.", "من فضلكم");
        waits("You may cancel the plan", "يمكنكم إلغاء الخطة");
        waits("Le mot de passe est demo", "كلمة السر هي demo");
        waits("Por favor confirmo", "أؤكد من فضلكم");
        waits("My number is 22 00 00 01", "رقمي ٢٢٠٠٠٠٠١");
        waits("See https://example.com", "انظر الرابط");
        waits("لا", "لا");
        waits("Okay", "حسنًا");
        waits("Спасибо", "شكرًا");
        waits("Thank you", "");
        char[] many = new char[400];
        Arrays.fill(many, 'a');
        waits(new String(many), "كلام");
    }

    @Test
    public void theMeaningHiddenInOneOfTheTwo() {
        // the translation says less, or more, than the reply
        waits("Please issue a refund.", "شكرًا لكم");
        waits("Danke", "نعم ألغوا الاشتراك");
    }

    @Test
    public void theQuestionItAnswersCounts() {
        assertEquals("يجيب عن سؤال فيه مال أو إلغاء", ReplyRules.why("That works for me, thank you", "هذا يناسبني، شكرًا", Arrays.asList("Would you like us to cancel the service?", "[9] خانة «Message» = «»")));
        assertNull(ReplyRules.why("That works for me, thank you", "هذا يناسبني، شكرًا", Collections.singletonList("Is the light on?")));
    }
}
