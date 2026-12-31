package com.starnetbroser.localbrowser;

import android.graphics.Bitmap;
import android.graphics.Rect;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import zxingcpp.BarcodeReader;

/**
 * 🔳 The square or the bars printed beside a number (a dish, a KIT's box) hold the same number, exactly: his Dec 31 2026 report was a letter O and
 * an I read where the sticker says 0 and 1. Read on the phone, offline; PrintedCode puts it in the place of what the eyes read.
 */
final class ScreenCodes {

    private ScreenCodes() {}

    /** What the codes in the picture say; empty when there is none or it could not be read. Not on the main thread. */
    static List<String> read(Bitmap picture) {
        List<String> out = new ArrayList<>();
        try {
            BarcodeReader.Options options = new BarcodeReader.Options();
            options.setFormats(EnumSet.of(BarcodeReader.Format.DATA_MATRIX, BarcodeReader.Format.QR_CODE, BarcodeReader.Format.CODE_128, BarcodeReader.Format.CODE_39));
            options.setTryHarder(true);
            options.setTryRotate(true);
            options.setTryInvert(true);
            options.setTryDownscale(true);
            options.setMaxNumberOfSymbols(8);
            for (BarcodeReader.Result r : new BarcodeReader(options).read(picture, new Rect(), 0)) if (r.getText() != null) out.add(r.getText());
        } catch (RuntimeException | LinkageError | OutOfMemoryError e) {
            android.util.Log.e("StarNet", "reading the printed code failed", e);
        }
        return out;
    }
}
