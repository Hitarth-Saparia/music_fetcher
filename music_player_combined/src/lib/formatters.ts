import type { AudioQuality, TrackItem } from "@/types/music";

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatTotalMinutes(secondsList: number[]): string {
  const totalSec = secondsList.reduce(
    (sum, s) => sum + (Number.isFinite(s) && s > 0 ? s : 0),
    0
  );
  const totalMin = Math.round(totalSec / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const hrs = Math.floor(totalMin / 60);
  const rem = totalMin % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

export function formatFileSize(bytes?: number): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

export function formatCollectionDuration(items: TrackItem[]): string {
  const totalSeconds = items.reduce(
    (acc, item) => acc + (item.duration || 0),
    0
  );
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
