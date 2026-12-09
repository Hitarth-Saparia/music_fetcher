package com.hitarth.musicplayercombined;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.MediaMetadataRetriever;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.aria2c.Aria2c;
import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;

import kotlin.Unit;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicIntegerArray;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "MusicFetcher")
public class MusicFetcherPlugin extends Plugin {

    private static final String TAG = "MusicFetcherPlugin";
    private static final Set<String> ALLOWED_HOSTS = new HashSet<>(Arrays.asList(
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "music.youtube.com",
            "youtu.be",
            "open.spotify.com"
    ));

    private static final ExecutorService executor = Executors.newCachedThreadPool();
    private static final ConcurrentHashMap<String, JobState> jobs = new ConcurrentHashMap<>();
    private static final Object initLock = new Object();
    private static final Object updateLock = new Object();
    private static volatile boolean initialized = false;
    private static volatile boolean aria2cReady = false;
    private static volatile boolean updatedThisSession = false;
    private static volatile boolean preferFallbackClient = false;
    private static volatile Context sAppContext = null;
    private static volatile MusicFetcherPlugin activePlugin = null;
    private static volatile boolean requestedNotificationPerm = false;

    @Override
    public void load() {
        super.load();
        if (getContext() != null) {
            sAppContext = getContext().getApplicationContext();
        }
        activePlugin = this;
        // Pre-warm Python, yt-dlp, FFmpeg, and keep extractor fresh asynchronously at startup
        executor.execute(() -> {
            try {
                ensureInitialized();
                ensureYtDlpUpdatedOnce();
            } catch (Throwable ignored) {
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (activePlugin == this) {
            activePlugin = null;
        }
        super.handleOnDestroy();
    }

    private Context getAppContext() {
        if (sAppContext != null) {
            return sAppContext;
        }
        if (getContext() != null) {
            sAppContext = getContext().getApplicationContext();
        }
        return sAppContext;
    }

    private static class TrackMeta {
        final String id;
        final String title;
        final String artist;
        final int duration;
        final String thumbnail;
        final String url;
        final String album;

        TrackMeta(String id, String title, String artist, int duration, String thumbnail, String url) {
            this(id, title, artist, duration, thumbnail, url, null);
        }

        TrackMeta(String id, String title, String artist, int duration, String thumbnail, String url, String album) {
            this.id = id;
            this.title = title;
            this.artist = artist;
            this.duration = duration;
            this.thumbnail = thumbnail;
            this.url = url;
            this.album = album;
        }

        JSObject toJS() {
            JSObject obj = new JSObject();
            obj.put("id", id);
            obj.put("title", title);
            obj.put("artist", artist);
            obj.put("duration", duration);
            obj.put("thumbnail", thumbnail);
            obj.put("url", url);
            if (album != null) {
                obj.put("album", album);
            }
            return obj;
        }
    }

    private static class ResolvedData {
        final String source;
        final String type;
        final String title;
        final String thumbnail;
        final List<TrackMeta> items;

        ResolvedData(String source, String type, String title, String thumbnail, List<TrackMeta> items) {
            this.source = source;
            this.type = type;
            this.title = title;
            this.thumbnail = thumbnail;
            this.items = items;
        }
    }

    private static class JobState {
        final String jobId;
        final String source;
        final String quality;
        volatile String status = "queued";
        volatile int progress = 0;
        volatile String error = null;
        volatile List<JSObject> files = new ArrayList<>();
        volatile int completedCount = 0;
        volatile int totalCount = 0;
        volatile List<TrackMeta> trackTargets = Collections.emptyList();
        volatile AtomicIntegerArray trackProgressRef = null;
        volatile String[] trackStatuses = null;
        volatile boolean cancelled = false;
        final Set<String> activeProcessIds = ConcurrentHashMap.newKeySet();
        volatile Future<?> jobFuture = null;
        volatile long lastEmitMs = 0L;

        JobState(String jobId, String source, String quality) {
            this.jobId = jobId;
            this.source = source;
            this.quality = quality;
        }
    }

    private File getPrivateLibraryDir() {
        return new File(getAppContext().getFilesDir(), "music_library");
    }

    private JSObject toJobJSObject(JobState state) {
        synchronized (state) {
            JSArray filesArr = new JSArray();
            List<JSObject> snapshot = state.files;
            if (snapshot != null) {
                for (JSObject f : snapshot) {
                    filesArr.put(f);
                }
            }
            JSObject ret = new JSObject();
            ret.put("job_id", state.jobId);
            ret.put("status", state.status);
            ret.put("progress", state.progress);
            ret.put("error", state.error);
            ret.put("files", filesArr);
            ret.put("source", state.source);
            ret.put("quality", state.quality);
            ret.put("completed_count", state.completedCount);
            ret.put("total_count", state.totalCount);
            List<TrackMeta> targetsSnap = state.trackTargets;
            AtomicIntegerArray progSnap = state.trackProgressRef;
            String[] statusSnap = state.trackStatuses;
            if (targetsSnap != null && targetsSnap.size() > 1 && progSnap != null && statusSnap != null) {
                JSArray tpArr = new JSArray();
                int count = Math.min(targetsSnap.size(), Math.min(progSnap.length(), statusSnap.length));
                for (int i = 0; i < count; i++) {
                    TrackMeta tm = targetsSnap.get(i);
                    JSObject tp = new JSObject();
                    tp.put("id", tm.id);
                    tp.put("title", tm.title);
                    tp.put("artist", tm.artist);
                    tp.put("status", statusSnap[i] != null ? statusSnap[i] : "queued");
                    tp.put("progress", progSnap.get(i));
                    tpArr.put(tp);
                }
                ret.put("track_progress", tpArr);
            }
            return ret;
        }
    }

    private void emitJobProgress(JobState state, boolean force) {
        JSObject payload;
        synchronized (state) {
            long now = System.currentTimeMillis();
            if (!force && (now - state.lastEmitMs) < 100L) {
                return;
            }
            state.lastEmitMs = now;
            payload = toJobJSObject(state);
        }
        if ("queued".equals(state.status)
                || "downloading".equals(state.status)
                || "converting".equals(state.status)
                || "tagging".equals(state.status)) {
            DownloadForegroundService.onJobProgress(
                    getAppContext(),
                    state.jobId,
                    state.status,
                    state.progress
            );
        }
        MusicFetcherPlugin listener = activePlugin;
        if (listener != null) {
            try {
                listener.notifyListeners("jobProgress", payload);
            } catch (Throwable ignored) {
            }
        }
    }

    private void ensureInitialized() throws Exception {
        if (initialized) return;
        synchronized (initLock) {
            if (initialized) return;
            Context appContext = getAppContext();
            YoutubeDL.getInstance().init(appContext);
            FFmpeg.getInstance().init(appContext);
            try {
                Aria2c.getInstance().init(appContext);
                aria2cReady = true;
            } catch (Throwable ariaErr) {
                aria2cReady = false;
                Log.w(TAG, "aria2c init skipped, using native downloader: " + ariaErr.getMessage());
            }
            initialized = true;
        }
    }

    static boolean isInsideDirectory(File parentDir, File childFile) {
        if (parentDir == null || childFile == null) return false;
        try {
            String parentCanon = parentDir.getCanonicalPath();
            String childCanon = childFile.getCanonicalPath();
            if (!parentCanon.endsWith(File.separator)) {
                parentCanon = parentCanon + File.separator;
            }
            return childCanon.startsWith(parentCanon);
        } catch (IOException e) {
            return false;
        }
    }

    static String normalizeAndValidateUrl(String rawUrl) throws IllegalArgumentException {
        if (rawUrl == null) {
            throw new IllegalArgumentException("URL must not be empty.");
        }
        String trimmed = rawUrl.trim();
        if (trimmed.isEmpty() || trimmed.length() > 2048) {
            throw new IllegalArgumentException("Invalid URL length.");
        }
        for (int i = 0; i < trimmed.length(); i++) {
            char ch = trimmed.charAt(i);
            if (Character.isWhitespace(ch) || ch < 0x20 || ch == '"' || ch == '\'' || ch == '`' || ch == '$') {
                throw new IllegalArgumentException("URL contains unsafe characters.");
            }
        }
        try {
            URL parsed = new URL(trimmed);
            String protocol = parsed.getProtocol().toLowerCase(Locale.US);
            if (!"http".equals(protocol) && !"https".equals(protocol)) {
                throw new IllegalArgumentException("URL must be an http(s) link.");
            }
            if (parsed.getUserInfo() != null && !parsed.getUserInfo().isEmpty()) {
                throw new IllegalArgumentException("URLs with embedded credentials are not allowed.");
            }
            String host = parsed.getHost() == null ? "" : parsed.getHost().toLowerCase(Locale.US);
            if (!ALLOWED_HOSTS.contains(host)) {
                throw new IllegalArgumentException("Only youtube.com, youtu.be, and open.spotify.com URLs are supported.");
            }
            if ("http".equals(protocol)) {
                return "https://" + trimmed.substring(7);
            }
            return trimmed;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid URL format.");
        }
    }

    static String detectSource(String rawUrl) throws IllegalArgumentException {
        String safeUrl = normalizeAndValidateUrl(rawUrl);
        try {
            URL parsed = new URL(safeUrl);
            String host = parsed.getHost() == null ? "" : parsed.getHost().toLowerCase(Locale.US);
            return "open.spotify.com".equals(host) ? "spotify" : "youtube";
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid URL format.");
        }
    }

    private static String httpGetString(String targetUrl) throws Exception {
        String current = targetUrl;
        for (int redirect = 0; redirect < 4; redirect++) {
            URL parsed = new URL(current);
            if (!"https".equalsIgnoreCase(parsed.getProtocol())) {
                throw new SecurityException("Blocked non-HTTPS network request");
            }
            HttpURLConnection conn = (HttpURLConnection) parsed.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36");
            int status = conn.getResponseCode();
            if (status >= 300 && status < 400) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.trim().isEmpty()) {
                    throw new RuntimeException("Invalid redirect from server");
                }
                URL resolved = new URL(parsed, loc.trim());
                current = resolved.toString();
                continue;
            }
            if (status < 200 || status >= 300) {
                conn.disconnect();
                throw new RuntimeException("HTTP " + status + " from " + current);
            }
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                char[] chunk = new char[4096];
                int totalChars = 0;
                int read;
                while ((read = reader.read(chunk)) != -1) {
                    totalChars += read;
                    if (totalChars > 2 * 1024 * 1024) {
                        throw new SecurityException("Response size exceeds 2MB safety cap");
                    }
                    sb.append(chunk, 0, read);
                }
                return sb.toString();
            } finally {
                conn.disconnect();
            }
        }
        throw new RuntimeException("Too many HTTP redirects");
    }

    private static String extractYouTubeVideoId(String rawUrl) {
        if (rawUrl == null || rawUrl.contains("list=")) {
            return null;
        }
        Matcher shortMatch = Pattern.compile("youtu\\.be/([A-Za-z0-9_-]{11})").matcher(rawUrl);
        if (shortMatch.find()) {
            return shortMatch.group(1);
        }
        Matcher queryMatch = Pattern.compile("[?&]v=([A-Za-z0-9_-]{11})").matcher(rawUrl);
        if (queryMatch.find()) {
            return queryMatch.group(1);
        }
        Matcher pathMatch = Pattern.compile("youtube\\.com/(?:shorts|live|embed)/([A-Za-z0-9_-]{11})").matcher(rawUrl);
        if (pathMatch.find()) {
            return pathMatch.group(1);
        }
        return null;
    }

    private static String optNullableString(JSONObject obj, String key, String fallback) {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return fallback;
        String val = obj.optString(key, "");
        return val.trim().isEmpty() ? fallback : val;
    }

    private ResolvedData resolveYouTube(String url) throws Exception {
        String safeUrl = normalizeAndValidateUrl(url);
        String fastVideoId = extractYouTubeVideoId(safeUrl);
        if (fastVideoId != null) {
            try {
                String canonicalWatchUrl = "https://www.youtube.com/watch?v=" + fastVideoId;
                String oembedJson = httpGetString(
                        "https://www.youtube.com/oembed?url="
                                + URLEncoder.encode(canonicalWatchUrl, "UTF-8")
                                + "&format=json"
                );
                JSONObject oembed = new JSONObject(oembedJson);
                String title = optNullableString(oembed, "title", "YouTube Audio");
                String artist = optNullableString(oembed, "author_name", "YouTube");
                String thumb = optNullableString(
                        oembed,
                        "thumbnail_url",
                        "https://i.ytimg.com/vi/" + fastVideoId + "/hqdefault.jpg"
                );
                List<TrackMeta> fastItems = new ArrayList<>();
                fastItems.add(new TrackMeta(fastVideoId, title, artist, 0, thumb, canonicalWatchUrl));
                return new ResolvedData("youtube", "video", title, thumb, fastItems);
            } catch (Exception fastErr) {
                Log.w(TAG, "YouTube fast oEmbed skipped, using yt-dlp: " + fastErr.getMessage());
            }
        }

        ensureInitialized();
        YoutubeDLRequest request = new YoutubeDLRequest(safeUrl);
        request.addOption("--dump-single-json");
        request.addOption("--flat-playlist");
        request.addOption("--playlist-end", "100");
        request.addOption("--socket-timeout", "10");
        request.addOption("--no-warnings");
        request.addOption("--no-check-formats");
        request.addOption("--ignore-no-formats-error");
        request.addOption("--no-write-subs");
        request.addOption("--no-write-auto-subs");
        request.addOption("--no-exec");
        request.addOption("--skip-download");
        request.addOption("--ignore-errors");
        request.addOption("--extractor-args", "youtube:player_client=android_vr,tv");

        YoutubeDLResponse response = YoutubeDL.getInstance().execute(request);
        String out = response.getOut();
        if (out == null || out.trim().isEmpty()) {
            throw new RuntimeException("yt-dlp returned empty metadata.");
        }

        JSONObject root = new JSONObject(out.trim());
        JSONArray entries = root.optJSONArray("entries");
        List<TrackMeta> items = new ArrayList<>();

        if (entries != null) {
            for (int i = 0; i < entries.length(); i++) {
                JSONObject entry = entries.optJSONObject(i);
                if (entry == null) continue;
                String title = optNullableString(entry, "title", "Untitled Track");
                if ("[Deleted video]".equals(title)
                        || "[Private video]".equals(title)
                        || "[Unavailable video]".equals(title)) {
                    continue;
                }
                String id = optNullableString(entry, "id", "yt-" + i);
                String artist = firstNonEmpty(
                        optNullableString(entry, "artist", ""),
                        optNullableString(entry, "uploader", ""),
                        optNullableString(entry, "channel", ""),
                        "YouTube"
                );
                int duration = (int) Math.max(0, Math.round(entry.optDouble("duration", 0)));
                String thumb = pickThumbnail(entry);
                String itemUrl = firstNonEmpty(
                        optNullableString(entry, "webpage_url", ""),
                        optNullableString(entry, "url", "")
                );
                if (!itemUrl.startsWith("http")) {
                    itemUrl = "https://www.youtube.com/watch?v=" + id;
                }
                items.add(new TrackMeta(id, title, artist, duration, thumb, itemUrl));
            }
            if (items.isEmpty()) {
                throw new RuntimeException("No downloadable tracks found in this playlist.");
            }
            String collectionTitle = optNullableString(root, "title", "YouTube Playlist");
            String collectionThumb = pickThumbnail(root);
            if (collectionThumb == null) {
                collectionThumb = items.get(0).thumbnail;
            }
            return new ResolvedData("youtube", "playlist", collectionTitle, collectionThumb, items);
        }

        String id = optNullableString(root, "id", "yt-single");
        String title = optNullableString(root, "title", "YouTube Audio");
        String artist = firstNonEmpty(
                optNullableString(root, "artist", ""),
                optNullableString(root, "uploader", ""),
                optNullableString(root, "channel", ""),
                "YouTube"
        );
        int duration = (int) Math.max(0, Math.round(root.optDouble("duration", 0)));
        String thumb = pickThumbnail(root);
        String webpage = optNullableString(root, "webpage_url", url);
        items.add(new TrackMeta(id, title, artist, duration, thumb, webpage));
        return new ResolvedData("youtube", "video", title, thumb, items);
    }

    private ResolvedData resolveSpotify(String url) throws Exception {
        String lower = url.toLowerCase(Locale.US);
        String kind = lower.contains("/playlist/") ? "playlist" : (lower.contains("/album/") ? "album" : "track");

        Future<String> oembedFuture = executor.submit(() ->
                httpGetString("https://open.spotify.com/oembed?url=" + URLEncoder.encode(url, "UTF-8"))
        );

        String embedHtml = null;
        String embedType = null;
        String embedId = null;
        Matcher m = Pattern.compile("open\\.spotify\\.com/(?:intl-[a-z-]+/)?(track|playlist|album)/([A-Za-z0-9]+)").matcher(url);
        if (m.find()) {
            embedType = m.group(1).toLowerCase(Locale.US);
            embedId = m.group(2);
            try {
                embedHtml = httpGetString("https://open.spotify.com/embed/" + embedType + "/" + embedId);
            } catch (Exception ex) {
                Log.w(TAG, "Spotify embed fetch skipped: " + ex.getMessage());
            }
        }

        String title = "Spotify Track";
        String thumbnail = null;
        try {
            JSONObject oembed = new JSONObject(oembedFuture.get());
            title = optNullableString(oembed, "title", "Spotify Track");
            thumbnail = optNullableString(oembed, "thumbnail_url", null);
        } catch (Exception ex) {
            if (embedHtml == null) throw ex;
            Log.w(TAG, "Spotify oEmbed skipped: " + ex.getMessage());
        }

        if (embedHtml != null && embedType != null && embedId != null) {
            try {
                Matcher nextMatcher = Pattern.compile("<script id=\"__NEXT_DATA__\"[^>]*>(.*?)</script>", Pattern.DOTALL).matcher(embedHtml);
                if (nextMatcher.find()) {
                    JSONObject nextJson = new JSONObject(nextMatcher.group(1));
                    JSONObject props = nextJson.optJSONObject("props");
                    JSONObject pageProps = props != null ? props.optJSONObject("pageProps") : null;
                    JSONObject state = pageProps != null ? pageProps.optJSONObject("state") : null;
                    JSONObject data = state != null ? state.optJSONObject("data") : null;
                    JSONObject entity = data != null ? data.optJSONObject("entity") : null;
                    if (entity != null) {
                        String entityName = firstNonEmpty(
                                optNullableString(entity, "title", ""),
                                optNullableString(entity, "name", ""),
                                title
                        );
                        if ("track".equals(embedType)) {
                            String tArtist = extractEmbedArtists(entity);
                            if (tArtist.isEmpty()) {
                                tArtist = "Spotify";
                            }
                            int durSec = (int) Math.max(0, Math.round(entity.optLong("duration", 0) / 1000.0));
                            List<TrackMeta> items = new ArrayList<>();
                            items.add(new TrackMeta(embedId, entityName, tArtist, durSec, thumbnail, url));
                            return new ResolvedData("spotify", "track", entityName, thumbnail, items);
                        }
                        JSONArray trackList = entity.optJSONArray("trackList");
                        if (trackList != null && trackList.length() > 0) {
                            List<TrackMeta> items = new ArrayList<>();
                            String albumTag = "album".equals(embedType) ? entityName : null;
                            for (int i = 0; i < trackList.length(); i++) {
                                JSONObject t = trackList.optJSONObject(i);
                                if (t == null) continue;
                                String tTitle = firstNonEmpty(optNullableString(t, "title", ""), "Track " + (i + 1));
                                String tArtist = firstNonEmpty(
                                        extractEmbedArtists(t),
                                        optNullableString(t, "subtitle", "").replace("\u00A0", " "),
                                        "Spotify"
                                );
                                int durSec = (int) Math.max(0, Math.round(t.optLong("duration", 0) / 1000.0));
                                String uri = optNullableString(t, "uri", "sp-" + i);
                                String tId = uri.contains(":") ? uri.substring(uri.lastIndexOf(':') + 1) : uri;
                                items.add(new TrackMeta(tId, tTitle, tArtist, durSec, thumbnail, url, albumTag));
                            }
                            if (!items.isEmpty()) {
                                return new ResolvedData("spotify", kind, entityName, thumbnail, items);
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                Log.w(TAG, "Spotify embed parse fallback to oEmbed: " + ex.getMessage());
            }
        }

        String artist = "Spotify";
        String cleanTitle = title;
        if (title.contains(" - ")) {
            String[] parts = title.split(" - ", 2);
            cleanTitle = parts[0].trim();
            if (!parts[1].trim().isEmpty()) {
                artist = parts[1].trim();
            }
        }
        Matcher idMatcher = Pattern.compile("open\\.spotify\\.com/(?:intl-[a-z-]+/)?(?:track|album|playlist)/([A-Za-z0-9]+)").matcher(url);
        String id = idMatcher.find() ? idMatcher.group(1) : "spotify-item";
        List<TrackMeta> items = new ArrayList<>();
        items.add(new TrackMeta(id, cleanTitle, artist, 0, thumbnail, url));
        return new ResolvedData("spotify", kind, cleanTitle, thumbnail, items);
    }

    private static String extractEmbedArtists(JSONObject entity) {
        JSONArray artistsArr = entity.optJSONArray("artists");
        if (artistsArr != null && artistsArr.length() > 0) {
            List<String> names = new ArrayList<>();
            for (int i = 0; i < artistsArr.length(); i++) {
                JSONObject a = artistsArr.optJSONObject(i);
                if (a != null) {
                    String n = a.optString("name", "").trim();
                    if (!n.isEmpty()) names.add(n);
                }
            }
            if (!names.isEmpty()) {
                return String.join(", ", names);
            }
        }
        return entity.optString("subtitle", "").replace("\u00A0", " ").trim();
    }

    private static String pickThumbnail(JSONObject obj) {
        String thumb = obj.optString("thumbnail", "");
        if (!thumb.isEmpty()) return thumb;
        JSONArray thumbs = obj.optJSONArray("thumbnails");
        if (thumbs != null && thumbs.length() > 0) {
            JSONObject last = thumbs.optJSONObject(thumbs.length() - 1);
            if (last != null) {
                String u = last.optString("url", "");
                if (!u.isEmpty()) return u;
            }
        }
        return null;
    }

    private static String firstNonEmpty(String... values) {
        for (String v : values) {
            if (v != null && !v.trim().isEmpty()) return v.trim();
        }
        return "";
    }

    private static class LyricsResult {
        final String plainLyrics;
        final String syncedLyrics;

        LyricsResult(String plainLyrics, String syncedLyrics) {
            this.plainLyrics = plainLyrics;
            this.syncedLyrics = syncedLyrics;
        }

        String preferredReadable() {
            if (plainLyrics != null && !plainLyrics.trim().isEmpty()) return plainLyrics.trim();
            if (syncedLyrics != null && !syncedLyrics.trim().isEmpty()) {
                return syncedLyrics.replaceAll("\\[\\d{1,2}:\\d{2}(?:\\.\\d{1,3})?\\]\\s*", "").trim();
            }
            return null;
        }

        String preferredLrc() {
            if (syncedLyrics != null && !syncedLyrics.trim().isEmpty()) return syncedLyrics.trim();
            if (plainLyrics != null && !plainLyrics.trim().isEmpty()) return plainLyrics.trim();
            return null;
        }
    }

    private LyricsResult fetchSpotifyLyrics(String title, String artist, int durationSec) {
        if (title == null || title.trim().isEmpty()) return null;
        String primaryArtist = artist == null ? "" : artist.split(",")[0].trim();
        if ("Spotify".equalsIgnoreCase(primaryArtist) || "Unknown".equalsIgnoreCase(primaryArtist)) {
            primaryArtist = "";
        }

        try {
            if (!primaryArtist.isEmpty()) {
                StringBuilder urlSb = new StringBuilder("https://lrclib.net/api/get?track_name=")
                        .append(URLEncoder.encode(title.trim(), "UTF-8"))
                        .append("&artist_name=")
                        .append(URLEncoder.encode(primaryArtist, "UTF-8"));
                if (durationSec > 0) {
                    urlSb.append("&duration=").append(durationSec);
                }
                try {
                    JSONObject obj = new JSONObject(httpGetString(urlSb.toString()));
                    LyricsResult res = parseLrclibObject(obj);
                    if (res != null) return res;
                } catch (Exception ignored) {
                    if (durationSec > 0) {
                        try {
                            String noDurUrl = "https://lrclib.net/api/get?track_name="
                                    + URLEncoder.encode(title.trim(), "UTF-8")
                                    + "&artist_name="
                                    + URLEncoder.encode(primaryArtist, "UTF-8");
                            JSONObject obj = new JSONObject(httpGetString(noDurUrl));
                            LyricsResult res = parseLrclibObject(obj);
                            if (res != null) return res;
                        } catch (Exception ignored2) {
                        }
                    }
                }
            }

            String query = primaryArtist.isEmpty() ? title.trim() : (primaryArtist + " " + title.trim());
            String searchJson = httpGetString(
                    "https://lrclib.net/api/search?q=" + URLEncoder.encode(query, "UTF-8")
            );
            JSONArray arr = new JSONArray(searchJson);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject candidate = arr.optJSONObject(i);
                if (candidate == null) continue;
                LyricsResult res = parseLrclibObject(candidate);
                if (res != null) return res;
            }
        } catch (Exception e) {
            Log.w(TAG, "Spotify lyrics lookup skipped for " + title + ": " + e.getMessage());
        }
        return null;
    }

    private static LyricsResult parseLrclibObject(JSONObject obj) {
        String plain = obj.isNull("plainLyrics") ? "" : obj.optString("plainLyrics", "").trim();
        String synced = obj.isNull("syncedLyrics") ? "" : obj.optString("syncedLyrics", "").trim();
        if (plain.isEmpty() && synced.isEmpty()) return null;
        return new LyricsResult(plain.isEmpty() ? null : plain, synced.isEmpty() ? null : synced);
    }

    static String sanitizeFileName(String raw, String fallback) {
        String source = (raw == null || raw.trim().isEmpty()) ? fallback : raw.trim();
        String cleaned = source
                .replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", " ")
                .replaceAll("\\s+", " ")
                .replaceAll("^[.\\s]+|[.\\s]+$", "");
        if (cleaned.isEmpty()) {
            cleaned = fallback;
        }
        if (cleaned.length() > 100) {
            cleaned = cleaned.substring(0, 100).trim();
        }
        return cleaned;
    }

    private static File resolveUniqueFile(File dir, String baseName, String ext) {
        File candidate = new File(dir, baseName + ext);
        int counter = 2;
        while (candidate.exists()) {
            candidate = new File(dir, baseName + " (" + counter + ")" + ext);
            counter++;
        }
        return candidate;
    }

    private static void copyFileBytes(File src, File dst) throws Exception {
        try (FileInputStream in = new FileInputStream(src);
             FileOutputStream out = new FileOutputStream(dst)) {
            byte[] buf = new byte[16384];
            int len;
            while ((len = in.read(buf)) != -1) {
                out.write(buf, 0, len);
            }
        }
    }

    private static int readSyncsafeInt(byte[] buf, int offset) {
        return ((buf[offset] & 0x7F) << 21)
                | ((buf[offset + 1] & 0x7F) << 14)
                | ((buf[offset + 2] & 0x7F) << 7)
                | (buf[offset + 3] & 0x7F);
    }

    private static void writeSyncsafeInt(ByteArrayOutputStream out, int val) {
        out.write((val >> 21) & 0x7F);
        out.write((val >> 14) & 0x7F);
        out.write((val >> 7) & 0x7F);
        out.write(val & 0x7F);
    }

    private static int readBigEndianInt(byte[] buf, int offset) {
        return ByteBuffer.wrap(buf, offset, 4).order(ByteOrder.BIG_ENDIAN).getInt();
    }

    private static void writeFrameHeader(ByteArrayOutputStream out, String frameId, int size, int majorVersion) throws Exception {
        out.write(frameId.getBytes(StandardCharsets.US_ASCII));
        if (majorVersion == 4) {
            writeSyncsafeInt(out, size);
        } else {
            out.write(ByteBuffer.allocate(4).order(ByteOrder.BIG_ENDIAN).putInt(size).array());
        }
        out.write(0);
        out.write(0);
    }

    private static void writeTextId3Frame(ByteArrayOutputStream out, String frameId, String value, int majorVersion) throws Exception {
        if (value == null || value.trim().isEmpty()) return;
        byte[] textBytes = value.trim().getBytes(StandardCharsets.UTF_16LE);
        int payloadLen = 3 + textBytes.length;
        writeFrameHeader(out, frameId, payloadLen, majorVersion);
        out.write(0x01); // UTF-16 with BOM
        out.write(0xFF);
        out.write(0xFE);
        out.write(textBytes);
    }

    private static void writeUsltId3Frame(ByteArrayOutputStream out, String lyrics, int majorVersion) throws Exception {
        if (lyrics == null || lyrics.trim().isEmpty()) return;
        byte[] lyricBytes = lyrics.trim().getBytes(StandardCharsets.UTF_16LE);
        // encoding(1) + lang(3) + empty descriptor BOM+null(4) + BOM(2) + lyricsBytes
        int payloadLen = 1 + 3 + 4 + 2 + lyricBytes.length;
        writeFrameHeader(out, "USLT", payloadLen, majorVersion);
        out.write(0x01);
        out.write('e');
        out.write('n');
        out.write('g');
        out.write(0xFF);
        out.write(0xFE);
        out.write(0x00);
        out.write(0x00);
        out.write(0xFF);
        out.write(0xFE);
        out.write(lyricBytes);
    }

    private void writeMp3Id3Tags(File mp3File, String title, String artist, String album, String lyrics) {
        try {
            long fileLen = mp3File.length();
            if (fileLen <= 0 || fileLen > 50L * 1024L * 1024L) {
                return;
            }
            byte[] raw = new byte[(int) fileLen];
            try (FileInputStream in = new FileInputStream(mp3File)) {
                int readTotal = 0;
                while (readTotal < raw.length) {
                    int r = in.read(raw, readTotal, raw.length - readTotal);
                    if (r < 0) break;
                    readTotal += r;
                }
            }

            int outMajor = 3;
            int audioStart = 0;
            ByteArrayOutputStream keptFrames = new ByteArrayOutputStream();

            if (raw.length >= 10 && raw[0] == 'I' && raw[1] == 'D' && raw[2] == '3') {
                int major = raw[3] & 0xFF;
                int flags = raw[5] & 0xFF;
                int oldTagSize = readSyncsafeInt(raw, 6);
                int tagEnd = Math.min(raw.length, 10 + oldTagSize);
                audioStart = Math.min(raw.length, tagEnd + ((major == 4 && (flags & 0x10) != 0) ? 10 : 0));

                if ((major == 3 || major == 4) && (flags & 0x80) == 0) {
                    outMajor = major;
                    int pos = 10;
                    if ((flags & 0x40) != 0 && pos + 4 <= tagEnd) {
                        int extSize = (major == 4) ? readSyncsafeInt(raw, pos) : (4 + readBigEndianInt(raw, pos));
                        pos += Math.max(4, extSize);
                    }
                    while (pos + 10 <= tagEnd) {
                        if (raw[pos] == 0) break;
                        String frameId = new String(raw, pos, 4, StandardCharsets.US_ASCII);
                        int fSize = (major == 4) ? readSyncsafeInt(raw, pos + 4) : readBigEndianInt(raw, pos + 4);
                        if (fSize <= 0 || pos + 10 + fSize > tagEnd) break;
                        boolean replace = "TIT2".equals(frameId)
                                || "TPE1".equals(frameId)
                                || "USLT".equals(frameId)
                                || (album != null && !album.isEmpty() && "TALB".equals(frameId));
                        if (!replace) {
                            keptFrames.write(raw, pos, 10 + fSize);
                        }
                        pos += 10 + fSize;
                    }
                }
            }

            ByteArrayOutputStream tagBody = new ByteArrayOutputStream();
            tagBody.write(keptFrames.toByteArray());
            writeTextId3Frame(tagBody, "TIT2", title, outMajor);
            writeTextId3Frame(tagBody, "TPE1", artist, outMajor);
            if (album != null && !album.trim().isEmpty()) {
                writeTextId3Frame(tagBody, "TALB", album, outMajor);
            }
            if (lyrics != null && !lyrics.trim().isEmpty()) {
                writeUsltId3Frame(tagBody, lyrics, outMajor);
            }

            byte[] bodyBytes = tagBody.toByteArray();
            try (FileOutputStream out = new FileOutputStream(mp3File)) {
                out.write('I');
                out.write('D');
                out.write('3');
                out.write(outMajor);
                out.write(0);
                out.write(0);
                ByteArrayOutputStream sizeBuf = new ByteArrayOutputStream(4);
                writeSyncsafeInt(sizeBuf, bodyBytes.length);
                out.write(sizeBuf.toByteArray());
                out.write(bodyBytes);
                out.write(raw, audioStart, raw.length - audioStart);
            }
        } catch (Exception e) {
            Log.w(TAG, "ID3 tag update skipped for " + mp3File.getName() + ": " + e.getMessage());
        }
    }

    private static boolean isSupportedAudioFileName(String name) {
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.US);
        return lower.endsWith(".mp3") || lower.endsWith(".m4a");
    }

    private static String getAudioExtension(String name) {
        if (name != null && name.toLowerCase(Locale.US).endsWith(".m4a")) {
            return ".m4a";
        }
        return ".mp3";
    }

    private static String stripAudioExtension(String name) {
        if (name == null) return "";
        return name.replaceFirst("(?i)\\.(mp3|m4a)$", "");
    }

    private static String getAudioMimeType(String name) {
        if (name != null && name.toLowerCase(Locale.US).endsWith(".m4a")) {
            return "audio/mp4";
        }
        return "audio/mpeg";
    }

    @PluginMethod
    public void exportToMusic(PluginCall call) {
        String localUri = call.getString("localUri", "");
        String title = call.getString("title", "Audio Track");
        String artist = call.getString("artist", "Unknown");
        int duration = call.getInt("duration", 0);
        String collectionTitle = call.getString("collectionTitle", null);
        String collectionType = call.getString("collectionType", null);
        String collectionThumbnail = call.getString("collectionThumbnail", null);
        String jobId = call.getString("jobId", "server");
        String lyrics = call.getString("lyrics", null);
        String thumbnail = call.getString("thumbnail", null);
        if (localUri == null || localUri.trim().isEmpty()) {
            call.reject("Missing localUri");
            return;
        }
        executor.execute(() -> {
            try {
                Uri parsed = Uri.parse(localUri);
                String path = parsed.getPath();
                if (path == null) {
                    call.reject("Invalid localUri path");
                    return;
                }
                File f = new File(path);
                Context appCtx = getAppContext();
                boolean inAppStorage = appCtx != null && (
                        isInsideDirectory(appCtx.getFilesDir(), f)
                                || isInsideDirectory(appCtx.getCacheDir(), f)
                                || (appCtx.getExternalFilesDir(null) != null
                                    && isInsideDirectory(appCtx.getExternalFilesDir(null), f))
                );
                if (!inAppStorage) {
                    call.reject("Blocked unsafe path outside app storage");
                    return;
                }
                if (!f.exists()) {
                    call.reject("File not found");
                    return;
                }
                String safeJobId = sanitizeFileName(jobId, "server");
                File musicDir = new File(getPrivateLibraryDir(), safeJobId);
                File sharedCopy = f;
                if (musicDir.exists() || musicDir.mkdirs()) {
                    String ext = getAudioExtension(f.getName());
                    String safeName = sanitizeFileName(stripAudioExtension(f.getName()), "Track") + ext;
                    File dest = new File(musicDir, safeName);
                    if (!f.getCanonicalPath().equals(dest.getCanonicalPath()) && !dest.exists()) {
                        copyFileBytes(f, dest);
                    }
                    if (dest.exists()) {
                        sharedCopy = dest;
                    }
                }

                if (sharedCopy.getParentFile() != null) {
                    synchronized (MusicFetcherPlugin.class) {
                        appendTrackToManifest(
                                sharedCopy.getParentFile(),
                                safeJobId,
                                collectionTitle,
                                collectionType,
                                collectionThumbnail,
                                "server",
                                sharedCopy,
                                title,
                                artist,
                                collectionTitle,
                                duration,
                                thumbnail,
                                lyrics
                        );
                    }
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("Export failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void checkHealth(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("status", "ok");
        ret.put("mode", "on-device");
        call.resolve(ret);
    }

    @PluginMethod
    public void updateExtractor(PluginCall call) {
        executor.execute(() -> {
            try {
                ensureInitialized();
                YoutubeDL.UpdateStatus status = YoutubeDL.getInstance().updateYoutubeDL(
                        getContext().getApplicationContext(),
                        YoutubeDL.UpdateChannel._STABLE
                );
                JSObject ret = new JSObject();
                ret.put("status", status != null ? status.name() : "DONE");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Failed to update extractor: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void resolve(PluginCall call) {
        String url = call.getString("url", "").trim();
        if (url.isEmpty()) {
            call.reject("URL must not be empty.");
            return;
        }
        executor.execute(() -> {
            try {
                String source = detectSource(url);
                ResolvedData data = "spotify".equals(source) ? resolveSpotify(url) : resolveYouTube(url);

                JSArray itemsArr = new JSArray();
                for (TrackMeta item : data.items) {
                    itemsArr.put(item.toJS());
                }

                JSObject ret = new JSObject();
                ret.put("source", data.source);
                ret.put("type", data.type);
                ret.put("title", data.title);
                ret.put("thumbnail", data.thumbnail);
                ret.put("items", itemsArr);
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Failed to resolve URL.");
            }
        });
    }

    @PluginMethod
    public void search(PluginCall call) {
        String query = call.getString("query", "").trim();
        int limit = Math.max(1, Math.min(15, call.getInt("limit", 8)));
        if (query.isEmpty()) {
            call.reject("Search query must not be empty.");
            return;
        }
        executor.execute(() -> {
            try {
                ensureInitialized();
                YoutubeDLRequest request = new YoutubeDLRequest("ytsearch" + limit + ":" + query);
                request.addOption("--dump-single-json");
                request.addOption("--flat-playlist");
                request.addOption("--socket-timeout", "8");
                request.addOption("--no-warnings");
                request.addOption("--no-check-formats");
                request.addOption("--ignore-no-formats-error");
                request.addOption("--no-write-subs");
                request.addOption("--no-write-auto-subs");
                request.addOption("--no-exec");
                request.addOption("--skip-download");
                request.addOption("--ignore-errors");
                request.addOption("--force-ipv4");
                request.addOption("--extractor-args", "youtube:player_client=android_vr,tv");

                YoutubeDLResponse response = YoutubeDL.getInstance().execute(request);
                String out = response.getOut();
                if (out == null || out.trim().isEmpty()) {
                    throw new RuntimeException("No search results returned.");
                }

                JSONObject root = new JSONObject(out.trim());
                JSONArray entries = root.optJSONArray("entries");
                JSArray itemsArr = new JSArray();
                if (entries != null) {
                    for (int i = 0; i < entries.length(); i++) {
                        JSONObject entry = entries.optJSONObject(i);
                        if (entry == null) continue;
                        String id = optNullableString(entry, "id", "");
                        if (id.isEmpty()) continue;
                        String title = optNullableString(entry, "title", "YouTube Audio");
                        String artist = optNullableString(
                                entry,
                                "uploader",
                                optNullableString(entry, "channel", "YouTube")
                        );
                        int duration = entry.optInt("duration", 0);
                        String thumb = pickThumbnail(entry);
                        if (thumb == null || thumb.isEmpty()) {
                            thumb = "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
                        }
                        String watchUrl = "https://www.youtube.com/watch?v=" + id;
                        itemsArr.put(new TrackMeta(id, title, artist, duration, thumb, watchUrl).toJS());
                    }
                }

                JSObject ret = new JSObject();
                ret.put("items", itemsArr);
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Search failed.");
            }
        });
    }

    @PluginMethod
    public void startDownload(PluginCall call) {
        try {
            String url = call.getString("url", "");
            if (url == null) url = "";
            url = url.trim();
            String quality = call.getString("quality", "m4a");
            if (quality == null
                    || (!"m4a".equals(quality)
                    && !"128".equals(quality)
                    && !"192".equals(quality)
                    && !"320".equals(quality))) {
                quality = "m4a";
            }
            boolean embedArt = Boolean.TRUE.equals(call.getBoolean("embed_art", true));
            JSArray itemIdsArr = call.getArray("item_ids");
            String collectionTitle = call.getString("collection_title", null);
            String collectionType = call.getString("collection_type", null);
            String collectionThumbnail = call.getString("collection_thumbnail", null);

            if (url.isEmpty()) {
                call.reject("URL must not be empty.");
                return;
            }

            final String source;
            try {
                url = normalizeAndValidateUrl(url);
                source = detectSource(url);
            } catch (IllegalArgumentException e) {
                call.reject(e.getMessage());
                return;
            }

            final Set<String> selectedIds = new HashSet<>();
            if (itemIdsArr != null) {
                for (int i = 0; i < itemIdsArr.length(); i++) {
                    String id = itemIdsArr.optString(i, "");
                    if (!id.isEmpty()) selectedIds.add(id);
                }
            }

            final List<TrackMeta> providedItems = new ArrayList<>();
            JSArray itemsMetaArr = call.getArray("items");
            if (itemsMetaArr != null) {
                for (int i = 0; i < itemsMetaArr.length(); i++) {
                    JSONObject obj = itemsMetaArr.optJSONObject(i);
                    if (obj == null) continue;
                    String id = optNullableString(obj, "id", "");
                    if (!selectedIds.isEmpty() && !selectedIds.contains(id)) continue;
                    providedItems.add(new TrackMeta(
                            id,
                            optNullableString(obj, "title", "Audio Track"),
                            optNullableString(obj, "artist", "Unknown"),
                            obj.optInt("duration", 0),
                            optNullableString(obj, "thumbnail", null),
                            optNullableString(obj, "url", url),
                            optNullableString(obj, "album", null)
                    ));
                }
            }

            final String jobId = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
            final JobState state = new JobState(jobId, source, quality);
            jobs.put(jobId, state);

            Context appCtx = getAppContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && !requestedNotificationPerm
                    && appCtx != null
                    && ContextCompat.checkSelfPermission(appCtx, Manifest.permission.POST_NOTIFICATIONS)
                            != PackageManager.PERMISSION_GRANTED
                    && getActivity() != null) {
                requestedNotificationPerm = true;
                try {
                    ActivityCompat.requestPermissions(
                            getActivity(),
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            9102
                    );
                } catch (Throwable ignored) {
                }
            }

            String notificationTitle = collectionTitle != null && !collectionTitle.trim().isEmpty()
                    ? collectionTitle.trim()
                    : (!providedItems.isEmpty() ? providedItems.get(0).title : "Downloading audio");
            DownloadForegroundService.onJobStarted(appCtx, jobId, notificationTitle);

            JSObject immediate = new JSObject();
            immediate.put("job_id", jobId);
            call.resolve(immediate);

            final String finalUrl = url;
            final String finalQuality = quality;
            state.jobFuture = executor.submit(() -> runDownloadJob(
                    state, finalUrl, finalQuality, embedArt, selectedIds, providedItems,
                    collectionTitle, collectionType, collectionThumbnail
            ));
        } catch (Throwable t) {
            Log.e(TAG, "startDownload failed", t);
            call.reject(t.getMessage() != null ? t.getMessage() : "Could not start download");
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        String jobId = call.getString("jobId", "");
        if (jobId == null || jobId.trim().isEmpty()) {
            call.reject("Missing jobId");
            return;
        }
        JobState state = jobs.get(jobId.trim());
        if (state != null) {
            synchronized (state) {
                state.cancelled = true;
                if (!"done".equals(state.status) && !"failed".equals(state.status)) {
                    state.status = "cancelled";
                }
            }
            for (String pid : new ArrayList<>(state.activeProcessIds)) {
                try {
                    YoutubeDL.getInstance().destroyProcessById(pid);
                } catch (Throwable ignored) {
                }
            }
            if (state.jobFuture != null) {
                state.jobFuture.cancel(true);
            }
            emitJobProgress(state, true);
            DownloadForegroundService.onJobFinished(getAppContext(), state.jobId);
        }
        call.resolve();
    }

    private void ensureYtDlpUpdatedOnce() {
        if (updatedThisSession) return;
        synchronized (updateLock) {
            if (updatedThisSession) return;
            try {
                YoutubeDL.getInstance().updateYoutubeDL(
                        getAppContext(),
                        YoutubeDL.UpdateChannel._STABLE
                );
                updatedThisSession = true;
            } catch (Exception e) {
                Log.w(TAG, "Auto yt-dlp update skipped: " + e.getMessage());
            }
        }
    }

    private YoutubeDLRequest buildAudioRequest(
            String targetQuery,
            String quality,
            boolean embedArt,
            String outputTemplate,
            String formatExpr,
            String playerClients,
            boolean forceIpv4,
            boolean allowAria2c
    ) {
        boolean isM4a = "m4a".equalsIgnoreCase(quality);
        YoutubeDLRequest req = new YoutubeDLRequest(targetQuery);
        req.addOption("-f", formatExpr);
        req.addOption("-x");
        req.addOption("--audio-format", isM4a ? "m4a" : "mp3");
        if (!isM4a) {
            req.addOption("--audio-quality", quality + "K");
            req.addOption("--postprocessor-args", "ExtractAudio:-threads 2 -compression_level 5");
        }
        req.addOption("--add-metadata");
        if (embedArt && !isM4a) {
            // yt-dlp M4A EmbedThumbnail requires mutagen/AtomicParsley (absent on Android);
            // keep artwork via metadata/JSON without crashing post-download.
            req.addOption("--embed-thumbnail");
        }
        req.addOption("--no-playlist");
        req.addOption("--no-write-subs");
        req.addOption("--no-write-auto-subs");
        req.addOption("--no-exec");
        req.addOption("--no-check-formats");
        req.addOption("--newline");
        req.addOption("--no-warnings");
        req.addOption("--no-mtime");
        req.addOption("-N", "8");
        req.addOption("--http-chunk-size", "10485760");
        req.addOption("--buffer-size", "256K");
        req.addOption("--socket-timeout", "8");
        req.addOption("--retries", "2");
        req.addOption("--fragment-retries", "2");
        if (allowAria2c && aria2cReady) {
            req.addOption("--downloader", "default:aria2c");
            req.addOption("--downloader", "dash:native");
            req.addOption("--downloader", "m3u8:native");
            req.addOption(
                    "--downloader-args",
                    "aria2c:-x 16 -s 16 -k 256K --min-split-size=256K --max-connection-per-server=16 --connect-timeout=5 --summary-interval=1 --file-allocation=none"
            );
        }
        if (forceIpv4) {
            req.addOption("--force-ipv4");
        }
        if (playerClients != null && !playerClients.isEmpty()) {
            req.addOption("--extractor-args", "youtube:player_client=" + playerClients);
        }
        req.addOption("-o", outputTemplate);
        return req;
    }

    private static boolean isRetryable403(Exception e) {
        String msg = e.getMessage() != null ? e.getMessage().toLowerCase(Locale.US) : "";
        return msg.contains("403")
                || msg.contains("forbidden")
                || msg.contains("sabr")
                || msg.contains("unable to download video data");
    }

    private void updateAggregateProgress(JobState state, AtomicIntegerArray trackProgress, String latestStage) {
        int len = trackProgress.length();
        int sum = 0;
        for (int i = 0; i < len; i++) {
            sum += trackProgress.get(i);
        }
        int pct = 8 + Math.round((sum / (float) Math.max(1, len)) * 0.88f);
        boolean changed = false;
        if (latestStage != null && pct < 96 && !latestStage.equals(state.status)) {
            state.status = latestStage;
            changed = true;
        }
        int clamped = Math.min(96, Math.max(state.progress, pct));
        if (clamped > state.progress) {
            state.progress = clamped;
            changed = true;
        }
        if (changed) {
            emitJobProgress(state, false);
        }
    }

    private void executeWithProgress(
            YoutubeDLRequest req,
            String processId,
            JobState state,
            int trackIndex,
            int durationSec,
            AtomicIntegerArray trackProgress
    ) throws Exception {
        if (state.cancelled || Thread.currentThread().isInterrupted()) {
            throw new CancellationException("Download cancelled");
        }
        state.activeProcessIds.add(processId);
        try {
            YoutubeDL.getInstance().execute(req, processId, (progress, etaInSeconds, line) -> {
                if (state.cancelled) {
                    return Unit.INSTANCE;
                }
            String safeLine = line != null ? line : "";
            if (safeLine.contains("EmbedThumbnail") || safeLine.contains("Metadata")) {
                if (92 > trackProgress.get(trackIndex)) {
                    trackProgress.set(trackIndex, 92);
                }
                setTrackStatus(state, trackIndex, "tagging");
                updateAggregateProgress(state, trackProgress, "tagging");
            } else if (safeLine.contains("[ExtractAudio]") || safeLine.contains("[ffmpeg]")) {
                if (80 > trackProgress.get(trackIndex)) {
                    trackProgress.set(trackIndex, 80);
                }
                setTrackStatus(state, trackIndex, "converting");
                updateAggregateProgress(state, trackProgress, "converting");
            } else if (progress >= 0) {
                int itemPct = Math.min(78, Math.max(5, Math.round(progress * 0.78f)));
                if (itemPct > trackProgress.get(trackIndex)) {
                    trackProgress.set(trackIndex, itemPct);
                    setTrackStatus(state, trackIndex, "downloading");
                    updateAggregateProgress(state, trackProgress, "downloading");
                }
            } else {
                Matcher ariaMatcher = Pattern.compile("\\((\\d{1,3})%\\)").matcher(safeLine);
                if (ariaMatcher.find()) {
                    try {
                        int ariaPct = Math.min(100, Math.max(0, Integer.parseInt(ariaMatcher.group(1))));
                        int itemPct = Math.min(78, Math.max(5, Math.round(ariaPct * 0.78f)));
                        if (itemPct > trackProgress.get(trackIndex)) {
                            trackProgress.set(trackIndex, itemPct);
                            setTrackStatus(state, trackIndex, "downloading");
                            updateAggregateProgress(state, trackProgress, "downloading");
                        }
                    } catch (NumberFormatException ignored) {
                    }
                } else if (durationSec > 0 && safeLine.contains("time=")) {
                    Matcher ffMatcher = Pattern.compile("time=(\\d+):(\\d+):(\\d+)").matcher(safeLine);
                    if (ffMatcher.find()) {
                        try {
                            int secs = Integer.parseInt(ffMatcher.group(1)) * 3600
                                    + Integer.parseInt(ffMatcher.group(2)) * 60
                                    + Integer.parseInt(ffMatcher.group(3));
                            float ratio = Math.min(1f, Math.max(0f, secs / (float) durationSec));
                            int itemPct = 79 + Math.round(ratio * 12f);
                            if (itemPct > trackProgress.get(trackIndex)) {
                                trackProgress.set(trackIndex, itemPct);
                                setTrackStatus(state, trackIndex, "converting");
                                updateAggregateProgress(state, trackProgress, "converting");
                            }
                        } catch (NumberFormatException ignored) {
                        }
                    }
                }
            }
            return Unit.INSTANCE;
            });
        } finally {
            state.activeProcessIds.remove(processId);
        }
    }

    private static void setTrackStatus(JobState state, int idx, String status) {
        String[] statuses = state.trackStatuses;
        if (statuses != null && idx >= 0 && idx < statuses.length) {
            statuses[idx] = status;
        }
    }

    private static void deleteRecursively(File target) {
        if (target == null || !target.exists()) return;
        File[] children = target.listFiles();
        if (children != null) {
            for (File c : children) {
                deleteRecursively(c);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        target.delete();
    }

    private static void cleanTempPartials(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isDirectory()) continue;
            String lower = f.getName().toLowerCase(Locale.US);
            if (!isSupportedAudioFileName(lower)) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
    }

    private void runDownloadJob(
            JobState state,
            String url,
            String quality,
            boolean embedArt,
            Set<String> selectedIds,
            List<TrackMeta> providedItems,
            String initCollectionTitle,
            String initCollectionType,
            String initCollectionThumbnail
    ) {
        try {
            ensureInitialized();
            state.status = "downloading";
            state.progress = 8;
            emitJobProgress(state, true);

            String resolvedCollectionTitle = initCollectionTitle;
            String resolvedCollectionType = initCollectionType;
            String resolvedCollectionThumbnail = initCollectionThumbnail;

            List<TrackMeta> targets = new ArrayList<>();
            if (providedItems != null && !providedItems.isEmpty()) {
                targets.addAll(providedItems);
            } else {
                ResolvedData resolved = "spotify".equals(state.source)
                        ? resolveSpotify(url)
                        : resolveYouTube(url);

                if (resolvedCollectionTitle == null || resolvedCollectionTitle.trim().isEmpty()) {
                    resolvedCollectionTitle = resolved.title;
                }
                if (resolvedCollectionType == null || resolvedCollectionType.trim().isEmpty()) {
                    resolvedCollectionType = resolved.type;
                }
                if (resolvedCollectionThumbnail == null || resolvedCollectionThumbnail.trim().isEmpty()) {
                    resolvedCollectionThumbnail = resolved.thumbnail;
                }

                if (!selectedIds.isEmpty()) {
                    for (TrackMeta item : resolved.items) {
                        if (selectedIds.contains(item.id)) targets.add(item);
                    }
                }
                if (targets.isEmpty()) {
                    targets.addAll(resolved.items);
                }
            }

            final boolean isCollection = "playlist".equals(resolvedCollectionType)
                    || "album".equals(resolvedCollectionType)
                    || targets.size() > 1;
            final String finalCollectionTitle = isCollection ? resolvedCollectionTitle : null;
            final String finalCollectionType = isCollection
                    ? ("album".equals(resolvedCollectionType) ? "album" : "playlist")
                    : null;
            final String finalCollectionThumbnail = isCollection ? resolvedCollectionThumbnail : null;

            File musicRoot = new File(getPrivateLibraryDir(), state.jobId);
            if (!musicRoot.exists() && !musicRoot.mkdirs()) {
                throw new RuntimeException("Could not create private app storage folder.");
            }

            final int totalTargets = Math.max(1, targets.size());
            final AtomicInteger completedCounter = new AtomicInteger(0);
            final AtomicIntegerArray trackProgress = new AtomicIntegerArray(totalTargets);
            String[] initStatuses = new String[totalTargets];
            Arrays.fill(initStatuses, "queued");
            state.totalCount = totalTargets;
            state.completedCount = 0;
            state.trackTargets = targets;
            state.trackProgressRef = trackProgress;
            state.trackStatuses = initStatuses;
            emitJobProgress(state, true);
            final List<JSObject> orderedResults = new ArrayList<>(Collections.nCopies(totalTargets, (JSObject) null));
            final Object fileLock = new Object();
            final AtomicReference<Throwable> lastTrackError = new AtomicReference<>();

            int workerCount = "m4a".equalsIgnoreCase(quality)
                    ? Math.min(4, totalTargets)
                    : Math.min(2, totalTargets);
            ExecutorService workerPool = Executors.newFixedThreadPool(workerCount);
            List<Future<?>> futures = new ArrayList<>();

            try {
                for (int i = 0; i < totalTargets; i++) {
                    final int idx = i;
                    final TrackMeta item = targets.get(idx);
                    futures.add(workerPool.submit(() -> {
                        File stageDir = new File(musicRoot, "stage_" + idx);
                        try {
                            if (state.cancelled || Thread.currentThread().isInterrupted()) {
                                setTrackStatus(state, idx, "cancelled");
                                return;
                            }
                            setTrackStatus(state, idx, "downloading");
                            String targetQuery;
                            if ("spotify".equals(state.source)) {
                                String cleanSearch = (item.artist + " - " + item.title)
                                        .replaceAll("[\\p{Cntrl}\"'`$\\\\]+", " ")
                                        .trim();
                                targetQuery = "ytsearch1:" + cleanSearch + " audio";
                            } else {
                                String rawItemUrl = (item.url != null && !item.url.isEmpty()) ? item.url : url;
                                targetQuery = normalizeAndValidateUrl(rawItemUrl);
                            }

                            // Never fetch external lyrics for YouTube downloads.
                            Future<LyricsResult> lyricsFuture = "spotify".equals(state.source)
                                    ? executor.submit(() -> fetchSpotifyLyrics(item.title, item.artist, item.duration))
                                    : null;

                            deleteRecursively(stageDir);
                            if (!stageDir.exists() && !stageDir.mkdirs()) {
                                throw new RuntimeException("Could not create staging directory.");
                            }
                            String outputTemplate = stageDir.getAbsolutePath() + "/audio.%(ext)s";
                            String processId = state.jobId + "-" + idx;

                            // Direct fast YouTube client path avoids slow JS deciphering and aria2 403 stalls.
                            String primaryClients = preferFallbackClient ? "web_safari,mweb" : "android_vr,tv";
                            YoutubeDLRequest primaryReq = buildAudioRequest(
                                    targetQuery, quality, embedArt, outputTemplate,
                                    "bestaudio[ext=m4a]/bestaudio/best", primaryClients, false, false
                            );

                            try {
                                executeWithProgress(primaryReq, processId, state, idx, item.duration, trackProgress);
                            } catch (Exception firstErr) {
                                if (state.cancelled || !isRetryable403(firstErr)) {
                                    throw firstErr;
                                }
                                Log.w(TAG, "Primary client hit 403/SABR, retrying fallback client: " + firstErr.getMessage());
                                cleanTempPartials(stageDir);
                                trackProgress.set(idx, Math.max(trackProgress.get(idx), 10));
                                updateAggregateProgress(state, trackProgress, "downloading");

                                YoutubeDLRequest fallbackReq1 = buildAudioRequest(
                                        targetQuery, quality, embedArt, outputTemplate,
                                        "bestaudio[ext=m4a]/bestaudio/best",
                                        preferFallbackClient ? "android_vr,tv" : "web_safari,mweb",
                                        false,
                                        false
                                );
                                try {
                                    executeWithProgress(fallbackReq1, processId + "-r1", state, idx, item.duration, trackProgress);
                                    preferFallbackClient = !preferFallbackClient;
                                } catch (Exception secondErr) {
                                    if (state.cancelled || !isRetryable403(secondErr)) {
                                        throw secondErr;
                                    }
                                    Log.w(TAG, "Fallback client 1 hit 403, trying tv,web_embedded: " + secondErr.getMessage());
                                    cleanTempPartials(stageDir);
                                    YoutubeDLRequest fallbackReq2 = buildAudioRequest(
                                            targetQuery, quality, embedArt, outputTemplate,
                                            "bestaudio/best", "tv,web_embedded", false, false
                                    );
                                    executeWithProgress(fallbackReq2, processId + "-r2", state, idx, item.duration, trackProgress);
                                }
                            }

                            File[] stagedFiles = stageDir.listFiles();
                            if (stagedFiles == null) return;
                            Arrays.sort(stagedFiles, Comparator.comparingLong(File::lastModified));
                            for (File f : stagedFiles) {
                                String nameLower = f.getName().toLowerCase(Locale.US);
                                if (!isSupportedAudioFileName(nameLower)) continue;

                                String ext = getAudioExtension(nameLower);
                                int audioDuration = extractMp3DurationSeconds(f);
                                int resolvedDuration = audioDuration > 0 ? audioDuration : item.duration;

                                LyricsResult lyricsRes = null;
                                if (lyricsFuture != null) {
                                    try {
                                        lyricsRes = lyricsFuture.get(1800, TimeUnit.MILLISECONDS);
                                    } catch (Exception ignored) {
                                        lyricsFuture.cancel(true);
                                    }
                                }

                                String readableLyrics = lyricsRes != null ? lyricsRes.preferredReadable() : null;
                                if (".mp3".equals(ext)) {
                                    writeMp3Id3Tags(f, item.title, item.artist, item.album, readableLyrics);
                                }

                                File finalMp3;
                                synchronized (fileLock) {
                                    String baseName = sanitizeFileName(item.title, "Track " + (idx + 1));
                                    finalMp3 = resolveUniqueFile(musicRoot, baseName, ext);
                                    if (!f.renameTo(finalMp3)) {
                                        copyFileBytes(f, finalMp3);
                                    }
                                }

                                String finalBase = stripAudioExtension(finalMp3.getName());
                                String lrcContent = lyricsRes != null ? lyricsRes.preferredLrc() : null;
                                String lrcFilename = null;
                                if (lrcContent != null && !lrcContent.isEmpty()) {
                                    File lrcFile = new File(musicRoot, finalBase + ".lrc");
                                    try (FileOutputStream lrcOut = new FileOutputStream(lrcFile)) {
                                        lrcOut.write(lrcContent.getBytes(StandardCharsets.UTF_8));
                                    }
                                    lrcFilename = lrcFile.getName();
                                }

                                JSObject fileObj = new JSObject();
                                fileObj.put("filename", finalMp3.getName());
                                fileObj.put("title", item.title);
                                fileObj.put("artist", item.artist);
                                fileObj.put("duration", resolvedDuration);
                                fileObj.put("size_bytes", finalMp3.length());
                                fileObj.put("thumbnail", item.thumbnail);
                                fileObj.put("download_url", Uri.fromFile(finalMp3).toString());
                                if (readableLyrics != null && !readableLyrics.isEmpty()) {
                                    fileObj.put("lyrics", readableLyrics);
                                }
                                if (lrcFilename != null) {
                                    fileObj.put("lyrics_filename", lrcFilename);
                                }
                                orderedResults.set(idx, fileObj);
                                setTrackStatus(state, idx, "done");
                                synchronized (state) {
                                    List<JSObject> currentFiles = new ArrayList<>();
                                    for (JSObject itemObj : orderedResults) {
                                        if (itemObj != null) currentFiles.add(itemObj);
                                    }
                                    state.files = currentFiles;
                                    state.completedCount = completedCounter.incrementAndGet();
                                }
                                trackProgress.set(idx, 100);
                                updateAggregateProgress(state, trackProgress, null);
                                emitJobProgress(state, true);
                                break;
                            }
                        } catch (Throwable trackErr) {
                            if (state.cancelled) {
                                setTrackStatus(state, idx, "cancelled");
                            } else {
                                setTrackStatus(state, idx, "failed");
                                Log.w(TAG, "Track failed (" + item.title + "): " + trackErr.getMessage());
                                lastTrackError.set(trackErr);
                            }
                            trackProgress.set(idx, 100);
                            updateAggregateProgress(state, trackProgress, null);
                        } finally {
                            deleteRecursively(stageDir);
                        }
                    }));
                }

                for (Future<?> fut : futures) {
                    if (state.cancelled) break;
                    try {
                        fut.get();
                    } catch (CancellationException ignored) {
                    }
                }
            } finally {
                workerPool.shutdownNow();
            }

            List<JSObject> outputFiles = new ArrayList<>();
            for (JSObject itemObj : orderedResults) {
                if (itemObj != null) outputFiles.add(itemObj);
            }

            if (state.cancelled) {
                if (!outputFiles.isEmpty()) {
                    writeJobManifest(
                            musicRoot,
                            state.jobId,
                            finalCollectionTitle,
                            finalCollectionType,
                            finalCollectionThumbnail,
                            state.source,
                            outputFiles
                    );
                }
                synchronized (state) {
                    state.files = outputFiles;
                    state.status = "cancelled";
                }
                emitJobProgress(state, true);
                return;
            }

            if (outputFiles.isEmpty()) {
                Throwable err = lastTrackError.get();
                throw new RuntimeException(
                        err != null && err.getMessage() != null ? err.getMessage() : "No audio output produced."
                );
            }

            writeJobManifest(
                    musicRoot,
                    state.jobId,
                    finalCollectionTitle,
                    finalCollectionType,
                    finalCollectionThumbnail,
                    state.source,
                    outputFiles
            );

            synchronized (state) {
                state.files = outputFiles;
                state.status = "done";
                state.progress = 100;
            }
            emitJobProgress(state, true);
        } catch (Throwable e) {
            if (state.cancelled) {
                synchronized (state) {
                    state.status = "cancelled";
                }
                emitJobProgress(state, true);
                return;
            }
            Log.e(TAG, "On-device download failed", e);
            synchronized (state) {
                state.status = "failed";
                state.error = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
            }
            emitJobProgress(state, true);
        } finally {
            DownloadForegroundService.onJobFinished(getAppContext(), state.jobId);
        }
    }

    private int extractMp3DurationSeconds(File mp3File) {
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        try {
            retriever.setDataSource(mp3File.getAbsolutePath());
            String durationStr = retriever.extractMetadata(
                    MediaMetadataRetriever.METADATA_KEY_DURATION
            );
            if (durationStr != null) {
                long durationMs = Long.parseLong(durationStr);
                if (durationMs > 0) {
                    return (int) Math.round(durationMs / 1000.0);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to extract MP3 duration for " + mp3File.getName(), e);
        } finally {
            try {
                retriever.release();
            } catch (Exception ignored) {
            }
        }
        return 0;
    }

    private static void writeJobManifest(
            File musicRoot,
            String jobId,
            String collectionTitle,
            String collectionType,
            String collectionThumbnail,
            String source,
            List<JSObject> outputFiles
    ) {
        try {
            JSONObject manifest = new JSONObject();
            manifest.put("jobId", jobId);
            if (collectionTitle != null && !collectionTitle.trim().isEmpty()) {
                manifest.put("collectionTitle", collectionTitle.trim());
            }
            if (collectionType != null && !collectionType.trim().isEmpty()) {
                manifest.put("collectionType", collectionType.trim());
            }
            if (collectionThumbnail != null && !collectionThumbnail.trim().isEmpty()) {
                manifest.put("collectionThumbnail", collectionThumbnail.trim());
            }
            manifest.put("source", source != null ? source : "youtube");
            manifest.put("createdAt", System.currentTimeMillis());

            JSONArray tracksArr = new JSONArray();
            for (JSObject f : outputFiles) {
                String filename = f.getString("filename");
                JSONObject t = new JSONObject();
                t.put("filename", filename);
                t.put("title", f.optString("title", filename));
                t.put("artist", f.optString("artist", "Unknown"));
                t.put("duration", f.optInt("duration", 0));
                t.put("sizeBytes", f.optLong("size_bytes", 0L));
                if (f.has("thumbnail") && f.get("thumbnail") != null && !JSONObject.NULL.equals(f.get("thumbnail"))) {
                    t.put("thumbnail", f.optString("thumbnail"));
                }
                if (f.has("lyrics") && f.get("lyrics") != null && !JSONObject.NULL.equals(f.get("lyrics"))) {
                    t.put("lyrics", f.optString("lyrics"));
                }
                t.put("relativePath", musicRoot.getName() + "/" + filename);
                tracksArr.put(t);
            }
            manifest.put("tracks", tracksArr);

            File outFile = new File(musicRoot, "playlist.json");
            try (FileOutputStream out = new FileOutputStream(outFile)) {
                out.write(manifest.toString(2).getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed writing playlist manifest", e);
        }
    }

    private static void appendTrackToManifest(
            File jobDir,
            String jobId,
            String collectionTitle,
            String collectionType,
            String collectionThumbnail,
            String source,
            File mp3File,
            String title,
            String artist,
            String album,
            int duration,
            String thumbnail,
            String lyrics
    ) {
        try {
            File outFile = new File(jobDir, "playlist.json");
            JSONObject manifest;
            if (outFile.isFile() && outFile.length() > 0 && outFile.length() < 1048576) {
                try (FileInputStream in = new FileInputStream(outFile)) {
                    byte[] buf = new byte[(int) outFile.length()];
                    int r = in.read(buf);
                    manifest = r > 0 ? new JSONObject(new String(buf, 0, r, StandardCharsets.UTF_8)) : new JSONObject();
                }
            } else {
                manifest = new JSONObject();
                manifest.put("jobId", jobId);
                manifest.put("source", source);
                manifest.put("createdAt", System.currentTimeMillis());
            }
            if (collectionTitle != null && !collectionTitle.trim().isEmpty()) {
                manifest.put("collectionTitle", collectionTitle.trim());
            }
            if (collectionType != null && !collectionType.trim().isEmpty()) {
                manifest.put("collectionType", collectionType.trim());
            }
            if (collectionThumbnail != null && !collectionThumbnail.trim().isEmpty()) {
                manifest.put("collectionThumbnail", collectionThumbnail.trim());
            }
            JSONArray tracksArr = manifest.optJSONArray("tracks");
            if (tracksArr == null) tracksArr = new JSONArray();
            boolean exists = false;
            for (int i = 0; i < tracksArr.length(); i++) {
                JSONObject item = tracksArr.optJSONObject(i);
                if (item != null && mp3File.getName().equals(item.optString("filename"))) {
                    exists = true;
                    break;
                }
            }
            if (!exists) {
                JSONObject t = new JSONObject();
                t.put("filename", mp3File.getName());
                t.put("title", title != null ? title : mp3File.getName());
                t.put("artist", artist != null ? artist : "Unknown");
                if (album != null) t.put("album", album);
                t.put("duration", duration);
                t.put("sizeBytes", mp3File.length());
                if (thumbnail != null && !thumbnail.isEmpty()) t.put("thumbnail", thumbnail);
                if (lyrics != null && !lyrics.isEmpty()) t.put("lyrics", lyrics);
                t.put("relativePath", jobDir.getName() + "/" + mp3File.getName());
                tracksArr.put(t);
            }
            manifest.put("tracks", tracksArr);
            try (FileOutputStream out = new FileOutputStream(outFile)) {
                out.write(manifest.toString(2).getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed updating manifest", e);
        }
    }

    @PluginMethod
    public void getJobStatus(PluginCall call) {
        String jobId = call.getString("jobId", "");
        JobState state = jobs.get(jobId);
        if (state != null) {
            call.resolve(toJobJSObject(state));
            return;
        }
        JSObject recovered = loadCompletedJobFromDisk(jobId);
        if (recovered != null) {
            call.resolve(recovered);
            return;
        }
        call.reject("Job not found");
    }

    private JSObject loadCompletedJobFromDisk(String jobId) {
        if (jobId == null || jobId.trim().isEmpty()) return null;
        try {
            File jobDir = new File(getPrivateLibraryDir(), sanitizeFileName(jobId, "job"));
            File manifestFile = new File(jobDir, "playlist.json");
            if (!manifestFile.isFile() || manifestFile.length() <= 0 || manifestFile.length() >= 1048576) {
                return null;
            }
            JSONObject manifest;
            try (FileInputStream in = new FileInputStream(manifestFile)) {
                byte[] buf = new byte[(int) manifestFile.length()];
                int r = in.read(buf);
                if (r <= 0) return null;
                manifest = new JSONObject(new String(buf, 0, r, StandardCharsets.UTF_8));
            }
            JSONArray tracksArr = manifest.optJSONArray("tracks");
            if (tracksArr == null || tracksArr.length() == 0) return null;
            JSArray filesArr = new JSArray();
            for (int i = 0; i < tracksArr.length(); i++) {
                JSONObject t = tracksArr.optJSONObject(i);
                if (t == null) continue;
                String filename = t.optString("filename", "");
                if (filename.isEmpty()) continue;
                File mp3File = new File(jobDir, filename);
                if (!isInsideDirectory(jobDir, mp3File) || !mp3File.isFile()) continue;
                JSObject fObj = new JSObject();
                fObj.put("filename", filename);
                fObj.put("title", t.optString("title", filename));
                fObj.put("artist", t.optString("artist", "Unknown"));
                fObj.put("duration", t.optInt("duration", 0));
                fObj.put("size_bytes", t.optLong("sizeBytes", mp3File.length()));
                if (t.has("thumbnail")) fObj.put("thumbnail", t.optString("thumbnail"));
                if (t.has("lyrics")) fObj.put("lyrics", t.optString("lyrics"));
                fObj.put("download_url", Uri.fromFile(mp3File).toString());
                filesArr.put(fObj);
            }
            if (filesArr.length() == 0) return null;
            JSObject ret = new JSObject();
            ret.put("job_id", jobId);
            ret.put("status", "done");
            ret.put("progress", 100);
            ret.put("error", null);
            ret.put("files", filesArr);
            ret.put("source", manifest.optString("source", "youtube"));
            return ret;
        } catch (Throwable t) {
            return null;
        }
    }

    @PluginMethod
    public void listDownloadedTracks(PluginCall call) {
        executor.execute(() -> {
            try {
                File root = getPrivateLibraryDir();
                List<File> found = new ArrayList<>();
                collectMp3Files(root, found);
                found.sort((a, b) -> Long.compare(b.lastModified(), a.lastModified()));

                JSArray arr = new JSArray();
                for (File f : found) {
                    if (f.length() <= 0) continue;
                    String fallbackTitle = stripAudioExtension(f.getName());
                    String title = fallbackTitle;
                    String artist = "Downloaded";
                    int duration = 0;

                    MediaMetadataRetriever retriever = new MediaMetadataRetriever();
                    try {
                        retriever.setDataSource(f.getAbsolutePath());
                        String mTitle = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                        String mArtist = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
                        String mDur = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                        if (mTitle != null && !mTitle.trim().isEmpty()) title = mTitle.trim();
                        if (mArtist != null && !mArtist.trim().isEmpty()) artist = mArtist.trim();
                        if (mDur != null) {
                            long ms = Long.parseLong(mDur);
                            if (ms > 0) duration = (int) Math.round(ms / 1000.0);
                        }
                    } catch (Exception ignored) {
                    } finally {
                        try {
                            retriever.release();
                        } catch (Exception ignored) {
                        }
                    }

                    String lyrics = null;
                    File lrcFile = new File(f.getParentFile(), fallbackTitle + ".lrc");
                    if (lrcFile.isFile() && lrcFile.length() > 0 && lrcFile.length() < 262144) {
                        try (FileInputStream in = new FileInputStream(lrcFile)) {
                            byte[] buf = new byte[(int) lrcFile.length()];
                            int r = in.read(buf);
                            if (r > 0) {
                                lyrics = new String(buf, 0, r, StandardCharsets.UTF_8)
                                        .replaceAll("\\[\\d{1,2}:\\d{2}(?:\\.\\d{1,3})?\\]\\s*", "")
                                        .trim();
                            }
                        } catch (Exception ignored) {
                        }
                    }

                    JSObject obj = new JSObject();
                    obj.put("filename", f.getName());
                    obj.put("title", title);
                    obj.put("artist", artist);
                    obj.put("duration", duration);
                    obj.put("size_bytes", f.length());
                    obj.put("download_url", Uri.fromFile(f).toString());
                    obj.put("added_at", f.lastModified());
                    if (lyrics != null && !lyrics.isEmpty()) {
                        obj.put("lyrics", lyrics);
                    }
                    arr.put(obj);
                }

                JSObject ret = new JSObject();
                ret.put("tracks", arr);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Failed to scan local tracks: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void backupLibraryToLocalStorage(PluginCall call) {
        String onlyJobId = call.getString("jobId", null);
        Context appCtx = getAppContext();
        if (appCtx == null) {
            call.reject("App context unavailable.");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && ContextCompat.checkSelfPermission(appCtx, Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
            if (getActivity() != null) {
                try {
                    ActivityCompat.requestPermissions(
                            getActivity(),
                            new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                            9103
                    );
                } catch (Throwable ignored) {
                }
            }
            call.reject("Allow Storage permission and tap Back Up again.");
            return;
        }

        executor.execute(() -> {
            try {
                File privateRoot = getPrivateLibraryDir();
                File legacyRoot = new File(
                        appCtx.getExternalFilesDir(Environment.DIRECTORY_MUSIC),
                        "music_fetcher"
                );
                List<File> filesToBackup = new ArrayList<>();
                if (onlyJobId != null && !onlyJobId.trim().isEmpty()) {
                    String safeJobId = sanitizeFileName(onlyJobId, "");
                    if (!safeJobId.isEmpty()) {
                        collectMp3Files(new File(privateRoot, safeJobId), filesToBackup);
                    }
                } else {
                    collectMp3Files(privateRoot, filesToBackup);
                    collectMp3Files(legacyRoot, filesToBackup);
                }
                filesToBackup.sort(Comparator.comparingLong(File::lastModified));

                int exported = 0;
                int skipped = 0;
                int failed = 0;
                final String baseRelDir = Environment.DIRECTORY_MUSIC + "/Music Player Backup";

                for (File mp3File : filesToBackup) {
                    if (!mp3File.isFile() || mp3File.length() <= 0) continue;
                    try {
                        BackupMeta meta = readBackupMetadata(mp3File);
                        String subFolder = meta.album != null && !meta.album.trim().isEmpty()
                                ? sanitizeFileName(meta.album, "")
                                : "";
                        String relDir = subFolder.isEmpty()
                                ? baseRelDir
                                : baseRelDir + "/" + subFolder;

                        boolean saved = exportMp3ToPublicStorage(appCtx, mp3File, meta, relDir);
                        if (saved) {
                            exported++;
                        } else {
                            skipped++;
                        }
                    } catch (Throwable trackErr) {
                        Log.w(TAG, "Backup failed for " + mp3File.getName() + ": " + trackErr.getMessage());
                        failed++;
                    }
                }

                JSObject ret = new JSObject();
                ret.put("exportedCount", exported);
                ret.put("skippedCount", skipped);
                ret.put("failedCount", failed);
                ret.put("totalCount", filesToBackup.size());
                ret.put("destination", baseRelDir);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Backup failed: " + e.getMessage(), e);
            }
        });
    }

    private static class BackupMeta {
        final String title;
        final String artist;
        final String album;
        final int durationSec;

        BackupMeta(String title, String artist, String album, int durationSec) {
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.durationSec = durationSec;
        }
    }

    private BackupMeta readBackupMetadata(File mp3File) {
        String fallbackTitle = stripAudioExtension(mp3File.getName());
        String title = fallbackTitle;
        String artist = "Unknown";
        String album = null;
        int durationSec = 0;

        File parentDir = mp3File.getParentFile();
        if (parentDir != null) {
            File manifestFile = new File(parentDir, "playlist.json");
            if (manifestFile.isFile() && manifestFile.length() > 0 && manifestFile.length() < 2097152) {
                try (FileInputStream in = new FileInputStream(manifestFile)) {
                    byte[] buf = new byte[(int) manifestFile.length()];
                    int r = in.read(buf);
                    if (r > 0) {
                        JSONObject manifest = new JSONObject(new String(buf, 0, r, StandardCharsets.UTF_8));
                        String colTitle = manifest.optString("collectionTitle", "").trim();
                        if (!colTitle.isEmpty()) album = colTitle;
                        JSONArray tracksArr = manifest.optJSONArray("tracks");
                        if (tracksArr != null) {
                            for (int i = 0; i < tracksArr.length(); i++) {
                                JSONObject t = tracksArr.optJSONObject(i);
                                if (t != null && mp3File.getName().equals(t.optString("filename"))) {
                                    String mTitle = t.optString("title", "").trim();
                                    String mArtist = t.optString("artist", "").trim();
                                    String mAlbum = t.optString("album", "").trim();
                                    if (!mTitle.isEmpty()) title = mTitle;
                                    if (!mArtist.isEmpty()) artist = mArtist;
                                    if (!mAlbum.isEmpty()) album = mAlbum;
                                    durationSec = t.optInt("duration", 0);
                                    break;
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {
                }
            }
        }

        if (durationSec <= 0 || "Unknown".equals(artist)) {
            MediaMetadataRetriever retriever = new MediaMetadataRetriever();
            try {
                retriever.setDataSource(mp3File.getAbsolutePath());
                String rTitle = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                String rArtist = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
                String rAlbum = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
                String rDur = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                if (rTitle != null && !rTitle.trim().isEmpty()) title = rTitle.trim();
                if ("Unknown".equals(artist) && rArtist != null && !rArtist.trim().isEmpty()) artist = rArtist.trim();
                if (album == null && rAlbum != null && !rAlbum.trim().isEmpty()) album = rAlbum.trim();
                if (durationSec <= 0 && rDur != null) {
                    long ms = Long.parseLong(rDur);
                    if (ms > 0) durationSec = (int) Math.round(ms / 1000.0);
                }
            } catch (Exception ignored) {
            } finally {
                try {
                    retriever.release();
                } catch (Exception ignored) {
                }
            }
        }
        return new BackupMeta(title, artist, album, durationSec);
    }

    private static boolean exportMp3ToPublicStorage(
            Context ctx,
            File mp3File,
            BackupMeta meta,
            String relativeDir
    ) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver resolver = ctx.getContentResolver();
            String displayName = mp3File.getName();
            String relWithSlash = relativeDir + "/";
            String[] proj = {MediaStore.Audio.Media._ID, MediaStore.Audio.Media.SIZE};
            String sel = MediaStore.Audio.Media.DISPLAY_NAME + "=? AND ("
                    + MediaStore.Audio.Media.RELATIVE_PATH + "=? OR "
                    + MediaStore.Audio.Media.RELATIVE_PATH + "=?)";
            try (Cursor c = resolver.query(
                    MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                    proj,
                    sel,
                    new String[]{displayName, relativeDir, relWithSlash},
                    null
            )) {
                if (c != null && c.moveToFirst()) {
                    long existingSize = c.getLong(1);
                    if (existingSize == mp3File.length()) {
                        return false;
                    }
                }
            }

            ContentValues values = new ContentValues();
            values.put(MediaStore.Audio.Media.DISPLAY_NAME, displayName);
            values.put(MediaStore.Audio.Media.MIME_TYPE, getAudioMimeType(displayName));
            values.put(MediaStore.Audio.Media.TITLE, meta.title);
            values.put(MediaStore.Audio.Media.ARTIST, meta.artist);
            if (meta.album != null && !meta.album.trim().isEmpty()) {
                values.put(MediaStore.Audio.Media.ALBUM, meta.album.trim());
            }
            if (meta.durationSec > 0) {
                values.put(MediaStore.Audio.Media.DURATION, meta.durationSec * 1000L);
            }
            values.put(MediaStore.Audio.Media.RELATIVE_PATH, relativeDir);
            values.put(MediaStore.Audio.Media.IS_MUSIC, 1);
            values.put(MediaStore.Audio.Media.IS_PENDING, 1);

            Uri itemUri = resolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values);
            if (itemUri == null) {
                throw new RuntimeException("Could not create MediaStore entry for " + displayName);
            }
            try (FileInputStream in = new FileInputStream(mp3File);
                 OutputStream out = resolver.openOutputStream(itemUri)) {
                if (out == null) {
                    throw new RuntimeException("Could not open MediaStore stream");
                }
                byte[] buf = new byte[16384];
                int len;
                while ((len = in.read(buf)) != -1) {
                    out.write(buf, 0, len);
                }
            } catch (Exception e) {
                try {
                    resolver.delete(itemUri, null, null);
                } catch (Exception ignored) {
                }
                throw e;
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Audio.Media.IS_PENDING, 0);
            resolver.update(itemUri, done, null, null);
            return true;
        }

        File musicRoot = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC);
        String prefix = Environment.DIRECTORY_MUSIC + "/";
        String subPath = relativeDir.startsWith(prefix)
                ? relativeDir.substring(prefix.length())
                : "Music Player Backup";
        File targetDir = new File(musicRoot, subPath);
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            throw new RuntimeException("Could not create backup directory: " + targetDir.getAbsolutePath());
        }
        File targetFile = new File(targetDir, mp3File.getName());
        if (targetFile.exists() && targetFile.length() == mp3File.length()) {
            return false;
        }
        copyFileBytes(mp3File, targetFile);
        MediaScannerConnection.scanFile(ctx, new String[]{targetFile.getAbsolutePath()}, null, null);
        return true;
    }

    private static void collectMp3Files(File dir, List<File> out) {
        if (dir == null || !dir.isDirectory()) return;
        File[] children = dir.listFiles();
        if (children == null) return;
        for (File child : children) {
            if (child.isDirectory()) {
                if (!child.getName().startsWith("stage_")) {
                    collectMp3Files(child, out);
                }
            } else if (isSupportedAudioFileName(child.getName())) {
                out.add(child);
            }
        }
    }
}
