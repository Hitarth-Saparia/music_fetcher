import { type FormEvent, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ClipboardPaste, Download, Loader2, Search } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { resolveLink, searchTracks, startDownload } from "@/api/client";
import { AppShell } from "@/components/AppShell";
import { SourceBadge } from "@/components/SourceBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDuration } from "@/lib/formatters";
import { hapticError, hapticLight, hapticMedium } from "@/lib/haptics";
import { detectMusicLink } from "@/lib/link-detector";
import { useAppStore } from "@/store/useAppStore";
import type { AudioQuality, TrackItem } from "@/types/music";

const ORIGINAL_QUALITY: AudioQuality = "m4a";

export function FetchHomePage() {
  const navigate = useNavigate();
  const backendUrl = useAppStore((s) => s.backendUrl);
  const embedArt = useAppStore((s) => s.embedArt);
  const setResolvedPreview = useAppStore((s) => s.setResolvedPreview);
  const enqueueItem = useAppStore((s) => s.enqueueItem);
  const activeQueueCount = useAppStore(
    (s) =>
      s.queue.filter(
        (q) =>
          q.status === "queued" ||
          q.status === "downloading" ||
          q.status === "converting" ||
          q.status === "tagging"
      ).length
  );

  const [urlInput, setUrlInput] = useState("");
  const [isResolving, setIsResolving] = useState(false);
  const [searchResults, setSearchResults] = useState<TrackItem[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const trimmedInput = urlInput.trim();
  const isUrlLike =
    /^https?:\/\//i.test(trimmedInput) ||
    /(youtube\.com|youtu\.be|spotify\.com)/i.test(trimmedInput);
  const detection = useMemo(() => detectMusicLink(urlInput), [urlInput]);
  const hasTypedInvalid = isUrlLike && !detection.isValid;
  const isSearchMode = trimmedInput.length > 0 && !isUrlLike;

  const handlePaste = async () => {
    void hapticLight();
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text.trim()) {
          setUrlInput(text.trim());
          toast.success("Link pasted from clipboard");
          return;
        }
      }
      toast.info("Clipboard is empty — paste a YouTube or Spotify URL");
    } catch {
      toast.info("Tap the input field to paste your link");
    }
  };

  const handleDownloadSearchResult = async (item: TrackItem) => {
    const watchUrl =
      item.url || `https://www.youtube.com/watch?v=${item.id}`;
    void hapticMedium();
    setDownloadingId(item.id);
    try {
      const { job_id } = await startDownload(backendUrl, {
        url: watchUrl,
        quality: ORIGINAL_QUALITY,
        embed_art: embedArt,
        item_ids: [item.id],
        items: [{ ...item, url: watchUrl }],
        collection_title: item.title,
        collection_type: "video",
        collection_thumbnail: item.thumbnail,
      });

      enqueueItem({
        id: `${job_id}-${Date.now()}`,
        jobId: job_id,
        url: watchUrl,
        title: item.title,
        artist: item.artist || "YouTube",
        thumbnail: item.thumbnail ?? null,
        source: "youtube",
        quality: ORIGINAL_QUALITY,
        embedArt,
        itemIds: [item.id],
        contentType: "video",
        collectionTitle: item.title,
        collectionThumbnail: item.thumbnail ?? null,
        status: "queued",
        progress: 0,
        completedCount: 0,
        totalCount: 1,
        createdAt: Date.now(),
      });

      toast.success(`Queued "${item.title}"`);
      navigate("/queue");
    } catch (err) {
      void hapticError();
      toast.error(
        err instanceof Error ? err.message : "Failed to start download"
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleFetch = async (event: FormEvent) => {
    event.preventDefault();
    if (isSearchMode) {
      void hapticMedium();
      setIsResolving(true);
      setSearchResults([]);
      try {
        const res = await searchTracks(backendUrl, trimmedInput, 8);
        setSearchResults(res.items ?? []);
        if (!res.items || res.items.length === 0) {
          toast.info("No matching tracks found");
        }
      } catch (err) {
        void hapticError();
        toast.error(
          err instanceof Error
            ? err.message
            : "Search failed. Check your connection."
        );
      } finally {
        setIsResolving(false);
      }
      return;
    }

    if (!detection.isValid || !detection.source) {
      void hapticError();
      toast.error(detection.helperText);
      return;
    }

    void hapticMedium();
    setIsResolving(true);
    try {
      const resolved = await resolveLink(backendUrl, detection.normalizedUrl);

      if (
        resolved.type === "playlist" ||
        resolved.type === "album" ||
        resolved.items.length > 1
      ) {
        setResolvedPreview({
          ...resolved,
          originalUrl: detection.normalizedUrl,
          quality: ORIGINAL_QUALITY,
          embedArt,
        });
        navigate("/preview");
        return;
      }

      const single = resolved.items[0];
      const { job_id } = await startDownload(backendUrl, {
        url: detection.normalizedUrl,
        quality: ORIGINAL_QUALITY,
        embed_art: embedArt,
        item_ids: single ? [single.id] : undefined,
        items: resolved.items,
        collection_title: resolved.title,
        collection_type: resolved.type,
        collection_thumbnail: resolved.thumbnail,
      });

      enqueueItem({
        id: `${job_id}-${Date.now()}`,
        jobId: job_id,
        url: detection.normalizedUrl,
        title: single?.title ?? resolved.title ?? "Audio Track",
        artist: single?.artist ?? (resolved.source === "spotify" ? "Spotify" : "YouTube"),
        thumbnail: single?.thumbnail ?? resolved.thumbnail ?? null,
        source: resolved.source,
        quality: ORIGINAL_QUALITY,
        embedArt,
        itemIds: single ? [single.id] : undefined,
        contentType: resolved.type,
        collectionTitle: resolved.title,
        collectionThumbnail: resolved.thumbnail,
        status: "queued",
        progress: 0,
        completedCount: 0,
        totalCount: 1,
        createdAt: Date.now(),
      });

      toast.success("Added to download queue");
      navigate("/queue");
    } catch (err) {
      void hapticError();
      const message =
        err instanceof Error
          ? err.message
          : "Could not reach backend server. Check Settings.";
      toast.error(message);
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <AppShell title="Fetch">
      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        className="flex-1 flex flex-col justify-center py-gutter-lg gap-gutter-lg max-w-md w-full mx-auto"
      >
        <div className="flex items-center justify-center gap-2">
          <span className="rounded-full bg-primary text-primary-foreground px-4 py-1.5 font-label text-label-md">
            Fetch
          </span>
          <Link
            to="/queue"
            className="rounded-full glass-pill px-4 py-1.5 font-label text-label-md text-surface-foreground/75 dark:text-surface-on-variant hover:text-surface-foreground"
          >
            Queue{activeQueueCount > 0 ? ` (${activeQueueCount})` : ""}
          </Link>
        </div>

        {/* Editorial Hero */}
        <section className="flex flex-col items-center text-center gap-gutter-sm pt-2">
          <h1 className="font-display text-display-lg-mobile text-surface-foreground text-balance">
            Fetch any track.
          </h1>
          <p className="font-body text-body-md text-surface-foreground/65 dark:text-surface-on-variant text-pretty max-w-xs">
            Search by song name or paste a YouTube / Spotify link.
          </p>
        </section>

        {/* URL Input & Source Badge */}
        <section className="flex flex-col items-center gap-3 w-full">
          <form onSubmit={(e) => void handleFetch(e)} className="w-full" noValidate>
            <div className="flex items-center gap-2 w-full rounded-full glass-surface pl-3.5 pr-1.5 py-1.5 focus-within:ring-2 focus-within:ring-ring">
              <button
                type="button"
                onClick={() => void handlePaste()}
                aria-label="Paste link from clipboard"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full text-surface-foreground/65 dark:text-surface-on-variant hover:text-surface-foreground hover:bg-surface/70 dark:hover:bg-surface-foreground/10 transition-colors duration-state-change ease-state-change shrink-0"
              >
                <ClipboardPaste className="h-[19px] w-[19px]" aria-hidden="true" />
              </button>
              <label htmlFor="track-url" className="sr-only">
                Paste link here
              </label>
              <input
                id="track-url"
                type="text"
                inputMode="search"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (!e.target.value.trim()) setSearchResults([]);
                }}
                placeholder="Song name or paste link"
                className="w-full bg-transparent border-0 p-0 font-body text-body-md text-surface-foreground placeholder:text-surface-foreground/60 dark:placeholder:text-surface-on-variant focus:ring-0 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isResolving}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-primary text-primary-foreground px-5 py-2.5 font-label text-label-lg shrink-0 transition-transform duration-state-change ease-state-change hover:opacity-90 active:scale-95 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {isResolving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Wait</span>
                  </>
                ) : isSearchMode ? (
                  <>
                    <Search className="h-4 w-4" aria-hidden="true" />
                    <span>Search</span>
                  </>
                ) : (
                  <span>Fetch</span>
                )}
              </button>
            </div>
          </form>

          <SourceBadge
            source={detection.source}
            label={detection.badgeLabel}
            isError={hasTypedInvalid}
          />
        </section>

        {/* Loading Skeleton, Search Results, or Helper */}
        {isResolving ? (
          <div
            aria-label="Resolving track metadata"
            className="w-full rounded-xl glass-surface p-4 flex items-center gap-3"
          >
            <Skeleton className="h-12 w-12 rounded-sm shrink-0 bg-surface-foreground/10" />
            <div className="flex-1 flex flex-col gap-2">
              <Skeleton className="h-3.5 w-3/5 bg-surface-foreground/10" />
              <Skeleton className="h-3 w-2/5 bg-surface-foreground/10" />
            </div>
          </div>
        ) : searchResults.length > 0 ? (
          <div className="w-full flex flex-col gap-2 pb-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-surface-foreground/60 px-1">
              Search Results
            </p>
            {searchResults.map((item) => {
              const busy = downloadingId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-xl glass-surface p-2.5 flex items-center gap-3"
                >
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      className="w-11 h-11 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-surface-foreground/10 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-surface-foreground truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-surface-foreground/65 truncate">
                      {item.artist}
                      {item.duration ? ` · ${formatDuration(item.duration)}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownloadSearchResult(item)}
                    aria-label={`Download ${item.title}`}
                    className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 hover:opacity-90 active:scale-95 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center justify-center pt-2 pb-4">
            <p className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant text-center">
              {isSearchMode
                ? "Press Search to find and download tracks"
                : detection.helperText}
            </p>
          </div>
        )}
      </motion.main>
    </AppShell>
  );
}
