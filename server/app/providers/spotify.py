from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Callable
from urllib.parse import quote

import httpx
from yt_dlp import YoutubeDL

from app.models import TrackItem
from app.providers.youtube import build_yt_opts

ProgressCallback = Callable[[str, int], None]


def _extract_spotify_id(url: str) -> str:
    match = re.search(r"open\.spotify\.com/(?:track|album|playlist)/([A-Za-z0-9]+)", url)
    return match.group(1) if match else "spotify-item"


def _resolve_via_spotdl_cli(url: str, temp_save: Path) -> list[TrackItem]:
    """Try spotdl save to extract rich playlist/album/track items if available."""
    cmd = [
        sys.executable,
        "-m",
        "spotdl",
        "save",
        url,
        "--save-file",
        str(temp_save),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if proc.returncode != 0 or not temp_save.exists():
        return []
    raw = json.loads(temp_save.read_text(encoding="utf-8"))
    items: list[TrackItem] = []
    for entry in raw if isinstance(raw, list) else []:
        if not isinstance(entry, dict):
            continue
        artists = entry.get("artists") or ([entry.get("artist")] if entry.get("artist") else ["Spotify"])
        items.append(
            TrackItem(
                id=str(entry.get("song_id") or entry.get("url") or len(items)),
                title=str(entry.get("name") or "Spotify Track"),
                artist=", ".join(str(a) for a in artists if a),
                duration=int(entry.get("duration") or 0),
                thumbnail=entry.get("cover_url"),
                url=entry.get("url") or url,
            )
        )
    return items


def _resolve_via_oembed(url: str) -> tuple[str | None, str | None, list[TrackItem]]:
    """Fallback metadata resolution via Spotify public oEmbed endpoint."""
    oembed_url = f"https://open.spotify.com/oembed?url={quote(url, safe='')}"
    with httpx.Client(timeout=10.0, follow_redirects=True) as client:
        resp = client.get(oembed_url)
        resp.raise_for_status()
        data = resp.json()

    title = str(data.get("title") or "Spotify Track")
    thumbnail = data.get("thumbnail_url")
    artist = "Spotify"
    if " - " in title:
        parts = title.split(" - ", 1)
        title = parts[0].strip()
        artist = parts[1].strip() or "Spotify"

    item = TrackItem(
        id=_extract_spotify_id(url),
        title=title,
        artist=artist,
        duration=0,
        thumbnail=thumbnail,
        url=url,
    )
    return title, thumbnail, [item]


def resolve_spotify(url: str, scratch_dir: Path | None = None) -> tuple[str | None, str | None, list[TrackItem]]:
    """Resolve Spotify track, album, or playlist metadata."""
    if scratch_dir:
        scratch_dir.mkdir(parents=True, exist_ok=True)
        save_path = scratch_dir / "spotdl_meta.spotdl"
        try:
            items = _resolve_via_spotdl_cli(url, save_path)
            if items:
                return items[0].title if len(items) == 1 else None, items[0].thumbnail, items
        except Exception:
            pass
        finally:
            save_path.unlink(missing_ok=True)

    return _resolve_via_oembed(url)


def build_spotdl_cmd(url: str, output_dir: Path, *, quality: str = "192") -> list[str]:
    """Refactored spotify_audio.py command builder."""
    return [
        sys.executable,
        "-m",
        "spotdl",
        "download",
        url,
        "--output",
        str(output_dir / "{artist} - {title}.{output-ext}"),
        "--format",
        "mp3",
        "--bitrate",
        f"{quality}k",
    ]


def download_spotify(
    url: str,
    output_dir: Path,
    *,
    quality: str = "192",
    embed_art: bool = True,
    item_ids: list[str] | None = None,
    on_progress: ProgressCallback | None = None,
) -> list[tuple[Path, TrackItem]]:
    """Download Spotify track/playlist via spotdl, with YouTube Music search fallback."""
    output_dir.mkdir(parents=True, exist_ok=True)
    _, _, resolved_items = resolve_spotify(url, scratch_dir=output_dir)

    if item_ids:
        selected = set(item_ids)
        targets = [item for item in resolved_items if item.id in selected]
        if not targets:
            targets = resolved_items
    else:
        targets = resolved_items

    if on_progress:
        on_progress("downloading", 25)

    # First attempt refactored spotdl CLI (matching spotify_audio.py)
    try:
        target_urls = [t.url or url for t in targets] if item_ids else [url]
        for target in target_urls:
            cmd = build_spotdl_cmd(target, output_dir, quality=quality)
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            if proc.returncode != 0:
                raise RuntimeError(proc.stderr.strip() or "spotdl exited non-zero")
        mp3s = sorted(output_dir.glob("*.mp3"), key=lambda p: p.stat().st_mtime)
        if mp3s:
            if on_progress:
                on_progress("converting", 82)
            paired: list[tuple[Path, TrackItem]] = []
            for idx, mp3 in enumerate(mp3s):
                meta = targets[idx] if idx < len(targets) else targets[0]
                paired.append((mp3, meta))
            return paired
    except Exception:
        # Clean partial files and fall back to yt-dlp search using resolved artist + title
        for partial in output_dir.glob("*"):
            partial.unlink(missing_ok=True)

    # Fallback: resolve audio from YouTube via yt-dlp query so Spotify links work cleanly
    # even when spotdl API rate-limits or lacks local Spotify OAuth/client credentials.
    results: list[tuple[Path, TrackItem]] = []
    opts = build_yt_opts(output_dir, quality=quality, embed_art=embed_art)
    total = max(1, len(targets))

    with YoutubeDL(opts) as ydl:
        for idx, item in enumerate(targets):
            if on_progress:
                on_progress("downloading", 25 + int((idx / total) * 50))
            query = f"ytsearch1:{item.artist} - {item.title} audio"
            before = set(output_dir.glob("*.mp3"))
            ydl.download([query])
            after = set(output_dir.glob("*.mp3"))
            created = sorted(after - before, key=lambda p: p.stat().st_mtime)
            for mp3_file in created:
                results.append((mp3_file, item))
            if on_progress:
                on_progress("converting", 75 + int(((idx + 1) / total) * 12))

    for leftover in output_dir.glob("*"):
        if leftover.suffix.lower() in {".webp", ".jpg", ".jpeg", ".png", ".part"}:
            leftover.unlink(missing_ok=True)

    return results
