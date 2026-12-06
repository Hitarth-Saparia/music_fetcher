import { describe, expect, it } from "vitest";
import { detectMusicLink } from "@/lib/link-detector";

describe("detectMusicLink", () => {
  it("returns idle state for empty input", () => {
    const res = detectMusicLink("   ");
    expect(res.isValid).toBe(false);
    expect(res.source).toBeNull();
    expect(res.badgeLabel).toBe("YouTube / Spotify");
  });

  it("detects YouTube video and short youtu.be links", () => {
    const watch = detectMusicLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(watch.isValid).toBe(true);
    expect(watch.source).toBe("youtube");
    expect(watch.kind).toBe("video");
    expect(watch.badgeLabel).toBe("YouTube video detected");

    const short = detectMusicLink("https://youtu.be/dQw4w9WgXcQ");
    expect(short.isValid).toBe(true);
    expect(short.source).toBe("youtube");
    expect(short.kind).toBe("video");
  });

  it("detects YouTube playlists", () => {
    const pl = detectMusicLink(
      "https://www.youtube.com/playlist?list=PL123456789"
    );
    expect(pl.isValid).toBe(true);
    expect(pl.source).toBe("youtube");
    expect(pl.kind).toBe("playlist");
    expect(pl.badgeLabel).toBe("YouTube playlist detected");
  });

  it("detects Spotify track, album, playlist, and URI", () => {
    const track = detectMusicLink(
      "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"
    );
    expect(track.isValid).toBe(true);
    expect(track.source).toBe("spotify");
    expect(track.kind).toBe("track");

    const album = detectMusicLink(
      "https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy"
    );
    expect(album.isValid).toBe(true);
    expect(album.source).toBe("spotify");
    expect(album.kind).toBe("album");

    const uri = detectMusicLink("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M");
    expect(uri.isValid).toBe(true);
    expect(uri.source).toBe("spotify");
    expect(uri.kind).toBe("playlist");
    expect(uri.normalizedUrl).toBe(
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"
    );
  });

  it("rejects unsupported domains", () => {
    const res = detectMusicLink("https://soundcloud.com/artist/track");
    expect(res.isValid).toBe(false);
    expect(res.source).toBeNull();
    expect(res.badgeLabel).toBe("Unsupported source");
  });
});
