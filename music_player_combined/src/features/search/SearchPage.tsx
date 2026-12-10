import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Disc3, Search, User, X } from "lucide-react";
import { PlaylistCover } from "@/components/CoverArt";
import { PlayerShell } from "@/components/PlayerShell";
import { TrackActionSheet } from "@/components/TrackActionSheet";
import { TrackRow } from "@/components/TrackRow";
import { cn } from "@/lib/utils";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { Track } from "@/types/player";

type SearchFilter = "all" | "songs" | "playlists" | "artists";

export function SearchPage() {
  const navigate = useNavigate();
  const tracks = usePlayerStore((s) => s.tracks);
  const syncedPlaylists = usePlayerStore((s) => s.syncedPlaylists);
  const customPlaylists = usePlayerStore((s) => s.customPlaylists);
  const currentTrackId = usePlayerStore((s) => s.player.currentTrackId);
  const isPlaying = usePlayerStore((s) => s.player.isPlaying);
  const playSingleTrack = usePlayerStore((s) => s.playSingleTrack);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SearchFilter>("all");
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);

  const trackById = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks]
  );

  const allPlaylists = useMemo(
    () => [...syncedPlaylists, ...customPlaylists],
    [customPlaylists, syncedPlaylists]
  );

  const collectionTrackIds = useMemo(() => {
    const ids = new Set<string>();
    for (const pl of syncedPlaylists) {
      for (const id of pl.trackIds) ids.add(id);
    }
    return ids;
  }, [syncedPlaylists]);

  const artists = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tracks) {
      const a = t.artist || "Unknown";
      counts.set(a, (counts.get(a) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [tracks]);

  const q = query.trim().toLowerCase();

  const matchingTracks = useMemo(() => {
    if (!q) {
      if (filter === "all") {
        return tracks.filter(
          (t) => !t.playlistId && !collectionTrackIds.has(t.id)
        );
      }
      return tracks;
    }
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.playlistTitle ?? "").toLowerCase().includes(q)
    );
  }, [collectionTrackIds, filter, q, tracks]);

  const matchingPlaylists = useMemo(() => {
    if (!q) return allPlaylists;
    return allPlaylists.filter((p) => p.title.toLowerCase().includes(q));
  }, [allPlaylists, q]);

  const matchingArtists = useMemo(() => {
    if (!q) return artists;
    return artists.filter((a) => a.name.toLowerCase().includes(q));
  }, [artists, q]);

  return (
    <PlayerShell title="Search">
      <div className="flex flex-col gap-4 mt-2">
        <div className="relative flex items-center rounded-xl mp-elevated px-3.5 py-2.5">
          <Search className="w-4 h-4 text-inkMuted shrink-0 mr-2.5" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="What do you want to listen to?"
            className="w-full bg-transparent border-0 p-0 text-sm text-ink placeholder:text-inkMuted focus:ring-0 focus:outline-none appearance-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="p-1 text-inkMuted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(["all", "songs", "playlists", "artists"] as SearchFilter[]).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize shrink-0 transition-colors",
                  filter === tab
                    ? "bg-accent text-accentInk"
                    : "mp-card text-inkMuted hover:text-ink"
                )}
              >
                {tab}
              </button>
            )
          )}
        </div>

        {!q && filter === "all" && (
          <section className="flex flex-col gap-2.5">
            <h2 className="text-sm font-bold text-ink">Browse your library</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  title: "Liked Songs",
                  subtitle: "Your favorites",
                  gradient: "from-sky-500/80 to-indigo-600/80",
                  onClick: () => navigate("/playlist/smart-liked"),
                },
                {
                  title: "All Downloads",
                  subtitle: `${tracks.length} offline`,
                  gradient: "from-cyan-500/80 to-blue-600/80",
                  onClick: () => navigate("/playlist/smart-all"),
                },
                {
                  title: "Playlists",
                  subtitle: `${allPlaylists.length} collections`,
                  gradient: "from-teal-500/80 to-sky-600/80",
                  onClick: () => setFilter("playlists"),
                },
                {
                  title: "Artists",
                  subtitle: `${artists.length} artists`,
                  gradient: "from-indigo-500/80 to-violet-600/80",
                  onClick: () => setFilter("artists"),
                },
                {
                  title: "All Songs",
                  subtitle: "Quick filter",
                  gradient: "from-blue-500/80 to-cyan-600/80",
                  onClick: () => setFilter("songs"),
                },
                {
                  title: "Fetch Music",
                  subtitle: "Search or paste link",
                  gradient: "from-sky-600/80 to-slate-700/80",
                  onClick: () => navigate("/fetch"),
                },
              ].map((tile) => (
                <button
                  key={tile.title}
                  type="button"
                  onClick={tile.onClick}
                  className={cn(
                    "relative overflow-hidden rounded-xl p-3.5 h-20 text-left bg-gradient-to-br text-white shadow-sm hover:opacity-95 active:scale-[0.98] transition-all",
                    tile.gradient
                  )}
                >
                  <p className="text-sm font-extrabold leading-tight">
                    {tile.title}
                  </p>
                  <p className="text-[11px] text-white/80 mt-0.5">
                    {tile.subtitle}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {(filter === "all" || filter === "playlists") &&
          matchingPlaylists.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-inkMuted uppercase tracking-wider">
                Albums &amp; Playlists
              </h2>
              <div className="grid grid-cols-1 gap-2">
                {matchingPlaylists.map((pl) => {
                  const plTracks = pl.trackIds
                    .map((id) => trackById.get(id))
                    .filter((t): t is Track => Boolean(t));
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => navigate(`/playlist/${pl.id}`)}
                      className="flex items-center gap-3 p-2 rounded-xl mp-card hover:bg-cardHover text-left"
                    >
                      <PlaylistCover
                        playlistId={pl.id}
                        type={pl.type}
                        thumbnail={pl.thumbnail}
                        tracks={plTracks}
                        title={pl.title}
                        className="w-12 h-12 rounded-lg shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink truncate">
                          {pl.title}
                        </p>
                        <p className="text-xs text-inkMuted truncate">
                          {pl.type === "album" ? "Album" : "Playlist"} · {plTracks.length} songs
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

        {(filter === "all" || filter === "artists") &&
          matchingArtists.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-inkMuted uppercase tracking-wider">
                Artists
              </h2>
              <div className="flex flex-wrap gap-2">
                {matchingArtists.slice(0, 12).map((a) => (
                  <button
                    key={a.name}
                    type="button"
                    onClick={() =>
                      navigate(`/artist/${encodeURIComponent(a.name)}`)
                    }
                    className="rounded-full mp-card px-3.5 py-2 text-xs font-semibold text-ink hover:bg-cardHover inline-flex items-center gap-1.5"
                  >
                    <User className="w-3.5 h-3.5 text-accent" />
                    <span>{a.name}</span>
                    <span className="text-inkMuted">({a.count})</span>
                  </button>
                ))}
              </div>
            </section>
          )}

        {(filter === "songs" ||
          (filter === "all" && (q.length > 0 || matchingTracks.length > 0))) && (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-bold text-inkMuted uppercase tracking-wider">
              {filter === "all" && !q ? "Singles" : "Songs"} ({matchingTracks.length})
            </h2>
            {matchingTracks.length === 0 ? (
              <div className="rounded-2xl mp-card p-6 text-center text-sm text-inkMuted flex flex-col items-center gap-2">
                <Disc3 className="w-6 h-6" />
                <span>No matching downloaded songs</span>
              </div>
            ) : (
              <div className="rounded-2xl mp-card p-1.5 flex flex-col gap-0.5">
                {matchingTracks.map((track) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    isCurrent={currentTrackId === track.id}
                    isPlaying={isPlaying}
                    onPlay={() =>
                      playSingleTrack(
                        track.id,
                        matchingTracks.map((t) => t.id)
                      )
                    }
                    onMore={() => setMenuTrack(track)}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      <TrackActionSheet
        track={menuTrack}
        onClose={() => setMenuTrack(null)}
      />
    </PlayerShell>
  );
}
