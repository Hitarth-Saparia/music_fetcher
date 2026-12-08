import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowLeft, AudioLines, Disc3, Loader2, PlayCircle } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { startDownload } from "@/api/client";
import { AppShell } from "@/components/AppShell";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  estimateAudioSizeBytes,
  formatAudioQualityLabel,
  formatCollectionDuration,
  formatDuration,
  formatFileSize,
} from "@/lib/formatters";
import { hapticError, hapticLight, hapticMedium } from "@/lib/haptics";
import { useAppStore } from "@/store/useAppStore";

export function PlaylistPreviewPage() {
  const navigate = useNavigate();
  const backendUrl = useAppStore((s) => s.backendUrl);
  const resolvedPreview = useAppStore((s) => s.resolvedPreview);
  const enqueueItem = useAppStore((s) => s.enqueueItem);

  const items = resolvedPreview?.items ?? [];
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(items.map((item) => item.id))
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedCount = selectedIds.size;
  const allSelected = items.length > 0 && selectedCount === items.length;
  const totalDurationLabel = useMemo(
    () => formatCollectionDuration(items),
    [items]
  );
  const estimatedCollectionSizeLabel = useMemo(() => {
    if (!resolvedPreview) return "";
    const totalSec = items.reduce((acc, item) => acc + (item.duration || 0), 0);
    const bytes = estimateAudioSizeBytes(totalSec, resolvedPreview.quality);
    return formatFileSize(bytes);
  }, [items, resolvedPreview]);

  const toggleItem = (id: string) => {
    void hapticLight();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = (checked: boolean) => {
    void hapticLight();
    if (checked) {
      setSelectedIds(new Set(items.map((item) => item.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleDownloadSelected = async () => {
    if (!resolvedPreview || selectedCount === 0) return;
    void hapticMedium();
    setIsSubmitting(true);
    try {
      const selectedItems = items.filter((item) => selectedIds.has(item.id));
      const chosenIds = selectedItems.map((item) => item.id);

      const { job_id } = await startDownload(backendUrl, {
        url: resolvedPreview.originalUrl,
        quality: resolvedPreview.quality,
        embed_art: resolvedPreview.embedArt,
        item_ids: chosenIds,
        items: selectedItems,
        collection_title:
          resolvedPreview.title ||
          `${chosenIds.length} ${resolvedPreview.source} tracks`,
        collection_type: resolvedPreview.type,
        collection_thumbnail:
          resolvedPreview.thumbnail ?? items[0]?.thumbnail ?? null,
      });

      enqueueItem({
        id: `${job_id}-${Date.now()}`,
        jobId: job_id,
        url: resolvedPreview.originalUrl,
        title:
          resolvedPreview.title ||
          `${chosenIds.length} ${resolvedPreview.source} tracks`,
        artist: `${chosenIds.length} selected`,
        thumbnail:
          resolvedPreview.thumbnail ?? items[0]?.thumbnail ?? null,
        source: resolvedPreview.source,
        quality: resolvedPreview.quality,
        embedArt: resolvedPreview.embedArt,
        itemIds: chosenIds,
        contentType: resolvedPreview.type,
        collectionTitle:
          resolvedPreview.title ||
          `${chosenIds.length} ${resolvedPreview.source} tracks`,
        collectionThumbnail:
          resolvedPreview.thumbnail ?? items[0]?.thumbnail ?? null,
        status: "queued",
        progress: 0,
        completedCount: 0,
        totalCount: chosenIds.length,
        trackProgress: selectedItems.map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          status: "queued",
          progress: 0,
        })),
        createdAt: Date.now(),
      });

      toast.success(`Queued ${chosenIds.length} tracks`);
      navigate("/queue");
    } catch (err) {
      void hapticError();
      const message =
        err instanceof Error ? err.message : "Failed to enqueue tracks";
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const topBar = (
    <header className="relative z-10 flex items-center justify-between px-page-margin safe-top pb-3 max-w-md w-full mx-auto">
      <Link
        to="/fetch"
        aria-label="Back to Fetch"
        onClick={() => void hapticLight()}
        className="inline-flex items-center justify-center w-9 h-9 rounded-full glass-pill text-surface-foreground transition-colors duration-state-change ease-state-change hover:bg-surface/80 dark:hover:bg-surface-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="h-[19px] w-[19px]" aria-hidden="true" />
      </Link>

      {resolvedPreview && (
        <div className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3 py-1 font-label text-label-md text-surface-foreground">
          {resolvedPreview.source === "spotify" ? (
            <AudioLines
              className="h-[15px] w-[15px] text-spotify-badge dark:text-sky-wave"
              aria-hidden="true"
            />
          ) : (
            <PlayCircle
              className="h-[15px] w-[15px] text-youtube-badge dark:text-sky-wave"
              aria-hidden="true"
            />
          )}
          <span>
            {resolvedPreview.source === "spotify" ? "Spotify" : "YouTube"}{" "}
            {resolvedPreview.type}
          </span>
        </div>
      )}
    </header>
  );

  const stickyFooter = resolvedPreview ? (
    <footer className="w-full glass-nav safe-bottom">
      <div className="max-w-md mx-auto px-page-margin pt-4 pb-1">
        <button
          type="button"
          disabled={selectedCount === 0 || isSubmitting}
          onClick={() => void handleDownloadSelected()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground px-6 py-3.5 font-label text-label-lg shadow-cta-dark transition-transform duration-state-change ease-state-change hover:opacity-90 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {isSubmitting && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          <span className="tabular-nums">
            Download selected ({selectedCount})
          </span>
        </button>
      </div>
    </footer>
  ) : null;

  return (
    <AppShell
      topBar={topBar}
      showBottomNav={false}
      bottomAccessory={stickyFooter}
    >
      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        className="flex-1 flex flex-col px-page-margin pt-2 pb-10 gap-gutter-md max-w-md w-full mx-auto"
      >
        {!resolvedPreview ? (
          <div className="rounded-xl glass-surface p-6 flex flex-col items-center text-center gap-3 mt-10">
            <Disc3 className="h-8 w-8 text-surface-on-variant" aria-hidden="true" />
            <h1 className="font-headline text-headline-md text-surface-foreground">
              No playlist loaded
            </h1>
            <p className="font-body text-body-sm text-surface-on-variant">
              Paste a YouTube or Spotify playlist link on Home to preview tracks.
            </p>
            <Link
              to="/fetch"
              className="mt-2 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground px-5 py-2.5 font-label text-label-lg"
            >
              Back to Fetch
            </Link>
          </div>
        ) : (
          <>
            {/* Playlist Cover & Title Header */}
            <section className="flex items-center gap-4 pt-1 pb-2">
              {resolvedPreview.thumbnail || items[0]?.thumbnail ? (
                <img
                  src={resolvedPreview.thumbnail || items[0]?.thumbnail || ""}
                  alt={resolvedPreview.title || "Playlist cover"}
                  className="w-24 h-24 rounded-md object-cover shadow-cover-art border border-[var(--mf-glass-border)] shrink-0"
                />
              ) : (
                <div className="w-24 h-24 rounded-md glass-surface flex items-center justify-center shrink-0">
                  <Disc3 className="h-9 w-9 text-surface-on-variant" aria-hidden="true" />
                </div>
              )}
              <div className="flex flex-col gap-1 min-w-0">
                <h1 className="font-headline text-headline-md text-surface-foreground text-balance">
                  {resolvedPreview.title || "Untitled Collection"}
                </h1>
                <p className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant tabular-nums">
                  {[
                    `${items.length} tracks`,
                    totalDurationLabel,
                    formatAudioQualityLabel(resolvedPreview.quality),
                    estimatedCollectionSizeLabel ? `~${estimatedCollectionSizeLabel}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </section>

            {/* Select All Toggle Bar */}
            <section aria-label="Selection controls">
              <div className="w-full rounded-xl glass-surface px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="select-all-toggle"
                    className="font-label text-label-lg text-surface-foreground cursor-pointer"
                  >
                    Select all
                  </label>
                  <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant tabular-nums">
                    ({selectedCount} of {items.length})
                  </span>
                </div>
                <Switch
                  id="select-all-toggle"
                  checked={allSelected}
                  onCheckedChange={toggleAll}
                  aria-label="Select all tracks"
                  className="data-[state=checked]:bg-primary data-[state=unchecked]:bg-outline-variant [&_span]:bg-primary-foreground"
                />
              </div>
            </section>

            {/* Track List Card */}
            <section aria-label="Playlist tracks">
              <article className="w-full rounded-xl glass-surface p-2 flex flex-col divide-y divide-[var(--mf-divider)]">
                {items.map((item) => {
                  const checked = selectedIds.has(item.id);
                  return (
                    <label
                      key={item.id}
                      className="flex items-center gap-3 p-2.5 rounded-md cursor-pointer hover:bg-surface/50 dark:hover:bg-surface-foreground/5 transition-colors duration-state-change ease-state-change min-h-[44px]"
                    >
                      {item.thumbnail ? (
                        <img
                          src={item.thumbnail}
                          alt={`${item.title} cover`}
                          className="w-11 h-11 rounded-sm object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-sm bg-surface-variant flex items-center justify-center shrink-0">
                          <Disc3 className="h-5 w-5 text-surface-on-variant" aria-hidden="true" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0 flex flex-col">
                        <span className="font-label text-label-lg text-surface-foreground truncate">
                          {item.title}
                        </span>
                        <span className="font-body text-body-sm text-surface-on-variant truncate">
                          {item.artist}
                        </span>
                      </div>
                      <div className="flex flex-col items-end shrink-0 tabular-nums">
                        <span className="font-mono text-mono-sm text-surface-on-variant">
                          {formatDuration(item.duration)}
                        </span>
                        {item.duration > 0 && (
                          <span className="font-mono text-[11px] leading-tight text-surface-on-variant/75">
                            ~
                            {formatFileSize(
                              estimateAudioSizeBytes(
                                item.duration,
                                resolvedPreview.quality
                              )
                            )}
                          </span>
                        )}
                      </div>
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleItem(item.id)}
                        aria-label={`Select ${item.title}`}
                        className="h-5 w-5 rounded-sm border-outline data-[state=checked]:bg-primary data-[state=checked]:border-primary data-[state=checked]:text-primary-foreground shrink-0"
                      />
                    </label>
                  );
                })}
              </article>
            </section>
          </>
        )}
      </motion.main>
    </AppShell>
  );
}
