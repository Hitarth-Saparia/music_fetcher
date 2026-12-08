export type AudioQuality = "m4a" | "128" | "192" | "320";
export type ThemeMode = "light" | "dark";
export type LinkSource = "youtube" | "spotify";
export type LinkContentType = "track" | "video" | "album" | "playlist";

export interface TrackItem {
  id: string;
  title: string;
  artist: string;
  duration: number;
  thumbnail: string | null;
  url?: string | null;
  album?: string | null;
}

export interface ResolveResponse {
  source: LinkSource;
  type: LinkContentType;
  title: string | null;
  thumbnail: string | null;
  items: TrackItem[];
}

export interface ResolvedPreview extends ResolveResponse {
  originalUrl: string;
  quality: AudioQuality;
  embedArt: boolean;
}

export type JobStatus =
  | "queued"
  | "downloading"
  | "converting"
  | "tagging"
  | "done"
  | "failed"
  | "cancelled";

export interface OutputFile {
  filename: string;
  title: string;
  artist: string;
  duration: number;
  size_bytes?: number;
  thumbnail: string | null;
  download_url: string;
  lyrics?: string | null;
  lyrics_filename?: string | null;
}

export interface TrackDownloadProgress {
  id: string;
  title: string;
  artist: string;
  status: JobStatus;
  progress: number;
}

export interface JobStatusResponse {
  job_id: string;
  status: JobStatus;
  progress: number;
  error?: string | null;
  files: OutputFile[];
  source?: LinkSource | null;
  quality?: string | null;
  completed_count?: number | null;
  total_count?: number | null;
  track_progress?: TrackDownloadProgress[] | null;
}

export interface QueueItem {
  id: string;
  jobId: string;
  url: string;
  title: string;
  artist: string;
  thumbnail: string | null;
  source: LinkSource;
  quality: AudioQuality;
  embedArt: boolean;
  itemIds?: string[];
  contentType?: LinkContentType;
  collectionTitle?: string | null;
  collectionThumbnail?: string | null;
  status: JobStatus;
  progress: number;
  error?: string | null;
  sizeBytes?: number;
  fileCount?: number;
  completedCount?: number;
  totalCount?: number;
  trackProgress?: TrackDownloadProgress[];
  createdAt: number;
}

export interface LibraryTrack {
  id: string;
  jobId: string;
  filename: string;
  title: string;
  artist: string;
  duration: number;
  sizeBytes?: number;
  thumbnail: string | null;
  audioUrl: string;
  localUri?: string;
  source: LinkSource;
  quality: AudioQuality;
  addedAt: number;
  lyrics?: string | null;
  collectionTitle?: string | null;
  collectionType?: "album" | "playlist" | null;
  collectionThumbnail?: string | null;
}
