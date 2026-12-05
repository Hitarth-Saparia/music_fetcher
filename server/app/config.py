from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DOWNLOADS_DIR = Path(
    os.environ.get("MUSIC_FETCHER_OUTPUT_DIR", str(BASE_DIR / "downloads"))
).resolve()
DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_BITRATES = {"128", "192", "320"}
DEFAULT_QUALITY = "320"

ALLOWED_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "open.spotify.com",
}
