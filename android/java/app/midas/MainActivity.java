package app.midas;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;

import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;

/** Shows the bundled web app and gives it a voice, ears and reminders. */
public class MainActivity extends Activity {
    /** Reserved for bundled content, so nothing on the internet can answer for it. */
    private static final String HOST = "appassets.androidplatform.net";
    private static final int ASK_MIC = 1, ASK_NOTIFY = 2;
    static volatile boolean visible;

    private WebView web;
    private View top, bottom;
    private boolean loaded, addWhenLoaded;
    private TextToSpeech tts;
    private boolean ttsReady;
    private SpeechRecognizer ears;
    private String wantedLanguage;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Reminders.channels(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        top = new View(this);
        bottom = new View(this);
        web = new WebView(this);
        root.addView(top, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0));
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        root.addView(bottom, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
            getWindow().setNavigationBarContrastEnforced(false);
            root.setOnApplyWindowInsetsListener((v, all) -> {
                Insets bars = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                Insets keys = all.getInsets(WindowInsets.Type.ime());
                v.setPadding(bars.left, 0, bars.right, 0);
                height(top, bars.top);
                height(bottom, Math.max(bars.bottom, keys.bottom));
                return WindowInsets.CONSUMED;
            });
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false); // So a reminder can speak before the first tap.
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setWebViewClient(new Pages());
        // Only the bundled page is ever loaded here, and it has no frames, so only it can reach this.
        web.addJavascriptInterface(new Bridge(), "MidasNative");
        addWhenLoaded = wantsAdd(getIntent());
        web.loadUrl("https://" + HOST + "/index.html");

        tts = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { send("speak-start", ""); }
                @Override public void onDone(String id) { send("speak-end", ""); }
                @Override public void onStop(String id, boolean interrupted) { send("speak-end", ""); }
                @Override public void onError(String id) { send("speak-end", ""); }
            });
        });
    }

    private static void height(View v, int h) {
        if (v.getLayoutParams().height == h) return;
        v.getLayoutParams().height = h;
        v.requestLayout();
    }

    private static boolean wantsAdd(Intent i) {
        return i != null && "app.midas.ADD".equals(i.getAction());
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (!wantsAdd(i)) return;
        if (loaded) send("add", ""); else addWhenLoaded = true;
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        web.onResume();
        if (loaded) send("resume", "");
    }

    @Override
    protected void onPause() {
        visible = false;
        if (ears != null) ears.cancel();
        if (loaded) send("pause", "");
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (ears != null) ears.destroy();
        if (tts != null) tts.shutdown();
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        back();
    }

    /** Back closes a panel, then returns to Today, and only then leaves the app. */
    private void back() {
        web.evaluateJavascript("!!(window.midasBack&&midasBack())", r -> {
            if (!"true".equals(r)) moveTaskToBack(true);
        });
    }

    private void send(String type, String text) {
        runOnUiThread(() -> web.evaluateJavascript(
                "window.midasEvent&&midasEvent({type:" + JSONObject.quote(type) + ",text:" + JSONObject.quote(text) + "})", null));
    }

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath() == null ? "" : u.getPath().substring(1);
            String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : null;
            if (type != null) try {
                return new WebResourceResponse(type, "utf-8", getAssets().open(path));
            } catch (IOException ignored) {
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (HOST.equals(u.getHost())) return false;
            if ("https".equals(u.getScheme())) try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (RuntimeException ignored) {
            }
            return true;
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            loaded = true;
            if (addWhenLoaded) {
                addWhenLoaded = false;
                send("add", "");
            }
        }
    }

    private boolean has(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences("app", MODE_PRIVATE);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_MIC) {
            if (ok) listenNow(); else send("mic-error", "denied");
        } else if (code == ASK_NOTIFY) send("notify", "");
    }

    private void listenNow() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            send("mic-error", "none");
            return;
        }
        if (ears == null) {
            ears = SpeechRecognizer.createSpeechRecognizer(this);
            ears.setRecognitionListener(new RecognitionListener() {
                private String first(Bundle b) {
                    ArrayList<String> a = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    return a == null || a.isEmpty() ? "" : a.get(0);
                }
                @Override public void onPartialResults(Bundle b) { String s = first(b); if (!s.isEmpty()) send("partial", s); }
                @Override public void onResults(Bundle b) { send("final", first(b)); }
                @Override public void onError(int e) { send("mic-error", e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "denied" : "unclear"); }
                @Override public void onReadyForSpeech(Bundle b) { }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float v) { }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onEvent(int t, Bundle b) { }
            });
        }
        ears.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, wantedLanguage)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true));
    }

    /** What the page can call as window.MidasNative. These run off the main thread. */
    private class Bridge {
        @JavascriptInterface
        public void setBars(String page, String nav, boolean light) {
            int a = Color.parseColor(page), b = Color.parseColor(nav);
            runOnUiThread(() -> {
                top.setBackgroundColor(a);
                web.setBackgroundColor(a);
                bottom.setBackgroundColor(b);
                getWindow().getDecorView().setBackgroundColor(a);
                if (Build.VERSION.SDK_INT >= 30) {
                    int both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    WindowInsetsController c = getWindow().getInsetsController();
                    if (c != null) c.setSystemBarsAppearance(light ? both : 0, both);
                } else {
                    getWindow().setStatusBarColor(a);
                    getWindow().setNavigationBarColor(b);
                    getWindow().getDecorView().setSystemUiVisibility(light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
                }
            });
        }

        @JavascriptInterface
        public void schedule(String plan, String done, String snooze) {
            Reminders.save(MainActivity.this, plan, done, snooze);
        }

        @JavascriptInterface
        public String takeActions() {
            return Reminders.takeActions(MainActivity.this);
        }

        @JavascriptInterface
        public void speak(String text, String language, boolean male, float pitch, float rate) {
            runOnUiThread(() -> {
                if (ttsReady) Speaker.dress(tts, language, male, pitch, rate);
                if (!ttsReady || tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "midas") != TextToSpeech.SUCCESS) send("speak-end", "");
            });
        }

        @JavascriptInterface
        public void stopSpeak() {
            runOnUiThread(() -> tts.stop());
        }

        @JavascriptInterface
        public void listen(String language) {
            runOnUiThread(() -> {
                wantedLanguage = language;
                if (has(Manifest.permission.RECORD_AUDIO)) listenNow();
                else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, ASK_MIC);
            });
        }

        @JavascriptInterface
        public void stopListening() {
            runOnUiThread(() -> {
                if (ears != null) ears.stopListening();
            });
        }

        @JavascriptInterface
        public String notifState() {
            if (Build.VERSION.SDK_INT >= 33 && !has(Manifest.permission.POST_NOTIFICATIONS))
                return prefs().getBoolean("asked", false) ? "denied" : "default";
            NotificationManager m = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            return m.areNotificationsEnabled() ? "granted" : "denied";
        }

        @JavascriptInterface
        public void requestNotifications() {
            runOnUiThread(() -> {
                boolean first = !prefs().getBoolean("asked", false);
                if (Build.VERSION.SDK_INT >= 33 && (first || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                    prefs().edit().putBoolean("asked", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
                } else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
            });
        }
    }
}
