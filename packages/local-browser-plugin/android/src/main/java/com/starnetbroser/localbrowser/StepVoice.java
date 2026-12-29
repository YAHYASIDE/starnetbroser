package com.starnetbroser.localbrowser;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;

/**
 * 🎤 One spoken answer in Arabic for «كلاص»'s question after a lesson step («ما هذا الزر؟ ولماذا ضغطته؟»). The phone's own
 * recognizer only (createOnDeviceSpeechRecognizer, Android 12+) - the sound never goes to a service, like 🎙️ in the app.
 */
final class StepVoice {
    interface Heard {
        /** text = what he said; null with a short Arabic reason when nothing was heard. */
        void done(String text, String problem);
    }

    private final Activity activity;
    private SpeechRecognizer recognizer;

    StepVoice(Activity activity) {
        this.activity = activity;
    }

    boolean available() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false;
        try {
            return SpeechRecognizer.isOnDeviceRecognitionAvailable(activity);
        } catch (RuntimeException e) {
            return false;
        }
    }

    boolean listening() {
        return recognizer != null;
    }

    void listen(Heard heard) {
        if (!available()) {
            heard.done(null, "التعرّف على الكلام داخل الهاتف غير متوفر - اكتب الجواب");
            return;
        }
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            heard.done(null, "اسمح بالميكروفون أولًا: افتح 🎙️ في التطبيق مرة واحدة، أو اكتب الجواب");
            return;
        }
        stop();
        try {
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity);
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onResults(Bundle results) {
                    ArrayList<String> got = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    String text = got == null || got.isEmpty() ? null : got.get(0);
                    stop();
                    heard.done(text, text == null ? "لم أسمع شيئًا - أعد أو اكتب" : null);
                }

                @Override
                public void onError(int error) {
                    stop();
                    heard.done(null, error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "اسمح بالميكروفون أولًا" : "لم أسمع شيئًا - أعد أو اكتب");
                }

                @Override
                public void onReadyForSpeech(Bundle params) {}

                @Override
                public void onBeginningOfSpeech() {}

                @Override
                public void onRmsChanged(float rmsdB) {}

                @Override
                public void onBufferReceived(byte[] buffer) {}

                @Override
                public void onEndOfSpeech() {}

                @Override
                public void onPartialResults(Bundle partialResults) {}

                @Override
                public void onEvent(int eventType, Bundle params) {}
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar");
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            recognizer.startListening(intent);
        } catch (RuntimeException e) {
            stop();
            heard.done(null, "تعذّر الاستماع - اكتب الجواب");
        }
    }

    void stop() {
        SpeechRecognizer r = recognizer;
        recognizer = null;
        if (r == null) return;
        try {
            r.cancel();
            r.destroy();
        } catch (RuntimeException ignored) {
            // already gone
        }
    }
}
