package com.hitarth.musicplayercombined;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import androidx.core.content.ContextCompat;

import java.util.LinkedHashMap;
import java.util.Map;

public class DownloadForegroundService extends Service {

    private static final String TAG = "DownloadFgService";
    private static final String CHANNEL_ID = "music_fetcher_downloads";
    private static final int NOTIFICATION_ID = 7002;
    private static final String ACTION_SYNC = "com.hitarth.musicplayercombined.DOWNLOAD_SYNC";
    private static final long MAX_LOCK_TIMEOUT_MS = 2L * 60L * 60L * 1000L;

    private static class ActiveJobInfo {
        String title;
        String stage;
        int progress;

        ActiveJobInfo(String title, String stage, int progress) {
            this.title = title;
            this.stage = stage;
            this.progress = progress;
        }
    }

    private static final Object LOCK = new Object();
    private static final LinkedHashMap<String, ActiveJobInfo> activeJobs = new LinkedHashMap<>();
    private static volatile DownloadForegroundService activeInstance;
    private static long lastNotifyMs = 0L;

    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    public static void onJobStarted(Context context, String jobId, String title) {
        if (context == null || jobId == null) return;
        Context appCtx = context.getApplicationContext();
        String safeTitle = (title != null && !title.trim().isEmpty())
                ? title.trim()
                : "Downloading track";
        synchronized (LOCK) {
            activeJobs.put(jobId, new ActiveJobInfo(safeTitle, "downloading", 0));
            lastNotifyMs = 0L;
        }
        startOrSyncService(appCtx);
    }

    public static void onJobProgress(Context context, String jobId, String stage, int progress) {
        if (jobId == null) return;
        boolean shouldNotify = false;
        synchronized (LOCK) {
            ActiveJobInfo info = activeJobs.get(jobId);
            if (info == null) return;
            info.stage = stage != null ? stage : "downloading";
            info.progress = Math.max(0, Math.min(100, progress));
            long now = System.currentTimeMillis();
            if ((now - lastNotifyMs) >= 450L) {
                lastNotifyMs = now;
                shouldNotify = true;
            }
        }
        if (shouldNotify) {
            DownloadForegroundService instance = activeInstance;
            if (instance != null) {
                instance.updateNotification();
            } else if (context != null) {
                startOrSyncService(context.getApplicationContext());
            }
        }
    }

    public static void onJobFinished(Context context, String jobId) {
        boolean isEmpty;
        synchronized (LOCK) {
            if (jobId != null) {
                activeJobs.remove(jobId);
            }
            isEmpty = activeJobs.isEmpty();
            lastNotifyMs = 0L;
        }
        DownloadForegroundService instance = activeInstance;
        if (isEmpty) {
            if (instance != null) {
                instance.stopSelfCleanly();
            } else if (context != null) {
                try {
                    context.getApplicationContext().stopService(
                            new Intent(context.getApplicationContext(), DownloadForegroundService.class)
                    );
                } catch (Throwable ignored) {
                }
            }
        } else if (instance != null) {
            instance.updateNotification();
        }
    }

    private static void startOrSyncService(Context appCtx) {
        try {
            Intent intent = new Intent(appCtx, DownloadForegroundService.class);
            intent.setAction(ACTION_SYNC);
            ContextCompat.startForegroundService(appCtx, intent);
        } catch (Throwable t) {
            Log.w(TAG, "Unable to promote download service to foreground: " + t.getMessage());
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        activeInstance = this;
        createNotificationChannel();
        // Always satisfy Android's startForeground() requirement before checking empty state.
        startInForeground();

        boolean isEmpty;
        synchronized (LOCK) {
            isEmpty = activeJobs.isEmpty();
        }
        if (isEmpty) {
            stopSelfCleanly();
            return START_NOT_STICKY;
        }

        acquireLocks();
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        releaseLocks();
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void startInForeground() {
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void updateNotification() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.notify(NOTIFICATION_ID, buildNotification());
        }
    }

    private void stopSelfCleanly() {
        releaseLocks();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        stopSelf();
    }

    private void acquireLocks() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(
                            PowerManager.PARTIAL_WAKE_LOCK,
                            "MusicPlayerCombined:DownloadWakeLock"
                    );
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(MAX_LOCK_TIMEOUT_MS);
            }
        } catch (Throwable t) {
            Log.w(TAG, "WakeLock acquire warning: " + t.getMessage());
        }

        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                            : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, "MusicPlayerCombined:DownloadWifiLock");
                    wifiLock.setReferenceCounted(false);
                }
            }
            if (wifiLock != null && !wifiLock.isHeld()) {
                wifiLock.acquire();
            }
        } catch (Throwable t) {
            Log.w(TAG, "WifiLock acquire warning: " + t.getMessage());
        }
    }

    private void releaseLocks() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Throwable ignored) {
        }
        try {
            if (wifiLock != null && wifiLock.isHeld()) {
                wifiLock.release();
            }
        } catch (Throwable ignored) {
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "Downloads",
                        NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Background audio downloads");
                channel.setShowBadge(false);
                nm.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification() {
        int count;
        int avgProgress = 0;
        String firstTitle = "Preparing download";
        String firstStage = "downloading";
        synchronized (LOCK) {
            count = activeJobs.size();
            if (count > 0) {
                int sum = 0;
                boolean first = true;
                for (Map.Entry<String, ActiveJobInfo> entry : activeJobs.entrySet()) {
                    ActiveJobInfo info = entry.getValue();
                    sum += info.progress;
                    if (first) {
                        firstTitle = info.title;
                        firstStage = info.stage;
                        first = false;
                    }
                }
                avgProgress = Math.max(0, Math.min(100, Math.round(sum / (float) count)));
            }
        }

        String contentTitle = count > 1
                ? "Downloading " + count + " items in background"
                : firstTitle;
        String stageLabel;
        if ("converting".equals(firstStage)) {
            stageLabel = "Converting to MP3";
        } else if ("tagging".equals(firstStage)) {
            stageLabel = "Embedding artwork & tags";
        } else {
            stageLabel = "Downloading";
        }
        String contentText = count == 0
                ? "Finishing download..."
                : (avgProgress > 0 ? stageLabel + " • " + avgProgress + "%" : stageLabel + "...");

        Intent openAppIntent = new Intent(this, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                0,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        return builder
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(contentTitle)
                .setContentText(contentText)
                .setProgress(100, avgProgress, count > 0 && avgProgress <= 0)
                .setOngoing(count > 0)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setContentIntent(contentIntent)
                .build();
    }
}
