# music_fetcher Backend (FastAPI + Python 3.11)

REST API for resolving YouTube/Spotify track, album, and playlist links and converting audio to tagged MP3s with embedded cover art.

## Prerequisites
- Python 3.11+
- `ffmpeg` installed on `PATH`

## Local Setup
```bash
cd server
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

## Endpoints
- `GET /health` — health check
- `POST /resolve` — `{ "url": "..." }` -> `{ "source", "type", "title", "thumbnail", "items": [...] }`
- `POST /download` — `{ "url": "...", "quality": "320", "embed_art": true, "item_ids": [...] }` -> `{ "job_id": "..." }`
- `GET /jobs/{job_id}` — `{ "job_id", "status", "progress", "error?", "files": [...] }`
- `GET /files/{job_id}/{filename}` — streams the tagged MP3

## Mobile Dev URLs
- **Android Emulator**: `http://10.0.2.2:8000`
- **iOS Simulator / Web**: `http://localhost:8000`

## Docker
```bash
docker build -t music-fetcher-server .
docker run -p 8000:8000 music-fetcher-server
```
