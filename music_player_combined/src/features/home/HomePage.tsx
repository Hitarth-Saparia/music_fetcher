import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import {
  ExternalLink,
  FolderOpen,
  Headphones,
  Play,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { PlaylistCover, TrackCover } from "@/components/CoverArt";
import { PlayerShell } from "@/components/PlayerShell";
import { TrackActionSheet } from "@/components/TrackActionSheet";
import { TrackRow } from "@/components/TrackRow";
import { getTimeGreeting } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { Playlist, Track } from "@/types/player";

type HomeFilter = "all" | "playlists" | "songs";

export function HomePage() {
  const navigate = useNavigate();
  const tracks = usePlayerStore((s) => s.tracks);
  const syncedPlaylists = usePlayerStore((s) => s.syncedPlaylists);
  const customPlaylists = usePlayerStore((s) => s.customPlaylists);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const recentTrackIds = usePlayerStore((s) => s.recentTrackIds);
  const currentTrackId = usePlayerStore((s) => s.player.currentTrackId);
  const isPlaying = usePlayerStore((s) => s.player.isPlaying);
  const playSingleTrack = usePlayerStore((s) => s.playSingleTrack);
  const playPlaylist = usePlayerStore((s) => s.playPlaylist);
  const syncDownloads = usePlayerStore((s) => s.syncDownloads);
  const importLocalFiles = usePlayerStore((s) => s.importLocalFiles);

  const [filter, setFilter] = useState<HomeFilter>("all");
  const [greeting, setGreeting] = useState(() => getTimeGreeting());
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);

  useEffect(() => {
    const syncGreeting = () => {
      setGreeting(getTimeGreeting());
    };
    syncGreeting();

    const intervalId = window.setInterval(syncGreeting, 15_000);
    const onVisibilityChange = () => {
      if (!document.hidden) syncGreeting();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", syncGreeting);

    let disposed = false;
    let appListener: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener("appStateChange", ({ isActive }) => {
        if (isActive) syncGreeting();
      }).then((handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          appListener = handle;
        }
      });
    }

    return () => {
      disposed = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", syncGreeting);
      void appListener?.remove();
    };
  }, []);

  const collectionTrackIds = useMemo(() => {
    const ids = new Set<string>();
    for (const pl of syncedPlaylists) {
      for (const tid of pl.trackIds) ids.add(tid);
    }
    return ids;
  }, [syncedPlaylists]);

  const standaloneSingles = useMemo(
    () => tracks.filter((t) => !t.playlistId && !collectionTrackIds.has(t.id)),
    [collectionTrackIds, tracks]
  );

  const allPlaylists: Playlist[] = useMemo(() => {
    const smart: Playlist[] = [
      ...syncedPlaylists,
      ...customPlaylists,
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
        title: "All Downloads",
        type: "smart",
        thumbnail: null,
        source: "music_fetcher",
        createdAt: Date.now(),
        trackIds: tracks.map((t) => t.id),
      },
    ];
    return smart;
  }, [customPlaylists, likedTrackIds, syncedPlaylists, tracks]);

  const quickGrid = allPlaylists.slice(0, 6);
  const topArtists = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const t of tracks) {
      const name = (t.artist || "Unknown").split(",")[0].trim();
      if (!name || name === "Unknown" || name === "Spotify" || name === "YouTube") continue;
      const list = map.get(name) ?? [];
      list.push(t);
      map.set(name, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 10);
  }, [tracks]);
  const recentTracks = useMemo(
    () =>
      recentTrackIds
        .map((id) => tracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t))
        .slice(0, 10),
    [recentTrackIds, tracks]
  );

  const trackById = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks]
  );

  const openDownloader = () => {
    navigate("/fetch");
  };

  return (
    <PlayerShell title={greeting}>
      <div className="flex flex-col gap-5 mt-1">
        {/* Spotify category pills + Offline status */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {(["all", "playlists", "songs"] as HomeFilter[]).map((pill) => (
              <button
                key={pill}
                type="button"
                onClick={() => setFilter(pill)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors",
                  filter === pill
                    ? "bg-accent text-accentInk"
                    : "mp-card text-ink hover:bg-cardHover"
                )}
              >
                {pill}
              </button>
            ))}
          </div>
          {tracks.length > 0 && (
            <span className="text-[11px] font-medium text-inkMuted shrink-0">
              {tracks.length} offline
            </span>
          )}
        </div>

        {/* Spotify 2-column quick picks grid */}
        {tracks.length > 0 && filter !== "songs" && (
          <section className="grid grid-cols-2 gap-2">
            {quickGrid.map((pl) => {
              const plTracks = pl.trackIds
                .map((id) => trackById.get(id))
                .filter((t): t is Track => Boolean(t));
              return (
                <div
                  key={pl.id}
                  onClick={() => navigate(`/playlist/${pl.id}`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") navigate(`/playlist/${pl.id}`);
                  }}
                  className="group relative flex items-center gap-2.5 rounded-xl mp-card overflow-hidden pr-2 cursor-pointer hover:bg-cardHover transition-colors"
                >
                  <PlaylistCover
                    playlistId={pl.id}
                    type={pl.type}
                    thumbnail={pl.thumbnail}
                    tracks={plTracks}
                    title={pl.title}
                    className="w-14 h-14 shrink-0"
                  />
                  <span className="text-xs font-semibold text-ink line-clamp-2 flex-1">
                    {pl.title}
                  </span>
                  {plTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playPlaylist(plTracks.map((t) => t.id));
                      }}
                      aria-label={`Play ${pl.title}`}
                      className="w-8 h-8 rounded-full bg-accent text-accentInk flex items-center justify-center shrink-0 shadow active:scale-95 transition-transform"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Empty State when no downloaded audio found yet */}
        {tracks.length === 0 && (
          <section className="rounded-2xl mp-card p-6 flex flex-col items-center text-center gap-4 mt-2">
            <div className="w-16 h-16 rounded-2xl bg-accent/15 flex items-center justify-center text-accent">
              <Headphones className="w-8 h-8" />
            </div>
            <div className="flex flex-col gap-1 max-w-sm">
              <h2 className="text-lg font-bold text-ink">
                Your Downloaded Music Appears Here
              </h2>
              <p className="text-sm text-inkMuted">
                Fetch YouTube or Spotify songs, albums, and playlists and play
                them offline right here.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const count = await syncDownloads(true);
                  toast.info(
                    count > 0
                      ? `Synced ${count} tracks`
                      : "No downloaded MP3s detected yet"
                  );
                }}
                className="rounded-full bg-accent text-accentInk px-5 py-2.5 text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync Downloads
              </button>
              {Capacitor.isNativePlatform() ? (
                <button
                  type="button"
                  onClick={openDownloader}
                  className="rounded-full mp-card px-4 py-2.5 text-xs font-semibold text-ink flex items-center gap-1.5 hover:bg-cardHover"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Fetch Music
                </button>
              ) : (
                <label className="rounded-full mp-card px-4 py-2.5 text-xs font-semibold text-ink flex items-center gap-1.5 hover:bg-cardHover cursor-pointer">
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Load Local MP3s</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.m4a,.wav,.flac"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) {
                        const n = importLocalFiles(e.target.files);
                        if (n > 0) toast.success(`Loaded ${n} tracks`);
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </section>
        )}

        {/* Downloaded & Custom Playlists horizontal shelf */}
        {(syncedPlaylists.length > 0 || customPlaylists.length > 0) &&
          filter !== "songs" && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-ink">
                  Albums &amp; Playlists
                </h2>
                <button
                  type="button"
                  onClick={() => navigate("/library")}
                  className="text-xs font-semibold text-inkMuted hover:text-ink"
                >
                  Show all
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                {[...syncedPlaylists, ...customPlaylists].map((pl) => {
                  const plTracks = pl.trackIds
                    .map((id) => trackById.get(id))
                    .filter((t): t is Track => Boolean(t));
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => navigate(`/playlist/${pl.id}`)}
                      className="w-36 shrink-0 snap-start flex flex-col gap-2 text-left group"
                    >
                      <div className="relative w-36 h-36 rounded-xl overflow-hidden shadow-md">
                        <PlaylistCover
                          playlistId={pl.id}
                          type={pl.type}
                          thumbnail={pl.thumbnail}
                          tracks={plTracks}
                          title={pl.title}
                          className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-ink truncate">
                          {pl.title}
                        </p>
                        <p className="text-xs text-inkMuted truncate">
                          {pl.type === "album" ? "Album · " : ""}
                          {plTracks.length} track
                          {plTracks.length === 1 ? "" : "s"}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

        {/* Recently Played shelf */}
        {recentTracks.length > 0 && filter === "all" && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold text-ink">Jump Back In</h2>
            <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
              {recentTracks.map((t) => (
                <button
                  key={`rec-${t.id}`}
                  type="button"
                  onClick={() => playSingleTrack(t.id)}
                  className="w-28 shrink-0 snap-start flex flex-col gap-1.5 text-left"
                >
                  <TrackCover
                    src={t.thumbnail}
                    alt={t.title}
                    className="w-28 h-28 rounded-xl shadow"
                    size="lg"
                  />
                  <p className="text-xs font-semibold text-ink truncate">
                    {t.title}
                  </p>
                  <p className="text-[11px] text-inkMuted truncate">
                    {t.artist}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Top Artists circular shelf */}
        {topArtists.length > 0 && filter === "all" && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Your Artists</h2>
              <button
                type="button"
                onClick={() => navigate("/library")}
                className="text-xs font-semibold text-inkMuted hover:text-ink"
              >
                Show all
              </button>
            </div>
            <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x">
              {topArtists.map(([artistName, artistTracks]) => {
                const thumb = artistTracks.find((t) => t.thumbnail)?.thumbnail ?? null;
                return (
                  <button
                    key={artistName}
                    type="button"
                    onClick={() =>
                      playPlaylist(artistTracks.map((t) => t.id))
                    }
                    className="w-24 shrink-0 snap-start flex flex-col items-center gap-1.5 text-center"
                  >
                    <TrackCover
                      src={thumb}
                      alt={artistName}
                      className="w-24 h-24 rounded-full shadow"
                      size="lg"
                    />
                    <p className="text-xs font-semibold text-ink truncate w-full">
                      {artistName}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Recently Downloaded tracks list (singles on All; everything on Songs) */}
        {tracks.length > 0 &&
          filter !== "playlists" &&
          (filter === "songs" || standaloneSingles.length > 0) && (
            <section className="flex flex-col gap-2">
              <h2 className="text-lg font-bold text-ink">
                {filter === "songs" ? "All Downloaded Songs" : "Singles"}
              </h2>
              <div className="rounded-2xl mp-card p-1.5 flex flex-col gap-0.5">
                {(filter === "songs"
                  ? tracks
                  : standaloneSingles.slice(0, 20)
                ).map((track) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    isCurrent={currentTrackId === track.id}
                    isPlaying={isPlaying}
                    onPlay={() =>
                      playSingleTrack(
                        track.id,
                        (filter === "songs" ? tracks : standaloneSingles).map(
                          (t) => t.id
                        )
                      )
                    }
                    onMore={() => setMenuTrack(track)}
                  />
                ))}
              </div>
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
