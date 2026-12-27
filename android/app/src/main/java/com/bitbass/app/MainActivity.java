package com.bitbass.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapacitorWebView;

public class MainActivity extends BridgeActivity {
    private static final int REQ_POST_NOTIFICATIONS = 1042;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BitBassMediaPlugin.class);
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                        this,
                        new String[] { Manifest.permission.POST_NOTIFICATIONS },
                        REQ_POST_NOTIFICATIONS
                );
            }
        }

        Window window = getWindow();
        if (window != null) {
            int darkBg = Color.parseColor("#04060F");
            window.setStatusBarColor(darkBg);
            window.setNavigationBarColor(darkBg);

            // Prefer native high refresh rate (e.g. 90Hz/120Hz) at current resolution when supported
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Display display = getDisplay();
                if (display != null) {
                    Display.Mode current = display.getMode();
                    Display.Mode best = current;
                    for (Display.Mode mode : display.getSupportedModes()) {
                        if (mode.getPhysicalWidth() == current.getPhysicalWidth()
                                && mode.getPhysicalHeight() == current.getPhysicalHeight()
                                && mode.getRefreshRate() > best.getRefreshRate()
                                && mode.getRefreshRate() <= 120.5f) {
                            best = mode;
                        }
                    }
                    if (best.getModeId() != current.getModeId()) {
                        WindowManager.LayoutParams lp = window.getAttributes();
                        lp.preferredDisplayModeId = best.getModeId();
                        window.setAttributes(lp);
                    }
                }
            }
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        BitBassMediaPlugin.dispatchAppBackground(false);
        if (this.bridge != null && this.bridge.getWebView() instanceof CapacitorWebView) {
            ((CapacitorWebView) this.bridge.getWebView()).syncWindowVisibility();
        }
    }

    @Override
    public void onPause() {
        BitBassMediaPlugin.dispatchAppBackground(true);
        super.onPause();
        keepWebViewAudioAliveIfPlaying();
    }

    @Override
    public void onStop() {
        BitBassMediaPlugin.dispatchAppBackground(true);
        super.onStop();
        keepWebViewAudioAliveIfPlaying();
    }

    private void keepWebViewAudioAliveIfPlaying() {
        if (!MediaPlaybackService.isPlaybackActive() && !CapacitorWebView.isKeepAliveInBackground()) {
            return;
        }
        CapacitorWebView.setKeepAliveInBackground(true);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            if (webView instanceof CapacitorWebView) {
                ((CapacitorWebView) webView).ensureVisibleForPlayback();
            }
            webView.onResume();
            webView.resumeTimers();
        }
    }
}
