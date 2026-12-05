from __future__ import annotations

from pathlib import Path
from typing import Any, Callable
from yt_dlp import YoutubeDL

from app.models import TrackItem

ProgressCallback = Callable[[str, int], None]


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


def resolve_youtube(url: str) -> tuple[str | None, str | None, list[TrackItem]]:
    """Extract track or playlist metadata using yt-dlp without downloading audio."""
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": "in_playlist",
        "noplaylist": False,
        "ignoreerrors": True,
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
            if isinstance(entry, dict) and entry.get("title") != "[Deleted video]"
        ]
        collection_title = info.get("title")
        collection_thumb = _pick_thumbnail(info) or (items[0].thumbnail if items else None)
        return collection_title, collection_thumb, items

    single = _entry_to_track(info, url)
    return single.title, single.thumbnail, [single]


def build_yt_opts(
    output_dir: Path,
    *,
    quality: str = "192",
    embed_art: bool = True,
    progress_hook: Callable[[dict[str, Any]], None] | None = None,
    postprocessor_hook: Callable[[dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    """Refactored yt_audio.py options builder for importable server jobs."""
    postprocessors: list[dict[str, Any]] = [
        {
            "key": "FFmpegExtractAudio",
            "preferredcodec": "mp3",
            "preferredquality": quality,
        },
        {"key": "FFmpegMetadata"},
    ]
    if embed_art:
        postprocessors.append({"key": "EmbedThumbnail"})

    opts: dict[str, Any] = {
        "format": "bestaudio/best",
        "outtmpl": str(output_dir / "%(id)s-%(title).80s.%(ext)s"),
        "noplaylist": False,
        "ignoreerrors": True,
        "writethumbnail": embed_art,
        "quiet": True,
        "no_warnings": True,
        "restrictfilenames": True,
        "postprocessors": postprocessors,
    }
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
) -> list[tuple[Path, TrackItem]]:
    """Download one or more YouTube items as MP3 files."""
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

    def _progress_hook(d: dict[str, Any]) -> None:
        if not on_progress:
            return
        status = d.get("status")
        if status == "downloading":
            downloaded = d.get("downloaded_bytes") or 0
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            frag_idx = d.get("fragment_index") or 0
            frag_cnt = d.get("fragment_count") or 0
            if total > 0:
                item_pct = downloaded / total
            elif frag_cnt > 0:
                item_pct = frag_idx / frag_cnt
            else:
                item_pct = 0.35
            overall = int(((completed_count + item_pct * 0.7) / total_targets) * 75) + 10
            on_progress("downloading", min(82, max(10, overall)))
        elif status == "finished":
            on_progress("converting", min(88, 70 + int((completed_count + 1) / total_targets * 18)))

    def _pp_hook(d: dict[str, Any]) -> None:
        if on_progress and d.get("status") == "started":
            on_progress("converting", 85)

    opts = build_yt_opts(
        output_dir,
        quality=quality,
        embed_art=embed_art,
        progress_hook=_progress_hook,
        postprocessor_hook=_pp_hook,
    )

    results: list[tuple[Path, TrackItem]] = []
    with YoutubeDL(opts) as ydl:
        for item in targets:
            target_url = item.url or f"https://www.youtube.com/watch?v={item.id}"
            before = set(output_dir.glob("*.mp3"))
            ydl.download([target_url])
            after = set(output_dir.glob("*.mp3"))
            created = sorted(after - before, key=lambda p: p.stat().st_mtime)
            for mp3_file in created:
                results.append((mp3_file, item))
            completed_count += 1

    # Remove leftover thumbnail files created by yt-dlp
    for leftover in output_dir.glob("*"):
        if leftover.suffix.lower() in {".webp", ".jpg", ".jpeg", ".png", ".part"}:
            leftover.unlink(missing_ok=True)

    return results
