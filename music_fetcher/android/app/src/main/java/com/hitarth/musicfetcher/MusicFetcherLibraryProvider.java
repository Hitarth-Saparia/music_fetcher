package com.hitarth.musicfetcher;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Read-only ContentProvider exposing downloaded tracks, lyrics, and playlist
 * manifests saved by music_fetcher so the companion music_player app can read them
 * directly without duplicating downloads.
 */
public class MusicFetcherLibraryProvider extends ContentProvider {

    public static final String AUTHORITY = "com.hitarth.musicfetcher.library";
    private static final String TAG = "MusicFetcherProvider";

    @Override
    public boolean onCreate() {
        return true;
    }

    private File getMusicRoot() {
        Context ctx = getContext();
        if (ctx == null) return null;
        return new File(ctx.getExternalFilesDir(Environment.DIRECTORY_MUSIC), "music_fetcher");
    }

    private boolean isAuthorizedCaller() {
        String caller = getCallingPackage();
        Context ctx = getContext();
        if (caller == null || ctx == null) {
            return true;
        }
        return caller.equals(ctx.getPackageName()) || "com.hitarth.musicplayer".equals(caller);
    }

    @Override
    public Cursor query(
            Uri uri,
            String[] projection,
            String selection,
            String[] selectionArgs,
            String sortOrder
    ) {
        if (!isAuthorizedCaller()) {
            throw new SecurityException("Unauthorized caller");
        }
        String path = uri.getPath();
        if (path == null || !path.startsWith("/snapshot")) {
            return new MatrixCursor(new String[]{"json"});
        }

        MatrixCursor cursor = new MatrixCursor(new String[]{"json"});
        try {
            JSONObject payload = buildSnapshotJson();
            cursor.addRow(new Object[]{payload.toString()});
        } catch (Exception e) {
            Log.w(TAG, "Failed building snapshot", e);
            cursor.addRow(new Object[]{"{\"playlists\":[],\"tracks\":[]}"});
        }
        return cursor;
    }

    private JSONObject buildSnapshotJson() throws Exception {
        File root = getMusicRoot();
        JSONArray playlistsArr = new JSONArray();
        JSONArray tracksArr = new JSONArray();
        Set<String> seenRelativePaths = new HashSet<>();

        if (root != null && root.isDirectory()) {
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

                JSONObject trackObj = buildTrackFromFile(f, relPath, null, null);
                if (trackObj != null) {
                    tracksArr.put(trackObj);
                }
            }
        }

        JSONObject result = new JSONObject();
        result.put("playlists", playlistsArr);
        result.put("tracks", tracksArr);
        return result;
    }

    private void readManifest(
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
                trackObj.put("title", raw.optString("title", filename.replaceFirst("(?i)\\.(mp3|m4a)$", "")));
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
                trackObj.put("contentUri", "content://" + AUTHORITY + "/file/" + Uri.encode(relPath));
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

    private JSONObject buildTrackFromFile(
            File f,
            String relPath,
            String playlistId,
            String playlistTitle
    ) {
        try {
            String fallbackTitle = f.getName().replaceFirst("(?i)\\.(mp3|m4a)$", "");
            String title = fallbackTitle;
            String artist = "Downloaded";
            String album = playlistTitle != null ? playlistTitle : "";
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
                if (mAlbum != null && !mAlbum.trim().isEmpty() && album.isEmpty()) album = mAlbum.trim();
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
            obj.put("contentUri", "content://" + AUTHORITY + "/file/" + Uri.encode(relPath));
            if (playlistId != null) {
                obj.put("playlistId", playlistId);
                obj.put("playlistTitle", playlistTitle);
            }
            return obj;
        } catch (Exception e) {
            return null;
        }
    }

    private static String readSidecarLrc(File mp3File) {
        String base = mp3File.getName().replaceFirst("(?i)\\.(mp3|m4a)$", "");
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
            } else {
                String lower = child.getName().toLowerCase(Locale.US);
                if (lower.endsWith(".mp3") || lower.endsWith(".m4a")) {
                    out.add(child);
                }
            }
        }
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!isAuthorizedCaller()) {
            throw new SecurityException("Unauthorized caller");
        }
        if (!"r".equals(mode)) {
            throw new SecurityException("Read-only provider");
        }
        File root = getMusicRoot();
        if (root == null) {
            throw new FileNotFoundException("Storage unavailable");
        }
        String path = uri.getPath();
        if (path == null || !path.startsWith("/file/")) {
            throw new FileNotFoundException("Unsupported URI: " + uri);
        }
        String encodedRel = path.substring("/file/".length());
        String rel = Uri.decode(encodedRel);
        if (rel == null || rel.isEmpty() || rel.contains("..")) {
            throw new SecurityException("Invalid file path");
        }
        try {
            File canonicalRoot = root.getCanonicalFile();
            File target = new File(canonicalRoot, rel).getCanonicalFile();
            if (!target.getPath().startsWith(canonicalRoot.getPath() + File.separator) || !target.isFile()) {
                throw new FileNotFoundException("Track not found");
            }
            return ParcelFileDescriptor.open(target, ParcelFileDescriptor.MODE_READ_ONLY);
        } catch (IOException e) {
            throw new FileNotFoundException("Cannot open file: " + e.getMessage());
        }
    }

    @Override
    public String getType(Uri uri) {
        String path = uri.getPath();
        if (path != null && path.startsWith("/file/")) {
            return path.toLowerCase(Locale.US).endsWith(".m4a") ? "audio/mp4" : "audio/mpeg";
        }
        return "vnd.android.cursor.item/vnd.com.hitarth.musicfetcher.snapshot";
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
