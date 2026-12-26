package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Before;
import org.junit.Test;

public class LaunchGateTest {

    @Before
    public void reset() {
        LaunchGate.reset();
    }

    @Test
    public void aSecondTapWithinTheWindowIsARepeat() {
        assertTrue(LaunchGate.mayOpen("account:a", 10_000L));
        assertFalse(LaunchGate.mayOpen("account:a", 10_000L + LaunchGate.REPEAT_WINDOW_MS - 1));
    }

    @Test
    public void aTapAfterTheWindowOpensAgain() {
        assertTrue(LaunchGate.mayOpen("account:a", 10_000L));
        assertTrue(LaunchGate.mayOpen("account:a", 10_000L + LaunchGate.REPEAT_WINDOW_MS));
    }

    @Test
    public void repeatsDoNotExtendTheWindow() {
        assertTrue(LaunchGate.mayOpen("account:a", 0L));
        assertFalse(LaunchGate.mayOpen("account:a", 1_500L));
        // 2 s after the FIRST tap (not after the repeat) it opens again
        assertTrue(LaunchGate.mayOpen("account:a", LaunchGate.REPEAT_WINDOW_MS));
    }

    @Test
    public void differentAccountsDoNotBlockEachOther() {
        assertTrue(LaunchGate.mayOpen("account:a", 0L));
        assertTrue(LaunchGate.mayOpen("account:b", 0L));
    }

    @Test
    public void everyTapOnAnOpenBrowserGoesThroughSoItComesToTheFront() {
        Object first = new Object();
        assertTrue(LaunchGate.mayOpen("account:a", 0L));
        LaunchGate.opened("account:a", first);
        assertTrue(LaunchGate.mayOpen("account:a", 100L));
        assertTrue(LaunchGate.mayOpen("account:a", 101L));
    }

    @Test
    public void afterClosingItTheNextTapOpensAtOnce() {
        Object first = new Object();
        assertTrue(LaunchGate.mayOpen("account:a", 10_000L));
        LaunchGate.opened("account:a", first);
        LaunchGate.closed("account:a", first);
        assertTrue(LaunchGate.mayOpen("account:a", 10_100L));
    }

    @Test
    public void closingAnotherActivityDoesNotForgetTheOpenOne() {
        Object open = new Object();
        Object other = new Object();
        LaunchGate.opened("account:a", open);
        LaunchGate.closed("account:a", other);
        assertTrue(LaunchGate.isOpen("account:a"));
    }

    @Test
    public void noKeyNeverBlocks() {
        assertTrue(LaunchGate.mayOpen(null, 0L));
        assertTrue(LaunchGate.mayOpen(null, 0L));
    }
}
