from pathlib import Path
from fastapi.testclient import TestClient
from mutagen.id3 import ID3
from app.main import app
from app.providers.spotify import build_spotdl_cmd
from app.providers.youtube import build_yt_opts, sanitize_filename
from app.tagging import tag_mp3
from app.validation import validate_music_url


def test_validate_urls():
    yt = validate_music_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    assert yt.source == "youtube"
    assert yt.kind == "video"

    yt_pl = validate_music_url("https://youtube.com/playlist?list=PL123")
    assert yt_pl.source == "youtube"
    assert yt_pl.kind == "playlist"

    short = validate_music_url("https://youtu.be/dQw4w9WgXcQ")
    assert short.source == "youtube"
    assert short.kind == "video"

    sp_track = validate_music_url("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT")
    assert sp_track.source == "spotify"
    assert sp_track.kind == "track"

    sp_album = validate_music_url("https://open.spotify.com/album/abc123")
    assert sp_album.source == "spotify"
    assert sp_album.kind == "album"


def test_reject_invalid_host():
    client = TestClient(app)
    resp = client.post("/resolve", json={"url": "https://soundcloud.com/artist/track"})
    assert resp.status_code == 400
    assert "youtube.com" in resp.json()["detail"]


def test_health_and_missing_job():
    client = TestClient(app)
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/jobs/nonexistent").status_code == 404


def test_sanitize_filename_and_lyrics_tag(tmp_path: Path):
    assert sanitize_filename("Blinding Lights: Live / Mix?") == "Blinding Lights Live Mix"
    assert sanitize_filename("   ...", "Fallback") == "Fallback"

    mp3_path = tmp_path / "Blinding Lights.mp3"
    mp3_path.write_bytes(b"\xff\xfb\x90\x00" + b"\x00" * 128)
    tag_mp3(
        mp3_path,
        title="Blinding Lights",
        artist="The Weeknd",
        album="After Hours",
        embed_art=False,
        lyrics="Yeah, I've been tryna call",
    )
    tags = ID3(mp3_path)
    assert str(tags["TIT2"]) == "Blinding Lights"
    assert str(tags["TPE1"]) == "The Weeknd"
    assert str(tags["TALB"]) == "After Hours"
    assert str(tags["USLT:Lyrics:eng"]) == "Yeah, I've been tryna call"


def test_m4a_options_skip_mp3_transcoding(tmp_path: Path):
    m4a_opts = build_yt_opts(tmp_path, quality="m4a", embed_art=True)
    extract_pp = m4a_opts["postprocessors"][0]
    assert extract_pp["preferredcodec"] == "m4a"
    assert "preferredquality" not in extract_pp
    assert "postprocessor_args" not in m4a_opts

    mp3_opts = build_yt_opts(tmp_path, quality="320", embed_art=True)
    assert mp3_opts["postprocessors"][0]["preferredcodec"] == "mp3"
    assert mp3_opts["postprocessors"][0]["preferredquality"] == "320"
    assert mp3_opts["postprocessor_args"] == {"ExtractAudio": ["-threads", "2", "-compression_level", "5"]}

    spot_m4a = build_spotdl_cmd("https://open.spotify.com/track/123", tmp_path, quality="m4a")
    assert "m4a" in spot_m4a
    assert "--bitrate" not in spot_m4a
