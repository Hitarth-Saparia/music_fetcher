import { type FormEvent, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ClipboardPaste, Folder, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { resolveLink, startDownload } from "@/api/client";
import { AppShell } from "@/components/AppShell";
import { SourceBadge } from "@/components/SourceBadge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { formatAudioQualityChip } from "@/lib/formatters";
import { hapticError, hapticLight, hapticMedium } from "@/lib/haptics";
import { detectMusicLink } from "@/lib/link-detector";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import type { AudioQuality } from "@/types/music";

const QUALITY_OPTIONS: AudioQuality[] = ["m4a", "128", "192", "320"];

export function FetchHomePage() {
  const navigate = useNavigate();
  const backendUrl = useAppStore((s) => s.backendUrl);
  const defaultQuality = useAppStore((s) => s.defaultQuality);
  const embedArt = useAppStore((s) => s.embedArt);
  const saveLocation = useAppStore((s) => s.saveLocation);
  const setDefaultQuality = useAppStore((s) => s.setDefaultQuality);
  const setEmbedArt = useAppStore((s) => s.setEmbedArt);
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
  const [quality, setQuality] = useState<AudioQuality>(defaultQuality);
  const [isResolving, setIsResolving] = useState(false);

  const detection = useMemo(() => detectMusicLink(urlInput), [urlInput]);
  const hasTypedInvalid = urlInput.trim().length > 0 && !detection.isValid;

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

  const handleQualitySelect = (next: AudioQuality) => {
    void hapticLight();
    setQuality(next);
    setDefaultQuality(next);
  };

  const handleToggleEmbed = (checked: boolean) => {
    void hapticLight();
    setEmbedArt(checked);
  };

  const handleFetch = async (event: FormEvent) => {
    event.preventDefault();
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
          quality,
          embedArt,
        });
        navigate("/preview");
        return;
      }

      const single = resolved.items[0];
      const { job_id } = await startDownload(backendUrl, {
        url: detection.normalizedUrl,
        quality,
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
        quality,
        embedArt,
        itemIds: single ? [single.id] : undefined,
        contentType: resolved.type,
        collectionTitle: resolved.title,
        collectionThumbnail: resolved.thumbnail,
        status: "queued",
        progress: 0,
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
            Paste a YouTube or Spotify link. Get tagged MP3s with cover art.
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
                type="url"
                inputMode="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste link here"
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

        {/* Frosted-Glass Options Card */}
        <section aria-label="Download options" className="w-full">
          <article className="w-full rounded-xl glass-surface p-5 flex flex-col gap-4">
            {/* Audio Format & Quality Chips */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-foreground/85">
                  Audio format
                </span>
                <span className="font-body text-xs text-surface-foreground/55 dark:text-surface-on-variant">
                  {quality === "m4a" ? "Original M4A · zero heat & compact" : `${quality} kbps MP3`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2" role="group" aria-label="Audio format and bitrate selection">
                {QUALITY_OPTIONS.map((bitrate) => {
                  const selected = quality === bitrate;
                  return (
                    <button
                      key={bitrate}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleQualitySelect(bitrate)}
                      className={cn(
                        "inline-flex items-center justify-center rounded-full py-2 px-1.5 font-mono text-mono-sm whitespace-nowrap transition-colors duration-state-change ease-state-change",
                        selected
                          ? "bg-primary border border-primary text-primary-foreground"
                          : "glass-pill text-surface-foreground/70 dark:text-surface-foreground/85 hover:bg-surface/80 dark:hover:bg-surface-foreground/15"
                      )}
                    >
                      <span>{formatAudioQualityChip(bitrate)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px w-full bg-[var(--mf-divider)]" />

            {/* Embed Cover Art & ID3 Tags Toggle */}
            <div className="flex items-center justify-between gap-4 w-full">
              <label
                htmlFor="embed-toggle"
                className="font-label text-label-lg text-surface-foreground cursor-pointer"
              >
                Embed cover art &amp; tags
              </label>
              <Switch
                id="embed-toggle"
                checked={embedArt}
                onCheckedChange={handleToggleEmbed}
                className="data-[state=checked]:bg-primary data-[state=unchecked]:bg-outline-variant [&_span]:bg-primary-foreground"
              />
            </div>

            {/* Storage Destination Note */}
            <div className="flex items-center gap-1.5 text-surface-foreground/65 dark:text-surface-on-variant">
              <Folder className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-label text-label-md">
                {saveLocation === "In-app storage (private)"
                  ? "Saves inside app only (not local storage)"
                  : `Saves to ${saveLocation}`}
              </span>
            </div>
          </article>
        </section>

        {/* Loading Skeleton or Empty State Helper */}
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
        ) : (
          <div className="flex items-center justify-center pt-2 pb-4">
            <p className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant text-center">
              {detection.helperText}
            </p>
          </div>
        )}
      </motion.main>
    </AppShell>
  );
}
