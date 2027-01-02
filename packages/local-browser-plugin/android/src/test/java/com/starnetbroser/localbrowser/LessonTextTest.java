package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LessonTextTest {

    @Test
    public void tellsEachKindOfStep() {
        assertEquals("اضغط «Next»", LessonText.instruction("tap", "Next", null, null));
        assertEquals("اكتب البريد في «Email address»", LessonText.instruction("type", "Email address", null, "email"));
        assertEquals("اكتب كلمة السر في «Password» (بنفسك)", LessonText.instruction("type", "Password", null, "password"));
        assertEquals("اختر «Beta» من «Country»", LessonText.instruction("choose", "Country", "Beta", null));
        assertEquals("اضغط «…»", LessonText.instruction("tap", " ", null, null));
    }

    @Test
    public void countsInArabic() {
        assertEquals("لا خطوات بعد", LessonText.count(0));
        assertEquals("خطوة واحدة", LessonText.count(1));
        assertEquals("خطوتان", LessonText.count(2));
        assertEquals("5 خطوات", LessonText.count(5));
        assertEquals("12 خطوة", LessonText.count(12));
        assertEquals("🧭 الخطوة 3 من 8: اضغط «Next»", LessonText.guideLine(2, 8, "اضغط «Next»"));
    }

    @Test
    public void namesAndIds() {
        assertEquals("إنشاء حساب", LessonText.lessonName("  إنشاء   حساب ", "درس"));
        assertEquals("درس", LessonText.lessonName("   ", "درس"));
        assertTrue(LessonText.safeId("l1735480000000"));
        assertFalse(LessonText.safeId("../x"));
        assertFalse(LessonText.safeId(""));
    }

    @Test
    public void asksAfterEachStepAndKeepsHisAnswer() {
        assertEquals("📍 الخطوة 2: اضغط «Next»\n❓ لماذا فعلنا هذا؟", LessonText.askLine(2, "اضغط «Next»"));
        assertEquals("ليفتح صفحة الدفع", LessonText.answer("  ليفتح\n  صفحة   الدفع "));
        assertEquals("", LessonText.answer("   "));
        assertEquals("", LessonText.answer(null));
        assertEquals(300, LessonText.answer(new String(new char[400]).replace('\0', 'ب')).length());
    }

    @Test
    public void knowsWhatABoxWants() {
        assertEquals("kit", LessonText.guess("text", "Starlink identifier or KIT"));
        assertEquals("kit", LessonText.guess("text", "معرّف Starlink"));
        assertEquals("first", LessonText.guess("text", "First name *"));
        assertEquals("last", LessonText.guess("text", "اسم العائلة"));
        assertEquals("name", LessonText.guess("text", "Full name"));
        assertEquals("name", LessonText.guess("text", "Name *"));
        assertEquals("", LessonText.guess("text", "Company name"));
        assertEquals("phone", LessonText.guess("phone", "x"));
        assertEquals("hand", LessonText.guess("card", "Card number"));
        assertEquals("hand", LessonText.guess("code", "Verification code"));
    }

    @Test
    public void aPasswordIsOfferedOnlyForAPasswordBox() {
        assertEquals(java.util.Arrays.asList("password", "hand"), LessonText.puts("password", "Password"));
        java.util.List<String> name = LessonText.puts("text", "Last name");
        assertEquals("last", name.get(0));
        assertFalse(name.contains("password"));
        assertTrue(name.contains("fixed") && name.contains("hand"));
        assertEquals("✍️ كتبتُ «اسم العائلة» في «Last name». هكذا كل مرة.", LessonText.wrote("last", "Last name"));
    }

    @Test
    public void aCountryChangesAndAPageOfOneAccountIsNotReopened() {
        assertTrue(LessonText.changes("Country"));
        assertFalse(LessonText.changes("Plan"));
        assertEquals("https://www.starlink.com/activate", LessonText.startUrl("https://www.starlink.com/activate?x=1#a"));
        assertEquals(null, LessonText.startUrl("https://www.starlink.com/account/service-line/AST-1234567"));
        assertEquals(null, LessonText.startUrl("https://example.com/activate"));
    }

    @Test
    public void aCardIsNeverKept() {
        assertEquals(java.util.Collections.singletonList("hand"), LessonText.puts("card", "Card number"));
        assertEquals(java.util.Collections.singletonList("hand"), LessonText.puts("code", "Verification code"));
        assertFalse(LessonText.mayKeep("4000 0000 0000 0002"));
        assertTrue(LessonText.mayKeep("KIT00000001"));
    }
}
