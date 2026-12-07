import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ArrowLeft, Play, Shuffle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PlaylistCover } from "@/components/CoverArt";
import { PlayerShell } from "@/components/PlayerShell";
import { TrackActionSheet } from "@/components/TrackActionSheet";
import { TrackRow } from "@/components/TrackRow";
import { formatTotalMinutes } from "@/lib/formatters";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { Track } from "@/types/player";

export function PlaylistPage({ mode = "playlist" }: { mode?: "playlist" | "artist" }) {
  const { id = "", name = "" } = useParams();
  const navigate = useNavigate();

  const tracks = usePlayerStore((s) => s.tracks);
  const syncedPlaylists = usePlayerStore((s) => s.syncedPlaylists);
  const customPlaylists = usePlayerStore((s) => s.customPlaylists);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const player = usePlayerStore((s) => s.player);
  const playPlaylist = usePlayerStore((s) => s.playPlaylist);
  const playSingleTrack = usePlayerStore((s) => s.playSingleTrack);
  const deletePlaylist = usePlayerStore((s) => s.deletePlaylist);

  const [menuTrack, setMenuTrack] = useState<Track | null>(null);
  const [lyricsTrack, setLyricsTrack] = useState<Track | null>(null);

  const trackById = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks]
  );

  const resolved = useMemo(() => {
    if (mode === "artist") {
      const artistName = decodeURIComponent(name);
      const list = tracks.filter((t) => t.artist === artistName);
      return {
        id: `artist-${artistName}`,
        title: artistName,
        badge: "Artist",
        thumbnail: list.find((t) => t.thumbnail)?.thumbnail ?? null,
        tracks: list,
        isCustom: false,
      };
    }

    if (id === "smart-liked") {
      const list = likedTrackIds
        .map((tid) => trackById.get(tid))
        .filter((t): t is Track => Boolean(t));
      return {
        id,
        title: "Liked Songs",
        badge: "Favorites",
        thumbnail: null,
        tracks: list,
        isCustom: false,
      };
    }

    if (id === "smart-all") {
      return {
        id,
        title: "All Downloads",
        badge: "Downloaded Audio",
        thumbnail: null,
        tracks,
        isCustom: false,
      };
    }

    const custom = customPlaylists.find((p) => p.id === id);
    if (custom) {
      const list = custom.trackIds
        .map((tid) => trackById.get(tid))
        .filter((t): t is Track => Boolean(t));
      return {
        id: custom.id,
        title: custom.title,
        badge: "Custom Playlist",
        thumbnail: custom.thumbnail,
        tracks: list,
        isCustom: true,
      };
    }

    const synced = syncedPlaylists.find((p) => p.id === id);
    if (synced) {
      const list = synced.trackIds
        .map((tid) => trackById.get(tid))
        .filter((t): t is Track => Boolean(t));
      return {
        id: synced.id,
        type: synced.type,
        title: synced.title,
        badge: synced.type === "album" ? "Downloaded Album" : "Downloaded Playlist",
        thumbnail: synced.thumbnail,
        tracks: list,
        isCustom: false,
      };
    }

    return null;
  }, [customPlaylists, id, likedTrackIds, mode, name, syncedPlaylists, trackById, tracks]);

  if (!resolved) {
    return (
      <PlayerShell title="Playlist">
        <div className="rounded-2xl mp-card p-6 text-center mt-4">
          <p className="text-sm text-inkMuted mb-3">Playlist not found</p>
          <button
            type="button"
            onClick={() => navigate("/library")}
            className="rounded-full bg-accent text-accentInk px-4 py-2 text-xs font-bold"
          >
            Back to Library
          </button>
        </div>
      </PlayerShell>
    );
  }

  const orderedIds = resolved.tracks.map((t) => t.id);

  return (
    <PlayerShell title={resolved.title}>
      <div className="flex flex-col gap-5 mt-1">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-inkMuted hover:text-ink w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {/* Hero banner */}
        <section className="flex flex-col items-center text-center gap-4">
          <PlaylistCover
            playlistId={resolved.id}
            type={"type" in resolved ? resolved.type : undefined}
            thumbnail={resolved.thumbnail}
            tracks={resolved.tracks}
            title={resolved.title}
            className="w-48 h-48 rounded-2xl shadow-2xl"
          />
          <div className="flex flex-col gap-1">
            <span className="text-[11px] uppercase tracking-widest font-semibold text-accent">
              {resolved.badge}
            </span>
            <h2 className="text-2xl font-bold text-ink">{resolved.title}</h2>
            <p className="text-xs text-inkMuted">
              {resolved.tracks.length} song
              {resolved.tracks.length === 1 ? "" : "s"} ·{" "}
              {formatTotalMinutes(resolved.tracks.map((t) => t.duration))}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={orderedIds.length === 0}
              onClick={() => playPlaylist(orderedIds, orderedIds[0], false)}
              className="rounded-full bg-accent text-accentInk px-6 py-2.5 text-sm font-bold inline-flex items-center gap-2 shadow-lg disabled:opacity-40 active:scale-95 transition-transform"
            >
              <Play className="w-4 h-4 fill-current" />
              Play
            </button>
            <button
              type="button"
              disabled={orderedIds.length === 0}
              onClick={() => playPlaylist(orderedIds, undefined, true)}
              className="rounded-full mp-card px-5 py-2.5 text-sm font-semibold text-ink inline-flex items-center gap-2 hover:bg-cardHover disabled:opacity-40"
            >
              <Shuffle className="w-4 h-4 text-accent" />
              Shuffle
            </button>
            {resolved.isCustom && (
              <button
                type="button"
                onClick={() => {
                  deletePlaylist(resolved.id);
                  toast.success("Playlist deleted");
                  navigate("/library");
                }}
                aria-label="Delete playlist"
                className="w-10 h-10 rounded-full mp-card flex items-center justify-center text-rose-500 hover:bg-cardHover"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>

        {/* Track list */}
        <section className="rounded-2xl mp-card p-1.5 flex flex-col gap-0.5">
          {resolved.tracks.length === 0 ? (
            <p className="text-sm text-inkMuted text-center py-8">
              No tracks in this playlist yet.
            </p>
          ) : (
            resolved.tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                showIndex
                isCurrent={player.currentTrackId === track.id}
                isPlaying={player.isPlaying}
                onPlay={() => playSingleTrack(track.id, orderedIds)}
                onMore={() => setMenuTrack(track)}
              />
            ))
          )}
        </section>
      </div>

      <TrackActionSheet
        track={menuTrack}
        customPlaylistId={resolved.isCustom ? resolved.id : null}
        onClose={() => setMenuTrack(null)}
        onOpenLyrics={(t) => setLyricsTrack(t)}
      />

      {lyricsTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setLyricsTrack(null)}
        >
          <div
            className="w-full max-w-md max-h-[75dvh] rounded-2xl mp-elevated p-5 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-ink truncate">
                {lyricsTrack.title}
              </h3>
              <button
                type="button"
                onClick={() => setLyricsTrack(null)}
                className="rounded-full mp-card px-3 py-1 text-xs font-semibold text-ink"
              >
                Close
              </button>
            </div>
            <div className="overflow-y-auto whitespace-pre-wrap text-sm text-ink">
              {lyricsTrack.lyrics}
            </div>
          </div>
        </div>
      )}
    </PlayerShell>
  );
}
