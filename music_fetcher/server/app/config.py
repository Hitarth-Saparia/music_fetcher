from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DOWNLOADS_DIR = Path(
    os.environ.get("MUSIC_FETCHER_OUTPUT_DIR", str(BASE_DIR / "downloads"))
).resolve()
DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)

_default_static = BASE_DIR / "static"
_repo_dist = BASE_DIR.parent / "app" / "dist"
STATIC_DIR = Path(
    os.environ.get(
        "MUSIC_FETCHER_STATIC_DIR",
        str(_default_static if _default_static.is_dir() else _repo_dist),
    )
).resolve()

ALLOWED_BITRATES = {"m4a", "128", "192", "320"}
DEFAULT_QUALITY = "m4a"

ALLOWED_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "open.spotify.com",
}
