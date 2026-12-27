package com.bitbass.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import com.getcapacitor.CapacitorWebView;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MediaPlaybackService extends Service {
    public static final String ACTION_UPDATE = "com.bitbass.app.action.UPDATE";
    public static final String ACTION_STOP = "com.bitbass.app.action.STOP";
    public static final String ACTION_CMD_PLAY = "com.bitbass.app.cmd.PLAY";
    public static final String ACTION_CMD_PAUSE = "com.bitbass.app.cmd.PAUSE";
    public static final String ACTION_CMD_NEXT = "com.bitbass.app.cmd.NEXT";
    public static final String ACTION_CMD_PREV = "com.bitbass.app.cmd.PREV";

    private static final String CHANNEL_ID = "bitbass_media_playback";
    private static final int NOTIFICATION_ID = 4102;

    private static final long WAKELOCK_TIMEOUT_MS = 6L * 60L * 60L * 1000L;
    private static volatile boolean playbackActive = false;

    private MediaSession mediaSession;
    private NotificationManager notificationManager;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private final ExecutorService artworkExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private String currentTitle = "bitBasS";
    private String currentArtist = "";
    private String currentAlbum = "bitBasS";
    private volatile String currentArtworkUrl = "";
    private volatile Bitmap currentArtworkBitmap = null;
    private long currentDurationMs = 0L;
    private long currentPositionMs = 0L;
    private boolean currentIsPlaying = false;

    public static boolean isPlaybackActive() {
        return playbackActive;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        createNotificationChannel();

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bitBasS:MediaPlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }

        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wm != null) {
            wifiLock = createWifiLock(wm);
            if (wifiLock != null) {
                wifiLock.setReferenceCounted(false);
            }
        }

        mediaSession = new MediaSession(this, "bitBasS_MediaSession");
        mediaSession.setFlags(
                MediaSession.FLAG_HANDLES_MEDIA_BUTTONS
                        | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS
        );
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                currentIsPlaying = true;
                playbackActive = true;
                CapacitorWebView.setKeepAliveInBackground(true);
                acquireLocks();
                BitBassMediaPlugin.wakeWebViewForPlayback();
                updateSessionAndNotification(true);
                BitBassMediaPlugin.dispatchMediaAction("play", -1L);
            }

            @Override
            public void onPause() {
                currentIsPlaying = false;
                playbackActive = false;
                CapacitorWebView.setKeepAliveInBackground(false);
                releaseLocks();
                updateSessionAndNotification(false);
                BitBassMediaPlugin.dispatchMediaAction("pause", -1L);
            }

            @Override
            public void onSkipToNext() {
                BitBassMediaPlugin.wakeWebViewForPlayback();
                BitBassMediaPlugin.dispatchMediaAction("next", -1L);
            }

            @Override
            public void onSkipToPrevious() {
                BitBassMediaPlugin.wakeWebViewForPlayback();
                BitBassMediaPlugin.dispatchMediaAction("prev", -1L);
            }

            @Override
            public void onSeekTo(long pos) {
                BitBassMediaPlugin.dispatchMediaAction("seek", pos);
            }
        });
        mediaSession.setActive(true);
    }

    @SuppressWarnings("deprecation")
    private WifiManager.WifiLock createWifiLock(WifiManager wm) {
        int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
        return wm.createWifiLock(mode, "bitBasS:MediaPlaybackWifiLock");
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            currentIsPlaying = false;
            playbackActive = false;
            CapacitorWebView.setKeepAliveInBackground(false);
            releaseLocks();
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_CMD_PLAY.equals(action)) {
            currentIsPlaying = true;
            playbackActive = true;
            CapacitorWebView.setKeepAliveInBackground(true);
            acquireLocks();
            BitBassMediaPlugin.wakeWebViewForPlayback();
            updateSessionAndNotification(true);
            BitBassMediaPlugin.dispatchMediaAction("play", -1L);
            return START_STICKY;
        }
        if (ACTION_CMD_PAUSE.equals(action)) {
            currentIsPlaying = false;
            playbackActive = false;
            CapacitorWebView.setKeepAliveInBackground(false);
            releaseLocks();
            updateSessionAndNotification(false);
            BitBassMediaPlugin.dispatchMediaAction("pause", -1L);
            return START_STICKY;
        }
        if (ACTION_CMD_NEXT.equals(action)) {
            BitBassMediaPlugin.wakeWebViewForPlayback();
            updateSessionAndNotification(playbackActive);
            BitBassMediaPlugin.dispatchMediaAction("next", -1L);
            return START_STICKY;
        }
        if (ACTION_CMD_PREV.equals(action)) {
            BitBassMediaPlugin.wakeWebViewForPlayback();
            updateSessionAndNotification(playbackActive);
            BitBassMediaPlugin.dispatchMediaAction("prev", -1L);
            return START_STICKY;
        }

        String title = intent.getStringExtra("title");
        String artist = intent.getStringExtra("artist");
        String album = intent.getStringExtra("album");
        String artwork = intent.getStringExtra("artwork");
        long durationMs = intent.getLongExtra("durationMs", currentDurationMs);
        long positionMs = intent.getLongExtra("positionMs", currentPositionMs);
        boolean isPlaying = intent.getBooleanExtra("isPlaying", currentIsPlaying);

        if (title != null && !title.isEmpty()) currentTitle = title;
        if (artist != null) currentArtist = artist;
        if (album != null && !album.isEmpty()) currentAlbum = album;
        currentDurationMs = Math.max(0L, durationMs);
        currentPositionMs = Math.max(0L, positionMs);
        currentIsPlaying = isPlaying;
        playbackActive = isPlaying;
        CapacitorWebView.setKeepAliveInBackground(isPlaying);

        if (isPlaying) {
            acquireLocks();
        } else {
            releaseLocks();
        }

        String nextArt = artwork != null ? artwork : "";
        boolean artworkChanged = !nextArt.equals(currentArtworkUrl);
        if (artworkChanged) {
            currentArtworkUrl = nextArt;
            if (nextArt.isEmpty()) {
                currentArtworkBitmap = null;
            }
        }

        updateSessionAndNotification(isPlaying);

        if (artworkChanged && !nextArt.isEmpty()) {
            loadArtworkAsync(nextArt);
        }

        return START_STICKY;
    }

    private void loadArtworkAsync(final String urlStr) {
        artworkExecutor.execute(() -> {
            Bitmap loaded = null;
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(4500);
                conn.setReadTimeout(4500);
                conn.setInstanceFollowRedirects(true);
                conn.connect();
                if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 300) {
                    try (InputStream is = conn.getInputStream()) {
                        loaded = BitmapFactory.decodeStream(is);
                    }
                }
            } catch (Exception ignored) {
                loaded = null;
            } finally {
                if (conn != null) conn.disconnect();
            }

            if (loaded != null && urlStr.equals(currentArtworkUrl)) {
                final Bitmap readyBitmap = loaded;
                mainHandler.post(() -> {
                    if (mediaSession != null && urlStr.equals(currentArtworkUrl)) {
                        currentArtworkBitmap = readyBitmap;
                        updateSessionAndNotification(false);
                    }
                });
            }
        });
    }

    private void updateSessionAndNotification(boolean ensureForeground) {
        if (mediaSession == null) return;

        MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, currentDurationMs);

        if (currentArtworkBitmap != null) {
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, currentArtworkBitmap);
            metaBuilder.putBitmap(MediaMetadata.METADATA_KEY_ART, currentArtworkBitmap);
        }
        mediaSession.setMetadata(metaBuilder.build());

        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SEEK_TO;

        PlaybackState state = new PlaybackState.Builder()
                .setActions(actions)
                .setState(
                        currentIsPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        currentPositionMs,
                        currentIsPlaying ? 1.0f : 0.0f
                )
                .build();
        mediaSession.setPlaybackState(state);

        Notification notification = buildNotification();
        if (ensureForeground) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                            NOTIFICATION_ID,
                            notification,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    );
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
            } catch (Exception ignored) {
                if (notificationManager != null) {
                    try {
                        notificationManager.notify(NOTIFICATION_ID, notification);
                    } catch (Exception ignoredNotify) {
                    }
                }
            }
        } else if (notificationManager != null) {
            try {
                notificationManager.notify(NOTIFICATION_ID, notification);
            } catch (Exception ignored) {
            }
        }
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                0,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        PendingIntent prevPending = buildActionPendingIntent(ACTION_CMD_PREV, 1);
        PendingIntent togglePending = buildActionPendingIntent(
                currentIsPlaying ? ACTION_CMD_PAUSE : ACTION_CMD_PLAY,
                2
        );
        PendingIntent nextPending = buildActionPendingIntent(ACTION_CMD_NEXT, 3);

        Notification.Action prevAction = new Notification.Action.Builder(
                android.R.drawable.ic_media_previous,
                "Previous",
                prevPending
        ).build();

        Notification.Action toggleAction = new Notification.Action.Builder(
                currentIsPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                currentIsPlaying ? "Pause" : "Play",
                togglePending
        ).build();

        Notification.Action nextAction = new Notification.Action.Builder(
                android.R.drawable.ic_media_next,
                "Next",
                nextPending
        ).build();

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        builder.setSmallIcon(R.drawable.ic_stat_music)
                .setContentTitle(currentTitle)
                .setContentText(currentArtist.isEmpty() ? currentAlbum : currentArtist)
                .setSubText(currentAlbum)
                .setContentIntent(contentIntent)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(currentIsPlaying)
                .setOnlyAlertOnce(true)
                .addAction(prevAction)
                .addAction(toggleAction)
                .addAction(nextAction)
                .setStyle(
                        new Notification.MediaStyle()
                                .setMediaSession(mediaSession.getSessionToken())
                                .setShowActionsInCompactView(0, 1, 2)
                );

        if (currentArtworkBitmap != null) {
            builder.setLargeIcon(currentArtworkBitmap);
        }

        return builder.build();
    }

    private PendingIntent buildActionPendingIntent(String action, int requestCode) {
        Intent intent = new Intent(this, MediaPlaybackService.class);
        intent.setAction(action);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return PendingIntent.getForegroundService(
                    this,
                    requestCode,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
        }
        return PendingIntent.getService(
                this,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationManager != null) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "bitBasS Reprodução",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Controles de reprodução de áudio em segundo plano");
            channel.setShowBadge(false);
            channel.setSound(null, null);
            notificationManager.createNotificationChannel(channel);
        }
    }

    private void acquireLocks() {
        try {
            if (wakeLock != null) {
                wakeLock.acquire(WAKELOCK_TIMEOUT_MS);
            }
        } catch (Exception ignored) {
        }
        try {
            if (wifiLock != null && !wifiLock.isHeld()) {
                wifiLock.acquire();
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseLocks() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
        try {
            if (wifiLock != null && wifiLock.isHeld()) {
                wifiLock.release();
            }
        } catch (Exception ignored) {
        }
    }

    private void stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        currentIsPlaying = false;
        playbackActive = false;
        CapacitorWebView.setKeepAliveInBackground(false);
        releaseLocks();
        stopForegroundCompat();
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        currentIsPlaying = false;
        playbackActive = false;
        CapacitorWebView.setKeepAliveInBackground(false);
        releaseLocks();
        mainHandler.removeCallbacksAndMessages(null);
        artworkExecutor.shutdownNow();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
