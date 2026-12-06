from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import threading
import uuid
from pathlib import Path
from typing import Literal
from urllib.parse import quote

from mutagen.mp3 import MP3

from app.config import DOWNLOADS_DIR
from app.models import JobStatus, JobStatusResponse, OutputFile, TrackItem
from app.providers.spotify import download_spotify, fetch_spotify_lyrics
from app.providers.youtube import download_youtube
from app.tagging import tag_mp3
from app.validation import validate_music_url


class JobManager:
    """Thread-safe in-memory job state store."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: dict[str, JobStatusResponse] = {}

    def create_job(
        self,
        *,
        source: Literal["youtube", "spotify"],
        quality: str,
    ) -> str:
        job_id = uuid.uuid4().hex[:12]
        with self._lock:
            self._jobs[job_id] = JobStatusResponse(
                job_id=job_id,
                status="queued",
                progress=0,
                source=source,
                quality=quality,
            )
        return job_id

    def update_job(
        self,
        job_id: str,
        *,
        status: JobStatus | None = None,
        progress: int | None = None,
        error: str | None = None,
        files: list[OutputFile] | None = None,
    ) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return
            data = job.model_dump()
            if status is not None:
                data["status"] = status
            if progress is not None:
                data["progress"] = max(0, min(100, progress))
            if error is not None:
                data["error"] = error
            if files is not None:
                data["files"] = files
            self._jobs[job_id] = JobStatusResponse(**data)

    def get_job(self, job_id: str) -> JobStatusResponse | None:
        with self._lock:
            return self._jobs.get(job_id)

    def run_download_job(
        self,
        job_id: str,
        *,
        url: str,
        quality: str,
        embed_art: bool,
        item_ids: list[str] | None,
    ) -> None:
        try:
            parsed = validate_music_url(url)
            job_dir = DOWNLOADS_DIR / job_id
            job_dir.mkdir(parents=True, exist_ok=True)

            self.update_job(job_id, status="downloading", progress=8)

            def _on_progress(stage: str, pct: int) -> None:
                valid_stage: JobStatus = (
                    stage if stage in {"queued", "downloading", "converting", "tagging", "done", "failed"} else "downloading"
                )  # type: ignore[assignment]
                self.update_job(job_id, status=valid_stage, progress=pct)

            if parsed.source == "youtube":
                downloaded = download_youtube(
                    parsed.url,
                    job_dir,
                    quality=quality,
                    embed_art=embed_art,
                    item_ids=item_ids,
                    on_progress=_on_progress,
                )
            else:
                downloaded = download_spotify(
                    parsed.url,
                    job_dir,
                    quality=quality,
                    embed_art=embed_art,
                    item_ids=item_ids,
                    on_progress=_on_progress,
                )

            if not downloaded:
                raise RuntimeError("No audio files were produced for this URL.")

            self.update_job(job_id, status="tagging", progress=92)

            def _tag_one(pair: tuple[Path, TrackItem]) -> OutputFile:
                mp3_path, item = pair
                duration = _extract_mp3_duration(mp3_path) or item.duration
                plain_lyrics: str | None = None
                synced_lyrics: str | None = None
                lrc_filename: str | None = None
                if source == "spotify":
                    plain_lyrics, synced_lyrics = fetch_spotify_lyrics(
                        item.title, item.artist, duration
                    )
                readable_lyrics = plain_lyrics or synced_lyrics
                tag_mp3(
                    mp3_path,
                    title=item.title,
                    artist=item.artist,
                    album=item.album,
                    cover_url=item.thumbnail,
                    embed_art=embed_art,
                    lyrics=readable_lyrics,
                )
                lrc_content = synced_lyrics or plain_lyrics
                if lrc_content:
                    lrc_path = mp3_path.with_suffix(".lrc")
                    lrc_path.write_text(lrc_content, encoding="utf-8")
                    lrc_filename = lrc_path.name
                size_bytes = mp3_path.stat().st_size if mp3_path.is_file() else 0
                return OutputFile(
                    filename=mp3_path.name,
                    title=item.title,
                    artist=item.artist,
                    duration=duration,
                    size_bytes=size_bytes,
                    thumbnail=item.thumbnail,
                    download_url=f"/files/{job_id}/{quote(mp3_path.name)}",
                    lyrics=readable_lyrics,
                    lyrics_filename=lrc_filename,
                )

            with ThreadPoolExecutor(max_workers=min(4, max(1, len(downloaded)))) as pool:
                output_files = list(pool.map(_tag_one, downloaded))

            self.update_job(job_id, status="done", progress=100, files=output_files)
        except Exception as exc:
            self.update_job(job_id, status="failed", error=str(exc))

    def get_file_path(self, job_id: str, filename: str) -> Path | None:
        safe_name = Path(filename).name
        if safe_name != filename:
            return None
        candidate = (DOWNLOADS_DIR / job_id / safe_name).resolve()
        expected_parent = (DOWNLOADS_DIR / job_id).resolve()
        if candidate.parent != expected_parent or not candidate.is_file():
            return None
        return candidate


def _extract_mp3_duration(mp3_path: Path) -> int:
    """Return the duration of an MP3 file in whole seconds, or 0 if unreadable."""
    try:
        audio = MP3(mp3_path)
        length = getattr(audio.info, "length", 0) or 0
        return int(round(length)) if length > 0 else 0
    except Exception:
        return 0


job_manager = JobManager()
