# music_fetcher

Cross-platform **YouTube** and **Spotify** audio downloader for **Android**, **iOS**, and **Web**. Extracts MP3 audio (128 / 192 / 320 kbps) with embedded ID3 tags, cover art, Spotify lyrics (`USLT` + `.lrc`), and file size/duration metadata — running either **standalone on Android** or as a **Docker / Kubernetes full-stack deployment** for all devices.

---

## Features

- **Cross-Device Support**:
  - **Android APK (`arm64-v8a` / `armeabi-v7a`)**: Standalone on-device `yt-dlp` + `aria2c` (multi-connection segmented downloads) + `ffmpeg`, exporting directly to `Music/music_fetcher/<Song Name>.mp3` via `MediaStore`.
  - **iOS / Web / Desktop (Docker & Kubernetes)**: Full-stack container serves both the REST API and the installable Mobile PWA (auto-connects to its own host URL; supports iOS Safari *Add to Home Screen* and direct MP3 file saving).
- **Fast Multi-Connection Downloads**: Uses `aria2c` (`-x 8 -s 8`) + concurrent playlist workers (up to 4 tracks in parallel) + fast multi-threaded `ffmpeg` MP3 encoding + fast embed-first Spotify resolution.
- **Spotify Lyrics & Clean Filenames**: Outputs `<Song Name>.mp3` (without random video IDs), fetches synced/plain lyrics via LRCLIB, embeds `USLT` ID3 lyrics, saves `.lrc` files, and includes an in-app Lyrics viewer.
- **Download History & Sizes**: Shows audio file sizes and durations across Playlist Preview (estimated `~`), Queue (`Done`), and Download History (`Library`), with expandable Album/Playlist collection cards.
- **CloudShader WebGL Backdrop**: Animated volumetric cloud sky in light and dark themes behind frosted-glass UI cards.

---

## Repository Structure

```text
music_fetcher/
├── Dockerfile                    # Full-stack multi-stage image (Vite PWA + FastAPI + aria2c + ffmpeg)
├── docker-compose.yml            # Single-command Docker deployment on port 8000
├── k8s/                          # Kubernetes manifests (Namespace, PVC, Deployment, Service, Ingress)
├── app/                          # Vite + React + TypeScript + Tailwind + shadcn/ui + Capacitor app
│   ├── components/ui/            # shadcn/ui primitives + CloudShader & GradientWave
│   ├── public/                   # PWA manifest + app icons
│   ├── src/                      # App screens, Zustand store, hooks, API bridge
│   └── android/                  # Capacitor Android project + MusicFetcherPlugin.java
├── server/                       # Python 3.11 FastAPI backend (yt-dlp + aria2c + mutagen)
├── DESIGN_TOKENS.md              # Extracted Stitch design tokens
└── stitch_music_fetcher_app_ui/  # Stitch UI reference exports
```

---

## Run on Any Device via Docker (Recommended for iOS & Web)

```bash
docker compose up -d --build
```

Open `http://<your-computer-ip>:8000` on **iPhone/iPad (Safari -> Share -> Add to Home Screen)**, **Android**, or **Desktop**. The web app automatically points to the container origin, and downloaded MP3s persist in the `music_fetcher_data` volume.

---

## Deploy on Kubernetes

```bash
# Build the image (or push to your container registry and update k8s/deployment.yaml)
docker build -t music-fetcher:latest .

# Deploy Namespace, PVC, Deployment, Service, and Ingress
kubectl apply -k k8s/
kubectl -n music-fetcher get pods,svc
```

Job metadata snapshots are persisted alongside downloaded files (`job.json` inside `MUSIC_FETCHER_OUTPUT_DIR`), and `nginx` Ingress timeouts are configured (`300s`) for large playlists.

---

## Build Standalone Android APK

**Prerequisites:** JDK 21 (recommended for Gradle 8.11.1), Android SDK, and Node.js.

```bash
cd app
npm install
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

ABI-split outputs:
- `app/android/app/build/outputs/apk/debug/app-arm64-v8a-debug.apk`
- `app/android/app/build/outputs/apk/debug/app-armeabi-v7a-debug.apk`

Install over ADB:

```bash
adb install -r app/android/app/build/outputs/apk/debug/app-arm64-v8a-debug.apk
```

---

## Native iOS (Capacitor) Note

To build a native iOS Xcode wrapper in addition to the Docker/K8s iOS PWA, install [CocoaPods](https://capacitorjs.com/docs/getting-started/environment-setup#homebrew) on macOS and run:

```bash
cd app
npx cap add ios
npx cap sync ios
npx cap open ios
```

Point **Settings -> Backend server URL** in the iOS app to your Docker or Kubernetes host URL (or `http://localhost:8000` in iOS Simulator).

---

## Development & Tests

```bash
# Frontend build + Vitest
cd app && npm run build && npm test

# Backend tests
cd server && .venv/bin/pytest -v
```
