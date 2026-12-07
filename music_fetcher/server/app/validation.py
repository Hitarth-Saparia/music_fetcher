from __future__ import annotations

from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlparse

from app.config import ALLOWED_HOSTS

SourceKind = Literal["youtube", "spotify"]
ContentKind = Literal["track", "video", "album", "playlist"]


@dataclass(frozen=True)
class ParsedLink:
    url: str
    source: SourceKind
    kind: ContentKind


def validate_music_url(raw_url: str) -> ParsedLink:
    """Validate that the URL uses http(s), contains no unsafe chars/credentials, and points to YouTube or Spotify."""
    cleaned = raw_url.strip()
    if not cleaned or len(cleaned) > 2048:
        raise ValueError("URL must not be empty or exceed 2048 characters.")
    if any(ord(ch) < 0x20 or ch.isspace() or ch in "\"'`$" for ch in cleaned):
        raise ValueError("URL contains unsafe characters.")

    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("URL must be a valid http(s) link.")
    if parsed.username or parsed.password:
        raise ValueError("URLs with embedded credentials are not allowed.")

    host = parsed.hostname.lower() if parsed.hostname else ""
    if host not in ALLOWED_HOSTS:
        raise ValueError(
            "Only youtube.com, youtu.be, and open.spotify.com URLs are supported."
        )
    if parsed.scheme == "http":
        cleaned = "https://" + cleaned[7:]

    path = parsed.path.lower()
    query = parsed.query.lower()

    if host == "open.spotify.com":
        if "/playlist/" in path:
            kind: ContentKind = "playlist"
        elif "/album/" in path:
            kind = "album"
        elif "/track/" in path:
            kind = "track"
        else:
            raise ValueError("Unsupported Spotify URL path. Provide a track, album, or playlist.")
        return ParsedLink(url=cleaned, source="spotify", kind=kind)

    # YouTube / youtu.be
    if "list=" in query or "/playlist" in path:
        yt_kind: ContentKind = "playlist"
    else:
        yt_kind = "video"
    return ParsedLink(url=cleaned, source="youtube", kind=yt_kind)
