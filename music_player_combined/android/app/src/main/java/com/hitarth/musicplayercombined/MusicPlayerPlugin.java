package com.hitarth.musicplayercombined;

import android.Manifest;
import android.content.ContentUris;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Log;
import android.view.View;
import android.view.Window;

import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
        name = "MusicPlayer",
        permissions = {
                @Permission(
                        alias = "mediaAudio",
                        strings = { Manifest.permission.READ_MEDIA_AUDIO }
                ),
                @Permission(
                        alias = "storageAudio",
                        strings = { Manifest.permission.READ_EXTERNAL_STORAGE }
                )
        }
)
public class MusicPlayerPlugin extends Plugin implements MusicPlaybackService.Callback {

    private static final String TAG = "MusicPlayerPlugin";
    private static final String FETCHER_PKG = "com.hitarth.musicfetcher";
    private static final Uri FETCHER_SNAPSHOT_URI =
            Uri.parse("content://com.hitarth.musicfetcher.library/snapshot");

    private final ExecutorService executor = Executors.newCachedThreadPool();

    @Override
    public void load() {
        super.load();
        MusicPlaybackService.setCallback(this);
    }

    @Override
    public void handleOnDestroy() {
        MusicPlaybackService.setCallback(null);
        boolean changingConfig = getActivity() != null && getActivity().isChangingConfigurations();
        if (!changingConfig && MusicPlaybackService.isServiceRunning()) {
            sendServiceAction(MusicPlaybackService.ACTION_STOP);
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    @Override
    public void onStateChanged(boolean playing, double positionSec, double durationSec, String trackId) {
        JSObject ret = new JSObject();
        ret.put("isPlaying", playing);
        ret.put("position", positionSec);
        ret.put("duration", durationSec);
        ret.put("trackId", trackId);
        notifyListeners("playerState", ret);
    }

    @Override
    public void onProgress(double positionSec, double durationSec, String trackId) {
        JSObject ret = new JSObject();
        ret.put("isPlaying", true);
        ret.put("position", positionSec);
        ret.put("duration", durationSec);
        ret.put("trackId", trackId);
        notifyListeners("playerProgress", ret);
    }

    @Override
    public void onTrackChanged(String trackId, int index, double durationSec) {
        JSObject ret = new JSObject();
        ret.put("trackId", trackId);
        ret.put("index", index);
        ret.put("duration", durationSec);
        ret.put("isPlaying", true);
        ret.put("position", 0);
        notifyListeners("trackChanged", ret);
    }

    @Override
    public void onTrackEnded(String trackId) {
        JSObject ret = new JSObject();
        ret.put("isPlaying", false);
        ret.put("position", 0);
        ret.put("duration", 0);
        ret.put("trackId", trackId);
        notifyListeners("trackEnded", ret);
    }

    private boolean hasAudioPermission() {
        String perm = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? Manifest.permission.READ_MEDIA_AUDIO
                : Manifest.permission.READ_EXTERNAL_STORAGE;
        return ContextCompat.checkSelfPermission(getContext(), perm)
                == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void syncLibrary(PluginCall call) {
        boolean includeAll = Boolean.TRUE.equals(call.getBoolean("includeAllDeviceAudio", false));
        boolean promptPermission = Boolean.TRUE.equals(call.getBoolean("promptPermission", false));

        if (!hasAudioPermission() && promptPermission && getActivity() != null) {
            String alias = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    ? "mediaAudio"
                    : "storageAudio";
            getActivity().runOnUiThread(() -> {
                try {
                    requestPermissionForAlias(alias, call, "audioPermissionCallback");
                } catch (Throwable t) {
                    Log.w(TAG, "Permission prompt skipped: " + t.getMessage());
                    runSync(call, includeAll);
                }
            });
            return;
        }
        runSync(call, includeAll);
    }

    @PermissionCallback
    private void audioPermissionCallback(PluginCall call) {
        boolean includeAll = Boolean.TRUE.equals(call.getBoolean("includeAllDeviceAudio", false));
        runSync(call, includeAll);
    }

    private void runSync(PluginCall call, boolean includeAllDeviceAudio) {
        executor.execute(() -> {
            try {
                boolean fetcherInstalled = true;
                JSArray outPlaylists = new JSArray();
                JSArray outTracks = new JSArray();
                Set<String> seenSignatures = new HashSet<>();
                Set<String> seenTrackIds = new HashSet<>();
                Set<String> seenPlaylistIds = new HashSet<>();

                // 0) Sync rich tracks, playlists, and lyrics directly from in-app MusicFetcherPlugin downloads
                JSONObject localSnapshot = LocalLibraryScanner.buildSnapshotJson(getContext());
                ingestSnapshot(
                        localSnapshot,
                        outTracks,
                        outPlaylists,
                        seenSignatures,
                        seenTrackIds,
                        seenPlaylistIds
                );

                // 1) Also merge tracks/playlists from standalone music_fetcher ContentProvider if installed
                try (Cursor cursor = getContext().getContentResolver().query(
                        FETCHER_SNAPSHOT_URI, null, null, null, null
                )) {
                    if (cursor != null && cursor.moveToFirst()) {
                        String rawJson = cursor.getString(0);
                        ingestSnapshot(
                                new JSONObject(rawJson),
                                outTracks,
                                outPlaylists,
                                seenSignatures,
                                seenTrackIds,
                                seenPlaylistIds
                        );
                    }
                } catch (Exception e) {
                    Log.w(TAG, "music_fetcher snapshot skipped: " + e.getMessage());
                }

                // 2) Scan MediaStore audio exported to Music/music_fetcher (or all device audio if toggled)
                boolean permissionMissing = false;
                if (hasAudioPermission()) {
                    scanMediaStore(includeAllDeviceAudio, seenSignatures, outTracks, outPlaylists);
                } else {
                    permissionMissing = true;
                }

                // 3) Auto-group un-playlisted tracks that share an Album tag (>= 2 songs, e.g. downloaded albums)
                groupSharedAlbums(outTracks, outPlaylists);

                JSObject result = new JSObject();
                result.put("playlists", outPlaylists);
                result.put("tracks", outTracks);
                result.put("musicFetcherInstalled", fetcherInstalled);
                result.put("permissionMissing", permissionMissing);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Library sync failed: " + e.getMessage(), e);
            }
        });
    }

    private void ingestSnapshot(
            JSONObject snapshot,
            JSArray outTracks,
            JSArray outPlaylists,
            Set<String> seenSignatures,
            Set<String> seenTrackIds,
            Set<String> seenPlaylistIds
    ) {
        try {
            JSONArray pls = snapshot.optJSONArray("playlists");
            JSONArray trks = snapshot.optJSONArray("tracks");
            Map<String, String> cachedCoverByTrackId = new HashMap<>();

            if (trks != null) {
                for (int i = 0; i < trks.length(); i++) {
                    JSONObject raw = trks.optJSONObject(i);
                    if (raw == null) continue;
                    String id = raw.optString("id", "");
                    String contentUri = raw.optString("contentUri", "");
                    if (id.isEmpty() || contentUri.isEmpty()) continue;

                    String title = raw.optString("title", raw.optString("filename", "Track"));
                    String artist = raw.optString("artist", "Unknown");
                    String filename = raw.optString("filename", title + ".mp3");
                    String signature = sig(filename, title);
                    if (seenTrackIds.contains(id) || seenSignatures.contains(signature)) {
                        continue;
                    }

                    // Always prefer embedded offline ID3 artwork cached locally first
                    String offlineCover = extractAndCacheCover(Uri.parse(contentUri), id);
                    String remoteThumb = raw.optString("thumbnail", "");
                    String resolvedThumb = (offlineCover != null && !offlineCover.isEmpty())
                            ? offlineCover
                            : (!remoteThumb.isEmpty() ? remoteThumb : null);
                    if (offlineCover != null && !offlineCover.isEmpty()) {
                        cachedCoverByTrackId.put(id, offlineCover);
                    }

                    String lyrics = raw.optString("lyrics", "");
                    if (lyrics.isEmpty()) {
                        lyrics = readEmbeddedUsltLyrics(Uri.parse(contentUri));
                    }

                    JSObject obj = new JSObject();
                    obj.put("id", id);
                    obj.put("filename", filename);
                    obj.put("title", title);
                    obj.put("artist", artist);
                    if (!raw.optString("album", "").isEmpty()) {
                        obj.put("album", raw.optString("album"));
                    }
                    obj.put("duration", raw.optInt("duration", 0));
                    obj.put("sizeBytes", raw.optLong("sizeBytes", 0L));
                    obj.put("thumbnail", resolvedThumb);
                    if (lyrics != null && !lyrics.isEmpty()) {
                        obj.put("lyrics", lyrics);
                    }
                    obj.put("playbackUri", contentUri);
                    obj.put("source", "music_fetcher");
                    if (!raw.optString("playlistId", "").isEmpty()) {
                        obj.put("playlistId", raw.optString("playlistId"));
                        obj.put("playlistTitle", raw.optString("playlistTitle"));
                    }
                    obj.put("addedAt", raw.optLong("addedAt", System.currentTimeMillis()));

                    outTracks.put(obj);
                    seenTrackIds.add(id);
                    seenSignatures.add(signature);
                }
            }

            if (pls != null) {
                for (int i = 0; i < pls.length(); i++) {
                    JSONObject rawPl = pls.optJSONObject(i);
                    if (rawPl == null) continue;
                    String plId = rawPl.optString("id", "");
                    if (plId.isEmpty() || seenPlaylistIds.contains(plId)) continue;

                    JSObject pl = new JSObject();
                    pl.put("id", plId);
                    pl.put("title", rawPl.optString("title"));
                    pl.put("type", rawPl.optString("type", "playlist"));
                    pl.put("source", "music_fetcher");
                    pl.put("createdAt", rawPl.optLong("createdAt", System.currentTimeMillis()));

                    JSArray trackIds = new JSArray();
                    JSONArray rawIds = rawPl.optJSONArray("trackIds");
                    String firstOfflineCover = null;
                    if (rawIds != null) {
                        for (int j = 0; j < rawIds.length(); j++) {
                            String tid = rawIds.optString(j, "");
                            if (seenTrackIds.contains(tid)) {
                                trackIds.put(tid);
                                if (firstOfflineCover == null) {
                                    firstOfflineCover = cachedCoverByTrackId.get(tid);
                                }
                            }
                        }
                    }
                    String plThumb = rawPl.optString("thumbnail", "");
                    pl.put("thumbnail", firstOfflineCover != null
                            ? firstOfflineCover
                            : (!plThumb.isEmpty() ? plThumb : null));

                    if (trackIds.length() > 0) {
                        pl.put("trackIds", trackIds);
                        outPlaylists.put(pl);
                        seenPlaylistIds.add(plId);
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Snapshot ingest warning: " + e.getMessage());
        }
    }

    private void scanMediaStore(
            boolean includeAllDeviceAudio,
            Set<String> seenSignatures,
            JSArray outTracks,
            JSArray outPlaylists
    ) {
        List<String> proj = new ArrayList<>();
        proj.add(MediaStore.Audio.Media._ID);
        proj.add(MediaStore.Audio.Media.DISPLAY_NAME);
        proj.add(MediaStore.Audio.Media.TITLE);
        proj.add(MediaStore.Audio.Media.ARTIST);
        proj.add(MediaStore.Audio.Media.ALBUM);
        proj.add(MediaStore.Audio.Media.DURATION);
        proj.add(MediaStore.Audio.Media.SIZE);
        proj.add(MediaStore.Audio.Media.DATE_MODIFIED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            proj.add(MediaStore.Audio.Media.RELATIVE_PATH);
        } else {
            proj.add(MediaStore.Audio.Media.DATA);
        }

        Map<String, List<String>> folderPlaylists = new HashMap<>();

        try (Cursor c = getContext().getContentResolver().query(
                MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                proj.toArray(new String[0]),
                MediaStore.Audio.Media.IS_MUSIC + " != 0",
                null,
                MediaStore.Audio.Media.DATE_MODIFIED + " DESC"
        )) {
            if (c == null) return;
            int idCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
            int nameCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME);
            int titleCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
            int artistCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
            int albumCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
            int durCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
            int sizeCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE);
            int dateCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DATE_MODIFIED);
            int pathCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? c.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                    : c.getColumnIndex(MediaStore.Audio.Media.DATA);

            while (c.moveToNext()) {
                long msId = c.getLong(idCol);
                String filename = c.getString(nameCol);
                String title = c.getString(titleCol);
                String artist = c.getString(artistCol);
                String album = c.getString(albumCol);
                long durMs = c.getLong(durCol);
                long size = c.getLong(sizeCol);
                long dateModSec = c.getLong(dateCol);
                String relOrData = pathCol >= 0 ? c.getString(pathCol) : "";
                if (relOrData == null) relOrData = "";

                boolean fromFetcherFolder = relOrData.toLowerCase(Locale.US).contains("music_fetcher");
                if (!includeAllDeviceAudio && !fromFetcherFolder) {
                    continue;
                }

                if (filename == null) filename = "audio-" + msId + ".mp3";
                if (title == null || title.trim().isEmpty()) {
                    title = filename.replaceFirst("(?i)\\.[^.]+$", "");
                }
                if (artist == null || "<unknown>".equalsIgnoreCase(artist.trim())) {
                    artist = "Unknown Artist";
                }
                if (seenSignatures.contains(sig(filename, title))) {
                    continue;
                }

                Uri contentUri = ContentUris.withAppendedId(
                        MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, msId
                );
                String trackId = "ms-" + msId;
                String thumb = extractAndCacheCover(contentUri, trackId);
                String lyrics = readEmbeddedUsltLyrics(contentUri);

                String playlistFolder = extractPlaylistSubfolder(relOrData);
                String playlistId = playlistFolder != null ? "ms-pl-" + playlistFolder : null;

                JSObject obj = new JSObject();
                obj.put("id", trackId);
                obj.put("filename", filename);
                obj.put("title", title.trim());
                obj.put("artist", artist.trim());
                if (album != null && !album.trim().isEmpty() && !"<unknown>".equalsIgnoreCase(album.trim())) {
                    obj.put("album", album.trim());
                }
                obj.put("duration", durMs > 0 ? Math.round(durMs / 1000f) : 0);
                obj.put("sizeBytes", size);
                obj.put("thumbnail", thumb);
                if (lyrics != null && !lyrics.isEmpty()) {
                    obj.put("lyrics", lyrics);
                }
                obj.put("playbackUri", contentUri.toString());
                obj.put("source", fromFetcherFolder ? "music_fetcher" : "mediastore");
                if (playlistId != null) {
                    obj.put("playlistId", playlistId);
                    obj.put("playlistTitle", playlistFolder);
                    folderPlaylists.computeIfAbsent(playlistId, k -> new ArrayList<>()).add(trackId);
                }
                obj.put("addedAt", dateModSec * 1000L);

                outTracks.put(obj);
                seenSignatures.add(sig(filename, title));
            }
        } catch (Exception e) {
            Log.w(TAG, "MediaStore scan warning: " + e.getMessage());
        }

        for (Map.Entry<String, List<String>> entry : folderPlaylists.entrySet()) {
            String plId = entry.getKey();
            String plName = plId.replaceFirst("^ms-pl-", "");
            JSObject pl = new JSObject();
            pl.put("id", plId);
            pl.put("title", plName);
            pl.put("type", "playlist");
            pl.put("source", "mediastore");
            pl.put("createdAt", System.currentTimeMillis());
            JSArray idsArr = new JSArray();
            for (String tid : entry.getValue()) idsArr.put(tid);
            pl.put("trackIds", idsArr);
            outPlaylists.put(pl);
        }
    }

    private static void groupSharedAlbums(JSArray outTracks, JSArray outPlaylists) {
        try {
            Set<String> existingTitles = new HashSet<>();
            for (int i = 0; i < outPlaylists.length(); i++) {
                JSONObject pl = outPlaylists.optJSONObject(i);
                if (pl != null) {
                    String t = pl.optString("title", "").trim().toLowerCase(Locale.US);
                    if (!t.isEmpty()) existingTitles.add(t);
                }
            }

            Map<String, List<JSONObject>> byAlbum = new HashMap<>();
            Map<String, String> displayTitleByKey = new HashMap<>();

            for (int i = 0; i < outTracks.length(); i++) {
                JSONObject tr = outTracks.optJSONObject(i);
                if (tr == null) continue;
                String existingPl = tr.optString("playlistId", "");
                if (!existingPl.isEmpty()) continue;

                String album = tr.optString("album", "").trim();
                String key = album.toLowerCase(Locale.US);
                if (key.isEmpty()
                        || "music_fetcher".equals(key)
                        || "music".equals(key)
                        || "downloads".equals(key)
                        || "unknown".equals(key)
                        || "unknown album".equals(key)
                        || existingTitles.contains(key)) {
                    continue;
                }
                displayTitleByKey.putIfAbsent(key, album);
                byAlbum.computeIfAbsent(key, k -> new ArrayList<>()).add(tr);
            }

            for (Map.Entry<String, List<JSONObject>> entry : byAlbum.entrySet()) {
                List<JSONObject> members = entry.getValue();
                if (members.size() < 2) continue;

                String key = entry.getKey();
                String albumTitle = displayTitleByKey.get(key);
                String plId = "album-" + Math.abs(key.hashCode());
                JSArray idsArr = new JSArray();
                String plThumb = null;
                long newestAdded = 0L;

                for (JSONObject tr : members) {
                    String tid = tr.optString("id", "");
                    if (tid.isEmpty()) continue;
                    tr.put("playlistId", plId);
                    tr.put("playlistTitle", albumTitle);
                    idsArr.put(tid);
                    if (plThumb == null) {
                        String cand = tr.optString("thumbnail", "");
                        if (!cand.isEmpty()) plThumb = cand;
                    }
                    newestAdded = Math.max(newestAdded, tr.optLong("addedAt", 0L));
                }

                if (idsArr.length() >= 2) {
                    JSObject pl = new JSObject();
                    pl.put("id", plId);
                    pl.put("title", albumTitle);
                    pl.put("type", "album");
                    pl.put("thumbnail", plThumb);
                    pl.put("source", "music_fetcher");
                    pl.put("createdAt", newestAdded > 0 ? newestAdded : System.currentTimeMillis());
                    pl.put("trackIds", idsArr);
                    outPlaylists.put(pl);
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Album grouping warning: " + e.getMessage());
        }
    }

    private static String extractPlaylistSubfolder(String relOrData) {
        if (relOrData == null) return null;
        int idx = relOrData.toLowerCase(Locale.US).indexOf("music_fetcher/");
        if (idx < 0) return null;
        String rest = relOrData.substring(idx + "music_fetcher/".length());
        String[] parts = rest.split("/");
        if (parts.length == 0) return null;
        String candidate = parts[0].trim();
        String lowerCandidate = candidate.toLowerCase(Locale.US);
        if (candidate.isEmpty()
                || lowerCandidate.endsWith(".mp3")
                || lowerCandidate.endsWith(".m4a")
                || lowerCandidate.endsWith(".wav")
                || lowerCandidate.endsWith(".ogg")
                || lowerCandidate.endsWith(".flac")) {
            return null;
        }
        return candidate;
    }

    private String extractAndCacheCover(Uri audioUri, String trackId) {
        File cacheDir = new File(getContext().getCacheDir(), "covers");
        if (!cacheDir.exists() && !cacheDir.mkdirs()) return null;
        File outFile = new File(cacheDir, Math.abs(trackId.hashCode()) + ".jpg");
        if (outFile.isFile() && outFile.length() > 0) {
            return Uri.fromFile(outFile).toString();
        }
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(getContext(), audioUri);
            byte[] pic = mmr.getEmbeddedPicture();
            if (pic != null && pic.length > 0) {
                try (FileOutputStream out = new FileOutputStream(outFile)) {
                    out.write(pic);
                }
                return Uri.fromFile(outFile).toString();
            }
        } catch (Exception ignored) {
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {
            }
        }
        return null;
    }

    private String readEmbeddedUsltLyrics(Uri audioUri) {
        try (InputStream in = getContext().getContentResolver().openInputStream(audioUri)) {
            if (in == null) return null;
            byte[] header = new byte[10];
            if (in.read(header) < 10) return null;
            if (header[0] != 'I' || header[1] != 'D' || header[2] != '3') return null;
            int version = header[3] & 0xFF;
            if (version < 3) return null;

            int tagSize = ((header[6] & 0x7F) << 21)
                    | ((header[7] & 0x7F) << 14)
                    | ((header[8] & 0x7F) << 7)
                    | (header[9] & 0x7F);
            int cap = Math.min(tagSize, 524288);
            byte[] body = new byte[cap];
            int totalRead = 0;
            while (totalRead < cap) {
                int r = in.read(body, totalRead, cap - totalRead);
                if (r <= 0) break;
                totalRead += r;
            }
            int pos = 0;
            while (pos + 10 <= totalRead) {
                String frameId = new String(body, pos, 4, StandardCharsets.US_ASCII);
                if (frameId.charAt(0) == 0) break;
                int fSize = version >= 4
                        ? (((body[pos + 4] & 0x7F) << 21) | ((body[pos + 5] & 0x7F) << 14)
                        | ((body[pos + 6] & 0x7F) << 7) | (body[pos + 7] & 0x7F))
                        : (((body[pos + 4] & 0xFF) << 24) | ((body[pos + 5] & 0xFF) << 16)
                        | ((body[pos + 6] & 0xFF) << 8) | (body[pos + 7] & 0xFF));
                pos += 10;
                if (fSize <= 0 || pos + fSize > totalRead) break;
                if ("USLT".equals(frameId) && fSize > 4) {
                    int enc = body[pos] & 0xFF;
                    int idx = pos + 4;
                    if (enc == 0 || enc == 3) {
                        while (idx < pos + fSize && body[idx] != 0) idx++;
                        idx++;
                        if (idx < pos + fSize) {
                            return new String(
                                    body, idx, pos + fSize - idx,
                                    enc == 3 ? StandardCharsets.UTF_8 : StandardCharsets.ISO_8859_1
                            ).trim();
                        }
                    } else if (enc == 1 || enc == 2) {
                        while (idx + 1 < pos + fSize && !(body[idx] == 0 && body[idx + 1] == 0)) idx += 2;
                        idx += 2;
                        if (idx < pos + fSize) {
                            return new String(
                                    body, idx, pos + fSize - idx,
                                    enc == 1 ? StandardCharsets.UTF_16 : StandardCharsets.UTF_16BE
                            ).trim();
                        }
                    }
                }
                pos += fSize;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static String sig(String filename, String title) {
        return (filename == null ? "" : filename.trim().toLowerCase(Locale.US))
                + "|"
                + (title == null ? "" : title.trim().toLowerCase(Locale.US));
    }

    private boolean isFetcherInstalled() {
        try {
            getContext().getPackageManager().getPackageInfo(FETCHER_PKG, 0);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void playTrack(PluginCall call) {
        Intent intent = new Intent(getContext(), MusicPlaybackService.class);
        intent.setAction(MusicPlaybackService.ACTION_PLAY_URI);
        intent.putExtra("trackId", call.getString("trackId", ""));
        intent.putExtra("uri", call.getString("uri", ""));
        intent.putExtra("title", call.getString("title", "Audio Track"));
        intent.putExtra("artist", call.getString("artist", "Unknown"));
        intent.putExtra("album", call.getString("album", "Downloaded Music"));
        intent.putExtra("thumbnail", call.getString("thumbnail", null));
        Integer qIdx = call.getInt("queueIndex", -1);
        intent.putExtra("queueIndex", qIdx != null ? qIdx : -1);
        Double dur = call.getDouble("duration", 0.0);
        intent.putExtra("duration", dur != null ? dur : 0.0);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }
        JSObject ret = new JSObject();
        ret.put("duration", dur != null ? dur : 0.0);
        call.resolve(ret);
    }

    @PluginMethod
    public void setQueue(PluginCall call) {
        JSArray tracksArr = call.getArray("tracks");
        Integer currentIndex = call.getInt("currentIndex", -1);
        String repeatMode = call.getString("repeatMode", "off");
        String queueJson = tracksArr != null ? tracksArr.toString() : "[]";
        int idx = currentIndex != null ? currentIndex : -1;
        MusicPlaybackService.setSharedQueue(queueJson, idx, repeatMode);
        if (MusicPlaybackService.isServiceRunning()) {
            Intent intent = new Intent(getContext(), MusicPlaybackService.class);
            intent.setAction(MusicPlaybackService.ACTION_SET_QUEUE);
            intent.putExtra("queueJson", queueJson);
            intent.putExtra("currentIndex", idx);
            intent.putExtra("repeatMode", repeatMode);
            getContext().startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void setRepeatMode(PluginCall call) {
        String repeatMode = call.getString("repeatMode", "off");
        MusicPlaybackService.setSharedRepeatMode(repeatMode);
        if (MusicPlaybackService.isServiceRunning()) {
            Intent intent = new Intent(getContext(), MusicPlaybackService.class);
            intent.setAction(MusicPlaybackService.ACTION_SET_REPEAT);
            intent.putExtra("repeatMode", repeatMode);
            getContext().startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void pause(PluginCall call) {
        if (MusicPlaybackService.isServiceRunning()) {
            sendServiceAction(MusicPlaybackService.ACTION_PAUSE);
        }
        call.resolve();
    }

    @PluginMethod
    public void resume(PluginCall call) {
        if (MusicPlaybackService.isServiceRunning()) {
            sendServiceAction(MusicPlaybackService.ACTION_RESUME);
        }
        call.resolve();
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        if (MusicPlaybackService.isServiceRunning()) {
            Double pos = call.getDouble("positionSec", 0.0);
            Intent intent = new Intent(getContext(), MusicPlaybackService.class);
            intent.setAction(MusicPlaybackService.ACTION_SEEK);
            intent.putExtra("positionSec", pos != null ? pos : 0.0);
            getContext().startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (MusicPlaybackService.isServiceRunning()) {
            sendServiceAction(MusicPlaybackService.ACTION_STOP);
        }
        call.resolve();
    }

    @PluginMethod
    public void setEqualizer(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        String preset = call.getString("preset", "flat");
        MusicPlaybackService.setEqualizerConfig(enabled, preset);
        call.resolve();
    }

    @PluginMethod
    public void setCrossfade(PluginCall call) {
        int seconds = call.getInt("seconds", 0);
        MusicPlaybackService.setCrossfadeConfig(seconds);
        call.resolve();
    }

    @PluginMethod
    public void setSystemBarsTheme(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", true));
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                WindowCompat.setDecorFitsSystemWindows(window, false);
                window.setStatusBarColor(Color.TRANSPARENT);
                window.setNavigationBarColor(Color.TRANSPARENT);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    window.setStatusBarContrastEnforced(false);
                    window.setNavigationBarContrastEnforced(false);
                }
                WindowInsetsControllerCompat controller =
                        WindowCompat.getInsetsController(window, window.getDecorView());
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!dark);
                    controller.setAppearanceLightNavigationBars(!dark);
                }
                if (getActivity() instanceof MainActivity) {
                    ((MainActivity) getActivity()).pushSafeInsetsToWebView();
                }
            } catch (Throwable t) {
                Log.w(TAG, "System bars update warning", t);
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void openDownloaderApp(PluginCall call) {
        Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(FETCHER_PKG);
        JSObject ret = new JSObject();
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(launch);
            ret.put("opened", true);
        } else {
            ret.put("opened", false);
        }
        call.resolve(ret);
    }

    private void sendServiceAction(String action) {
        Intent intent = new Intent(getContext(), MusicPlaybackService.class);
        intent.setAction(action);
        getContext().startService(intent);
    }
}
