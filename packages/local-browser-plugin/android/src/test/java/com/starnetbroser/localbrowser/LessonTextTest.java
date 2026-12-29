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
        assertEquals("📍 الخطوة 2: اضغط «Next»\n❓ ما هذا الزر؟ ولماذا ضغطته؟", LessonText.askLine(2, "اضغط «Next»"));
        assertEquals("ليفتح صفحة الدفع", LessonText.answer("  ليفتح\n  صفحة   الدفع "));
        assertEquals("", LessonText.answer("   "));
        assertEquals("", LessonText.answer(null));
        assertEquals(300, LessonText.answer(new String(new char[400]).replace('\0', 'ب')).length());
    }
}
