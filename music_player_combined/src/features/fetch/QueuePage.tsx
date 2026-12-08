import { Link } from "react-router";
import { AudioLines, Disc3, PlayCircle, RefreshCw, X } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { cancelDownload, startDownload } from "@/api/client";
import { AppShell } from "@/components/AppShell";
import { formatAudioQualityLabel, formatFileSize } from "@/lib/formatters";
import { hapticError, hapticLight, hapticMedium } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { JobStatus, QueueItem } from "@/types/music";

const STATUS_LABELS: Record<JobStatus, string> = {
  queued: "Queued",
  downloading: "Downloading",
  converting: "Converting",
  tagging: "Tagging",
  done: "Done",
  failed: "Failed",
  cancelled: "Cancelled",
};

function isActiveJob(status: JobStatus): boolean {
  return (
    status === "downloading" ||
    status === "converting" ||
    status === "tagging"
  );
}

export function QueuePage() {
  const queue = useAppStore((s) => s.queue);
  const backendUrl = useAppStore((s) => s.backendUrl);
  const updateQueueItem = useAppStore((s) => s.updateQueueItem);
  const removeQueueItem = useAppStore((s) => s.removeQueueItem);

  const handleCancel = async (item: QueueItem) => {
    void hapticMedium();
    updateQueueItem(item.id, { status: "cancelled" });
    try {
      await cancelDownload(backendUrl, item.jobId);
      toast.info(`Cancelled "${item.title}"`);
    } catch {
      toast.info(`Cancelled "${item.title}"`);
    }
  };

  const handleRetry = async (item: QueueItem) => {
    void hapticMedium();
    updateQueueItem(item.id, {
      status: "queued",
      progress: 0,
      error: null,
    });
    try {
      const { job_id } = await startDownload(backendUrl, {
        url: item.url,
        quality: item.quality,
        embed_art: item.embedArt,
        item_ids: item.itemIds,
        collection_title: item.collectionTitle,
        collection_type: item.contentType,
        collection_thumbnail: item.collectionThumbnail,
      });
      updateQueueItem(item.id, { jobId: job_id });
      toast.success(`Retrying "${item.title}"`);
    } catch (err) {
      void hapticError();
      const message =
        err instanceof Error ? err.message : "Retry failed to reach server";
      updateQueueItem(item.id, {
        status: "failed",
        error: message,
      });
      toast.error(message);
    }
  };

  const handleRemove = (item: QueueItem) => {
    void hapticLight();
    removeQueueItem(item.id);
  };

  return (
    <AppShell title="Queue">
      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        className="flex-1 flex flex-col px-page-margin pt-2 pb-8 gap-gutter-md max-w-md w-full mx-auto"
      >
        <section className="flex items-center justify-between gap-2 pb-1">
          <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant tabular-nums">
            {queue.length} {queue.length === 1 ? "item" : "items"} in download queue
          </span>
          <Link
            to="/fetch"
            className="rounded-full glass-pill px-3.5 py-1.5 font-label text-label-md text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/20"
          >
            + Fetch Link
          </Link>
        </section>

        {queue.length === 0 ? (
          <div className="rounded-xl glass-surface p-6 flex flex-col items-center text-center gap-3 mt-4">
            <Disc3 className="h-8 w-8 text-surface-on-variant" aria-hidden="true" />
            <h2 className="font-title text-title-md text-surface-foreground">
              Queue is empty
            </h2>
            <p className="font-body text-body-sm text-surface-on-variant">
              Fetch a YouTube or Spotify link on Home to track downloads here.
            </p>
            <Link
              to="/fetch"
              className="mt-1 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground px-5 py-2.5 font-label text-label-lg"
            >
              Fetch a track
            </Link>
          </div>
        ) : (
          <section aria-label="Download queue" className="flex flex-col gap-3">
            {queue.map((item) => {
              const active = isActiveJob(item.status);
              const cancellable = active || item.status === "queued";
              const failed = item.status === "failed";
              const cancelled = item.status === "cancelled";
              const done = item.status === "done";

              return (
                <article
                  key={item.id}
                  className="w-full rounded-xl glass-surface p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center gap-3">
                    {item.thumbnail ? (
                      <img
                        src={item.thumbnail}
                        alt={`${item.title} cover`}
                        className="w-12 h-12 rounded-sm object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-sm bg-surface-variant flex items-center justify-center shrink-0">
                        <Disc3 className="h-5 w-5 text-surface-on-variant" aria-hidden="true" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <div className="flex items-center gap-1.5">
                        {item.source === "spotify" ? (
                          <AudioLines
                            className="h-[15px] w-[15px] text-spotify-badge dark:text-sky-wave shrink-0"
                            aria-label="Spotify"
                          />
                        ) : (
                          <PlayCircle
                            className="h-[15px] w-[15px] text-youtube-badge dark:text-sky-wave shrink-0"
                            aria-label="YouTube"
                          />
                        )}
                        <h2 className="font-label text-label-lg text-surface-foreground truncate">
                          {item.title}
                        </h2>
                      </div>
                      <p className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant truncate">
                        {failed && item.error
                          ? `${item.artist} · ${item.error}`
                          : done
                            ? [
                                item.artist,
                                item.fileCount && item.fileCount > 1
                                  ? `${item.fileCount} tracks`
                                  : "",
                                formatFileSize(item.sizeBytes),
                                "Saved",
                              ]
                                .filter(Boolean)
                                .join(" · ")
                            : item.totalCount && item.totalCount > 1
                              ? `${item.artist} · ${item.completedCount ?? 0} / ${item.totalCount} songs downloaded`
                              : `${item.artist} · ${formatAudioQualityLabel(item.quality)}`}
                      </p>
                    </div>

                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-label-md shrink-0",
                        done && "bg-primary text-primary-foreground",
                        failed && "bg-error text-error-foreground",
                        !done &&
                          !failed &&
                          cn(
                            "glass-pill",
                            item.status === "queued"
                              ? "text-surface-foreground/70 dark:text-surface-on-variant"
                              : "text-surface-foreground"
                          )
                      )}
                    >
                      {STATUS_LABELS[item.status]}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div
                      className="relative flex-1 h-1.5 rounded-full bg-[var(--mf-progress-track)] overflow-hidden"
                      role="progressbar"
                      aria-valuenow={item.progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="h-full rounded-full bg-primary relative overflow-hidden transition-[width] duration-200 ease-out"
                        style={{ width: `${item.progress}%` }}
                      >
                        {active && (
                          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-surface/40 to-transparent animate-shimmer" />
                        )}
                      </div>
                    </div>

                    <span
                      className={cn(
                        "font-mono text-mono-sm tabular-nums w-10 text-right shrink-0",
                        failed
                          ? "text-error"
                          : item.status === "queued"
                            ? "text-surface-foreground/65 dark:text-surface-on-variant"
                            : "text-surface-foreground"
                      )}
                    >
                      {item.progress}%
                    </span>

                    {(failed || cancelled) && (
                      <button
                        type="button"
                        onClick={() => void handleRetry(item)}
                        aria-label={`Retry ${item.title}`}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-primary text-primary-foreground hover:opacity-90 transition-opacity duration-state-change ease-state-change shrink-0"
                      >
                        <RefreshCw className="h-[15px] w-[15px]" aria-hidden="true" />
                      </button>
                    )}

                    {cancellable ? (
                      <button
                        type="button"
                        onClick={() => void handleCancel(item)}
                        aria-label={`Cancel ${item.title}`}
                        className="inline-flex items-center justify-center rounded-full px-2.5 h-7 text-xs font-medium bg-error/15 text-error hover:bg-error/25 transition-colors duration-state-change ease-state-change shrink-0"
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRemove(item)}
                        aria-label={`Remove ${item.title}`}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-full text-surface-foreground/65 dark:text-surface-on-variant hover:text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/15 transition-colors duration-state-change ease-state-change shrink-0"
                      >
                        <X className="h-[17px] w-[17px]" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </motion.main>
    </AppShell>
  );
}
