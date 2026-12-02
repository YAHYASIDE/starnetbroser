package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class AppUpdateInstallerTest {

    @Test
    public void aFileForAnotherBuildIsNeverReusedWhenABuildIsWanted() {
        // a 5-minute-old file that was downloaded for an OLDER commit: fetch again
        assertTrue(AppUpdateInstaller.needsFetch(false, true, true, 5 * 60_000L, 40_000_000L));
    }

    @Test
    public void theFileDownloadedForThatBuildIsUsed() {
        assertFalse(AppUpdateInstaller.needsFetch(true, true, true, 90 * 60_000L, 40_000_000L));
    }

    @Test
    public void withoutABuildTheOldAgeRuleApplies() {
        assertFalse(AppUpdateInstaller.needsFetch(false, false, true, 5 * 60_000L, 40_000_000L));
        assertTrue(AppUpdateInstaller.needsFetch(false, false, true, 31 * 60_000L, 40_000_000L));
        assertTrue(AppUpdateInstaller.needsFetch(false, false, false, 0, 0));
        assertTrue(AppUpdateInstaller.needsFetch(false, false, true, 1_000L, 0));
    }
}
