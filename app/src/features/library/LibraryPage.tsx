import { useEffect } from "react";
import { Link } from "react-router";
import { Filesystem } from "@capacitor/filesystem";
import { Share as CapShare } from "@capacitor/share";
import { Capacitor } from "@capacitor/core";
import { Disc3, Pause, Play, Share } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { formatDuration, formatFileSize } from "@/lib/formatters";
import { hapticLight } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { LibraryTrack } from "@/types/music";

export function LibraryPage() {
  const library = useAppStore((s) => s.library);
  const player = useAppStore((s) => s.player);
  const playTrack = useAppStore((s) => s.playTrack);
  const togglePlayPause = useAppStore((s) => s.togglePlayPause);
  const updateLibraryTrack = useAppStore((s) => s.updateLibraryTrack);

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
        toast.success("Copied MP3 download link");
        return;
      }

      toast.info(track.filename);
    } catch {
      // User dismissed native share sheet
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
        {/* Page Title */}
        <section className="flex items-baseline justify-between gap-2 pb-1">
          <h1 className="font-display text-display-lg-mobile text-surface-foreground">
            Library
          </h1>
          <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant tabular-nums">
            {library.length} {library.length === 1 ? "MP3" : "MP3s"}
          </span>
        </section>

        {library.length === 0 ? (
          <div className="rounded-xl glass-surface p-6 flex flex-col items-center text-center gap-3 mt-4">
            <Disc3 className="h-8 w-8 text-surface-on-variant" aria-hidden="true" />
            <h2 className="font-title text-title-md text-surface-foreground">
              No downloaded songs yet
            </h2>
            <p className="font-body text-body-sm text-surface-on-variant">
              Completed MP3s with cover art will appear here for playback and sharing.
            </p>
            <Link
              to="/"
              className="mt-1 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground px-5 py-2.5 font-label text-label-lg"
            >
              Fetch a track
            </Link>
          </div>
        ) : (
          <section aria-label="Downloaded tracks">
            <article className="w-full rounded-xl glass-surface p-2 flex flex-col divide-y divide-[var(--mf-divider)]">
              {library.map((track) => {
                const isCurrent = player.currentTrackId === track.id;
                const isTrackPlaying = isCurrent && player.isPlaying;

                return (
                  <div
                    key={track.id}
                    className={cn(
                      "flex items-center gap-3 p-2.5 rounded-md transition-colors duration-state-change ease-state-change",
                      isCurrent
                        ? "bg-surface/50 dark:bg-surface-foreground/10"
                        : "hover:bg-surface/40 dark:hover:bg-surface-foreground/5"
                    )}
                  >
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
                        {(() => {
                          const sizeLabel = formatFileSize(track.sizeBytes);
                          return sizeLabel
                            ? `${track.artist} · ${sizeLabel}`
                            : track.artist;
                        })()}
                      </p>
                    </div>

                    <span className="font-mono text-mono-sm text-surface-on-variant tabular-nums shrink-0">
                      {formatDuration(track.duration)}
                    </span>

                    <button
                      type="button"
                      onClick={() => handlePlayRow(track)}
                      aria-label={
                        isTrackPlaying
                          ? `Pause ${track.title}`
                          : `Play ${track.title}`
                      }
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
                      onClick={() => void handleShare(track)}
                      aria-label={`Share ${track.title}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full text-surface-on-variant hover:text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/15 transition-colors duration-state-change ease-state-change shrink-0"
                    >
                      <Share className="h-[18px] w-[18px]" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </article>
          </section>
        )}
      </motion.main>
    </AppShell>
  );
}
