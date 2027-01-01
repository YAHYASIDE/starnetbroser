package com.starnetbroser.localbrowser;

import android.accessibilityservice.AccessibilityService;
import android.graphics.Bitmap;
import android.graphics.Matrix;
import android.graphics.Point;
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
 * and reads it itself (ML Kit, offline; Latin letters and numbers). The picture is never saved and never leaves the phone - but a receipt's, which goes small
 * into the archive he asked for (ReceiptShelf).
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

    /** 📱 The picture itself with the words read in it (PhoneHands): small enough to send. Both null = no picture. */
    interface Shot {
        void tell(String jpegBase64, List<String> lines);
    }

    static void shot(AccessibilityService service, Shot done) {
        take(service, picture -> {
            if (picture == null) {
                done.tell(null, null);
                return;
            }
            words(picture, ScreenPhoto::lines, lines -> {
                String small = lines == null ? null : jpeg(picture);
                free(picture);
                done.tell(small, lines);
            });
        });
    }

    private static String jpeg(Bitmap picture) {
        byte[] small = small(picture);
        return small == null ? null : android.util.Base64.encodeToString(small, android.util.Base64.NO_WRAP);
    }

    private static byte[] small(Bitmap picture) {
        try {
            int width = Math.min(720, picture.getWidth());
            Bitmap small = Bitmap.createScaledBitmap(picture, width, Math.round(picture.getHeight() * (width / (float) picture.getWidth())), true);
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            small.compress(Bitmap.CompressFormat.JPEG, 62, out);
            if (small != picture) free(small);
            return out.toByteArray();
        } catch (RuntimeException | OutOfMemoryError e) {
            return null;
        }
    }

    private interface Taken {
        void tell(Bitmap picture);
    }

    static boolean can() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R;
    }

    interface Read {
        /** `lines` as in Done; `codes`: what the squares and bars printed in it say. */
        void tell(List<String> lines, List<String> codes);
    }

    static void read(AccessibilityService service, Read done) {
        take(service, picture -> {
            if (picture == null) {
                done.tell(null, new ArrayList<>());
                return;
            }
            words(picture, ScreenPhoto::lines, lines -> {
                List<String> codes = ScreenCodes.read(picture);
                free(picture);
                done.tell(lines == null && codes.isEmpty() ? null : PrintedCode.fix(lines == null ? new ArrayList<>() : lines, codes), codes);
            });
        });
    }

    /**
     * What is done with a picture runs on this class's own thread, where a fault would close the whole app - and the buttons on the screen with it
     * (his Dec 31 2026 report). It only means «not read».
     */
    private static void guard(Runnable work, Runnable failed) {
        try {
            work.run();
        } catch (RuntimeException | LinkageError | StackOverflowError | OutOfMemoryError e) {
            android.util.Log.e("StarNet", "reading the picture failed", e);
            failed.run();
        }
    }

    interface Page {
        /** `small` = the picture (JPEG), when a receipt's number was read in it. */
        void tell(List<String> rows, byte[] small);
    }

    /** 🧾 The rows of the page, a label beside its value (ReceiptRead). */
    static void readRows(AccessibilityService service, Page done) {
        take(service, picture -> {
            if (picture == null) {
                done.tell(null, null);
                return;
            }
            Done end = rows -> {
                byte[] small = null;
                try {
                    if (rows != null && number(rows)) small = small(picture);
                } finally {
                    free(picture);
                }
                done.tell(rows, small);
            };
            text(picture, first -> guard(() -> {
                if (first == null) {
                    end.tell(null);
                    return;
                }
                List<String> rows = rows(first);
                boolean found = number(rows);
                int turn = ReceiptRead.turnOf(quads(first));
                // a photo of another phone on its side: read again standing straight. Nothing found: it may lie on a side the reader did not follow
                if (found && turn == 0) end.tell(rows);
                else turned(picture, turn != 0 ? new int[] { turn } : new int[] { 1, 3 }, 0, rows, end);
            }, () -> end.tell(null)));
        });
    }

    private static boolean number(List<String> rows) {
        return ReceiptRead.parse(rows, System.currentTimeMillis()).ref != null;
    }

    private static void turned(Bitmap picture, int[] turns, int at, List<String> rows, Done done) {
        if (at >= turns.length) {
            done.tell(rows);
            return;
        }
        Bitmap straight;
        try {
            Matrix m = new Matrix();
            m.postRotate(-90f * turns[at]);
            straight = Bitmap.createBitmap(picture, 0, 0, picture.getWidth(), picture.getHeight(), m, true);
        } catch (RuntimeException | OutOfMemoryError e) {
            done.tell(rows);
            return;
        }
        text(straight, result -> guard(() -> {
            if (straight != picture) free(straight);
            List<String> again = result == null ? null : rows(result);
            if (again != null && number(again)) done.tell(again);
            else turned(picture, turns, at + 1, rows, done);
        }, () -> done.tell(rows)));
    }

    /**
     * ⚡ A screen picture is ~10 MB (and its turned copies as much again): handed back as soon as it has been read. Kept until the collector
     * came, they piled up - his Dec 31 2026 🩺: the app held 1.4 GB with small heaps, then crashed.
     */
    private static void free(Bitmap picture) {
        if (picture != null && !picture.isRecycled()) picture.recycle();
    }

    private static void take(AccessibilityService service, Taken done) {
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
                        if (held != null) {
                            picture = held.copy(Bitmap.Config.ARGB_8888, false);
                            held.recycle(); // the screen's own buffer goes back at once, not when the collector gets to it
                        }
                    } catch (RuntimeException | OutOfMemoryError e) {
                        picture = null;
                    }
                    done.tell(picture);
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

    private interface Seen {
        void tell(Text result);
    }

    private static void words(Bitmap picture, Shape shape, Done done) {
        text(picture, result -> guard(() -> done.tell(result == null ? null : shape.of(result)), () -> done.tell(null)));
    }

    private static void text(Bitmap picture, Seen done) {
        guard(() -> recognize(picture, done), () -> done.tell(null));
    }

    private static void recognize(Bitmap picture, Seen done) {
        final TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        recognizer
            .process(InputImage.fromBitmap(picture, 0))
            .addOnSuccessListener(WORK, result -> {
                recognizer.close();
                done.tell(result);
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
        return ReceiptRead.rows(ReceiptRead.straight(quads(result)));
    }

    /** The lines with their corners, as the reader found them. */
    static List<ReceiptRead.Quad> quads(Text result) {
        List<ReceiptRead.Quad> out = new ArrayList<>();
        for (Text.TextBlock block : result.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Point[] c = line.getCornerPoints();
                Rect box = line.getBoundingBox();
                if (c != null && c.length == 4) out.add(new ReceiptRead.Quad(line.getText(), c[0].x, c[0].y, c[1].x, c[1].y, c[3].x, c[3].y));
                else if (box != null) out.add(new ReceiptRead.Quad(line.getText(), box.left, box.top, box.right, box.top, box.left, box.bottom));
            }
        }
        return out;
    }

    private static int top(Text.Line line) {
        Rect box = line.getBoundingBox();
        return box == null ? 0 : box.top;
    }
}
