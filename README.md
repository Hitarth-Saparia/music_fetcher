# music_fetcher

Workspace organized into **3 standalone app folders**:

1. **`music_fetcher/`** — **Downloader App** (`YouTube` & `Spotify` audio fetcher extracting MP3s at `128 / 192 / 320 kbps` with embedded ID3 tags, cover art, lyrics, FastAPI server, Docker, and Kubernetes support).
2. **`music_player/`** — **Offline Player App** (companion Spotify-style offline player reading synced downloads via `MusicFetcherLibraryProvider` and `MediaStore` with automatic album & playlist grouping).
3. **`music_player_combined/`** — **Combined App (`Music Player`)** combining both downloading (16-connection `aria2c` + `yt-dlp` + `ffmpeg`, saved strictly inside app-private storage) and full offline playback in a single Android/Web app.

---

## Download Android APKs

Direct downloads from the [latest GitHub Release](https://github.com/Hitarth-Saparia/music_fetcher/releases/latest):

| App | Recommended APK (`arm64-v8a` / Universal) |
| :--- | :--- |
| **Combined App (`music_player_combined`)** — Downloader + Player | [Download `music-player-combined-arm64-v8a.apk`](https://github.com/Hitarth-Saparia/music_fetcher/releases/latest/download/music-player-combined-arm64-v8a.apk) |
| **Downloader Only (`music_fetcher`)** | [Download `music-fetcher-arm64-v8a.apk`](https://github.com/Hitarth-Saparia/music_fetcher/releases/latest/download/music-fetcher-arm64-v8a.apk) |
| **Offline Player Only (`music_player`)** | [Download `music-player.apk`](https://github.com/Hitarth-Saparia/music_fetcher/releases/latest/download/music-player.apk) |

> Browse all versions and `armeabi-v7a` / `universal` APKs on the [Releases page](https://github.com/Hitarth-Saparia/music_fetcher/releases).

---

## Repository Structure

```text
music_fetcher/
├── music_fetcher/                    # App 1: Downloader (Vite + React + TS + Capacitor + Python FastAPI backend)
│   ├── src/                          # Home, Playlist Preview, Queue, Library, Settings
│   ├── components/                   # shadcn/ui primitives + CloudShader
│   ├── android/                      # MusicFetcherPlugin & MusicFetcherLibraryProvider
│   ├── server/                       # Python 3.11 FastAPI backend (yt-dlp + aria2c + mutagen)
│   ├── k8s/                          # Kubernetes manifests
│   ├── Dockerfile                    # Full-stack multi-stage image
│   └── docker-compose.yml            # Single-command Docker deployment on port 8000
├── music_player/                     # App 2: Offline Companion Music Player (Vite + React + TS + Capacitor)
│   ├── src/                          # Home, Search, Library, Playlist, Settings, Mini & Now Playing UI
│   └── android/                      # MusicPlayerPlugin & MusicPlaybackService
├── music_player_combined/            # App 3: All-in-one Downloader + Offline Player
│   ├── src/                          # Combined Home, Search, Library, Fetch, Preview, Queue, Settings
│   ├── components/                   # shadcn/ui primitives
│   └── android/                      # MusicPlayerPlugin + MusicFetcherPlugin (aria2c + in-app storage)
├── README.md
└── LICENSE
```

---

## Features

### 1. Downloader (`music_fetcher/`)
- **Android APK (`arm64-v8a` / `armeabi-v7a`)**: Standalone on-device `yt-dlp` + `ffmpeg`, exporting directly to `Music/music_fetcher/` with `playlist.json` manifests and `MusicFetcherLibraryProvider` sync.
- **iOS / Web / Desktop (Docker & Kubernetes)**: Full-stack container serves both the FastAPI REST API (`aria2c` multi-connection downloads + `mutagen` ID3 tagging) and the installable Mobile PWA.
- **Spotify Lyrics & Clean Filenames**: Fetches synced/plain lyrics via LRCLIB, embeds `USLT` tags, saves `.lrc` sidecars, and includes a track/album/playlist preview picker.

### 2. Offline Player (`music_player/`)
- **100% Offline & Mobile-Ready**: Background `MusicPlaybackService` with `AudioFocus`, lock-screen & notification `MediaStyle` controls.
- **Automatic Album & Playlist Grouping**: Groups downloaded playlists (`playlist.json` / subfolders) and shared ID3 album tracks into Album & Playlist collections while keeping standalone singles separate.
- **Library & Playback Controls**: Custom playlists, Liked Songs, shuffle, repeat (`off` / `all` / `one`), sleep timer, embedded cover art, and embedded `USLT` lyrics viewer behind an edge-to-edge `CloudShader` sky theme.

### 3. Combined App (`music_player_combined/`)
- **All-in-One Experience**: Downloads YouTube/Spotify tracks, albums, and playlists via a built-in `Fetch` tab and immediately syncs them into `Home`, `Search`, and `Your Library`.
- **App-Private Storage**: Saves downloaded MP3s, lyrics, and manifests exclusively inside app-private storage (`files/music_library`) rather than public `Music/` / `Downloads/` folders.
- **High-Speed Engine**: Uses 16-connection native `aria2c` (`-x 16 -s 16`) + pre-warmed `yt-dlp` & `ffmpeg` + IPv4 chunked transfers to match Wi-Fi/mobile bandwidth.

---

## Run Downloader Server via Docker (iOS / Web / Desktop)

```bash
cd music_fetcher
docker compose up -d --build
```

Open `http://<your-computer-ip>:8000` on **iPhone/iPad (Safari -> Share -> Add to Home Screen)**, **Android**, or **Desktop**.

### Deploy on Kubernetes

```bash
cd music_fetcher
docker build -t music-fetcher:latest .
kubectl apply -k k8s/
kubectl -n music-fetcher get pods,svc
```

---

## Build Standalone Android APKs

**Prerequisites:** JDK 21 (required for Gradle 8.11.1), Android SDK, and Node.js.

### App 1: `music_fetcher`
```bash
cd music_fetcher
npm install && npm run build && npx cap sync android
cd android && ./gradlew assembleRelease assembleDebug
```
Outputs: `music_fetcher/android/app/build/outputs/apk/release/app-arm64-v8a-release.apk` (and `armeabi-v7a` / `debug/`).

### App 2: `music_player`
```bash
cd music_player
npm install && npm run build && npx cap sync android
cd android && ./gradlew assembleRelease assembleDebug
```
Outputs: `music_player/android/app/build/outputs/apk/release/app-release.apk` (and `debug/app-debug.apk`).

### App 3: `music_player_combined`
```bash
cd music_player_combined
npm install && npm run build && npx cap sync android
cd android && ./gradlew assembleRelease assembleDebug
```
Outputs: `music_player_combined/android/app/build/outputs/apk/release/app-arm64-v8a-release.apk` (and `armeabi-v7a` / `debug/`).

---

## Development & Tests

```bash
# App 1: music_fetcher frontend + FastAPI backend tests
cd music_fetcher && npm run build && npm test
cd music_fetcher/server && .venv/bin/python -m pytest -v

# App 2: music_player frontend tests
cd music_player && npm run build && npm test

# App 3: music_player_combined frontend tests
cd music_player_combined && npm run build && npm test
```
