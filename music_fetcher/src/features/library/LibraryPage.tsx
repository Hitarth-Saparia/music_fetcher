import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { Filesystem } from "@capacitor/filesystem";
import { Share as CapShare } from "@capacitor/share";
import { Capacitor } from "@capacitor/core";
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  Disc3,
  Download,
  FileText,
  FolderOpen,
  Pause,
  Play,
  Share,
  X,
} from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { MusicFetcherNative } from "@/api/native-plugin";
import { AppShell } from "@/components/AppShell";
import { formatDuration, formatFileSize } from "@/lib/formatters";
import { hapticLight } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { LibraryTrack } from "@/types/music";

export interface CollectionHistoryEntry {
  kind: "collection";
  jobId: string;
  title: string;
  collectionType: "album" | "playlist";
  thumbnail: string | null;
  tracks: LibraryTrack[];
  totalDuration: number;
  totalSizeBytes: number;
  addedAt: number;
}

export interface TrackHistoryEntry {
  kind: "track";
  track: LibraryTrack;
  addedAt: number;
}

export type HistoryEntry = CollectionHistoryEntry | TrackHistoryEntry;

export function buildDownloadHistoryEntries(
  library: LibraryTrack[]
): HistoryEntry[] {
  const collectionMap = new Map<string, LibraryTrack[]>();
  const singleEntries: TrackHistoryEntry[] = [];

  for (const track of library) {
    if (
      track.collectionType === "album" ||
      track.collectionType === "playlist"
    ) {
      const existing = collectionMap.get(track.jobId);
      if (existing) {
        existing.push(track);
      } else {
        collectionMap.set(track.jobId, [track]);
      }
    } else {
      singleEntries.push({
        kind: "track",
        track,
        addedAt: track.addedAt,
      });
    }
  }

  const collectionEntries: CollectionHistoryEntry[] = [];
  for (const [jobId, tracks] of collectionMap.entries()) {
    const first = tracks[0];
    const totalDuration = tracks.reduce(
      (sum, item) => sum + (item.duration || 0),
      0
    );
    const totalSizeBytes = tracks.reduce(
      (sum, item) => sum + (item.sizeBytes || 0),
      0
    );
    const addedAt = tracks.reduce(
      (latest, item) => Math.max(latest, item.addedAt),
      0
    );
    collectionEntries.push({
      kind: "collection",
      jobId,
      title: first.collectionTitle || first.title,
      collectionType: first.collectionType === "album" ? "album" : "playlist",
      thumbnail: first.collectionThumbnail ?? first.thumbnail ?? null,
      tracks,
      totalDuration,
      totalSizeBytes,
      addedAt,
    });
  }

  return [...collectionEntries, ...singleEntries].sort(
    (a, b) => b.addedAt - a.addedAt
  );
}

interface TrackRowProps {
  track: LibraryTrack;
  isTrackPlaying: boolean;
  onPlay: (track: LibraryTrack) => void;
  onShare: (track: LibraryTrack) => void;
  onOpenLyrics: (track: LibraryTrack) => void;
}

function TrackRow({
  track,
  isTrackPlaying,
  onPlay,
  onShare,
  onOpenLyrics,
}: TrackRowProps) {
  const sizeLabel = formatFileSize(track.sizeBytes);
  const showWebDownload = !Capacitor.isNativePlatform() && Boolean(track.audioUrl);

  return (
    <div className="flex items-center gap-3 px-4 py-3.5 transition-colors duration-state-change ease-state-change">
      {track.thumbnail ? (
        <img
          src={track.thumbnail}
          alt={`${track.title} cover`}
          className="w-12 h-12 rounded-sm object-cover shrink-0"
        />
      ) : (
        <div className="w-12 h-12 rounded-sm bg-surface-variant flex items-center justify-center shrink-0">
          <Disc3 className="h-5 w-5 text-surface-on-variant" aria-hidden="true" />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <h2 className="font-label text-label-lg text-surface-foreground truncate">
          {track.title}
        </h2>
        <p className="font-body text-body-sm text-surface-on-variant truncate">
          {track.artist}
        </p>
      </div>

      <div className="flex flex-col items-end shrink-0 tabular-nums">
        <span className="font-mono text-mono-sm text-surface-on-variant">
          {formatDuration(track.duration)}
        </span>
        {sizeLabel && (
          <span className="font-mono text-[11px] leading-tight text-surface-on-variant/80">
            {sizeLabel}
          </span>
        )}
      </div>

      {track.lyrics && (
        <button
          type="button"
          onClick={() => onOpenLyrics(track)}
          aria-label={`View lyrics for ${track.title}`}
          title="Lyrics"
          className="inline-flex items-center justify-center w-8 h-8 rounded-full glass-pill text-surface-on-variant hover:text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/15 transition-colors duration-state-change ease-state-change shrink-0"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {showWebDownload && (
        <a
          href={track.audioUrl}
          download={track.filename}
          aria-label={`Save ${track.title}`}
          title="Save MP3 to device"
          className="inline-flex items-center justify-center w-8 h-8 rounded-full glass-pill text-surface-on-variant hover:text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/15 transition-colors duration-state-change ease-state-change shrink-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
        </a>
      )}

      <button
        type="button"
        onClick={() => onPlay(track)}
        aria-label={isTrackPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
        className={cn(
          "inline-flex items-center justify-center w-8 h-8 rounded-full transition-transform duration-state-change ease-state-change active:scale-95 shrink-0",
          isTrackPlaying
            ? "bg-primary text-primary-foreground"
            : "glass-pill text-surface-foreground hover:bg-surface dark:hover:bg-surface-foreground/20"
        )}
      >
        {isTrackPlaying ? (
          <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
        ) : (
          <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        onClick={() => onShare(track)}
        aria-label={`Share ${track.title}`}
        className="inline-flex items-center justify-center w-8 h-8 rounded-full text-surface-on-variant hover:text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/15 transition-colors duration-state-change ease-state-change shrink-0"
      >
        <Share className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
    </div>
  );
}

export function LibraryPage() {
  const library = useAppStore((s) => s.library);
  const player = useAppStore((s) => s.player);
  const playTrack = useAppStore((s) => s.playTrack);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const updateLibraryTrack = useAppStore((s) => s.updateLibraryTrack);
  const addLibraryTracks = useAppStore((s) => s.addLibraryTracks);

  const [selectedCollectionJobId, setSelectedCollectionJobId] = useState<
    string | null
  >(null);
  const [lyricsTrack, setLyricsTrack] = useState<LibraryTrack | null>(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
      return;
    }
    let cancelled = false;
    void MusicFetcherNative.listDownloadedTracks()
      .then(({ tracks }) => {
        if (cancelled || !tracks?.length) return;
        const current = useAppStore.getState().library;
        const existingKeys = new Set(
          current.flatMap((t) => [t.filename, t.localUri].filter(Boolean))
        );
        const missing: LibraryTrack[] = tracks
          .filter(
            (item) =>
              !existingKeys.has(item.filename) &&
              !existingKeys.has(item.download_url)
          )
          .map((item, idx) => ({
            id: `local-${item.filename}-${item.added_at ?? idx}`,
            jobId: "local",
            filename: item.filename,
            title: item.title,
            artist: item.artist,
            duration: item.duration || 0,
            sizeBytes: item.size_bytes,
            thumbnail: null,
            audioUrl: Capacitor.convertFileSrc(item.download_url),
            localUri: item.download_url,
            source: item.lyrics ? "spotify" : "youtube",
            quality: "320",
            addedAt: item.added_at ?? Date.now(),
            lyrics: item.lyrics ?? null,
          }));
        if (missing.length > 0) {
          addLibraryTracks(missing);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [addLibraryTracks]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const missingSize = library.filter((t) => t.localUri && !t.sizeBytes);
    if (missingSize.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missingSize.map(async (track) => {
        if (!track.localUri) return;
        try {
          const info = await Filesystem.stat({ path: track.localUri });
          if (!cancelled && info.size > 0) {
            updateLibraryTrack(track.id, { sizeBytes: info.size });
          }
        } catch {
          // Ignore stat failures for legacy or moved files
        }
      })
    );

    return () => {
      cancelled = true;
    };
  }, [library, updateLibraryTrack]);

  const historyEntries = useMemo(
    () => buildDownloadHistoryEntries(library),
    [library]
  );

  const selectedCollection = useMemo(
    () =>
      selectedCollectionJobId
        ? historyEntries.find(
            (entry): entry is CollectionHistoryEntry =>
              entry.kind === "collection" &&
              entry.jobId === selectedCollectionJobId
          ) ?? null
        : null,
    [historyEntries, selectedCollectionJobId]
  );

  const activeTrack =
    library.find((t) => t.id === player.currentTrackId) ?? library[0] ?? null;

  const progressPct =
    player.currentTrackId === activeTrack?.id && player.duration > 0
      ? Math.min(100, Math.round((player.currentTime / player.duration) * 100))
      : 0;

  const handlePlayRow = (track: LibraryTrack) => {
    void hapticLight();
    playTrack(track.id);
  };

  const handleMiniToggle = () => {
    void hapticLight();
    if (!activeTrack) return;
    if (player.currentTrackId !== activeTrack.id) {
      playTrack(activeTrack.id);
    } else {
      togglePlayPause();
    }
  };

  const handleShare = async (track: LibraryTrack) => {
    void hapticLight();
    const shareTarget = track.localUri || track.audioUrl;
    try {
      if (Capacitor.isNativePlatform()) {
        await CapShare.share({
          title: `${track.artist} - ${track.title}`,
          text: `${track.title} by ${track.artist}`,
          url: shareTarget,
          dialogTitle: "Share MP3",
        });
        return;
      }

      if (navigator.share) {
        await navigator.share({
          title: track.title,
          text: `${track.title} — ${track.artist}`,
          url: track.audioUrl,
        });
        return;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(track.audioUrl);
        toast.success("Copied audio download link");
        return;
      }

      toast.info(track.filename);
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleOpenLyrics = (track: LibraryTrack) => {
    void hapticLight();
    setLyricsTrack(track);
  };

  const handleCopyLyrics = async () => {
    if (!lyricsTrack?.lyrics) return;
    void hapticLight();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(lyricsTrack.lyrics);
        toast.success("Copied lyrics to clipboard");
      }
    } catch {
      toast.error("Could not copy lyrics");
    }
  };

  const miniPlayer = activeTrack ? (
    <div className="px-gutter-md pb-2 max-w-md w-full mx-auto">
      <div
        aria-label="Now playing mini player"
        className="relative overflow-hidden rounded-xl glass-surface"
      >
        <div className="flex items-center gap-3 px-3.5 py-2.5">
          {activeTrack.thumbnail ? (
            <img
              src={activeTrack.thumbnail}
              alt="Now playing cover"
              className="w-10 h-10 rounded-sm object-cover shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-sm bg-surface-variant flex items-center justify-center shrink-0">
              <Disc3 className="h-5 w-5 text-surface-on-variant" aria-hidden="true" />
            </div>
          )}
          <div className="flex-1 min-w-0 flex flex-col">
            <span className="font-label text-label-lg text-surface-foreground truncate">
              {activeTrack.title}
            </span>
            <span className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant truncate">
              {activeTrack.artist}
            </span>
          </div>
          <button
            type="button"
            onClick={handleMiniToggle}
            aria-label={
              player.currentTrackId === activeTrack.id && player.isPlaying
                ? "Pause"
                : "Play"
            }
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-primary text-primary-foreground transition-transform duration-state-change ease-state-change hover:opacity-90 active:scale-95 shrink-0"
          >
            {player.currentTrackId === activeTrack.id && player.isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>
        </div>
        {/* Thin Progress Line */}
        <div
          className="w-full h-0.5 bg-[var(--mf-progress-track)]"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full bg-primary transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  ) : null;

  return (
    <AppShell bottomAccessory={miniPlayer}>
      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        className="flex-1 flex flex-col px-page-margin pt-4 pb-8 gap-gutter-md max-w-md w-full mx-auto"
      >
        {selectedCollection ? (
          <>
            <section className="flex items-center justify-between gap-2 pb-1">
              <button
                type="button"
                onClick={() => {
                  void hapticLight();
                  setSelectedCollectionJobId(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-2 font-label text-label-md text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/15 transition-colors duration-state-change ease-state-change"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Download history</span>
              </button>
              <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant tabular-nums">
                {selectedCollection.tracks.length}{" "}
                {selectedCollection.tracks.length === 1 ? "song" : "songs"}
              </span>
            </section>

            {/* Collection Header Card */}
            <section className="rounded-xl glass-surface p-4 flex items-center gap-4">
              {selectedCollection.thumbnail ? (
                <img
                  src={selectedCollection.thumbnail}
                  alt={selectedCollection.title}
                  className="w-20 h-20 rounded-md object-cover shadow-cover-art shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-md bg-surface-variant flex items-center justify-center shrink-0">
                  <FolderOpen className="h-7 w-7 text-surface-on-variant" aria-hidden="true" />
                </div>
              )}
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <span className="inline-flex w-fit items-center rounded-full glass-pill px-2.5 py-0.5 font-label text-label-sm uppercase tracking-wider text-surface-on-variant">
                  {selectedCollection.collectionType}
                </span>
                <h1 className="font-headline text-headline-md text-surface-foreground truncate">
                  {selectedCollection.title}
                </h1>
                <p className="font-body text-body-sm text-surface-on-variant tabular-nums">
                  {[
                    `${selectedCollection.tracks.length} ${
                      selectedCollection.tracks.length === 1 ? "song" : "songs"
                    }`,
                    formatFileSize(selectedCollection.totalSizeBytes),
                    selectedCollection.totalDuration > 0
                      ? formatDuration(selectedCollection.totalDuration)
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </section>

            {/* Downloaded Songs inside Collection */}
            <section aria-label={`${selectedCollection.title} songs`}>
              <article className="w-full rounded-xl glass-surface overflow-hidden divide-y divide-[var(--mf-divider)]">
                {selectedCollection.tracks.map((track) => {
                  const isTrackPlaying =
                    player.currentTrackId === track.id && player.isPlaying;
                  return (
                    <TrackRow
                      key={track.id}
                      track={track}
                      isTrackPlaying={isTrackPlaying}
                      onPlay={handlePlayRow}
                      onShare={(t) => void handleShare(t)}
                      onOpenLyrics={handleOpenLyrics}
                    />
                  );
                })}
              </article>
            </section>
          </>
        ) : (
          <>
            {/* Page Title */}
            <section className="flex items-baseline justify-between gap-2 pb-1">
              <div>
                <h1 className="font-display text-display-lg-mobile text-surface-foreground">
                  Download History
                </h1>
                <p className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant">
                  Saved tracks, albums &amp; playlists
                </p>
              </div>
              <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant tabular-nums">
                {library.length} {library.length === 1 ? "song" : "songs"}
              </span>
            </section>

            {historyEntries.length === 0 ? (
              <div className="rounded-xl glass-surface p-6 flex flex-col items-center text-center gap-3 mt-4">
                <Disc3 className="h-8 w-8 text-surface-on-variant" aria-hidden="true" />
                <h2 className="font-title text-title-md text-surface-foreground">
                  No downloads yet
                </h2>
                <p className="font-body text-body-sm text-surface-on-variant">
                  Completed tracks, albums, and playlists appear here for
                  playback and sharing.
                </p>
                <Link
                  to="/"
                  className="mt-1 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground px-5 py-2.5 font-label text-label-lg"
                >
                  Fetch a track
                </Link>
              </div>
            ) : (
              <section aria-label="Download history list">
                <article className="w-full rounded-xl glass-surface overflow-hidden divide-y divide-[var(--mf-divider)]">
                  {historyEntries.map((entry) => {
                    if (entry.kind === "collection") {
                      const metaParts = [
                        entry.collectionType === "album" ? "Album" : "Playlist",
                        `${entry.tracks.length} ${
                          entry.tracks.length === 1 ? "song" : "songs"
                        }`,
                        formatFileSize(entry.totalSizeBytes),
                      ].filter(Boolean);

                      return (
                        <button
                          key={`collection-${entry.jobId}`}
                          type="button"
                          onClick={() => {
                            void hapticLight();
                            setSelectedCollectionJobId(entry.jobId);
                          }}
                          className="w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-surface/40 dark:hover:bg-surface-foreground/10 transition-colors duration-state-change ease-state-change"
                        >
                          {entry.thumbnail ? (
                            <img
                              src={entry.thumbnail}
                              alt={`${entry.title} cover`}
                              className="w-12 h-12 rounded-sm object-cover shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-sm bg-surface-variant flex items-center justify-center shrink-0">
                              <FolderOpen
                                className="h-5 w-5 text-surface-on-variant"
                                aria-hidden="true"
                              />
                            </div>
                          )}

                          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                            <h2 className="font-label text-label-lg text-surface-foreground truncate">
                              {entry.title}
                            </h2>
                            <p className="font-body text-body-sm text-surface-on-variant truncate tabular-nums">
                              {metaParts.join(" · ")}
                            </p>
                          </div>

                          {entry.totalDuration > 0 && (
                            <span className="font-mono text-mono-sm text-surface-on-variant tabular-nums shrink-0">
                              {formatDuration(entry.totalDuration)}
                            </span>
                          )}

                          <ChevronRight
                            className="h-5 w-5 text-surface-on-variant shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                      );
                    }

                    const track = entry.track;
                    const isTrackPlaying =
                      player.currentTrackId === track.id && player.isPlaying;
                    return (
                      <TrackRow
                        key={track.id}
                        track={track}
                        isTrackPlaying={isTrackPlaying}
                        onPlay={handlePlayRow}
                        onShare={(t) => void handleShare(t)}
                        onOpenLyrics={handleOpenLyrics}
                      />
                    );
                  })}
                </article>
              </section>
            )}
          </>
        )}
      </motion.main>

      {/* Lyrics Modal */}
      {lyricsTrack && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Lyrics for ${lyricsTrack.title}`}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setLyricsTrack(null)}
        >
          <div
            className="w-full max-w-md max-h-[80dvh] rounded-2xl glass-surface p-5 flex flex-col gap-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-headline text-title-md text-surface-foreground truncate">
                  {lyricsTrack.title}
                </h2>
                <p className="font-body text-body-sm text-surface-on-variant truncate">
                  {lyricsTrack.artist}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyLyrics()}
                  aria-label="Copy lyrics"
                  className="inline-flex items-center gap-1 rounded-full glass-pill px-3 py-1.5 font-label text-label-sm text-surface-foreground"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLyricsTrack(null)}
                  aria-label="Close lyrics"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full glass-pill text-surface-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto pr-1 font-body text-body-md text-surface-foreground whitespace-pre-wrap leading-relaxed">
              {lyricsTrack.lyrics}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
