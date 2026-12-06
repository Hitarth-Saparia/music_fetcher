from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import json
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path
from typing import Any, Callable
from urllib.parse import quote

import httpx
from yt_dlp import YoutubeDL

from app.models import TrackItem
from app.providers.youtube import build_yt_opts, resolve_unique_path, sanitize_filename

ProgressCallback = Callable[[str, int], None]


def _extract_spotify_id(url: str) -> str:
    match = re.search(r"open\.spotify\.com/(?:intl-[a-z-]+/)?(?:track|album|playlist)/([A-Za-z0-9]+)", url)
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


def _resolve_via_embed(url: str, fallback_title: str | None = None, fallback_thumb: str | None = None) -> tuple[str | None, str | None, list[TrackItem]] | None:
    """Resolve track, album, or playlist items from Spotify embed __NEXT_DATA__."""
    match = re.search(r"open\.spotify\.com/(?:intl-[a-z-]+/)?(track|album|playlist)/([A-Za-z0-9]+)", url)
    if not match:
        return None
    kind, embed_id = match.group(1).lower(), match.group(2)
    embed_url = f"https://open.spotify.com/embed/{kind}/{embed_id}"
    try:
        with httpx.Client(timeout=12.0, follow_redirects=True) as client:
            resp = client.get(embed_url)
            resp.raise_for_status()
        next_match = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', resp.text, re.S)
        if not next_match:
            return None
        root = json.loads(next_match.group(1))
        entity: dict[str, Any] = (
            root.get("props", {})
            .get("pageProps", {})
            .get("state", {})
            .get("data", {})
            .get("entity", {})
        )
        if not isinstance(entity, dict) or not entity:
            return None

        entity_name = str(entity.get("title") or entity.get("name") or fallback_title or "Spotify Track")
        if kind == "track":
            artists_list = entity.get("artists") or []
            artist_names = [str(a.get("name")).strip() for a in artists_list if isinstance(a, dict) and a.get("name")]
            artist = ", ".join(artist_names) or str(entity.get("subtitle") or "Spotify").replace("\u00a0", " ").strip()
            dur_sec = max(0, round(float(entity.get("duration") or 0) / 1000.0))
            return entity_name, fallback_thumb, [
                TrackItem(
                    id=embed_id,
                    title=entity_name,
                    artist=artist or "Spotify",
                    duration=dur_sec,
                    thumbnail=fallback_thumb,
                    url=url,
                )
            ]

        track_list = entity.get("trackList") or []
        items: list[TrackItem] = []
        album_tag = entity_name if kind == "album" else None
        for idx, t in enumerate(track_list):
            if not isinstance(t, dict):
                continue
            t_title = str(t.get("title") or f"Track {idx + 1}")
            t_artist = str(t.get("subtitle") or "Spotify").replace("\u00a0", " ").strip()
            dur_sec = max(0, round(float(t.get("duration") or 0) / 1000.0))
            uri = str(t.get("uri") or f"sp-{idx}")
            t_id = uri.rsplit(":", 1)[-1] if ":" in uri else uri
            items.append(
                TrackItem(
                    id=t_id,
                    title=t_title,
                    artist=t_artist or "Spotify",
                    duration=dur_sec,
                    thumbnail=fallback_thumb,
                    url=url,
                    album=album_tag,
                )
            )
        if items:
            return entity_name, fallback_thumb, items
    except Exception:
        return None
    return None


def _resolve_via_oembed(url: str) -> tuple[str | None, str | None, list[TrackItem]]:
    """Fallback metadata resolution via Spotify public oEmbed endpoint."""
    oembed_url = f"https://open.spotify.com/oembed?url={quote(url, safe='')}"
    with httpx.Client(timeout=10.0, follow_redirects=True) as client:
        resp = client.get(oembed_url)
        resp.raise_for_status()
        data = resp.json()

    title = str(data.get("title") or "Spotify Track")
    thumbnail = data.get("thumbnail_url")

    embed_resolved = _resolve_via_embed(url, fallback_title=title, fallback_thumb=thumbnail)
    if embed_resolved:
        return embed_resolved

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


def _extract_lrclib_pair(payload: dict[str, Any]) -> tuple[str | None, str | None]:
    plain = str(payload.get("plainLyrics") or "").strip() or None
    synced = str(payload.get("syncedLyrics") or "").strip() or None
    if not plain and synced:
        plain = re.sub(r"\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*", "", synced).strip() or None
    return plain, synced


def fetch_spotify_lyrics(title: str, artist: str, duration: int = 0) -> tuple[str | None, str | None]:
    """Fetch plain and synced (.lrc) lyrics from LRCLIB for a Spotify track."""
    clean_title = (title or "").strip()
    if not clean_title:
        return None, None
    primary_artist = (artist or "").split(",")[0].strip()
    if primary_artist.lower() in {"spotify", "unknown"}:
        primary_artist = ""

    try:
        with httpx.Client(timeout=10.0, follow_redirects=True) as client:
            if primary_artist:
                params: dict[str, str | int] = {"track_name": clean_title, "artist_name": primary_artist}
                if duration > 0:
                    params["duration"] = duration
                resp = client.get("https://lrclib.net/api/get", params=params)
                if resp.status_code != 200 and duration > 0:
                    resp = client.get(
                        "https://lrclib.net/api/get",
                        params={"track_name": clean_title, "artist_name": primary_artist},
                    )
                if resp.status_code == 200:
                    pair = _extract_lrclib_pair(resp.json())
                    if pair[0] or pair[1]:
                        return pair

            query = f"{primary_artist} {clean_title}".strip()
            search_resp = client.get("https://lrclib.net/api/search", params={"q": query})
            if search_resp.status_code == 200:
                candidates = search_resp.json()
                if isinstance(candidates, list):
                    for candidate in candidates:
                        if isinstance(candidate, dict):
                            pair = _extract_lrclib_pair(candidate)
                            if pair[0] or pair[1]:
                                return pair
    except Exception:
        return None, None
    return None, None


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
        str(output_dir / "{title}.{output-ext}"),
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
    total = max(1, len(targets))
    completed = 0
    progress_lock = threading.Lock()
    file_lock = threading.Lock()
    ordered_results: list[tuple[Path, TrackItem] | None] = [None] * total

    def _download_fallback_one(idx: int, item: TrackItem) -> None:
        nonlocal completed
        stage_dir = output_dir / f".stage_{idx}"
        shutil.rmtree(stage_dir, ignore_errors=True)
        stage_dir.mkdir(parents=True, exist_ok=True)
        try:
            opts = build_yt_opts(stage_dir, quality=quality, embed_art=embed_art)
            query = f"ytsearch1:{item.artist} - {item.title} audio"
            with YoutubeDL(opts) as ydl:
                ydl.download([query])
            created = sorted(stage_dir.glob("*.mp3"), key=lambda p: p.stat().st_mtime)
            base_name = sanitize_filename(item.title, f"Track {idx + 1}")
            if created:
                with file_lock:
                    final_path = resolve_unique_path(output_dir, base_name, ".mp3")
                    shutil.move(str(created[0]), str(final_path))
                ordered_results[idx] = (final_path, item)
        except Exception:
            if total == 1:
                raise
        finally:
            shutil.rmtree(stage_dir, ignore_errors=True)
            with progress_lock:
                completed += 1
                if on_progress:
                    pct = 25 + int((completed / total) * 62)
                    on_progress("downloading" if completed < total else "converting", min(87, pct))

    with ThreadPoolExecutor(max_workers=min(4, total)) as pool:
        futures = [pool.submit(_download_fallback_one, idx, item) for idx, item in enumerate(targets)]
        for fut in futures:
            fut.result()

    return [pair for pair in ordered_results if pair is not None]
