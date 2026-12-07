import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Plus, User } from "lucide-react";
import { toast } from "sonner";
import { PlaylistCover } from "@/components/CoverArt";
import { PlayerShell } from "@/components/PlayerShell";
import { TrackActionSheet } from "@/components/TrackActionSheet";
import { TrackRow } from "@/components/TrackRow";
import { cn } from "@/lib/utils";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { Playlist, Track } from "@/types/player";

type LibTab = "playlists" | "artists" | "songs";

export function LibraryPage() {
  const navigate = useNavigate();
  const tracks = usePlayerStore((s) => s.tracks);
  const syncedPlaylists = usePlayerStore((s) => s.syncedPlaylists);
  const customPlaylists = usePlayerStore((s) => s.customPlaylists);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const player = usePlayerStore((s) => s.player);
  const playSingleTrack = usePlayerStore((s) => s.playSingleTrack);
  const createPlaylist = usePlayerStore((s) => s.createPlaylist);

  const [tab, setTab] = useState<LibTab>("playlists");
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);
  const [lyricsTrack, setLyricsTrack] = useState<Track | null>(null);

  const trackById = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks]
  );

  const playlists: Playlist[] = useMemo(
    () => [
      {
        id: "smart-liked",
        title: "Liked Songs",
        type: "smart",
        thumbnail: null,
        source: "user",
        createdAt: Date.now(),
        trackIds: likedTrackIds,
      },
      {
        id: "smart-all",
        title: "Downloaded Songs",
        type: "smart",
        thumbnail: null,
        source: "music_fetcher",
        createdAt: Date.now(),
        trackIds: tracks.map((t) => t.id),
      },
      ...syncedPlaylists,
      ...customPlaylists,
    ],
    [customPlaylists, likedTrackIds, syncedPlaylists, tracks]
  );

  const artists = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const t of tracks) {
      const a = t.artist || "Unknown";
      const list = map.get(a) ?? [];
      list.push(t);
      map.set(a, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [tracks]);

  return (
    <PlayerShell title="Your Library">
      <div className="flex flex-col gap-4 mt-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {(["playlists", "artists", "songs"] as LibTab[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTab(item)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors",
                  tab === item
                    ? "bg-accent text-accentInk"
                    : "mp-card text-inkMuted hover:text-ink"
                )}
              >
                {item}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="rounded-full mp-card px-3 py-1.5 text-xs font-semibold text-ink hover:bg-cardHover inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            New Playlist
          </button>
        </div>

        {creating && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTitle.trim()) return;
              const id = createPlaylist(newTitle.trim());
              setNewTitle("");
              setCreating(false);
              toast.success("Playlist created");
              navigate(`/playlist/${id}`);
            }}
            className="rounded-2xl mp-elevated p-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Give your playlist a name..."
              className="flex-1 rounded-xl mp-card px-3 py-2 text-sm text-ink placeholder:text-inkMuted focus:outline-none focus:ring-2 focus:ring-accent"
            />
            <button
              type="submit"
              className="rounded-xl bg-accent text-accentInk px-4 py-2 text-xs font-bold"
            >
              Create
            </button>
          </form>
        )}

        {tab === "playlists" && (
          <div className="flex flex-col gap-2">
            {playlists.map((pl) => {
              const plTracks = pl.trackIds
                .map((id) => trackById.get(id))
                .filter((t): t is Track => Boolean(t));
              const subtitle =
                pl.id === "smart-liked"
                  ? `${plTracks.length} liked songs`
                  : pl.id === "smart-all"
                    ? `${plTracks.length} downloaded audio files`
                    : `${pl.type === "custom" ? "Your playlist" : pl.type === "album" ? "Album" : "Downloaded playlist"} · ${plTracks.length} songs`;

              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => navigate(`/playlist/${pl.id}`)}
                  className="flex items-center gap-3.5 p-2.5 rounded-2xl mp-card hover:bg-cardHover text-left transition-colors"
                >
                  <PlaylistCover
                    playlistId={pl.id}
                    type={pl.type}
                    thumbnail={pl.thumbnail}
                    tracks={plTracks}
                    title={pl.title}
                    className="w-16 h-16 rounded-xl shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-bold text-ink truncate">
                      {pl.title}
                    </h2>
                    <p className="text-xs text-inkMuted truncate mt-0.5">
                      {subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {tab === "artists" && (
          <div className="flex flex-col gap-2">
            {artists.map(([name, artistTracks]) => (
              <button
                key={name}
                type="button"
                onClick={() => navigate(`/artist/${encodeURIComponent(name)}`)}
                className="flex items-center gap-3.5 p-3 rounded-2xl mp-card hover:bg-cardHover text-left"
              >
                <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center text-accent shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-bold text-ink truncate">{name}</h2>
                  <p className="text-xs text-inkMuted">
                    {artistTracks.length} downloaded song
                    {artistTracks.length === 1 ? "" : "s"}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {tab === "songs" && (
          <div className="rounded-2xl mp-card p-1.5 flex flex-col gap-0.5">
            {tracks.map((track) => (
              <TrackRow
                key={track.id}
                track={track}
                isCurrent={player.currentTrackId === track.id}
                isPlaying={player.isPlaying}
                onPlay={() =>
                  playSingleTrack(
                    track.id,
                    tracks.map((t) => t.id)
                  )
                }
                onMore={() => setMenuTrack(track)}
              />
            ))}
          </div>
        )}
      </div>

      <TrackActionSheet
        track={menuTrack}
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
