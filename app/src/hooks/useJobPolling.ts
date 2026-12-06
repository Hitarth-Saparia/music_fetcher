import { useEffect, useRef } from "react";
import { useQueries } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { toast } from "sonner";
import { buildFileUrl, getJobStatus } from "@/api/client";
import { MusicFetcherNative } from "@/api/native-plugin";
import { hapticError, hapticSuccess } from "@/lib/haptics";
import { useAppStore } from "@/store/useAppStore";
import type { JobStatus, LibraryTrack, QueueItem } from "@/types/music";

const ACTIVE_STATUSES = new Set<JobStatus>([
  "queued",
  "downloading",
  "converting",
  "tagging",
]);

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function saveTrackToNativeStorage(
  audioUrl: string,
  filename: string
): Promise<string | undefined> {
  if (!Capacitor.isNativePlatform()) return undefined;
  try {
    const response = await fetch(audioUrl);
    if (!response.ok) return undefined;
    const blob = await response.blob();
    const base64Data = await blobToBase64(blob);
    const saved = await Filesystem.writeFile({
      path: `Music/${filename}`,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    return saved.uri;
  } catch {
    return undefined;
  }
}

export function useJobPolling(): void {
  const queue = useAppStore((s) => s.queue);
  const backendUrl = useAppStore((s) => s.backendUrl);
  const executionMode = useAppStore((s) => s.executionMode);
  const updateQueueItem = useAppStore((s) => s.updateQueueItem);
  const addLibraryTracks = useAppStore((s) => s.addLibraryTracks);
  const processedJobsRef = useRef<Set<string>>(new Set());

  const activeItems = queue.filter(
    (item) => ACTIVE_STATUSES.has(item.status) && Boolean(item.jobId)
  );

  const queries = useQueries({
    queries: activeItems.map((item) => ({
      queryKey: ["job-status", executionMode, backendUrl, item.jobId],
      queryFn: () => getJobStatus(backendUrl, item.jobId),
      refetchInterval: 1000,
      retry: 1,
    })),
  });

  useEffect(() => {
    queries.forEach((query, index) => {
      const queueItem: QueueItem | undefined = activeItems[index];
      if (!queueItem) return;

      if (query.isError) {
        const message =
          query.error instanceof Error
            ? query.error.message
            : "Connection lost while polling job";
        updateQueueItem(queueItem.id, {
          status: "failed",
          error: message,
        });
        void hapticError();
        return;
      }

      const data = query.data;
      if (!data) return;

      if (
        data.status !== queueItem.status ||
        data.progress !== queueItem.progress ||
        (data.error ?? null) !== (queueItem.error ?? null)
      ) {
        updateQueueItem(queueItem.id, {
          status: data.status,
          progress: data.progress,
          error: data.error ?? null,
        });
      }

      if (data.status === "failed") {
        if (!processedJobsRef.current.has(queueItem.jobId)) {
          processedJobsRef.current.add(queueItem.jobId);
          void hapticError();
          toast.error(data.error || `Failed to fetch ${queueItem.title}`);
        }
        return;
      }

      if (
        data.status === "done" &&
        !processedJobsRef.current.has(queueItem.jobId)
      ) {
        processedJobsRef.current.add(queueItem.jobId);
        void hapticSuccess();

        const finalize = async () => {
          const isCollection =
            queueItem.contentType === "album" ||
            queueItem.contentType === "playlist" ||
            data.files.length > 1;
          const collectionType: "album" | "playlist" | null = isCollection
            ? queueItem.contentType === "album"
              ? "album"
              : "playlist"
            : null;
          const collectionTitle = isCollection
            ? queueItem.collectionTitle || queueItem.title
            : null;
          const collectionThumbnail = isCollection
            ? queueItem.collectionThumbnail ?? queueItem.thumbnail
            : null;

          const tracks: LibraryTrack[] = await Promise.all(
            data.files.map(async (file, fileIdx) => {
              const resolvedUrl = buildFileUrl(backendUrl, file.download_url);
              const isLocalFile = resolvedUrl.startsWith("file://");
              const localUri = isLocalFile
                ? resolvedUrl
                : await saveTrackToNativeStorage(resolvedUrl, file.filename);
              if (
                !isLocalFile &&
                localUri &&
                Capacitor.isNativePlatform() &&
                Capacitor.getPlatform() === "android"
              ) {
                void MusicFetcherNative.exportToMusic({
                  localUri,
                  title: file.title || queueItem.title,
                  artist: file.artist || queueItem.artist,
                  duration: file.duration || 0,
                }).catch(() => undefined);
              }
              const audioUrl = isLocalFile
                ? Capacitor.convertFileSrc(resolvedUrl)
                : resolvedUrl;
              return {
                id: `${queueItem.jobId}-${fileIdx}-${file.filename}`,
                jobId: queueItem.jobId,
                filename: file.filename,
                title: file.title || queueItem.title,
                artist: file.artist || queueItem.artist,
                duration: file.duration || 0,
                sizeBytes: file.size_bytes,
                thumbnail: file.thumbnail || queueItem.thumbnail,
                audioUrl,
                localUri,
                source: queueItem.source,
                quality: queueItem.quality,
                addedAt: Date.now(),
                lyrics: file.lyrics ?? null,
                collectionTitle,
                collectionType,
                collectionThumbnail,
              };
            })
          );

          if (tracks.length > 0) {
            addLibraryTracks(tracks);
            toast.success(
              tracks.length === 1
                ? `Saved "${tracks[0].title}" to Library`
                : `Saved ${tracks.length} tracks to Library`
            );
          }
        };

        void finalize();
      }
    });
  }, [queries, activeItems, backendUrl, updateQueueItem, addLibraryTracks]);
}
