from __future__ import annotations

from pathlib import Path
import httpx
from mutagen.id3 import APIC, ID3, ID3NoHeaderError, TALB, TIT2, TPE1, USLT
from mutagen.mp4 import MP4, MP4Cover


def fetch_image_bytes(url: str | None, timeout: float = 10.0) -> tuple[bytes, str] | None:
    """Download cover art bytes and detect MIME type."""
    if not url:
        return None
    try:
        with httpx.Client(timeout=timeout, follow_redirects=True) as client:
            resp = client.get(url)
            resp.raise_for_status()
            content_type = resp.headers.get("content-type", "image/jpeg").split(";")[0].strip()
            if not content_type.startswith("image/"):
                content_type = "image/jpeg"
            return resp.content, content_type
    except Exception:
        return None


def tag_mp4(
    m4a_path: Path,
    *,
    title: str,
    artist: str,
    album: str | None = None,
    cover_url: str | None = None,
    embed_art: bool = True,
    lyrics: str | None = None,
) -> None:
    """Write iTunes-style MP4 metadata and optional cover art onto an M4A file."""
    tags = MP4(m4a_path)
    tags["\xa9nam"] = [title]
    tags["\xa9ART"] = [artist]
    if album:
        tags["\xa9alb"] = [album]
    if lyrics and lyrics.strip():
        tags["\xa9lyr"] = [lyrics.strip()]
    if embed_art and cover_url:
        art = fetch_image_bytes(cover_url)
        if art:
            image_bytes, mime = art
            fmt = MP4Cover.FORMAT_PNG if mime == "image/png" else MP4Cover.FORMAT_JPEG
            tags["covr"] = [MP4Cover(image_bytes, imageformat=fmt)]
    tags.save()


def tag_audio(
    audio_path: Path,
    *,
    title: str,
    artist: str,
    album: str | None = None,
    cover_url: str | None = None,
    embed_art: bool = True,
    lyrics: str | None = None,
) -> None:
    """Write metadata and optional cover art onto an MP3 or M4A audio file."""
    if audio_path.suffix.lower() == ".m4a":
        tag_mp4(
            audio_path,
            title=title,
            artist=artist,
            album=album,
            cover_url=cover_url,
            embed_art=embed_art,
            lyrics=lyrics,
        )
        return
    tag_mp3(
        audio_path,
        title=title,
        artist=artist,
        album=album,
        cover_url=cover_url,
        embed_art=embed_art,
        lyrics=lyrics,
    )


def tag_mp3(
    mp3_path: Path,
    *,
    title: str,
    artist: str,
    album: str | None = None,
    cover_url: str | None = None,
    embed_art: bool = True,
    lyrics: str | None = None,
) -> None:
    """Write ID3v2.3 metadata and optional embedded cover art onto an MP3 file."""
    try:
        tags = ID3(mp3_path)
    except ID3NoHeaderError:
        tags = ID3()

    tags.delall("TIT2")
    tags.add(TIT2(encoding=3, text=title))

    tags.delall("TPE1")
    tags.add(TPE1(encoding=3, text=artist))

    if album:
        tags.delall("TALB")
        tags.add(TALB(encoding=3, text=album))

    if lyrics and lyrics.strip():
        tags.delall("USLT")
        tags.add(USLT(encoding=3, lang="eng", desc="Lyrics", text=lyrics.strip()))

    if embed_art and cover_url:
        art = fetch_image_bytes(cover_url)
        if art:
            image_bytes, mime = art
            tags.delall("APIC")
            tags.add(
                APIC(
                    encoding=3,
                    mime=mime,
                    type=3,
                    desc="Cover",
                    data=image_bytes,
                )
            )

    tags.save(mp3_path, v2_version=3)
