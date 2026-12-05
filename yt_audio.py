import sys
from pathlib import Path
from yt_dlp import YoutubeDL

MUSIC_DIR = Path.home() / "Desktop" / "Music"
AUDIO_FORMAT = "mp3"    # mp3, m4a, opus, flac
QUALITY = "192"         # kbps (ignored for flac)


def main():
    url = sys.argv[1] if len(sys.argv) > 1 else input("YouTube video or playlist URL: ").strip()
    if not url:
        print("Error: No URL provided.", file=sys.stderr)
        sys.exit(1)

    MUSIC_DIR.mkdir(parents=True, exist_ok=True)

    opts = {
        "format": "bestaudio/best",
        # Playlist -> its own folder. Single video -> "Singles" folder.
        "outtmpl": str(MUSIC_DIR / "%(playlist_title|Singles)s" / "%(title)s.%(ext)s"),
        "noplaylist": False,                              # download whole playlist if the link has one
        "ignoreerrors": True,                             # skip unavailable/private videos
        "download_archive": str(MUSIC_DIR / "archive.txt"),  # skip already downloaded videos
        "writethumbnail": True,
        "postprocessors": [
            {"key": "FFmpegExtractAudio", "preferredcodec": AUDIO_FORMAT, "preferredquality": QUALITY},
            {"key": "FFmpegMetadata"},
            {"key": "EmbedThumbnail"},
        ],
    }

    with YoutubeDL(opts) as ydl:
        ydl.download([url])

    print(f"\nDone. Files saved in: {MUSIC_DIR}")


if __name__ == "__main__":
    main()