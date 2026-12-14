package app.midas;

import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import org.json.JSONObject;

import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** Picks a fitting voice from the ones on the phone, and says reminders while the app is closed. */
final class Speaker {
    // Android doesn't say who a voice sounds like, so this goes by the names the common engines use.
    private static final Pattern MAN = Pattern.compile("(?i)(^|[#-])male|-x-(rud|ruf|gbb|gbd|rjs|iol|iom|tpd)\\b");
    private static final Pattern WOMAN = Pattern.compile("(?i)female|-x-(ruc|rue|dfc|gba|gbc|gbg|fis|iob|iog|sfg|tpc|tpf)\\b");
    private static final long LONGEST_MS = 25_000;

    private Speaker() { }

    private static boolean same(Locale a, Locale b, boolean country) {
        try {
            return country ? a.getISO3Country().equals(b.getISO3Country()) : a.getISO3Language().equals(b.getISO3Language());
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Sets language, voice, pitch and speed. Only voices that work offline, so nothing is sent anywhere. */
    static void dress(TextToSpeech tts, String language, boolean male, float pitch, float rate) {
        Locale want = Locale.forLanguageTag(language);
        Voice best = null;
        int top = -1;
        try {
            Set<Voice> all = tts.getVoices();
            if (all != null) for (Voice v : all) {
                if (v == null || v.isNetworkConnectionRequired() || !same(v.getLocale(), want, false)) continue;
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                boolean man = !WOMAN.matcher(v.getName()).find() && MAN.matcher(v.getName()).find(), woman = WOMAN.matcher(v.getName()).find();
                int score = ((male ? man : woman) ? 1000 : man || woman ? 0 : 400) + (same(v.getLocale(), want, true) ? 300 : 0) + v.getQuality() / 10;
                if (score > top) {
                    top = score;
                    best = v;
                }
            }
        } catch (RuntimeException ignored) {
            // Some engines fail here. The default voice of the language will do.
        }
        if (best == null || tts.setVoice(best) != TextToSpeech.SUCCESS) tts.setLanguage(want);
        // A woman's voice is lowered when a man's was wanted.
        tts.setPitch(male && best != null && WOMAN.matcher(best.getName()).find() ? pitch * 0.75f : pitch);
        tts.setSpeechRate(rate);
    }

    /** Quiet when the phone is: silent, vibrating or Do Not Disturb. */
    private static boolean mayTalk(Context c) {
        AudioManager a = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        NotificationManager n = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        return a.getRingerMode() == AudioManager.RINGER_MODE_NORMAL && a.getMode() == AudioManager.MODE_NORMAL
                && n.getCurrentInterruptionFilter() <= NotificationManager.INTERRUPTION_FILTER_ALL;
    }

    /** Says one reminder from the background, then calls done. Always calls it, even when nothing can be said. */
    static void say(Context context, JSONObject reminder, Runnable done) {
        Context c = context.getApplicationContext();
        JSONObject v = reminder.optJSONObject("voice");
        String text = reminder.optString("say");
        if (v == null || text.isEmpty() || !mayTalk(c)) {
            done.run();
            return;
        }
        Handler main = new Handler(Looper.getMainLooper());
        TextToSpeech[] tts = new TextToSpeech[1];
        boolean[] over = new boolean[1];
        Runnable end = () -> {
            if (over[0]) return;
            over[0] = true;
            if (tts[0] != null) tts[0].shutdown();
            done.run();
        };
        main.postDelayed(end, LONGEST_MS);
        tts[0] = new TextToSpeech(c, status -> main.post(() -> {
            if (over[0]) return;
            if (status != TextToSpeech.SUCCESS) {
                end.run();
                return;
            }
            tts[0].setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            tts[0].setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { main.post(end); }
                @Override public void onError(String id) { main.post(end); }
            });
            dress(tts[0], v.optString("lang", "en-US"), v.optBoolean("male"), (float) v.optDouble("pitch", 1), (float) v.optDouble("rate", 1));
            if (tts[0].speak(text, TextToSpeech.QUEUE_FLUSH, null, "reminder") != TextToSpeech.SUCCESS) end.run();
        }));
    }
}
