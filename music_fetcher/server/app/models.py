from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

from app.config import DEFAULT_QUALITY


class TrackItem(BaseModel):
    id: str
    title: str
    artist: str
    duration: int = Field(default=0, ge=0, description="Duration in seconds")
    thumbnail: str | None = None
    url: str | None = None
    album: str | None = None


class ResolveRequest(BaseModel):
    url: str


class ResolveResponse(BaseModel):
    source: Literal["youtube", "spotify"]
    type: Literal["track", "video", "album", "playlist"]
    title: str | None = None
    thumbnail: str | None = None
    items: list[TrackItem]


class DownloadRequest(BaseModel):
    url: str
    quality: Literal["m4a", "128", "192", "320"] = DEFAULT_QUALITY
    embed_art: bool = True
    item_ids: list[str] | None = None
    collection_title: str | None = None
    collection_type: Literal["track", "video", "album", "playlist", "single"] | None = None
    collection_thumbnail: str | None = None


class DownloadResponse(BaseModel):
    job_id: str


class OutputFile(BaseModel):
    filename: str
    title: str
    artist: str
    duration: int = 0
    size_bytes: int = 0
    thumbnail: str | None = None
    download_url: str
    lyrics: str | None = None
    lyrics_filename: str | None = None


JobStatus = Literal[
    "queued",
    "downloading",
    "converting",
    "tagging",
    "done",
    "failed",
    "cancelled",
]


class TrackDownloadProgress(BaseModel):
    id: str
    title: str
    artist: str
    status: JobStatus = "queued"
    progress: int = Field(default=0, ge=0, le=100)


class JobStatusResponse(BaseModel):
    job_id: str
    status: JobStatus
    progress: int = Field(ge=0, le=100)
    error: str | None = None
    files: list[OutputFile] = Field(default_factory=list)
    source: Literal["youtube", "spotify"] | None = None
    quality: str | None = None
    completed_count: int = 0
    total_count: int = 0
    track_progress: list[TrackDownloadProgress] = Field(default_factory=list)
    collection_title: str | None = None
    collection_type: str | None = None
    collection_thumbnail: str | None = None
