package com.starnetbroser.localbrowser;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class WhatsAppShotRulesTest {

    private static final String ROOT = "/storage/emulated/0/Android/media/com.whatsapp";

    @Test
    public void onlyPicturesOthersSent() {
        assertTrue(WhatsAppShotRules.isReceived(ROOT + "/WhatsApp/Media/WhatsApp Images/IMG-1.jpg"));
        assertTrue(WhatsAppShotRules.isReceived(ROOT + ".w4b/WhatsApp Business/Media/WhatsApp Business Images/IMG-1.jpg"));
        assertFalse(WhatsAppShotRules.isReceived(ROOT + "/WhatsApp/Media/WhatsApp Images/Sent/IMG-1.jpg"));
        assertFalse(WhatsAppShotRules.isReceived(ROOT + "/WhatsApp/Media/WhatsApp Images/Private/IMG-1.jpg"));
        assertFalse(WhatsAppShotRules.isReceived("/storage/emulated/0/DCIM/Camera/1.jpg"));
        assertFalse(WhatsAppShotRules.isReceived(null));
    }

    @Test
    public void aPictureMessage() {
        assertTrue(WhatsAppShotRules.isPhotoMessage("📷 صورة"));
        assertTrue(WhatsAppShotRules.isPhotoMessage("\u200f📷 تفضل"));
        assertFalse(WhatsAppShotRules.isPhotoMessage("أرسلت لك صورة"));
        assertFalse(WhatsAppShotRules.isPhotoMessage(null));
    }

    @Test
    public void whoSentIt() {
        WhatsAppShotRules.Note salem = new WhatsAppShotRules.Note("سالم", "22290000001", 1_000_000L);
        WhatsAppShotRules.Note again = new WhatsAppShotRules.Note("سالم", "22290000001", 1_020_000L);
        WhatsAppShotRules.Note other = new WhatsAppShotRules.Note("أحمد", null, 1_030_000L);
        assertEquals(1, WhatsAppShotRules.sendersOf(Arrays.asList(salem, again), 1_040_000L).size());
        assertEquals(2, WhatsAppShotRules.sendersOf(Arrays.asList(salem, other), 1_040_000L).size());
        assertEquals(0, WhatsAppShotRules.sendersOf(Collections.singletonList(salem), 9_000_000L).size());
        List<WhatsAppShotRules.Note> later = Collections.singletonList(new WhatsAppShotRules.Note("سالم", null, 1_100_000L));
        assertEquals(0, WhatsAppShotRules.sendersOf(later, 1_000_000L).size());
    }

    @Test
    public void decodesSmaller() {
        assertEquals(1, WhatsAppShotRules.sampleSize(720, 1600, 2200));
        assertEquals(2, WhatsAppShotRules.sampleSize(3000, 4400, 2200));
        assertEquals(1, WhatsAppShotRules.sampleSize(0, 0, 2200));
    }
}
