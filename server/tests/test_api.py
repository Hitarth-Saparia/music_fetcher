from fastapi.testclient import TestClient
from app.main import app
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
