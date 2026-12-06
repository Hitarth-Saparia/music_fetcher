import { registerPlugin } from "@capacitor/core";
import type {
  AudioQuality,
  JobStatusResponse,
  ResolveResponse,
  TrackItem,
} from "@/types/music";

export interface MusicFetcherPluginInterface {
  checkHealth(): Promise<{ status: string; mode: string }>;
  updateExtractor(): Promise<{ status: string }>;
  resolve(options: { url: string }): Promise<ResolveResponse>;
  startDownload(options: {
    url: string;
    quality: AudioQuality;
    embed_art: boolean;
    item_ids?: string[];
    items?: TrackItem[];
  }): Promise<{ job_id: string }>;
  getJobStatus(options: { jobId: string }): Promise<JobStatusResponse>;
  exportToMusic(options: {
    localUri: string;
    title: string;
    artist: string;
    duration: number;
  }): Promise<void>;
}

export const MusicFetcherNative =
  registerPlugin<MusicFetcherPluginInterface>("MusicFetcher");
