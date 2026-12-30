package com.starnetbroser.localbrowser;

import android.accessibilityservice.AccessibilityService;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.hardware.HardwareBuffer;
import android.os.Build;
import android.view.Display;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 📷 «من الصورة»: what is written inside a picture on the screen (a KIT sticker, a screenshot he was sent). The phone takes the picture of the screen
 * and reads it itself (ML Kit, offline; Latin letters and numbers); the picture is never saved and never leaves the phone.
 */
final class ScreenPhoto {

    interface Done {
        /** Null = this phone could not (Android below 11, or a protected screen). */
        void tell(List<String> lines);
    }

    /** What the reader found, as the caller wants it. */
    private interface Shape {
        List<String> of(Text result);
    }

    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();

    private ScreenPhoto() {}

    static boolean can() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R;
    }

    static void read(AccessibilityService service, Done done) {
        read(service, ScreenPhoto::lines, done);
    }

    /** 🧾 The rows of the page, a label beside its value (ReceiptRead). */
    static void readRows(AccessibilityService service, Done done) {
        read(service, ScreenPhoto::rows, done);
    }

    private static void read(AccessibilityService service, Shape shape, Done done) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            done.tell(null);
            return;
        }
        try {
            service.takeScreenshot(Display.DEFAULT_DISPLAY, WORK, new AccessibilityService.TakeScreenshotCallback() {
                @Override
                public void onSuccess(AccessibilityService.ScreenshotResult result) {
                    Bitmap picture = null;
                    try (HardwareBuffer buffer = result.getHardwareBuffer()) {
                        Bitmap held = Bitmap.wrapHardwareBuffer(buffer, result.getColorSpace());
                        if (held != null) picture = held.copy(Bitmap.Config.ARGB_8888, false);
                    } catch (RuntimeException | OutOfMemoryError e) {
                        picture = null;
                    }
                    if (picture == null) done.tell(null);
                    else words(picture, shape, done);
                }

                @Override
                public void onFailure(int errorCode) {
                    done.tell(null);
                }
            });
        } catch (RuntimeException e) {
            done.tell(null);
        }
    }

    private static void words(Bitmap picture, Shape shape, Done done) {
        final TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        recognizer
            .process(InputImage.fromBitmap(picture, 0))
            .addOnSuccessListener(WORK, result -> {
                recognizer.close();
                done.tell(shape.of(result));
            })
            .addOnFailureListener(WORK, e -> {
                recognizer.close();
                done.tell(null);
            });
    }

    private static List<String> lines(Text result) {
        List<Text.Line> all = new ArrayList<>();
        for (Text.TextBlock block : result.getTextBlocks()) all.addAll(block.getLines());
        all.sort((a, b) -> Integer.compare(top(a), top(b)));
        List<String> out = new ArrayList<>();
        for (Text.Line line : all) out.add(line.getText());
        return out;
    }

    private static List<String> rows(Text result) {
        List<ReceiptRead.Box> boxes = new ArrayList<>();
        for (Text.TextBlock block : result.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Rect box = line.getBoundingBox();
                if (box != null) boxes.add(new ReceiptRead.Box(line.getText(), box.left, box.top, box.height()));
            }
        }
        return ReceiptRead.rows(boxes);
    }

    private static int top(Text.Line line) {
        Rect box = line.getBoundingBox();
        return box == null ? 0 : box.top;
    }
}
