from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import json
import re
import shutil
import threading
from pathlib import Path
from typing import Any, Callable
from urllib.parse import quote
import urllib.request
from yt_dlp import YoutubeDL

from app.models import TrackItem

ProgressCallback = Callable[[str, int], None]


def sanitize_filename(raw: str | None, fallback: str = "Audio Track") -> str:
    """Return a clean human-readable song filename without filesystem-unsafe characters."""
    source = (raw or "").strip() or fallback
    cleaned = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", source)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if not cleaned:
        cleaned = fallback
    return cleaned[:100].strip() or fallback


def resolve_unique_path(directory: Path, base_name: str, ext: str) -> Path:
    """Return a non-colliding file path `<base_name><ext>` inside `directory`."""
    candidate = directory / f"{base_name}{ext}"
    counter = 2
    while candidate.exists():
        candidate = directory / f"{base_name} ({counter}){ext}"
        counter += 1
    return candidate


def _pick_thumbnail(entry: dict[str, Any]) -> str | None:
    thumb = entry.get("thumbnail")
    if isinstance(thumb, str) and thumb:
        return thumb
    thumbs = entry.get("thumbnails")
    if isinstance(thumbs, list) and thumbs:
        last = thumbs[-1]
        if isinstance(last, dict):
            return last.get("url")
    return None


def _entry_to_track(entry: dict[str, Any], fallback_url: str) -> TrackItem:
    video_id = str(entry.get("id") or "unknown")
    title = str(entry.get("title") or "Untitled Track")
    artist = str(
        entry.get("artist")
        or entry.get("uploader")
        or entry.get("channel")
        or "YouTube"
    )
    duration = int(entry.get("duration") or 0)
    webpage = entry.get("webpage_url") or entry.get("url") or fallback_url
    if isinstance(webpage, str) and not webpage.startswith("http"):
        webpage = f"https://www.youtube.com/watch?v={video_id}"
    return TrackItem(
        id=video_id,
        title=title,
        artist=artist,
        duration=max(0, duration),
        thumbnail=_pick_thumbnail(entry),
        url=str(webpage),
    )


def _extract_youtube_video_id(url: str) -> str | None:
    if "list=" in url:
        return None
    for pat in (
        r"youtu\.be/([A-Za-z0-9_-]{11})",
        r"[?&]v=([A-Za-z0-9_-]{11})",
        r"youtube\.com/(?:shorts|live|embed)/([A-Za-z0-9_-]{11})",
    ):
        m = re.search(pat, url)
        if m:
            return m.group(1)
    return None


def resolve_youtube(url: str) -> tuple[str | None, str | None, list[TrackItem]]:
    """Extract track or playlist metadata quickly (oEmbed fast path for single videos, yt-dlp for playlists)."""
    video_id = _extract_youtube_video_id(url)
    if video_id:
        watch_url = f"https://www.youtube.com/watch?v={video_id}"
        try:
            req = urllib.request.Request(
                f"https://www.youtube.com/oembed?url={quote(watch_url, safe='')}&format=json",
                headers={"User-Agent": "Mozilla/5.0"},
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                if 200 <= resp.status < 300:
                    data = json.loads(resp.read(1024 * 1024).decode("utf-8"))
                    title = str(data.get("title") or "YouTube Audio")
                    artist = str(data.get("author_name") or "YouTube")
                    thumb = str(
                        data.get("thumbnail_url")
                        or f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
                    )
                    item = TrackItem(
                        id=video_id,
                        title=title,
                        artist=artist,
                        duration=0,
                        thumbnail=thumb,
                        url=watch_url,
                    )
                    return title, thumb, [item]
        except Exception:
            pass

    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": "in_playlist",
        "noplaylist": False,
        "playlistend": 100,
        "socket_timeout": 10,
        "ignoreerrors": True,
        "writesubtitles": False,
        "writeautomaticsub": False,
        "extractor_args": {"youtube": {"player_client": ["android_vr", "tv"]}},
    }
    with YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=False)

    if not info:
        raise ValueError("Could not resolve YouTube URL.")

    entries = info.get("entries")
    if entries is not None:
        items = [
            _entry_to_track(entry, url)
            for entry in entries
            if isinstance(entry, dict)
            and entry.get("title")
            not in {"[Deleted video]", "[Private video]", "[Unavailable video]"}
        ]
        if not items:
            raise ValueError("No downloadable tracks found in this playlist.")
        collection_title = info.get("title")
        collection_thumb = _pick_thumbnail(info) or (items[0].thumbnail if items else None)
        return collection_title, collection_thumb, items

    single = _entry_to_track(info, url)
    return single.title, single.thumbnail, [single]


def build_yt_opts(
    output_dir: Path,
    *,
    quality: str = "m4a",
    embed_art: bool = True,
    progress_hook: Callable[[dict[str, Any]], None] | None = None,
    postprocessor_hook: Callable[[dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    """Refactored yt_audio.py options builder for importable server jobs."""
    is_m4a = str(quality).lower() == "m4a"
    extract_pp: dict[str, Any] = {
        "key": "FFmpegExtractAudio",
        "preferredcodec": "m4a" if is_m4a else "mp3",
    }
    if not is_m4a:
        extract_pp["preferredquality"] = quality

    postprocessors: list[dict[str, Any]] = [
        extract_pp,
        {"key": "FFmpegMetadata"},
    ]
    if embed_art:
        postprocessors.append({"key": "EmbedThumbnail"})

    opts: dict[str, Any] = {
        "format": "bestaudio[ext=m4a]/bestaudio/best",
        "outtmpl": str(output_dir / "track.%(ext)s"),
        "noplaylist": True,
        "ignoreerrors": True,
        "writethumbnail": embed_art,
        "writesubtitles": False,
        "writeautomaticsub": False,
        "concurrent_fragment_downloads": 4,
        "http_chunk_size": 10485760,
        "buffersize": 131072,
        "socket_timeout": 10,
        "retries": 2,
        "fragment_retries": 2,
        "quiet": True,
        "no_warnings": True,
        "extractor_args": {"youtube": {"player_client": ["android_vr", "tv", "web_safari"]}},
        "postprocessors": postprocessors,
    }
    if not is_m4a:
        opts["postprocessor_args"] = {"ExtractAudio": ["-threads", "2", "-compression_level", "5"]}
    if progress_hook:
        opts["progress_hooks"] = [progress_hook]
    if postprocessor_hook:
        opts["postprocessor_hooks"] = [postprocessor_hook]
    return opts


def download_youtube(
    url: str,
    output_dir: Path,
    *,
    quality: str = "192",
    embed_art: bool = True,
    item_ids: list[str] | None = None,
    on_progress: ProgressCallback | None = None,
    on_counts: Callable[[int, int], None] | None = None,
    on_track_progress: Callable[[list[dict[str, object]]], None] | None = None,
    is_cancelled: Callable[[], bool] | None = None,
) -> list[tuple[Path, TrackItem]]:
    """Download one or more YouTube items as audio files."""
    output_dir.mkdir(parents=True, exist_ok=True)
    _, _, resolved_items = resolve_youtube(url)

    if item_ids:
        selected = set(item_ids)
        targets = [item for item in resolved_items if item.id in selected]
        if not targets:
            raise ValueError("None of the selected track IDs matched this URL.")
    else:
        targets = resolved_items

    total_targets = max(1, len(targets))
    completed_count = 0
    if on_counts:
        on_counts(0, total_targets)
    track_progress = [0] * total_targets
    track_statuses = ["queued"] * total_targets
    progress_lock = threading.Lock()
    file_lock = threading.Lock()
    ordered_results: list[tuple[Path, TrackItem] | None] = [None] * total_targets

    def _emit_aggregate(stage: str) -> None:
        if on_track_progress and total_targets > 1:
            on_track_progress([
                {
                    "id": targets[i].id,
                    "title": targets[i].title,
                    "artist": targets[i].artist,
                    "status": track_statuses[i],
                    "progress": track_progress[i],
                }
                for i in range(total_targets)
            ])
        if not on_progress:
            return
        avg_pct = sum(track_progress) / total_targets
        overall = min(90, max(8, 8 + round(avg_pct * 0.82)))
        on_progress(stage, overall)

    def _download_one(idx: int, item: TrackItem) -> None:
        if is_cancelled and is_cancelled():
            return
        stage_dir = output_dir / f".stage_{idx}"
        shutil.rmtree(stage_dir, ignore_errors=True)
        stage_dir.mkdir(parents=True, exist_ok=True)

        def _progress_hook(d: dict[str, Any]) -> None:
            status = d.get("status")
            if status == "downloading":
                downloaded = d.get("downloaded_bytes") or 0
                total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
                frag_idx = d.get("fragment_index") or 0
                frag_cnt = d.get("fragment_count") or 0
                if total > 0:
                    ratio = min(1.0, max(0.0, downloaded / total))
                elif frag_cnt > 0:
                    ratio = min(1.0, max(0.0, frag_idx / frag_cnt))
                else:
                    ratio = 0.25
                pct = min(78, max(track_progress[idx], round(ratio * 78)))
                with progress_lock:
                    if pct > track_progress[idx]:
                        track_progress[idx] = pct
                    track_statuses[idx] = "downloading"
                    _emit_aggregate("downloading")
            elif status == "finished":
                with progress_lock:
                    if track_progress[idx] < 80:
                        track_progress[idx] = 80
                    track_statuses[idx] = "converting"
                    _emit_aggregate("converting")

        def _pp_hook(d: dict[str, Any]) -> None:
            if d.get("status") == "started":
                with progress_lock:
                    if track_progress[idx] < 86:
                        track_progress[idx] = 86
                    track_statuses[idx] = "converting"
                    _emit_aggregate("converting")

        try:
            opts = build_yt_opts(
                stage_dir,
                quality=quality,
                embed_art=embed_art,
                progress_hook=_progress_hook,
                postprocessor_hook=_pp_hook,
            )
            target_url = item.url or f"https://www.youtube.com/watch?v={item.id}"
            with YoutubeDL(opts) as ydl:
                ydl.download([target_url])
            created = sorted(
                (p for p in stage_dir.iterdir() if p.is_file() and p.suffix.lower() in {".m4a", ".mp3"}),
                key=lambda p: p.stat().st_mtime,
            )
            base_name = sanitize_filename(item.title, f"Track {idx + 1}")
            if created:
                src_file = created[0]
                ext = src_file.suffix.lower() if src_file.suffix.lower() in {".m4a", ".mp3"} else ".mp3"
                with file_lock:
                    final_path = resolve_unique_path(output_dir, base_name, ext)
                    shutil.move(str(src_file), str(final_path))
                ordered_results[idx] = (final_path, item)
                with progress_lock:
                    nonlocal completed_count
                    completed_count += 1
                    track_statuses[idx] = "done"
                    if on_counts:
                        on_counts(completed_count, total_targets)
        except Exception:
            with progress_lock:
                track_statuses[idx] = "failed"
            if total_targets == 1:
                raise
        finally:
            shutil.rmtree(stage_dir, ignore_errors=True)
            with progress_lock:
                track_progress[idx] = 100
                if track_statuses[idx] not in {"done", "failed"}:
                    track_statuses[idx] = "done"
                _emit_aggregate("converting")

    with ThreadPoolExecutor(max_workers=min(4, total_targets)) as pool:
        futures = [pool.submit(_download_one, idx, item) for idx, item in enumerate(targets)]
        for fut in futures:
            fut.result()

    return [pair for pair in ordered_results if pair is not None]
