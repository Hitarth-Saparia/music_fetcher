import subprocess
import sys
from pathlib import Path

MUSIC_DIR = Path.home() / "Desktop" / "Music"
AUDIO_FORMAT = "mp3"    # mp3, m4a, opus, flac
QUALITY = "192"         # kbps (ignored for flac)


def build_output_template(url: str) -> str:
    """Place single tracks in Singles/ and playlists or albums in their list folder."""
    if "/track/" in url or url.startswith("spotify:track:"):
        return str(MUSIC_DIR / "Singles" / "{artist} - {title}.{output-ext}")
    return str(MUSIC_DIR / "{list-name}" / "{artist} - {title}.{output-ext}")


def main():
    url = sys.argv[1] if len(sys.argv) > 1 else input("Spotify track, album, or playlist URL: ").strip()
    if not url:
        print("Error: No URL provided.", file=sys.stderr)
        sys.exit(1)

    MUSIC_DIR.mkdir(parents=True, exist_ok=True)

    cmd = [
        sys.executable,
        "-m",
        "spotdl",
        "download",
        url,
        "--output",
        build_output_template(url),
        "--format",
        AUDIO_FORMAT,
        "--archive",
        str(MUSIC_DIR / "spotify_archive.txt"),
    ]
    if AUDIO_FORMAT != "flac":
        cmd.extend(["--bitrate", f"{QUALITY}k"])

    result = subprocess.run(cmd)
    if result.returncode != 0:
        sys.exit(result.returncode)

    print(f"\nDone. Files saved in: {MUSIC_DIR}")


if __name__ == "__main__":
    main()
