from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import threading
import uuid
from pathlib import Path
from typing import Literal
from urllib.parse import quote

from mutagen import File as MutagenFile

from app.config import DOWNLOADS_DIR
from app.models import (
    JobStatus,
    JobStatusResponse,
    OutputFile,
    TrackDownloadProgress,
    TrackItem,
)
from app.providers.spotify import download_spotify, fetch_spotify_lyrics
from app.providers.youtube import download_youtube
from app.tagging import tag_audio
from app.validation import validate_music_url


class JobManager:
    """Thread-safe job state store backed by disk snapshots for container/K8s restarts."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: dict[str, JobStatusResponse] = {}
        self._cancelled_jobs: set[str] = set()

    def cancel_job(self, job_id: str) -> bool:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return False
            self._cancelled_jobs.add(job_id)
            if job.status not in {"done", "failed", "cancelled"}:
                data = job.model_dump()
                data["status"] = "cancelled"
                updated = JobStatusResponse(**data)
                self._jobs[job_id] = updated
                self._persist_job_locked(updated)
            return True

    def is_cancelled(self, job_id: str) -> bool:
        with self._lock:
            return job_id in self._cancelled_jobs

    def _persist_job_locked(self, job: JobStatusResponse) -> None:
        try:
            job_dir = DOWNLOADS_DIR / job.job_id
            job_dir.mkdir(parents=True, exist_ok=True)
            (job_dir / "job.json").write_text(
                job.model_dump_json(), encoding="utf-8"
            )
        except Exception:
            pass

    def create_job(
        self,
        *,
        source: Literal["youtube", "spotify"],
        quality: str,
        collection_title: str | None = None,
        collection_type: str | None = None,
        collection_thumbnail: str | None = None,
    ) -> str:
        job_id = uuid.uuid4().hex[:12]
        job = JobStatusResponse(
            job_id=job_id,
            status="queued",
            progress=0,
            source=source,
            quality=quality,
            collection_title=collection_title,
            collection_type=collection_type,
            collection_thumbnail=collection_thumbnail,
        )
        with self._lock:
            self._jobs[job_id] = job
            self._persist_job_locked(job)
        return job_id

    def update_job(
        self,
        job_id: str,
        *,
        status: JobStatus | None = None,
        progress: int | None = None,
        error: str | None = None,
        files: list[OutputFile] | None = None,
        completed_count: int | None = None,
        total_count: int | None = None,
        track_progress: list[dict[str, object]] | None = None,
    ) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return
            data = job.model_dump()
            if status is not None:
                data["status"] = status
            if progress is not None:
                next_pct = max(0, min(100, progress))
                # Never jump backwards during active download stages
                data["progress"] = max(job.progress, next_pct) if status != "queued" else next_pct
            if error is not None:
                data["error"] = error
            if files is not None:
                data["files"] = files
            if completed_count is not None:
                data["completed_count"] = max(0, completed_count)
            if total_count is not None:
                data["total_count"] = max(0, total_count)
            if track_progress is not None:
                data["track_progress"] = [
                    TrackDownloadProgress(**tp).model_dump() for tp in track_progress
                ]
            updated = JobStatusResponse(**data)
            self._jobs[job_id] = updated
            self._persist_job_locked(updated)

    def get_job(self, job_id: str) -> JobStatusResponse | None:
        with self._lock:
            cached = self._jobs.get(job_id)
            if cached:
                return cached
        safe_id = Path(job_id).name
        if safe_id != job_id:
            return None
        meta_path = (DOWNLOADS_DIR / safe_id / "job.json").resolve()
        if meta_path.is_file():
            try:
                loaded = JobStatusResponse.model_validate_json(
                    meta_path.read_text(encoding="utf-8")
                )
                with self._lock:
                    self._jobs[job_id] = loaded
                return loaded
            except Exception:
                return None
        return None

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

            def _on_counts(done_count: int, total_count: int) -> None:
                self.update_job(
                    job_id,
                    completed_count=done_count,
                    total_count=total_count,
                )

            def _on_track_progress(items: list[dict[str, object]]) -> None:
                self.update_job(job_id, track_progress=items)

            if parsed.source == "youtube":
                downloaded = download_youtube(
                    parsed.url,
                    job_dir,
                    quality=quality,
                    embed_art=embed_art,
                    item_ids=item_ids,
                    on_progress=_on_progress,
                    on_counts=_on_counts,
                    on_track_progress=_on_track_progress,
                    is_cancelled=lambda: self.is_cancelled(job_id),
                )
            else:
                downloaded = download_spotify(
                    parsed.url,
                    job_dir,
                    quality=quality,
                    embed_art=embed_art,
                    item_ids=item_ids,
                    on_progress=_on_progress,
                    on_counts=_on_counts,
                    on_track_progress=_on_track_progress,
                    is_cancelled=lambda: self.is_cancelled(job_id),
                )

            if self.is_cancelled(job_id):
                return

            if not downloaded:
                raise RuntimeError("No audio files were produced for this URL.")

            self.update_job(job_id, status="tagging", progress=92)

            def _tag_one(pair: tuple[Path, TrackItem]) -> OutputFile:
                audio_path, item = pair
                duration = _extract_audio_duration(audio_path) or item.duration
                plain_lyrics: str | None = None
                synced_lyrics: str | None = None
                lrc_filename: str | None = None
                if parsed.source == "spotify":
                    plain_lyrics, synced_lyrics = fetch_spotify_lyrics(
                        item.title, item.artist, duration
                    )
                readable_lyrics = plain_lyrics or synced_lyrics
                tag_audio(
                    audio_path,
                    title=item.title,
                    artist=item.artist,
                    album=item.album,
                    cover_url=item.thumbnail,
                    embed_art=embed_art,
                    lyrics=readable_lyrics,
                )
                lrc_content = synced_lyrics or plain_lyrics
                if lrc_content:
                    lrc_path = audio_path.with_suffix(".lrc")
                    lrc_path.write_text(lrc_content, encoding="utf-8")
                    lrc_filename = lrc_path.name
                size_bytes = audio_path.stat().st_size if audio_path.is_file() else 0
                return OutputFile(
                    filename=audio_path.name,
                    title=item.title,
                    artist=item.artist,
                    duration=duration,
                    size_bytes=size_bytes,
                    thumbnail=item.thumbnail,
                    download_url=f"/files/{job_id}/{quote(audio_path.name)}",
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

    def list_library(self) -> dict[str, object]:
        """Return completed downloaded tracks and playlists from persistent job manifests."""
        playlists: list[dict[str, object]] = []
        tracks: list[dict[str, object]] = []
        if not DOWNLOADS_DIR.is_dir():
            return {"playlists": playlists, "tracks": tracks}

        dirs = sorted(
            (d for d in DOWNLOADS_DIR.iterdir() if d.is_dir() and d.name != "_meta"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for job_dir in dirs:
            meta_file = job_dir / "job.json"
            if not meta_file.is_file():
                continue
            try:
                job = JobStatusResponse.model_validate_json(
                    meta_file.read_text(encoding="utf-8")
                )
            except Exception:
                continue
            if job.status != "done" or not job.files:
                continue

            is_collection = (
                job.collection_type in {"album", "playlist"}
                or bool(job.collection_title)
                or len(job.files) > 1
            )
            pl_id = f"pl-{job.job_id}" if is_collection else None
            pl_title = job.collection_title or (f"Playlist {job.job_id}" if is_collection else None)
            pl_track_ids: list[str] = []

            for f in job.files:
                mp3_path = job_dir / f.filename
                if not mp3_path.is_file():
                    continue
                tid = f"srv-{job.job_id}-{f.filename}"
                track_obj: dict[str, object] = {
                    "id": tid,
                    "filename": f.filename,
                    "title": f.title,
                    "artist": f.artist,
                    "duration": f.duration,
                    "sizeBytes": mp3_path.stat().st_size,
                    "thumbnail": f.thumbnail or job.collection_thumbnail,
                    "lyrics": f.lyrics,
                    "download_url": f.download_url,
                    "source": job.source or "youtube",
                    "addedAt": int(mp3_path.stat().st_mtime * 1000),
                }
                if pl_id and pl_title:
                    track_obj["playlistId"] = pl_id
                    track_obj["playlistTitle"] = pl_title
                    pl_track_ids.append(tid)
                tracks.append(track_obj)

            if pl_id and pl_title and pl_track_ids:
                playlists.append(
                    {
                        "id": pl_id,
                        "title": pl_title,
                        "type": "album" if job.collection_type == "album" else "playlist",
                        "thumbnail": job.collection_thumbnail
                        or job.files[0].thumbnail,
                        "source": job.source or "youtube",
                        "createdAt": int(meta_file.stat().st_mtime * 1000),
                        "trackIds": pl_track_ids,
                    }
                )
        return {"playlists": playlists, "tracks": tracks}


def _extract_audio_duration(audio_path: Path) -> int:
    """Return the duration of an MP3 or M4A file in whole seconds, or 0 if unreadable."""
    try:
        audio = MutagenFile(audio_path)
        length = getattr(getattr(audio, "info", None), "length", 0) or 0
        return int(round(length)) if length > 0 else 0
    except Exception:
        return 0


job_manager = JobManager()
