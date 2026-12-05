from __future__ import annotations

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.config import DOWNLOADS_DIR
from app.jobs import job_manager
from app.models import (
    DownloadRequest,
    DownloadResponse,
    JobStatusResponse,
    ResolveRequest,
    ResolveResponse,
)
from app.providers.spotify import resolve_spotify
from app.providers.youtube import resolve_youtube
from app.validation import validate_music_url

app = FastAPI(title="music_fetcher API", version="1.4.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/resolve", response_model=ResolveResponse)
def resolve_link(payload: ResolveRequest) -> ResolveResponse:
    try:
        parsed = validate_music_url(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        if parsed.source == "youtube":
            title, thumbnail, items = resolve_youtube(parsed.url)
        else:
            title, thumbnail, items = resolve_spotify(
                parsed.url, scratch_dir=DOWNLOADS_DIR / "_meta"
            )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Failed to resolve URL: {exc}") from exc

    return ResolveResponse(
        source=parsed.source,
        type=parsed.kind,
        title=title,
        thumbnail=thumbnail,
        items=items,
    )


@app.post("/download", response_model=DownloadResponse)
def start_download(
    payload: DownloadRequest, background_tasks: BackgroundTasks
) -> DownloadResponse:
    try:
        parsed = validate_music_url(payload.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    job_id = job_manager.create_job(source=parsed.source, quality=payload.quality)
    background_tasks.add_task(
        job_manager.run_download_job,
        job_id,
        url=parsed.url,
        quality=payload.quality,
        embed_art=payload.embed_art,
        item_ids=payload.item_ids,
    )
    return DownloadResponse(job_id=job_id)


@app.get("/jobs/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str) -> JobStatusResponse:
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.get("/files/{job_id}/{filename}")
def stream_file(job_id: str, filename: str) -> FileResponse:
    file_path = job_manager.get_file_path(job_id, filename)
    if not file_path:
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(
        path=file_path,
        media_type="audio/mpeg",
        filename=file_path.name,
    )
