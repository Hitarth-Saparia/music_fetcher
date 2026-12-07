package com.hitarth.musicplayercombined;

import android.content.Context;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Environment;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Scans the app's own Music/music_fetcher directory (including playlist.json
 * manifests, sidecar .lrc lyrics, and orphan MP3s) so integrated downloads
 * from MusicFetcherPlugin appear immediately in MusicPlayerPlugin.
 */
final class LocalLibraryScanner {

    private static final String TAG = "LocalLibraryScanner";

    private LocalLibraryScanner() {}

    static JSONObject buildSnapshotJson(Context ctx) {
        JSONObject result = new JSONObject();
        JSONArray playlistsArr = new JSONArray();
        JSONArray tracksArr = new JSONArray();
        Set<String> seenRelativePaths = new HashSet<>();

        try {
            File privateRoot = ctx != null ? new File(ctx.getFilesDir(), "music_library") : null;
            File legacyRoot = ctx != null
                    ? new File(ctx.getExternalFilesDir(Environment.DIRECTORY_MUSIC), "music_fetcher")
                    : null;

            for (File root : new File[]{privateRoot, legacyRoot}) {
                if (root == null || !root.isDirectory()) continue;
                File[] jobDirs = root.listFiles();
                if (jobDirs != null) {
                    Arrays.sort(jobDirs, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                    for (File entry : jobDirs) {
                        if (!entry.isDirectory() || entry.getName().startsWith("stage_")) {
                            continue;
                        }
                        File manifestFile = new File(entry, "playlist.json");
                        if (manifestFile.isFile() && manifestFile.length() > 0 && manifestFile.length() < 2097152) {
                            readManifest(entry, manifestFile, playlistsArr, tracksArr, seenRelativePaths);
                        }
                    }
                }

                List<File> orphanFiles = new ArrayList<>();
                collectMp3Files(root, orphanFiles);
                orphanFiles.sort(Comparator.comparingLong(File::lastModified).reversed());
                for (File f : orphanFiles) {
                    if (f.length() <= 0) continue;
                    String relPath = root.toURI().relativize(f.toURI()).getPath();
                    if (seenRelativePaths.contains(relPath)) continue;
                    seenRelativePaths.add(relPath);

                    JSONObject trackObj = buildTrackFromFile(f, relPath);
                    if (trackObj != null) {
                        tracksArr.put(trackObj);
                    }
                }
            }

            result.put("playlists", playlistsArr);
            result.put("tracks", tracksArr);
        } catch (Exception e) {
            Log.w(TAG, "Local scan warning: " + e.getMessage());
        }
        return result;
    }

    private static void readManifest(
            File jobDir,
            File manifestFile,
            JSONArray playlistsArr,
            JSONArray tracksArr,
            Set<String> seenRelativePaths
    ) {
        try (FileInputStream in = new FileInputStream(manifestFile)) {
            byte[] buf = new byte[(int) manifestFile.length()];
            int read = in.read(buf);
            if (read <= 0) return;

            JSONObject manifest = new JSONObject(new String(buf, 0, read, StandardCharsets.UTF_8));
            String jobId = manifest.optString("jobId", jobDir.getName());
            String collectionTitle = manifest.optString("collectionTitle", "");
            String collectionType = manifest.optString("collectionType", "");
            String collectionThumbnail = manifest.optString("collectionThumbnail", "");
            String source = manifest.optString("source", "youtube");
            long createdAt = manifest.optLong("createdAt", manifestFile.lastModified());

            JSONArray rawTracks = manifest.optJSONArray("tracks");
            if (rawTracks == null || rawTracks.length() == 0) return;

            boolean isCollection = !collectionTitle.trim().isEmpty()
                    || "playlist".equals(collectionType)
                    || "album".equals(collectionType)
                    || rawTracks.length() > 1;
            String resolvedTitle = !collectionTitle.trim().isEmpty()
                    ? collectionTitle.trim()
                    : (isCollection ? "Playlist " + jobId : "");
            String playlistId = isCollection ? "pl-" + jobId : null;
            JSONArray playlistTrackIds = new JSONArray();

            for (int i = 0; i < rawTracks.length(); i++) {
                JSONObject raw = rawTracks.optJSONObject(i);
                if (raw == null) continue;
                String filename = raw.optString("filename", "");
                if (filename.isEmpty()) continue;

                File mp3File = new File(jobDir, filename);
                if (!mp3File.getCanonicalPath().startsWith(jobDir.getCanonicalPath() + File.separator)) {
                    continue;
                }
                if (!mp3File.isFile() || mp3File.length() <= 0) continue;

                String relPath = jobDir.getName() + "/" + filename;
                seenRelativePaths.add(relPath);

                String trackId = "mf-" + jobId + "-" + filename;
                JSONObject trackObj = new JSONObject();
                trackObj.put("id", trackId);
                trackObj.put("filename", filename);
                trackObj.put("title", raw.optString("title", filename.replaceFirst("(?i)\\.mp3$", "")));
                trackObj.put("artist", raw.optString("artist", "Unknown"));
                if (!raw.optString("album", "").isEmpty()) {
                    trackObj.put("album", raw.optString("album"));
                } else if (!resolvedTitle.isEmpty()) {
                    trackObj.put("album", resolvedTitle);
                }
                trackObj.put("duration", raw.optInt("duration", 0));
                trackObj.put("sizeBytes", mp3File.length());
                if (!raw.optString("thumbnail", "").isEmpty()) {
                    trackObj.put("thumbnail", raw.optString("thumbnail"));
                } else if (!collectionThumbnail.isEmpty()) {
                    trackObj.put("thumbnail", collectionThumbnail);
                }
                String lyrics = raw.optString("lyrics", "");
                if (lyrics.isEmpty()) {
                    lyrics = readSidecarLrc(mp3File);
                }
                if (lyrics != null && !lyrics.isEmpty()) {
                    trackObj.put("lyrics", lyrics);
                }
                trackObj.put("source", source);
                trackObj.put("addedAt", mp3File.lastModified());
                trackObj.put("contentUri", Uri.fromFile(mp3File).toString());
                if (playlistId != null) {
                    trackObj.put("playlistId", playlistId);
                    trackObj.put("playlistTitle", resolvedTitle);
                    playlistTrackIds.put(trackId);
                }
                tracksArr.put(trackObj);
            }

            if (playlistId != null && playlistTrackIds.length() > 0) {
                JSONObject plObj = new JSONObject();
                plObj.put("id", playlistId);
                plObj.put("title", resolvedTitle);
                plObj.put("type", "album".equals(collectionType) ? "album" : "playlist");
                if (!collectionThumbnail.isEmpty()) {
                    plObj.put("thumbnail", collectionThumbnail);
                }
                plObj.put("source", source);
                plObj.put("createdAt", createdAt);
                plObj.put("trackIds", playlistTrackIds);
                playlistsArr.put(plObj);
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed parsing manifest " + manifestFile.getName(), e);
        }
    }

    private static JSONObject buildTrackFromFile(File f, String relPath) {
        try {
            String fallbackTitle = f.getName().replaceFirst("(?i)\\.mp3$", "");
            String title = fallbackTitle;
            String artist = "Downloaded";
            String album = "";
            int duration = 0;

            MediaMetadataRetriever retriever = new MediaMetadataRetriever();
            try {
                retriever.setDataSource(f.getAbsolutePath());
                String mTitle = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                String mArtist = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
                String mAlbum = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
                String mDur = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                if (mTitle != null && !mTitle.trim().isEmpty()) title = mTitle.trim();
                if (mArtist != null && !mArtist.trim().isEmpty()) artist = mArtist.trim();
                if (mAlbum != null && !mAlbum.trim().isEmpty()) album = mAlbum.trim();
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

            String lyrics = readSidecarLrc(f);
            JSONObject obj = new JSONObject();
            obj.put("id", "mf-file-" + relPath.hashCode() + "-" + f.getName());
            obj.put("filename", f.getName());
            obj.put("title", title);
            obj.put("artist", artist);
            if (!album.isEmpty()) obj.put("album", album);
            obj.put("duration", duration);
            obj.put("sizeBytes", f.length());
            if (lyrics != null && !lyrics.isEmpty()) obj.put("lyrics", lyrics);
            obj.put("addedAt", f.lastModified());
            obj.put("contentUri", Uri.fromFile(f).toString());
            return obj;
        } catch (Exception e) {
            return null;
        }
    }

    private static String readSidecarLrc(File mp3File) {
        String base = mp3File.getName().replaceFirst("(?i)\\.mp3$", "");
        File lrcFile = new File(mp3File.getParentFile(), base + ".lrc");
        if (!lrcFile.isFile() || lrcFile.length() <= 0 || lrcFile.length() > 262144) {
            return null;
        }
        try (FileInputStream in = new FileInputStream(lrcFile)) {
            byte[] buf = new byte[(int) lrcFile.length()];
            int r = in.read(buf);
            if (r > 0) {
                return new String(buf, 0, r, StandardCharsets.UTF_8)
                        .replaceAll("\\[\\d{1,2}:\\d{2}(?:\\.\\d{1,3})?\\]\\s*", "")
                        .trim();
            }
        } catch (Exception ignored) {
        }
        return null;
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
            } else if (child.getName().toLowerCase(Locale.US).endsWith(".mp3")) {
                out.add(child);
            }
        }
    }
}
