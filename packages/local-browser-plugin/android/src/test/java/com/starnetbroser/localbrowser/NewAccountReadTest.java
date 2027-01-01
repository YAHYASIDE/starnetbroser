package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class NewAccountReadTest {
    private static final List<String> MINE = Collections.singletonList("22000001");

    private static NewAccountRead.Found read(String title, String... lines) {
        return NewAccountRead.read(Arrays.asList(lines), title, MINE);
    }

    @Test
    public void eachInItsOwnMessage() {
        NewAccountRead.Found f = read("+222 33 00 00 09", "+222 33 00 00 09", "متصل الآن", "اليوم", "demo.one@example.com", "23:52", "33000001", "23:52", "محمد لمين تجريبي", "23:52", "KIT4M00000289VCB", "23:52", "الرسالة");
        assertEquals("demo.one@example.com", f.mail);
        assertEquals("33000001", f.phone);
        assertEquals("محمد لمين تجريبي", f.name);
        assertEquals("KIT4M00000289VCB", f.kit);
        assertFalse(f.many || f.ownPhone || f.fromPhoto);
    }

    @Test
    public void allInOneMessage() {
        NewAccountRead.Found f = read("أحمد المندوب", "أحمد المندوب", "الاسم: سالم التجريبي\nالهاتف: +223 90 00 00 01\nkit : 4m00000290vcb\n٢٣:٥٢");
        assertEquals("سالم التجريبي", f.name);
        assertEquals("+22390000001", f.phone);
        assertEquals("KIT4M00000290VCB", f.kit);
        assertNull(f.mail);
    }

    @Test
    public void whatIsNotThereIsAsked() {
        NewAccountRead.Found f = read("أحمد سالم", "أحمد سالم", "السلام عليكم", "أريد حسابًا جديدًا", "KIT4M00000289VCB");
        assertNull(f.name);
        assertNull(f.phone);
        assertEquals("KIT4M00000289VCB", f.kit);
        assertTrue(read("أحمد سالم", "أحمد سالم", "السلام عليكم").isEmpty());
    }

    @Test
    public void theLastOfTwoDevices() {
        NewAccountRead.Found f = read("", "خالد الأول", "33000001", "KIT4M00000289VCB", "سالم الثاني", "KIT4M00000290VCB");
        assertTrue(f.many);
        assertEquals("KIT4M00000290VCB", f.kit);
        assertEquals("سالم الثاني", f.name);
        // never the other one's number
        assertNull(f.phone);
    }

    @Test
    public void hisOwnNumberOnlyWhenSentAlone() {
        assertNull(read("", "أرسل المبلغ على 22000001", "KIT4M00000289VCB").phone);
        NewAccountRead.Found f = read("", "22000001", "KIT4M00000289VCB");
        assertEquals("22000001", f.phone);
        assertTrue(f.ownPhone);
        assertEquals("33000001", read("", "33000001", "22000001", "KIT4M00000289VCB").phone);
    }

    @Test
    public void aPictureGivesItsKitOnly() {
        NewAccountRead.Found f = read("", "33000001", "محمد سالم");
        NewAccountRead.photo(f, Arrays.asList("STARLINK", "خالد آخر", "44000002", "KIT4M00000289VCB"));
        assertEquals("KIT4M00000289VCB", f.kit);
        assertTrue(f.fromPhoto);
        assertEquals("33000001", f.phone);
        assertEquals("محمد سالم", f.name);
    }

    @Test
    public void whatHeWritesInTheWindow() {
        for (String yes : new String[] { "افتح ستار نيت وانشي حساب جديد", "أنشئ حساب جديد", "إنشاء حساب", "سجّل حساب جديد", "إنشاء حساب ستارلينك جديد", "create account" }) assertTrue(yes, NewAccountRead.asked(yes));
        for (String no : new String[] { "افتح حساب محمد", "كم حساب جديد اليوم؟", "سجّل هذا الزبون", "ماذا ترى؟", "", "قل له إن إنشاء حساب جديد يحتاج يومين وأرسل له السعر الآن" }) assertFalse(no, NewAccountRead.asked(no));
    }
}
