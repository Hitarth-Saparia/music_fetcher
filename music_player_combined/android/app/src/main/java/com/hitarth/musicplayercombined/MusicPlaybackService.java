package com.hitarth.musicplayercombined;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaMetadataRetriever;
import android.media.MediaPlayer;
import android.media.audiofx.Equalizer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MusicPlaybackService extends Service {

    private static final String TAG = "MusicPlaybackService";
    private static final String CHANNEL_ID = "music_player_playback";
    private static final int NOTIFICATION_ID = 7001;

    public static final String ACTION_PLAY_URI = "com.hitarth.musicplayer.PLAY_URI";
    public static final String ACTION_SET_QUEUE = "com.hitarth.musicplayer.SET_QUEUE";
    public static final String ACTION_SET_REPEAT = "com.hitarth.musicplayer.SET_REPEAT";
    public static final String ACTION_TOGGLE = "com.hitarth.musicplayer.TOGGLE";
    public static final String ACTION_PAUSE = "com.hitarth.musicplayer.PAUSE";
    public static final String ACTION_RESUME = "com.hitarth.musicplayer.RESUME";
    public static final String ACTION_NEXT = "com.hitarth.musicplayer.NEXT";
    public static final String ACTION_PREV = "com.hitarth.musicplayer.PREV";
    public static final String ACTION_SEEK = "com.hitarth.musicplayer.SEEK";
    public static final String ACTION_STOP = "com.hitarth.musicplayer.STOP";

    public static class QueueTrack {
        final String trackId;
        final String uri;
        final String title;
        final String artist;
        final String album;
        final String thumbnail;
        final double duration;

        QueueTrack(String trackId, String uri, String title, String artist, String album, String thumbnail, double duration) {
            this.trackId = trackId;
            this.uri = uri;
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.thumbnail = thumbnail;
            this.duration = duration;
        }
    }

    public interface Callback {
        void onStateChanged(boolean playing, double positionSec, double durationSec, String trackId);
        void onProgress(double positionSec, double durationSec, String trackId);
        void onTrackChanged(String trackId, int index, double durationSec);
        void onTrackEnded(String trackId);
    }

    private static volatile Callback callback;
    private static volatile boolean serviceRunning = false;
    private static final List<QueueTrack> sharedQueue = new ArrayList<>();
    private static volatile int sharedQueueIndex = -1;
    private static volatile String sharedRepeatMode = "off";

    public static void setCallback(Callback cb) {
        callback = cb;
    }

    public static boolean isServiceRunning() {
        return serviceRunning;
    }

    public static void setSharedQueue(String queueJson, int currentIndex, String rep) {
        synchronized (sharedQueue) {
            if (rep != null) sharedRepeatMode = rep;
            if (queueJson != null && !queueJson.isEmpty()) {
                try {
                    JSONArray arr = new JSONArray(queueJson);
                    sharedQueue.clear();
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject o = arr.optJSONObject(i);
                        if (o == null) continue;
                        sharedQueue.add(new QueueTrack(
                                o.optString("id", ""),
                                o.optString("playbackUri", ""),
                                o.optString("title", "Track"),
                                o.optString("artist", "Unknown"),
                                o.optString("album", "Downloaded Music"),
                                o.optString("thumbnail", ""),
                                o.optDouble("duration", 0)
                        ));
                    }
                    sharedQueueIndex = currentIndex;
                } catch (Exception e) {
                    Log.w(TAG, "Failed updating native queue", e);
                }
            }
        }
    }

    public static void setSharedRepeatMode(String rep) {
        if (rep != null) sharedRepeatMode = rep;
    }

    private static volatile boolean sharedEqEnabled = false;
    private static volatile String sharedEqPreset = "flat";
    private static volatile int sharedCrossfadeSeconds = 0;
    private static volatile MusicPlaybackService activeInstance = null;

    public static void setEqualizerConfig(boolean enabled, String preset) {
        sharedEqEnabled = enabled;
        sharedEqPreset = preset != null ? preset : "flat";
        MusicPlaybackService inst = activeInstance;
        if (inst != null && inst.handler != null) {
            inst.handler.post(inst::applyEqualizer);
        }
    }

    public static void setCrossfadeConfig(int seconds) {
        sharedCrossfadeSeconds = Math.max(0, Math.min(12, seconds));
    }

    private MediaPlayer mediaPlayer;
    private Equalizer equalizer;
    private boolean fadeInOnNextStart = false;
    private MediaSession mediaSession;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private Handler handler;
    private final ExecutorService artExecutor = Executors.newSingleThreadExecutor();

    private final List<QueueTrack> nativeQueue = new ArrayList<>();
    private int nativeQueueIndex = -1;
    private String repeatMode = "off";

    private String currentTrackId = "";
    private String currentTitle = "Music Player";
    private String currentArtist = "";
    private String currentAlbum = "";
    private double currentDurationSec = 0;
    private Bitmap currentArt = null;
    private volatile boolean isPrepared = false;
    private volatile boolean playWhenReady = true;

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            pausePlayback();
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            if (mediaPlayer != null && isPrepared) {
                try {
                    mediaPlayer.setVolume(0.25f, 0.25f);
                } catch (Exception ignored) {
                }
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            if (mediaPlayer != null && isPrepared) {
                try {
                    mediaPlayer.setVolume(1.0f, 1.0f);
                } catch (Exception ignored) {
                }
            }
        }
    };

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (mediaPlayer != null && isPrepared) {
                try {
                    if (mediaPlayer.isPlaying()) {
                        double pos = mediaPlayer.getCurrentPosition() / 1000.0;
                        double dur = Math.max(currentDurationSec, mediaPlayer.getDuration() / 1000.0);
                        applyCrossfadeVolume(pos, dur);
                        Callback cb = callback;
                        if (cb != null) {
                            cb.onProgress(pos, dur, currentTrackId);
                        }
                        handler.postDelayed(this, sharedCrossfadeSeconds > 0 && dur > 0 && pos >= dur - sharedCrossfadeSeconds ? 150 : 450);
                        return;
                    }
                } catch (Exception ignored) {
                }
            }
            handler.postDelayed(this, 600);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        serviceRunning = true;
        activeInstance = this;
        handler = new Handler(Looper.getMainLooper());
        audioManager = (AudioManager) getSystemService(AUDIO_SERVICE);
        createNotificationChannel();
        initMediaSession();
        handler.post(progressTicker);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Music Playback",
                    NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("Offline music playback controls");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(ch);
            }
        }
    }

    private void initMediaSession() {
        mediaSession = new MediaSession(this, "MusicPlayerSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                resumePlayback();
            }

            @Override
            public void onPause() {
                pausePlayback();
            }

            @Override
            public void onSkipToNext() {
                skipToNext(false);
            }

            @Override
            public void onSkipToPrevious() {
                skipToPrev();
            }

            @Override
            public void onSeekTo(long posMs) {
                seekPlayback(posMs / 1000.0);
            }

            @Override
            public void onStop() {
                stopPlaybackAndService();
            }
        });
        mediaSession.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_NOT_STICKY;
        String action = intent.getAction();
        if (action == null) return START_NOT_STICKY;

        switch (action) {
            case ACTION_PLAY_URI:
                String trackId = intent.getStringExtra("trackId");
                String uri = intent.getStringExtra("uri");
                String title = intent.getStringExtra("title");
                String artist = intent.getStringExtra("artist");
                String album = intent.getStringExtra("album");
                String thumbnail = intent.getStringExtra("thumbnail");
                double durHint = intent.getDoubleExtra("duration", 0);
                int qIndex = intent.getIntExtra("queueIndex", -1);
                if (qIndex >= 0) nativeQueueIndex = qIndex;
                startNewTrack(trackId, uri, title, artist, album, thumbnail, durHint);
                break;
            case ACTION_SET_QUEUE:
                updateNativeQueue(
                        intent.getStringExtra("queueJson"),
                        intent.getIntExtra("currentIndex", -1),
                        intent.getStringExtra("repeatMode")
                );
                break;
            case ACTION_SET_REPEAT:
                String r = intent.getStringExtra("repeatMode");
                if (r != null) repeatMode = r;
                break;
            case ACTION_TOGGLE:
                if (mediaPlayer != null && isPrepared && mediaPlayer.isPlaying()) {
                    pausePlayback();
                } else {
                    resumePlayback();
                }
                break;
            case ACTION_PAUSE:
                pausePlayback();
                break;
            case ACTION_RESUME:
                resumePlayback();
                break;
            case ACTION_NEXT:
                skipToNext(false);
                break;
            case ACTION_PREV:
                skipToPrev();
                break;
            case ACTION_SEEK:
                seekPlayback(intent.getDoubleExtra("positionSec", 0));
                break;
            case ACTION_STOP:
                stopPlaybackAndService();
                break;
        }
        return START_NOT_STICKY;
    }

    private void updateNativeQueue(String queueJson, int currentIndex, String rep) {
        setSharedQueue(queueJson, currentIndex, rep);
        synchronized (sharedQueue) {
            nativeQueue.clear();
            nativeQueue.addAll(sharedQueue);
            nativeQueueIndex = sharedQueueIndex;
            repeatMode = sharedRepeatMode;
        }
    }

    private void requestFocus() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build())
                    .setOnAudioFocusChangeListener(focusListener)
                    .build();
            audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            audioManager.requestAudioFocus(
                    focusListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
            );
        }
    }

    private void startNewTrack(
            String trackId,
            String uriStr,
            String title,
            String artist,
            String album,
            String thumbnailUrl,
            double durationHint
    ) {
        if (uriStr == null || uriStr.isEmpty()) return;

        currentTrackId = trackId != null ? trackId : "";
        currentTitle = title != null ? title : "Audio Track";
        currentArtist = artist != null ? artist : "Unknown";
        currentAlbum = album != null ? album : "Downloaded Music";
        currentDurationSec = durationHint;
        currentArt = null;
        isPrepared = false;
        playWhenReady = true;

        synchronized (sharedQueue) {
            if (!sharedQueue.isEmpty()) {
                nativeQueue.clear();
                nativeQueue.addAll(sharedQueue);
                nativeQueueIndex = sharedQueueIndex;
                repeatMode = sharedRepeatMode;
            }
        }
        if (!nativeQueue.isEmpty()) {
            for (int i = 0; i < nativeQueue.size(); i++) {
                if (currentTrackId.equals(nativeQueue.get(i).trackId)) {
                    nativeQueueIndex = i;
                    break;
                }
            }
        }

        releasePlayer();
        requestFocus();
        startOrUpdateForeground(true);
        artExecutor.execute(() -> loadArtAsync(uriStr, thumbnailUrl));

        try {
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
            mediaPlayer.setAudioAttributes(
                    new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build()
            );
            mediaPlayer.setDataSource(getApplicationContext(), Uri.parse(uriStr));
            mediaPlayer.setOnPreparedListener(mp -> {
                isPrepared = true;
                double realDur = mp.getDuration() > 0 ? mp.getDuration() / 1000.0 : currentDurationSec;
                currentDurationSec = realDur;
                applyEqualizer();
                if (fadeInOnNextStart && sharedCrossfadeSeconds > 0) {
                    try {
                        mp.setVolume(0.15f, 0.15f);
                    } catch (Exception ignored) {
                    }
                } else {
                    try {
                        mp.setVolume(1.0f, 1.0f);
                    } catch (Exception ignored) {
                    }
                }
                if (playWhenReady) {
                    mp.start();
                }
                updateSessionAndNotification(playWhenReady);
                Callback cb = callback;
                if (cb != null) {
                    cb.onStateChanged(playWhenReady, 0, realDur, currentTrackId);
                }
            });
            mediaPlayer.setOnCompletionListener(mp -> handleTrackCompletion());
            mediaPlayer.setOnErrorListener((mp, what, extra) -> {
                Log.w(TAG, "MediaPlayer error: what=" + what + " extra=" + extra);
                isPrepared = false;
                playWhenReady = false;
                updateSessionAndNotification(false);
                Callback cb = callback;
                if (cb != null) {
                    cb.onStateChanged(false, 0, currentDurationSec, currentTrackId);
                }
                return true;
            });
            mediaPlayer.prepareAsync();
        } catch (Exception e) {
            Log.e(TAG, "Failed starting track " + uriStr, e);
            playWhenReady = false;
            Callback cb = callback;
            if (cb != null) {
                cb.onStateChanged(false, 0, currentDurationSec, currentTrackId);
            }
        }
    }

    private void handleTrackCompletion() {
        if ("one".equals(repeatMode) && mediaPlayer != null && isPrepared) {
            mediaPlayer.seekTo(0);
            mediaPlayer.start();
            updateSessionAndNotification(true);
            Callback cb = callback;
            if (cb != null) cb.onStateChanged(true, 0, currentDurationSec, currentTrackId);
            return;
        }
        if (!nativeQueue.isEmpty()) {
            fadeInOnNextStart = sharedCrossfadeSeconds > 0;
            skipToNext(true);
            return;
        }
        playWhenReady = false;
        updateSessionAndNotification(false);
        Callback cb = callback;
        if (cb != null) cb.onTrackEnded(currentTrackId);
    }

    private void skipToNext(boolean autoAdvance) {
        if (nativeQueue.isEmpty()) {
            Callback cb = callback;
            if (cb != null) cb.onTrackEnded(currentTrackId);
            return;
        }
        int nextIdx = nativeQueueIndex + 1;
        if (nextIdx >= nativeQueue.size()) {
            if ("all".equals(repeatMode) || !autoAdvance) {
                nextIdx = 0;
            } else {
                playWhenReady = false;
                updateSessionAndNotification(false);
                Callback cb = callback;
                if (cb != null) cb.onStateChanged(false, 0, currentDurationSec, currentTrackId);
                return;
            }
        }
        nativeQueueIndex = nextIdx;
        QueueTrack next = nativeQueue.get(nextIdx);
        Callback cb = callback;
        if (cb != null) cb.onTrackChanged(next.trackId, nextIdx, next.duration);
        startNewTrack(next.trackId, next.uri, next.title, next.artist, next.album, next.thumbnail, next.duration);
    }

    private void skipToPrev() {
        if (mediaPlayer != null && isPrepared) {
            try {
                if (mediaPlayer.getCurrentPosition() > 3000) {
                    seekPlayback(0);
                    return;
                }
            } catch (Exception ignored) {
            }
        }
        if (nativeQueue.isEmpty()) return;
        int prevIdx = nativeQueueIndex > 0
                ? nativeQueueIndex - 1
                : ("all".equals(repeatMode) ? nativeQueue.size() - 1 : 0);
        nativeQueueIndex = prevIdx;
        QueueTrack prev = nativeQueue.get(prevIdx);
        Callback cb = callback;
        if (cb != null) cb.onTrackChanged(prev.trackId, prevIdx, prev.duration);
        startNewTrack(prev.trackId, prev.uri, prev.title, prev.artist, prev.album, prev.thumbnail, prev.duration);
    }

    private void loadArtAsync(String audioUriStr, String thumbnailUrl) {
        Bitmap bmp = null;

        // 1) Local cached cover file if provided (100% offline)
        if (thumbnailUrl != null && thumbnailUrl.contains("_capacitor_file_")) {
            String rawPath = thumbnailUrl.substring(thumbnailUrl.indexOf("_capacitor_file_") + "_capacitor_file_".length());
            File localFile = new File(rawPath);
            if (localFile.isFile()) {
                bmp = BitmapFactory.decodeFile(localFile.getAbsolutePath());
            }
        } else if (thumbnailUrl != null && thumbnailUrl.startsWith("file://")) {
            String path = Uri.parse(thumbnailUrl).getPath();
            if (path != null) bmp = BitmapFactory.decodeFile(path);
        }

        // 2) Embedded ID3 picture from audio file (100% offline)
        if (bmp == null) {
            MediaMetadataRetriever mmr = new MediaMetadataRetriever();
            try {
                mmr.setDataSource(getApplicationContext(), Uri.parse(audioUriStr));
                byte[] embedded = mmr.getEmbeddedPicture();
                if (embedded != null && embedded.length > 0) {
                    bmp = BitmapFactory.decodeByteArray(embedded, 0, embedded.length);
                }
            } catch (Exception ignored) {
            } finally {
                try {
                    mmr.release();
                } catch (Exception ignored) {
                }
            }
        }

        // 3) Optional HTTP cover fallback when online
        if (bmp == null && thumbnailUrl != null && thumbnailUrl.startsWith("http")) {
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(thumbnailUrl).openConnection();
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                try (InputStream in = conn.getInputStream()) {
                    bmp = BitmapFactory.decodeStream(in);
                }
            } catch (Exception ignored) {
            }
        }

        if (bmp != null) {
            currentArt = bmp;
            handler.post(() -> {
                boolean playing = mediaPlayer != null && isPrepared && mediaPlayer.isPlaying();
                updateSessionAndNotification(playing);
            });
        }
    }

    private void pausePlayback() {
        playWhenReady = false;
        if (mediaPlayer != null && isPrepared) {
            try {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.pause();
                }
                double pos = mediaPlayer.getCurrentPosition() / 1000.0;
                updateSessionAndNotification(false);
                if (callback != null) {
                    callback.onStateChanged(false, pos, currentDurationSec, currentTrackId);
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void resumePlayback() {
        playWhenReady = true;
        if (mediaPlayer != null && isPrepared) {
            try {
                requestFocus();
                if (!mediaPlayer.isPlaying()) {
                    mediaPlayer.start();
                }
                double pos = mediaPlayer.getCurrentPosition() / 1000.0;
                updateSessionAndNotification(true);
                if (callback != null) {
                    callback.onStateChanged(true, pos, currentDurationSec, currentTrackId);
                }
            } catch (Exception ignored) {
            }
        } else if (!nativeQueue.isEmpty() && nativeQueueIndex >= 0 && nativeQueueIndex < nativeQueue.size()) {
            QueueTrack t = nativeQueue.get(nativeQueueIndex);
            startNewTrack(t.trackId, t.uri, t.title, t.artist, t.album, t.thumbnail, t.duration);
        }
    }

    private void seekPlayback(double sec) {
        if (mediaPlayer != null && isPrepared) {
            try {
                int targetMs = Math.max(0, (int) Math.round(sec * 1000.0));
                mediaPlayer.seekTo(targetMs);
                boolean playing = mediaPlayer.isPlaying();
                updateSessionAndNotification(playing);
                if (callback != null) {
                    callback.onProgress(targetMs / 1000.0, currentDurationSec, currentTrackId);
                }
            } catch (Exception ignored) {
            }
        }
    }

    private void stopPlaybackAndService() {
        playWhenReady = false;
        releasePlayer();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        stopSelf();
    }

    private void startOrUpdateForeground(boolean playing) {
        Notification notification = buildNotification(playing);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void updateSessionAndNotification(boolean playing) {
        long posMs = 0L;
        if (mediaPlayer != null && isPrepared) {
            try {
                posMs = mediaPlayer.getCurrentPosition();
            } catch (Exception ignored) {
            }
        }

        MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, Math.round(currentDurationSec * 1000.0));
        if (currentArt != null) {
            meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, currentArt);
        }
        mediaSession.setMetadata(meta.build());

        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SEEK_TO
                | PlaybackState.ACTION_STOP;
        PlaybackState state = new PlaybackState.Builder()
                .setActions(actions)
                .setState(
                        playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        posMs,
                        playing ? 1.0f : 0.0f
                )
                .build();
        mediaSession.setPlaybackState(state);

        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.notify(NOTIFICATION_ID, buildNotification(playing));
        }
    }

    private Notification buildNotification(boolean playing) {
        Intent openAppIntent = new Intent(this, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                0,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        PendingIntent prevIntent = serviceActionIntent(ACTION_PREV, 1);
        PendingIntent toggleIntent = serviceActionIntent(ACTION_TOGGLE, 2);
        PendingIntent nextIntent = serviceActionIntent(ACTION_NEXT, 3);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        builder.setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(currentTitle)
                .setContentText(currentArtist)
                .setSubText(currentAlbum)
                .setContentIntent(contentIntent)
                .setOngoing(playing)
                .setShowWhen(false)
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_media_previous,
                        "Previous",
                        prevIntent
                ).build())
                .addAction(new Notification.Action.Builder(
                        playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        playing ? "Pause" : "Play",
                        toggleIntent
                ).build())
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_media_next,
                        "Next",
                        nextIntent
                ).build())
                .setStyle(new Notification.MediaStyle()
                        .setMediaSession(mediaSession.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2));

        if (currentArt != null) {
            builder.setLargeIcon(currentArt);
        }
        return builder.build();
    }

    private PendingIntent serviceActionIntent(String action, int reqCode) {
        Intent i = new Intent(this, MusicPlaybackService.class);
        i.setAction(action);
        return PendingIntent.getService(
                this,
                reqCode,
                i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void applyCrossfadeVolume(double pos, double dur) {
        if (mediaPlayer == null || !isPrepared) return;
        int cf = sharedCrossfadeSeconds;
        if (cf <= 0 || dur <= cf + 1.0 || "one".equals(repeatMode)) {
            if (fadeInOnNextStart) {
                fadeInOnNextStart = false;
                try {
                    mediaPlayer.setVolume(1.0f, 1.0f);
                } catch (Exception ignored) {
                }
            }
            return;
        }
        try {
            double fadeInDur = Math.min(2.0, cf * 0.5);
            if (fadeInOnNextStart && pos < fadeInDur) {
                float vol = (float) Math.max(0.15, Math.min(1.0, pos / Math.max(0.25, fadeInDur)));
                mediaPlayer.setVolume(vol, vol);
                return;
            }
            fadeInOnNextStart = false;
            double remaining = dur - pos;
            if (remaining <= cf) {
                float vol = (float) Math.max(0.05, Math.min(1.0, remaining / cf));
                mediaPlayer.setVolume(vol, vol);
            } else {
                mediaPlayer.setVolume(1.0f, 1.0f);
            }
        } catch (Exception ignored) {
        }
    }

    private void applyEqualizer() {
        if (mediaPlayer == null || !isPrepared) return;
        try {
            if (equalizer == null) {
                equalizer = new Equalizer(0, mediaPlayer.getAudioSessionId());
            }
            equalizer.setEnabled(sharedEqEnabled);
            if (!sharedEqEnabled) return;

            short numBands = equalizer.getNumberOfBands();
            short[] range = equalizer.getBandLevelRange();
            short minLvl = range[0];
            short maxLvl = range[1];
            int mid = (minLvl + maxLvl) / 2;
            int span = Math.max(1, (maxLvl - minLvl) / 2);

            for (short b = 0; b < numBands; b++) {
                int freqHz = equalizer.getCenterFreq(b) / 1000;
                double gainNorm = 0.0;
                switch (sharedEqPreset) {
                    case "bass_boost":
                        gainNorm = freqHz < 150 ? 0.85 : (freqHz < 400 ? 0.45 : 0.0);
                        break;
                    case "vocal":
                        gainNorm = (freqHz >= 500 && freqHz <= 4000) ? 0.65 : -0.25;
                        break;
                    case "treble":
                        gainNorm = freqHz >= 3000 ? 0.8 : (freqHz >= 1000 ? 0.25 : -0.15);
                        break;
                    case "pop":
                        gainNorm = freqHz < 160 ? 0.35 : (freqHz <= 2500 ? 0.5 : 0.4);
                        break;
                    case "rock":
                        gainNorm = freqHz < 180 ? 0.65 : (freqHz >= 2500 ? 0.6 : -0.15);
                        break;
                    default:
                        gainNorm = 0.0;
                        break;
                }
                short level = (short) Math.max(minLvl, Math.min(maxLvl, Math.round(mid + gainNorm * span)));
                equalizer.setBandLevel(b, level);
            }
        } catch (Exception e) {
            Log.w(TAG, "Equalizer setup failed: " + e.getMessage());
        }
    }

    private void releasePlayer() {
        if (equalizer != null) {
            try {
                equalizer.release();
            } catch (Exception ignored) {
            }
            equalizer = null;
        }
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (Exception ignored) {
            }
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }
        if (audioManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
            audioManager.abandonAudioFocusRequest(audioFocusRequest);
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopPlaybackAndService();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        if (activeInstance == this) activeInstance = null;
        serviceRunning = false;
        if (handler != null) handler.removeCallbacksAndMessages(null);
        releasePlayer();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
        }
        artExecutor.shutdownNow();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
