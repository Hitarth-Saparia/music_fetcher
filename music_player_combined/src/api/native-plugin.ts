import { type PluginListenerHandle, registerPlugin } from "@capacitor/core";
import type {
  AudioQuality,
  JobStatusResponse,
  LinkContentType,
  ResolveResponse,
  TrackItem,
} from "@/types/music";

export interface MusicFetcherPluginInterface {
  checkHealth(): Promise<{ status: string; mode: string }>;
  updateExtractor(): Promise<{ status: string }>;
  resolve(options: { url: string }): Promise<ResolveResponse>;
  search(options: { query: string; limit?: number }): Promise<{ items: TrackItem[] }>;
  startDownload(options: {
    url: string;
    quality: AudioQuality;
    embed_art: boolean;
    item_ids?: string[];
    items?: TrackItem[];
    collection_title?: string | null;
    collection_type?: LinkContentType | "single";
    collection_thumbnail?: string | null;
  }): Promise<{ job_id: string }>;
  cancelDownload(options: { jobId: string }): Promise<void>;
  getJobStatus(options: { jobId: string }): Promise<JobStatusResponse>;
  exportToMusic(options: {
    localUri: string;
    title: string;
    artist: string;
    duration: number;
    collectionTitle?: string | null;
    collectionType?: string | null;
    collectionThumbnail?: string | null;
    jobId?: string;
    lyrics?: string | null;
    thumbnail?: string | null;
  }): Promise<void>;
  listDownloadedTracks(): Promise<{
    tracks: Array<{
      filename: string;
      title: string;
      artist: string;
      duration: number;
      size_bytes: number;
      download_url: string;
      lyrics?: string | null;
      added_at?: number;
    }>;
  }>;
  backupLibraryToLocalStorage(options?: { jobId?: string }): Promise<{
    exportedCount: number;
    skippedCount: number;
    failedCount: number;
    totalCount: number;
    destination: string;
  }>;
  addListener(
    eventName: "jobProgress",
    listenerFunc: (data: JobStatusResponse) => void
  ): Promise<PluginListenerHandle>;
}

export const MusicFetcherNative =
  registerPlugin<MusicFetcherPluginInterface>("MusicFetcher");
