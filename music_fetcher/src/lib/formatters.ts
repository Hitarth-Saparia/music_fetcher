import type { AudioQuality, TrackItem } from "@/types/music";

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  const rounded = Math.floor(seconds);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCollectionDuration(items: TrackItem[]): string {
  const totalSeconds = items.reduce((acc, item) => acc + (item.duration || 0), 0);
  if (totalSeconds <= 0) return "—";
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}m ${secs.toString().padStart(2, "0")}s`;
}

export function estimateAudioSizeBytes(
  durationSeconds: number,
  quality: AudioQuality
): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  const kbps = quality === "m4a" ? 136 : Number(quality) || 192;
  return Math.round((durationSeconds * kbps * 1000) / 8);
}

export function formatAudioQualityLabel(quality: AudioQuality): string {
  return quality === "m4a" ? "M4A" : `${quality} kbps`;
}

export function formatAudioQualityChip(quality: AudioQuality): string {
  return quality === "m4a" ? "M4A" : `${quality}k`;
}

export function sanitizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}
