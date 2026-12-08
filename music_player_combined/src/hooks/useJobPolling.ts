import { useCallback, useEffect, useRef } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { toast } from "sonner";
import {
  buildFileUrl,
  getJobStatus,
  shouldUseOnDeviceEngine,
} from "@/api/client";
import { MusicFetcherNative } from "@/api/native-plugin";
import { hapticError, hapticSuccess } from "@/lib/haptics";
import { useAppStore } from "@/store/useAppStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type {
  JobStatus,
  JobStatusResponse,
  LibraryTrack,
  QueueItem,
} from "@/types/music";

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
      path: `music_library/${filename}`,
      data: base64Data,
      directory: Directory.Data,
      recursive: true,
    });
    return saved.uri;
  } catch {
    return undefined;
  }
}

export function useJobPolling(): void {
  const queryClient = useQueryClient();
  const queue = useAppStore((s) => s.queue);
  const backendUrl = useAppStore((s) => s.backendUrl);
  const executionMode = useAppStore((s) => s.executionMode);
  const updateQueueItem = useAppStore((s) => s.updateQueueItem);
  const addLibraryTracks = useAppStore((s) => s.addLibraryTracks);
  const processedJobsRef = useRef<Set<string>>(new Set());
  const processedFilesRef = useRef<Set<string>>(new Set());

  const handleJobUpdate = useCallback(
    (queueItem: QueueItem, data: JobStatusResponse) => {
      const nextProgress =
        data.status === "queued"
          ? data.progress
          : Math.max(queueItem.progress, data.progress);

      const nextCompleted =
        typeof data.completed_count === "number"
          ? data.completed_count
          : queueItem.completedCount;
      const nextTotal =
        typeof data.total_count === "number" && data.total_count > 0
          ? data.total_count
          : queueItem.totalCount;
      const nextTrackProgress =
        Array.isArray(data.track_progress) && data.track_progress.length > 0
          ? data.track_progress
          : queueItem.trackProgress;

      if (
        data.status !== queueItem.status ||
        nextProgress !== queueItem.progress ||
        (data.error ?? null) !== (queueItem.error ?? null) ||
        nextCompleted !== queueItem.completedCount ||
        nextTotal !== queueItem.totalCount ||
        nextTrackProgress !== queueItem.trackProgress
      ) {
        updateQueueItem(queueItem.id, {
          status: data.status,
          progress: nextProgress,
          error: data.error ?? null,
          completedCount: nextCompleted,
          totalCount: nextTotal,
          trackProgress: nextTrackProgress,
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

      const incomingFiles = Array.isArray(data.files) ? data.files : [];
      const newFiles = incomingFiles.filter((file) => {
        const fileKey = `${queueItem.jobId}::${file.download_url || file.filename}`;
        if (processedFilesRef.current.has(fileKey)) {
          return false;
        }
        processedFilesRef.current.add(fileKey);
        return true;
      });

      const isFinalDone =
        data.status === "done" &&
        !processedJobsRef.current.has(queueItem.jobId);
      const isCancelledNow =
        data.status === "cancelled" &&
        !processedJobsRef.current.has(queueItem.jobId);

      if (isFinalDone) {
        processedJobsRef.current.add(queueItem.jobId);
        const totalSizeBytes = incomingFiles.reduce(
          (sum, f) => sum + (f.size_bytes || 0),
          0
        );
        updateQueueItem(queueItem.id, {
          sizeBytes: totalSizeBytes > 0 ? totalSizeBytes : undefined,
          fileCount: incomingFiles.length,
        });
        void hapticSuccess();
      } else if (isCancelledNow) {
        processedJobsRef.current.add(queueItem.jobId);
      }

      if (newFiles.length > 0) {
        const finalize = async () => {
          const isCollection =
            queueItem.contentType === "album" ||
            queueItem.contentType === "playlist" ||
            incomingFiles.length > 1 ||
            (queueItem.totalCount ?? 0) > 1;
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
            newFiles.map(async (file, fileIdx) => {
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
                  collectionTitle,
                  collectionType,
                  collectionThumbnail,
                  jobId: queueItem.jobId,
                  lyrics: file.lyrics ?? null,
                  thumbnail: file.thumbnail || queueItem.thumbnail,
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
            usePlayerStore.getState().addTracksFromFetcher(tracks);
            void usePlayerStore.getState().syncDownloads(false);
            if (
              Capacitor.isNativePlatform() &&
              Capacitor.getPlatform() === "android" &&
              useAppStore.getState().autoBackupToLocal
            ) {
              void MusicFetcherNative.backupLibraryToLocalStorage({
                jobId: queueItem.jobId,
              })
                .then((res) => {
                  if (res.exportedCount > 0) {
                    useAppStore
                      .getState()
                      .setBackupInfo(
                        Date.now(),
                        `Auto-saved ${res.exportedCount} track${res.exportedCount === 1 ? "" : "s"} to ${res.destination}`
                      );
                  }
                })
                .catch(() => undefined);
            }
            if (isFinalDone) {
              toast.success(
                incomingFiles.length === 1
                  ? `Saved "${tracks[0].title}" to Library`
                  : `Saved ${incomingFiles.length} tracks to Library`
              );
            }
          }
        };

        void finalize();
      } else if (isFinalDone && incomingFiles.length > 0) {
        toast.success(
          incomingFiles.length === 1
            ? `Saved "${queueItem.title}" to Library`
            : `Saved ${incomingFiles.length} tracks to Library`
        );
      }
    },
    [backendUrl, updateQueueItem, addLibraryTracks]
  );

  const activeItems = queue.filter(
    (item) => ACTIVE_STATUSES.has(item.status) && Boolean(item.jobId)
  );

  // Instant native progress push listener on Android On-Device mode
  useEffect(() => {
    if (!shouldUseOnDeviceEngine()) return;
    let disposed = false;
    let removeHandle: (() => void) | undefined;

    void MusicFetcherNative.addListener("jobProgress", (data) => {
      if (disposed || !data?.job_id) return;
      queryClient.setQueryData(
        ["job-status", executionMode, backendUrl, data.job_id],
        data
      );
      const current = useAppStore
        .getState()
        .queue.find((q) => q.jobId === data.job_id);
      if (current) {
        handleJobUpdate(current, data);
      }
    }).then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeHandle = () => {
          void handle.remove();
        };
      }
    });

    return () => {
      disposed = true;
      removeHandle?.();
    };
  }, [backendUrl, executionMode, handleJobUpdate, queryClient]);

  // Re-sync background downloads as soon as app returns to foreground
  useEffect(() => {
    const resyncJobsAndLibrary = () => {
      void queryClient.invalidateQueries({ queryKey: ["job-status"] });
      void usePlayerStore.getState().syncDownloads(false);
    };

    const onVisibilityChange = () => {
      if (!document.hidden) resyncJobsAndLibrary();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let disposed = false;
    let appListener: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener("appStateChange", ({ isActive }) => {
        if (isActive) resyncJobsAndLibrary();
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
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void appListener?.remove();
    };
  }, [queryClient]);

  const queries = useQueries({
    queries: activeItems.map((item) => ({
      queryKey: ["job-status", executionMode, backendUrl, item.jobId],
      queryFn: () => getJobStatus(backendUrl, item.jobId),
      refetchInterval: executionMode === "on-device" ? 300 : 250,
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

      if (query.data) {
        handleJobUpdate(queueItem, query.data);
      }
    });
  }, [queries, activeItems, handleJobUpdate, updateQueueItem]);
}
