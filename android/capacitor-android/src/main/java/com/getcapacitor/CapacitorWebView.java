package com.getcapacitor;

import android.content.Context;
import android.os.Build;
import android.util.AttributeSet;
import android.util.TypedValue;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.BaseInputConnection;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

public class CapacitorWebView extends WebView {

    private static volatile boolean keepAliveInBackground = false;

    private BaseInputConnection capInputConnection;
    private Bridge bridge;
    private int lastRealWindowVisibility = View.VISIBLE;

    public CapacitorWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    public static void setKeepAliveInBackground(boolean keepAlive) {
        keepAliveInBackground = keepAlive;
    }

    public static boolean isKeepAliveInBackground() {
        return keepAliveInBackground;
    }

    public void setBridge(Bridge bridge) {
        this.bridge = bridge;
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        lastRealWindowVisibility = visibility;
        if (keepAliveInBackground && visibility != View.VISIBLE) {
            super.onWindowVisibilityChanged(View.VISIBLE);
        } else {
            super.onWindowVisibilityChanged(visibility);
        }
    }

    public void ensureVisibleForPlayback() {
        super.onWindowVisibilityChanged(View.VISIBLE);
    }

    public void syncWindowVisibility() {
        if (keepAliveInBackground) {
            super.onWindowVisibilityChanged(View.VISIBLE);
        } else {
            super.onWindowVisibilityChanged(lastRealWindowVisibility);
        }
    }

    @Override
    public InputConnection onCreateInputConnection(EditorInfo outAttrs) {
        CapConfig config;
        if (bridge != null) {
            config = bridge.getConfig();
        } else {
            config = CapConfig.loadDefault(getContext());
        }

        boolean captureInput = config.isInputCaptured();
        if (captureInput) {
            if (capInputConnection == null) {
                capInputConnection = new BaseInputConnection(this, false);
            }
            return capInputConnection;
        }
        return super.onCreateInputConnection(outAttrs);
    }

    @Override
    @SuppressWarnings("deprecation")
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_MULTIPLE) {
            evaluateJavascript("document.activeElement.value = document.activeElement.value + '" + event.getCharacters() + "';", null);
            return false;
        }
        return super.dispatchKeyEvent(event);
    }
}
