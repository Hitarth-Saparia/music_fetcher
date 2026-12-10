import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  ArrowLeft,
  ArrowUpDown,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
  Shuffle,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { PlaylistCover, TrackCover } from "@/components/CoverArt";
import { PlayerShell } from "@/components/PlayerShell";
import { TrackActionSheet } from "@/components/TrackActionSheet";
import { TrackRow } from "@/components/TrackRow";
import { cn } from "@/lib/utils";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { Playlist, Track } from "@/types/player";

type LibTab = "playlists" | "albums" | "artists" | "songs";
type SortMode = "recents" | "az";
type ViewMode = "list" | "grid";

export function LibraryPage() {
  const navigate = useNavigate();
  const tracks = usePlayerStore((s) => s.tracks);
  const syncedPlaylists = usePlayerStore((s) => s.syncedPlaylists);
  const customPlaylists = usePlayerStore((s) => s.customPlaylists);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const currentTrackId = usePlayerStore((s) => s.player.currentTrackId);
  const isPlaying = usePlayerStore((s) => s.player.isPlaying);
  const playSingleTrack = usePlayerStore((s) => s.playSingleTrack);
  const playPlaylist = usePlayerStore((s) => s.playPlaylist);
  const createPlaylist = usePlayerStore((s) => s.createPlaylist);

  const [tab, setTab] = useState<LibTab>("playlists");
  const [sortMode, setSortMode] = useState<SortMode>("recents");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);

  const trackById = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks]
  );

  const playlists: Playlist[] = useMemo(() => {
    const smart: Playlist[] = [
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
    ];
    const rest = [...syncedPlaylists, ...customPlaylists];
    if (sortMode === "az") {
      rest.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      rest.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    }
    return [...smart, ...rest];
  }, [customPlaylists, likedTrackIds, sortMode, syncedPlaylists, tracks]);

  const albums = useMemo(() => {
    const list = syncedPlaylists.filter((p) => p.type === "album");
    if (sortMode === "az") {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return [...list].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [sortMode, syncedPlaylists]);

  const artists = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const t of tracks) {
      const a = t.artist || "Unknown";
      const list = map.get(a) ?? [];
      list.push(t);
      map.set(a, list);
    }
    const entries = Array.from(map.entries());
    if (sortMode === "az") {
      return entries.sort((a, b) => a[0].localeCompare(b[0]));
    }
    return entries.sort((a, b) => b[1].length - a[1].length);
  }, [sortMode, tracks]);

  const sortedTracks = useMemo(() => {
    if (sortMode === "az") {
      return [...tracks].sort((a, b) => a.title.localeCompare(b.title));
    }
    return [...tracks].sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0));
  }, [sortMode, tracks]);

  const selectedArtistTracks = useMemo(() => {
    if (!selectedArtist) return [];
    return tracks.filter((t) => (t.artist || "Unknown") === selectedArtist);
  }, [selectedArtist, tracks]);

  return (
    <PlayerShell
      topBar={
        <header className="w-full max-w-2xl mx-auto px-4 safe-top pb-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-accent text-accentInk flex items-center justify-center text-xs font-extrabold shrink-0">
              M
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-ink truncate">
              Your Library
            </h1>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate("/search")}
              aria-label="Search library"
              className="w-9 h-9 rounded-full mp-card flex items-center justify-center text-ink hover:bg-cardHover"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              aria-label="New playlist"
              className="w-9 h-9 rounded-full mp-card flex items-center justify-center text-ink hover:bg-cardHover"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </header>
      }
    >
      <div className="flex flex-col gap-3 mt-1">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(["playlists", "albums", "artists", "songs"] as LibTab[]).map(
            (item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setTab(item);
                  setSelectedArtist(null);
                }}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors shrink-0",
                  tab === item
                    ? "bg-accent text-accentInk"
                    : "mp-card text-inkMuted hover:text-ink"
                )}
              >
                {item}
              </button>
            )
          )}
        </div>

        {/* Spotify-style Sort + Grid/List row */}
        {!selectedArtist && (
          <div className="flex items-center justify-between px-0.5">
            <button
              type="button"
              onClick={() =>
                setSortMode((m) => (m === "recents" ? "az" : "recents"))
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-inkMuted hover:text-ink transition-colors"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>{sortMode === "recents" ? "Recents" : "A–Z"}</span>
            </button>

            {tab !== "songs" && (
              <button
                type="button"
                onClick={() =>
                  setViewMode((v) => (v === "list" ? "grid" : "list"))
                }
                aria-label={
                  viewMode === "list"
                    ? "Switch to grid view"
                    : "Switch to list view"
                }
                className="w-8 h-8 rounded-full flex items-center justify-center text-inkMuted hover:text-ink hover:bg-cardHover"
              >
                {viewMode === "list" ? (
                  <LayoutGrid className="w-4 h-4" />
                ) : (
                  <List className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        )}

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

        {(tab === "playlists" || tab === "albums") && (
          <div
            className={cn(
              viewMode === "grid"
                ? "grid grid-cols-2 gap-3"
                : "flex flex-col gap-2"
            )}
          >
            {(tab === "albums" ? albums : playlists).map((pl) => {
              const plTracks = pl.trackIds
                .map((id) => trackById.get(id))
                .filter((t): t is Track => Boolean(t));
              const subtitle =
                pl.id === "smart-liked"
                  ? `${plTracks.length} liked songs`
                  : pl.id === "smart-all"
                    ? `${plTracks.length} downloaded audio files`
                    : `${pl.type === "custom" ? "Your playlist" : pl.type === "album" ? "Album" : "Playlist"} · ${plTracks.length} songs`;

              if (viewMode === "grid") {
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => navigate(`/playlist/${pl.id}`)}
                    className="flex flex-col p-2.5 rounded-2xl mp-card hover:bg-cardHover text-left transition-colors"
                  >
                    <PlaylistCover
                      playlistId={pl.id}
                      type={pl.type}
                      thumbnail={pl.thumbnail}
                      tracks={plTracks}
                      title={pl.title}
                      className="w-full aspect-square rounded-xl mb-2"
                    />
                    <h2 className="text-sm font-bold text-ink truncate">
                      {pl.title}
                    </h2>
                    <p className="text-[11px] text-inkMuted truncate mt-0.5">
                      {subtitle}
                    </p>
                  </button>
                );
              }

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
            {tab === "albums" && albums.length === 0 && (
              <p className="col-span-2 text-center text-xs text-inkMuted py-8">
                No albums yet. Download an album in Fetch to see it here.
              </p>
            )}
          </div>
        )}

        {tab === "artists" && selectedArtist && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedArtist(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-inkMuted hover:text-ink"
              >
                <ArrowLeft className="w-4 h-4" />
                All Artists
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    playPlaylist(
                      selectedArtistTracks.map((t) => t.id),
                      undefined,
                      true
                    )
                  }
                  className="rounded-full mp-card px-3 py-1.5 text-xs font-semibold text-ink inline-flex items-center gap-1.5"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Shuffle
                </button>
                <button
                  type="button"
                  onClick={() =>
                    playPlaylist(selectedArtistTracks.map((t) => t.id))
                  }
                  className="rounded-full bg-accent text-accentInk px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Play
                </button>
              </div>
            </div>
            <h2 className="text-lg font-extrabold text-ink px-1">
              {selectedArtist}
            </h2>
            <div className="rounded-2xl mp-card p-1.5 flex flex-col gap-0.5">
              {selectedArtistTracks.map((track) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  isCurrent={currentTrackId === track.id}
                  isPlaying={isPlaying}
                  onPlay={() =>
                    playSingleTrack(
                      track.id,
                      selectedArtistTracks.map((t) => t.id)
                    )
                  }
                  onMore={() => setMenuTrack(track)}
                />
              ))}
            </div>
          </div>
        )}

        {tab === "artists" && !selectedArtist && (
          <div
            className={cn(
              viewMode === "grid"
                ? "grid grid-cols-2 gap-3"
                : "flex flex-col gap-2"
            )}
          >
            {artists.map(([name, artistTracks]) => {
              const thumb = artistTracks.find((t) => t.thumbnail)?.thumbnail;
              if (viewMode === "grid") {
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setSelectedArtist(name)}
                    className="flex flex-col items-center p-3 rounded-2xl mp-card hover:bg-cardHover text-center"
                  >
                    {thumb ? (
                      <TrackCover
                        src={thumb}
                        alt={name}
                        className="w-24 h-24 rounded-full mb-2"
                      />
                    ) : (
                      <div className="w-24 h-24 rounded-full bg-accent/15 flex items-center justify-center text-accent mb-2">
                        <User className="w-8 h-8" />
                      </div>
                    )}
                    <h2 className="text-sm font-bold text-ink truncate w-full">
                      {name}
                    </h2>
                    <p className="text-[11px] text-inkMuted">
                      Artist · {artistTracks.length} song
                      {artistTracks.length === 1 ? "" : "s"}
                    </p>
                  </button>
                );
              }
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSelectedArtist(name)}
                  className="flex items-center gap-3.5 p-3 rounded-2xl mp-card hover:bg-cardHover text-left"
                >
                  {thumb ? (
                    <TrackCover
                      src={thumb}
                      alt={name}
                      className="w-12 h-12 rounded-full shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-accent/15 flex items-center justify-center text-accent shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-bold text-ink truncate">
                      {name}
                    </h2>
                    <p className="text-xs text-inkMuted">
                      Artist · {artistTracks.length} song
                      {artistTracks.length === 1 ? "" : "s"}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {tab === "songs" && (
          <div className="rounded-2xl mp-card p-1.5 flex flex-col gap-0.5">
            {sortedTracks.map((track) => (
              <TrackRow
                key={track.id}
                track={track}
                isCurrent={currentTrackId === track.id}
                isPlaying={isPlaying}
                onPlay={() =>
                  playSingleTrack(
                    track.id,
                    sortedTracks.map((t) => t.id)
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
      />
    </PlayerShell>
  );
}
