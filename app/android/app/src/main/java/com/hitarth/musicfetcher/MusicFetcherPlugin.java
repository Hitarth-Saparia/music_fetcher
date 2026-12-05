package com.hitarth.musicfetcher;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;

import kotlin.Unit;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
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

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, JobState> jobs = new ConcurrentHashMap<>();
    private final Object initLock = new Object();
    private final Object updateLock = new Object();
    private volatile boolean initialized = false;
    private volatile boolean updatedThisSession = false;
    private volatile boolean preferFallbackClient = false;

    private static class TrackMeta {
        final String id;
        final String title;
        final String artist;
        final int duration;
        final String thumbnail;
        final String url;

        TrackMeta(String id, String title, String artist, int duration, String thumbnail, String url) {
            this.id = id;
            this.title = title;
            this.artist = artist;
            this.duration = duration;
            this.thumbnail = thumbnail;
            this.url = url;
        }

        JSObject toJS() {
            JSObject obj = new JSObject();
            obj.put("id", id);
            obj.put("title", title);
            obj.put("artist", artist);
            obj.put("duration", duration);
            obj.put("thumbnail", thumbnail);
            obj.put("url", url);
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

        JobState(String jobId, String source, String quality) {
            this.jobId = jobId;
            this.source = source;
            this.quality = quality;
        }
    }

    private void ensureInitialized() throws Exception {
        if (initialized) return;
        synchronized (initLock) {
            if (initialized) return;
            Context appContext = getContext().getApplicationContext();
            YoutubeDL.getInstance().init(appContext);
            FFmpeg.getInstance().init(appContext);
            initialized = true;
        }
    }

    private static String detectSource(String rawUrl) throws IllegalArgumentException {
        try {
            URL parsed = new URL(rawUrl.trim());
            String protocol = parsed.getProtocol().toLowerCase(Locale.US);
            if (!"http".equals(protocol) && !"https".equals(protocol)) {
                throw new IllegalArgumentException("URL must be an http(s) link.");
            }
            String host = parsed.getHost() == null ? "" : parsed.getHost().toLowerCase(Locale.US);
            if (!ALLOWED_HOSTS.contains(host)) {
                throw new IllegalArgumentException("Only youtube.com, youtu.be, and open.spotify.com URLs are supported.");
            }
            return "open.spotify.com".equals(host) ? "spotify" : "youtube";
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid URL format.");
        }
    }

    private static String httpGetString(String targetUrl) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(targetUrl).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(12000);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36");
        int status = conn.getResponseCode();
        if (status < 200 || status >= 300) {
            throw new RuntimeException("HTTP " + status + " from " + targetUrl);
        }
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line).append('\n');
            }
            return sb.toString();
        } finally {
            conn.disconnect();
        }
    }

    private ResolvedData resolveYouTube(String url) throws Exception {
        ensureInitialized();
        YoutubeDLRequest request = new YoutubeDLRequest(url);
        request.addOption("--dump-single-json");
        request.addOption("--flat-playlist");
        request.addOption("--no-warnings");
        request.addOption("--skip-download");
        request.addOption("--ignore-errors");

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
                String title = entry.optString("title", "Untitled Track");
                if ("[Deleted video]".equals(title) || "[Private video]".equals(title)) continue;
                String id = entry.optString("id", "yt-" + i);
                String artist = firstNonEmpty(
                        entry.optString("artist", ""),
                        entry.optString("uploader", ""),
                        entry.optString("channel", ""),
                        "YouTube"
                );
                int duration = (int) Math.max(0, Math.round(entry.optDouble("duration", 0)));
                String thumb = pickThumbnail(entry);
                String itemUrl = entry.optString("webpage_url", entry.optString("url", ""));
                if (!itemUrl.startsWith("http")) {
                    itemUrl = "https://www.youtube.com/watch?v=" + id;
                }
                items.add(new TrackMeta(id, title, artist, duration, thumb, itemUrl));
            }
            String collectionTitle = root.optString("title", "YouTube Playlist");
            String collectionThumb = pickThumbnail(root);
            if (collectionThumb == null && !items.isEmpty()) {
                collectionThumb = items.get(0).thumbnail;
            }
            return new ResolvedData("youtube", "playlist", collectionTitle, collectionThumb, items);
        }

        String id = root.optString("id", "yt-single");
        String title = root.optString("title", "YouTube Audio");
        String artist = firstNonEmpty(
                root.optString("artist", ""),
                root.optString("uploader", ""),
                root.optString("channel", ""),
                "YouTube"
        );
        int duration = (int) Math.max(0, Math.round(root.optDouble("duration", 0)));
        String thumb = pickThumbnail(root);
        String webpage = root.optString("webpage_url", url);
        items.add(new TrackMeta(id, title, artist, duration, thumb, webpage));
        return new ResolvedData("youtube", "video", title, thumb, items);
    }

    private ResolvedData resolveSpotify(String url) throws Exception {
        String lower = url.toLowerCase(Locale.US);
        String kind = lower.contains("/playlist/") ? "playlist" : (lower.contains("/album/") ? "album" : "track");

        String oembedJson = httpGetString("https://open.spotify.com/oembed?url=" + URLEncoder.encode(url, "UTF-8"));
        JSONObject oembed = new JSONObject(oembedJson);
        String title = oembed.optString("title", "Spotify Track");
        String thumbnail = oembed.optString("thumbnail_url", null);

        if ("playlist".equals(kind) || "album".equals(kind)) {
            try {
                Matcher m = Pattern.compile("open\\.spotify\\.com/(playlist|album)/([A-Za-z0-9]+)").matcher(url);
                if (m.find()) {
                    String embedUrl = "https://open.spotify.com/embed/" + m.group(1) + "/" + m.group(2);
                    String html = httpGetString(embedUrl);
                    Matcher nextMatcher = Pattern.compile("<script id=\"__NEXT_DATA__\"[^>]*>(.*?)</script>", Pattern.DOTALL).matcher(html);
                    if (nextMatcher.find()) {
                        JSONObject nextJson = new JSONObject(nextMatcher.group(1));
                        JSONObject entity = nextJson
                                .optJSONObject("props")
                                .optJSONObject("pageProps")
                                .optJSONObject("state")
                                .optJSONObject("data")
                                .optJSONObject("entity");
                        if (entity != null) {
                            String entityName = entity.optString("name", title);
                            JSONArray trackList = entity.optJSONArray("trackList");
                            if (trackList != null && trackList.length() > 0) {
                                List<TrackMeta> items = new ArrayList<>();
                                for (int i = 0; i < trackList.length(); i++) {
                                    JSONObject t = trackList.optJSONObject(i);
                                    if (t == null) continue;
                                    String tTitle = t.optString("title", "Track " + (i + 1));
                                    String tArtist = t.optString("subtitle", "Spotify").replace("\u00A0", " ");
                                    int durSec = (int) Math.max(0, Math.round(t.optLong("duration", 0) / 1000.0));
                                    String uri = t.optString("uri", "sp-" + i);
                                    String tId = uri.contains(":") ? uri.substring(uri.lastIndexOf(':') + 1) : uri;
                                    items.add(new TrackMeta(tId, tTitle, tArtist, durSec, thumbnail, url));
                                }
                                if (!items.isEmpty()) {
                                    return new ResolvedData("spotify", kind, entityName, thumbnail, items);
                                }
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                Log.w(TAG, "Spotify embed tracklist fallback to oEmbed: " + ex.getMessage());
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
        Matcher idMatcher = Pattern.compile("open\\.spotify\\.com/(?:track|album|playlist)/([A-Za-z0-9]+)").matcher(url);
        String id = idMatcher.find() ? idMatcher.group(1) : "spotify-item";
        List<TrackMeta> items = new ArrayList<>();
        items.add(new TrackMeta(id, cleanTitle, artist, 0, thumbnail, url));
        return new ResolvedData("spotify", kind, cleanTitle, thumbnail, items);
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

    private void exportToMediaStore(File mp3File) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        try {
            ContentResolver resolver = getContext().getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Audio.Media.DISPLAY_NAME, mp3File.getName());
            values.put(MediaStore.Audio.Media.MIME_TYPE, "audio/mpeg");
            values.put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/music_fetcher");
            values.put(MediaStore.Audio.Media.IS_PENDING, 1);

            Uri itemUri = resolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values);
            if (itemUri == null) return;

            try (FileInputStream in = new FileInputStream(mp3File);
                 OutputStream out = resolver.openOutputStream(itemUri)) {
                if (out != null) {
                    byte[] buffer = new byte[16384];
                    int len;
                    while ((len = in.read(buffer)) != -1) {
                        out.write(buffer, 0, len);
                    }
                }
            }

            values.clear();
            values.put(MediaStore.Audio.Media.IS_PENDING, 0);
            resolver.update(itemUri, values, null, null);
        } catch (Exception e) {
            Log.w(TAG, "MediaStore export skipped: " + e.getMessage());
        }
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
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Failed to resolve URL.", e);
            }
        });
    }

    @PluginMethod
    public void startDownload(PluginCall call) {
        String url = call.getString("url", "").trim();
        String quality = call.getString("quality", "320");
        boolean embedArt = Boolean.TRUE.equals(call.getBoolean("embed_art", true));
        JSArray itemIdsArr = call.getArray("item_ids");

        if (url.isEmpty()) {
            call.reject("URL must not be empty.");
            return;
        }

        final String source;
        try {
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
                String id = obj.optString("id", "");
                if (!selectedIds.isEmpty() && !selectedIds.contains(id)) continue;
                providedItems.add(new TrackMeta(
                        id,
                        obj.optString("title", "Audio Track"),
                        obj.optString("artist", "Unknown"),
                        obj.optInt("duration", 0),
                        obj.optString("thumbnail", null),
                        obj.optString("url", url)
                ));
            }
        }

        final String jobId = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        final JobState state = new JobState(jobId, source, quality);
        jobs.put(jobId, state);

        JSObject immediate = new JSObject();
        immediate.put("job_id", jobId);
        call.resolve(immediate);

        executor.execute(() -> runDownloadJob(state, url, quality, embedArt, selectedIds, providedItems));
    }

    private void ensureYtDlpUpdatedOnce() {
        if (updatedThisSession) return;
        synchronized (updateLock) {
            if (updatedThisSession) return;
            try {
                YoutubeDL.getInstance().updateYoutubeDL(
                        getContext().getApplicationContext(),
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
            boolean forceIpv4
    ) {
        YoutubeDLRequest req = new YoutubeDLRequest(targetQuery);
        req.addOption("-f", formatExpr);
        req.addOption("-x");
        req.addOption("--audio-format", "mp3");
        req.addOption("--audio-quality", quality + "K");
        req.addOption("--add-metadata");
        if (embedArt) {
            req.addOption("--embed-thumbnail");
        }
        req.addOption("--no-playlist");
        req.addOption("--restrict-filenames");
        req.addOption("--no-warnings");
        req.addOption("-N", "4");
        req.addOption("--retries", "3");
        req.addOption("--fragment-retries", "3");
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

    private void executeWithProgress(
            YoutubeDLRequest req,
            String processId,
            JobState state,
            int completed,
            int totalTargets
    ) throws Exception {
        YoutubeDL.getInstance().execute(req, processId, (progress, etaInSeconds, line) -> {
            String safeLine = line != null ? line : "";
            if (safeLine.contains("EmbedThumbnail") || safeLine.contains("Metadata")) {
                state.status = "tagging";
                state.progress = 92;
            } else if (safeLine.contains("[ExtractAudio]") || safeLine.contains("[ffmpeg]")) {
                state.status = "converting";
                state.progress = 85;
            } else if (progress >= 0) {
                state.status = "downloading";
                float ratio = Math.min(100f, Math.max(0f, progress)) / 100f;
                int pct = 10 + Math.round(((completed + ratio * 0.72f) / totalTargets) * 72f);
                state.progress = Math.min(82, Math.max(10, pct));
            }
            return Unit.INSTANCE;
        });
    }

    private static void cleanTempPartials(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            String lower = f.getName().toLowerCase(Locale.US);
            if (!lower.endsWith(".mp3")) {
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
            List<TrackMeta> providedItems
    ) {
        try {
            ensureInitialized();
            state.status = "downloading";
            state.progress = 8;

            List<TrackMeta> targets = new ArrayList<>();
            if (providedItems != null && !providedItems.isEmpty()) {
                targets.addAll(providedItems);
            } else {
                ResolvedData resolved = "spotify".equals(state.source)
                        ? resolveSpotify(url)
                        : resolveYouTube(url);

                if (!selectedIds.isEmpty()) {
                    for (TrackMeta item : resolved.items) {
                        if (selectedIds.contains(item.id)) targets.add(item);
                    }
                }
                if (targets.isEmpty()) {
                    targets.addAll(resolved.items);
                }
            }

            File musicRoot = new File(
                    getContext().getExternalFilesDir(Environment.DIRECTORY_MUSIC),
                    "music_fetcher/" + state.jobId
            );
            if (!musicRoot.exists() && !musicRoot.mkdirs()) {
                throw new RuntimeException("Could not create Music output folder.");
            }

            int totalTargets = Math.max(1, targets.size());
            List<JSObject> outputFiles = new ArrayList<>();
            String outputTemplate = musicRoot.getAbsolutePath() + "/%(id)s-%(title).80s.%(ext)s";

            for (int idx = 0; idx < targets.size(); idx++) {
                TrackMeta item = targets.get(idx);
                String targetQuery = "spotify".equals(state.source)
                        ? "ytsearch1:" + item.artist + " - " + item.title + " audio"
                        : (item.url != null && !item.url.isEmpty() ? item.url : url);

                Set<String> before = new HashSet<>();
                File[] preFiles = musicRoot.listFiles();
                if (preFiles != null) {
                    for (File f : preFiles) {
                        if (f.getName().toLowerCase(Locale.US).endsWith(".mp3")) before.add(f.getName());
                    }
                }

                final int completed = idx;
                String processId = state.jobId + "-" + idx;

                YoutubeDLRequest primaryReq = preferFallbackClient
                        ? buildAudioRequest(
                                targetQuery, quality, embedArt, outputTemplate,
                                "bestaudio/best", "tv,web_embedded,mweb", true
                        )
                        : buildAudioRequest(
                                targetQuery, quality, embedArt, outputTemplate,
                                "bestaudio/best", null, false
                        );

                try {
                    executeWithProgress(primaryReq, processId, state, completed, totalTargets);
                } catch (Exception firstErr) {
                    if (!isRetryable403(firstErr)) {
                        throw firstErr;
                    }
                    Log.w(TAG, "Primary client hit 403/block, updating yt-dlp and retrying: " + firstErr.getMessage());
                    cleanTempPartials(musicRoot);
                    ensureYtDlpUpdatedOnce();
                    state.status = "downloading";
                    state.progress = Math.max(state.progress, 12);

                    YoutubeDLRequest fallbackReq1 = buildAudioRequest(
                            targetQuery, quality, embedArt, outputTemplate,
                            "bestaudio/best", "tv,web_embedded,mweb", true
                    );
                    try {
                        executeWithProgress(fallbackReq1, processId + "-r1", state, completed, totalTargets);
                        preferFallbackClient = true;
                    } catch (Exception secondErr) {
                        if (!isRetryable403(secondErr)) {
                            throw secondErr;
                        }
                        Log.w(TAG, "Fallback client 1 hit 403, trying web_safari/android_vr: " + secondErr.getMessage());
                        cleanTempPartials(musicRoot);
                        YoutubeDLRequest fallbackReq2 = buildAudioRequest(
                                targetQuery, quality, embedArt, outputTemplate,
                                "bestaudio[ext=m4a]/bestaudio/best", "web_safari,android_vr", true
                        );
                        executeWithProgress(fallbackReq2, processId + "-r2", state, completed, totalTargets);
                    }
                }

                File[] postFiles = musicRoot.listFiles();
                if (postFiles != null) {
                    Arrays.sort(postFiles, Comparator.comparingLong(File::lastModified));
                    for (File f : postFiles) {
                        String nameLower = f.getName().toLowerCase(Locale.US);
                        if (nameLower.endsWith(".mp3") && !before.contains(f.getName())) {
                            exportToMediaStore(f);
                            int mp3Duration = extractMp3DurationSeconds(f);
                            int resolvedDuration = mp3Duration > 0 ? mp3Duration : item.duration;
                            JSObject fileObj = new JSObject();
                            fileObj.put("filename", f.getName());
                            fileObj.put("title", item.title);
                            fileObj.put("artist", item.artist);
                            fileObj.put("duration", resolvedDuration);
                            fileObj.put("size_bytes", f.length());
                            fileObj.put("thumbnail", item.thumbnail);
                            fileObj.put("download_url", Uri.fromFile(f).toString());
                            outputFiles.add(fileObj);
                        } else if (nameLower.endsWith(".webp") || nameLower.endsWith(".jpg")
                                || nameLower.endsWith(".jpeg") || nameLower.endsWith(".png")
                                || nameLower.endsWith(".part")) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }
            }

            if (outputFiles.isEmpty()) {
                throw new RuntimeException("No MP3 output produced.");
            }

            state.files = outputFiles;
            state.status = "done";
            state.progress = 100;
        } catch (Exception e) {
            Log.e(TAG, "On-device download failed", e);
            state.status = "failed";
            state.error = e.getMessage() != null ? e.getMessage() : "Download failed";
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

    @PluginMethod
    public void getJobStatus(PluginCall call) {
        String jobId = call.getString("jobId", "");
        JobState state = jobs.get(jobId);
        if (state == null) {
            call.reject("Job not found");
            return;
        }
        JSArray filesArr = new JSArray();
        for (JSObject f : state.files) {
            filesArr.put(f);
        }
        JSObject ret = new JSObject();
        ret.put("job_id", state.jobId);
        ret.put("status", state.status);
        ret.put("progress", state.progress);
        ret.put("error", state.error);
        ret.put("files", filesArr);
        ret.put("source", state.source);
        ret.put("quality", state.quality);
        call.resolve(ret);
    }
}
