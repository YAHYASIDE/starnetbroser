package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

// Fake values only.
public class SignInRunPlanTest {

    private final SignInRunPlan plan = new SignInRunPlan();

    @Test
    public void restsAfterEveryBatch() {
        for (int i = 1; i < SignInRunPlan.BATCH; i++) assertEquals(0, plan.after(SignInStep.OK).restMs);
        SignInRunPlan.Next next = plan.after(SignInStep.OK);
        assertEquals(SignInRunPlan.REST_MS, next.restMs);
        assertFalse(next.again);
        assertEquals(0, plan.after(SignInStep.OK).restMs);
    }

    @Test
    public void a429RestsAndTriesTheSameDeviceAgain() {
        for (int i = 0; i < SignInRunPlan.RESTS_IN_A_ROW; i++) {
            SignInRunPlan.Next next = plan.after(SignInStep.RATE_LIMITED);
            assertTrue(next.again);
            assertTrue(next.restMs > SyncPacing.COOLDOWN_MS);
        }
        assertEquals(SignInRunPlan.STOP_LIMITED, plan.after(SignInStep.RATE_LIMITED).stop);
    }

    @Test
    public void threeStrangeScreensInARowStop() {
        assertNull(plan.after(SignInStep.UNKNOWN).stop);
        assertNull(plan.after(SignInStep.STUCK).stop);
        assertNull(plan.after(SignInStep.OK).stop);
        assertNull(plan.after(SignInStep.UNKNOWN).stop);
        assertNull(plan.after(SignInStep.UNKNOWN).stop);
        assertEquals(SignInRunPlan.STOP_STRANGE, plan.after(SignInStep.UNKNOWN).stop);
    }

    @Test
    public void aHumanCheckAndTheMailboxStopAtOnceAWrongPasswordDoesNot() {
        assertEquals(SignInRunPlan.STOP_HUMAN, plan.after(SignInStep.HUMAN).stop);
        assertEquals(SignInRunPlan.STOP_MAIL, plan.after(SignInStep.MAIL).stop);
        for (int i = 0; i < 5; i++) assertNull(plan.after(SignInStep.WRONG_PASSWORD).stop);
    }

    @Test
    public void saysWhatHappened() {
        List<SignInRunPlan.Item> items = new ArrayList<>();
        items.add(new SignInRunPlan.Item("1", "جهاز 1", SignInStep.OK, ""));
        items.add(new SignInRunPlan.Item("2", "جهاز 2", SignInStep.ALREADY, ""));
        items.add(new SignInRunPlan.Item("3", "جهاز 3", SignInStep.WRONG_PASSWORD, "Sign in"));
        items.add(new SignInRunPlan.Item("4", "جهاز 4", SignInStep.UNKNOWN, "Terms"));
        String text = SignInRunPlan.report(false, items, 6, SignInRunPlan.STOP_USER, "⏭️ بلا كلمة سر (1): جهاز 9");
        assertTrue(text.contains("✅ نجح 2 (منها 1 كان مسجّلًا): جهاز 1، جهاز 2"));
        assertTrue(text.contains("❌ فشل 2"));
        assertTrue(text.contains("• كلمة السر المحفوظة غير صحيحة (1): جهاز 3"));
        assertTrue(text.contains("(ظهر: Terms) (1): جهاز 4"));
        assertTrue(text.contains("لم يصلها الدور: 6"));
        assertTrue(text.contains("أوقفتها أنت"));
        assertTrue(text.endsWith("⏭️ بلا كلمة سر (1): جهاز 9"));
    }

    @Test
    public void aLongReportFitsOneMessage() {
        List<SignInRunPlan.Item> items = new ArrayList<>();
        for (int i = 0; i < 300; i++) items.add(new SignInRunPlan.Item("" + i, "جهاز رقم " + i, i % 2 == 0 ? SignInStep.OK : SignInStep.NO_CODE, ""));
        String text = SignInRunPlan.report(false, items, 0, null, "");
        assertTrue(text.contains("انتهى"));
        assertTrue(text.contains("غيرها"));
        assertTrue(text.length() <= SignInRunPlan.REPORT_MAX + 1);
    }
}
