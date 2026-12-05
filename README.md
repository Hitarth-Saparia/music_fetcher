# music_fetcher

Mobile and web audio downloader for **YouTube** and **Spotify** tracks, albums, and playlists. Extracts MP3 audio (128 / 192 / 320 kbps) with embedded ID3 tags and cover art, includes an in-app library player, and runs either **standalone on Android** (no server or USB cable required) or backed by a **Python FastAPI** service.

---

## Features

- **Link Auto-Detection**: Paste any `youtube.com`, `youtu.be`, or `open.spotify.com` URL (single track, album, or playlist) with automatic source and type detection.
- **Two Execution Modes** (switchable in **Settings**):
  - **On-Device (Android APK default)**: Runs `yt-dlp` and `ffmpeg` directly on Android via `youtubedl-android` inside `MusicFetcherPlugin`, saving MP3s to `Music/music_fetcher` via `MediaStore` — no computer or backend server needed.
  - **Remote Server**: Connects to the FastAPI backend (`server/`) over HTTP for Web, iOS, or desktop-hosted downloads.
- **Playlist Preview**: Inspect tracks with thumbnails and durations, select/deselect individual items, and batch-download.
- **Live Queue**: Track progress (`Queued`, `Downloading`, `Converting`, `Tagging`, `Done`, `Failed`), retry failed jobs, or remove items.
- **Library & Playback**: Displays track duration and file size (`KB`/`MB`), provides an in-app HTML5 `<audio>` player with a persistent mini-player bar, and supports native sharing (`@capacitor/share`).
- **Frosted-Glass UI & Animated Wave**: Built from the Stitch design tokens (`DESIGN_TOKENS.md`) with light/dark themes, a fixed WebGL `<GradientWave />` background, and automatic static gradient fallback for reduced motion or unsupported WebGL contexts.

---

## Repository Structure

```text
music_fetcher/
├── app/                          # React + TypeScript + Vite + Tailwind + shadcn/ui + Capacitor app
│   ├── components/ui/            # shadcn/ui primitives + WebGL GradientWave
│   ├── src/
│   │   ├── api/                  # Backend HTTP client & native Capacitor bridge
│   │   ├── components/           # AppShell, WaveBackground, SourceBadge
│   │   ├── features/             # Home, PlaylistPreview, Queue, Library, Settings screens
│   │   ├── hooks/                # Audio player, job polling, theme & app lifecycle hooks
│   │   ├── lib/                  # Link detector, formatters, haptics, utils
│   │   └── store/                # Persisted Zustand app state
│   └── android/                  # Capacitor Android project + MusicFetcherPlugin.java
├── server/                       # Python 3.11 FastAPI backend (yt-dlp + spotdl + mutagen)
├── stitch_music_fetcher_app_ui/  # Exported Google Stitch UI references & design system
├── DESIGN_TOKENS.md              # Extracted color, typography, spacing, and glass tokens
├── yt_audio.py                   # Original standalone YouTube CLI script
└── spotify_audio.py              # Original standalone Spotify CLI script
```

---

## Frontend Development (`app/`)

```bash
cd app
npm install
npm run dev       # Start Vite dev server
npm run build     # Type-check (tsc -b) and build production bundle
npm test          # Run Vitest unit & component test suite
```

---

## Building the Standalone Android APK

**Prerequisites:** JDK 21 (recommended for Gradle 8.11.1), Android SDK, and Node.js.

```bash
cd app
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

ABI splits are enabled in `app/android/app/build.gradle` to keep APK sizes small:
- `app/android/app/build/outputs/apk/debug/app-arm64-v8a-debug.apk` — modern 64-bit Android phones (`arm64-v8a`)
- `app/android/app/build/outputs/apk/debug/app-armeabi-v7a-debug.apk` — older 32-bit Android devices

Install on a connected phone or emulator:

```bash
adb install -r app/android/app/build/outputs/apk/debug/app-arm64-v8a-debug.apk
```

---

## Optional Python Backend (`server/`)

Needed only when running in **Server** execution mode (web browser, iOS Simulator, or offloading downloads to another machine). See [server/README.md](server/README.md) for full details.

```bash
cd server
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Run backend tests:

```bash
cd server
.venv/bin/pytest -v
```

### API Endpoints
- `GET /health` — Health check
- `POST /resolve` — Resolve URL metadata `{ "url": "..." }`
- `POST /download` — Enqueue download `{ "url", "quality", "embed_art", "item_ids?" }` -> `{ "job_id" }`
- `GET /jobs/{job_id}` — Poll job status, progress, and output file metadata (`duration`, `size_bytes`, `download_url`)
- `GET /files/{job_id}/{filename}` — Stream tagged MP3

---

## License

See [LICENSE](LICENSE).
