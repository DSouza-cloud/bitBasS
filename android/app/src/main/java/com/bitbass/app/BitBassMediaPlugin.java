package com.bitbass.app;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BitBassMedia")
public class BitBassMediaPlugin extends Plugin {
    private static volatile BitBassMediaPlugin activeInstance;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void updateState(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.resolve();
            return;
        }

        String title = call.getString("title", "bitBasS");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "bitBasS");
        String artwork = call.getString("artwork", "");
        double durationSec = call.getDouble("duration", 0.0);
        double positionSec = call.getDouble("position", 0.0);
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));

        Intent intent = new Intent(context, MediaPlaybackService.class);
        intent.setAction(MediaPlaybackService.ACTION_UPDATE);
        intent.putExtra("title", title);
        intent.putExtra("artist", artist);
        intent.putExtra("album", album);
        intent.putExtra("artwork", artwork);
        intent.putExtra("durationMs", Math.round(Math.max(0.0, durationSec) * 1000.0));
        intent.putExtra("positionMs", Math.round(Math.max(0.0, positionSec) * 1000.0));
        intent.putExtra("isPlaying", isPlaying);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception ignored) {
        }

        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            try {
                Intent intent = new Intent(context, MediaPlaybackService.class);
                intent.setAction(MediaPlaybackService.ACTION_STOP);
                context.startService(intent);
            } catch (Exception ignored) {
            }
        }
        call.resolve();
    }

    public static void dispatchMediaAction(String action, long seekMs) {
        BitBassMediaPlugin instance = activeInstance;
        if (instance == null) return;
        JSObject payload = new JSObject();
        payload.put("action", action);
        if (seekMs >= 0) {
            payload.put("seekSec", seekMs / 1000.0);
        }
        instance.notifyListeners("mediaAction", payload);
    }
}
