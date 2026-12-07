package com.hitarth.musicplayercombined;

import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private float lastSafeTopDp = -1f;
    private float lastSafeBottomDp = -1f;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MusicPlayerPlugin.class);
        registerPlugin(MusicFetcherPlugin.class);
        super.onCreate(savedInstanceState);
        hardenWebView();

        try {
            Window window = getWindow();
            window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
                    | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);

            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.setStatusBarContrastEnforced(false);
                window.setNavigationBarContrastEnforced(false);
            }

            View content = findViewById(android.R.id.content);
            if (content != null) {
                content.setPadding(0, 0, 0, 0);
                ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
                    Insets bars = insets.getInsets(
                            WindowInsetsCompat.Type.systemBars()
                                    | WindowInsetsCompat.Type.displayCutout()
                    );
                    float density = getResources().getDisplayMetrics().density;
                    if (density <= 0f) density = 1f;
                    lastSafeTopDp = bars.top / density;
                    lastSafeBottomDp = bars.bottom / density;
                    pushSafeInsetsToWebView();
                    return insets;
                });
                ViewCompat.requestApplyInsets(content);
            }
        } catch (Throwable t) {
            Log.w("MainActivity", "Non-fatal window setup warning", t);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        pushSafeInsetsToWebView();
    }

    private void hardenWebView() {
        try {
            boolean isDebuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            WebView.setWebContentsDebuggingEnabled(isDebuggable);
            if (getBridge() == null) return;
            WebView webView = getBridge().getWebView();
            if (webView == null) return;
            WebSettings settings = webView.getSettings();
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
            settings.setSaveFormData(false);
            settings.setGeolocationEnabled(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        } catch (Throwable t) {
            Log.w("MainActivity", "WebView hardening warning", t);
        }
    }

    public void pushSafeInsetsToWebView() {
        if (lastSafeTopDp < 0f || getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        String js = String.format(
                Locale.US,
                "document.documentElement.style.setProperty('--mp-safe-top','%.1fpx');"
                        + "document.documentElement.style.setProperty('--mp-safe-bottom','%.1fpx');",
                lastSafeTopDp,
                lastSafeBottomDp
        );
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
