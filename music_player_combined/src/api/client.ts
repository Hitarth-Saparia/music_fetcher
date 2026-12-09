import { Capacitor } from "@capacitor/core";
import { MusicFetcherNative } from "@/api/native-plugin";
import { sanitizeBaseUrl } from "@/lib/formatters";
import { useAppStore } from "@/store/useAppStore";
import type {
  AudioQuality,
  JobStatusResponse,
  LinkContentType,
  ResolveResponse,
  TrackItem,
} from "@/types/music";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function shouldUseOnDeviceEngine(): boolean {
  return (
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === "android" &&
    useAppStore.getState().executionMode === "on-device"
  );
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: string; message?: string };
    if (typeof data.detail === "string" && data.detail.trim()) {
      return data.detail;
    }
    if (typeof data.message === "string" && data.message.trim()) {
      return data.message;
    }
  } catch {
    // Non-JSON error body
  }
  return `Request failed with status ${response.status}`;
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const cleanBase = sanitizeBaseUrl(baseUrl);
  const hasBody = init?.body !== undefined;
  const response = await fetch(`${cleanBase}${path}`, {
    ...init,
    headers: {
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const msg = await parseErrorMessage(response);
    throw new ApiError(msg, response.status);
  }

  return (await response.json()) as T;
}

export async function resolveLink(
  baseUrl: string,
  url: string
): Promise<ResolveResponse> {
  if (shouldUseOnDeviceEngine()) {
    return MusicFetcherNative.resolve({ url });
  }
  return requestJson<ResolveResponse>(baseUrl, "/resolve", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export async function searchTracks(
  baseUrl: string,
  query: string,
  limit = 8
): Promise<{ items: TrackItem[] }> {
  if (shouldUseOnDeviceEngine()) {
    return MusicFetcherNative.search({ query, limit });
  }
  return requestJson<{ items: TrackItem[] }>(baseUrl, "/search", {
    method: "POST",
    body: JSON.stringify({ query, limit }),
  });
}

export interface StartDownloadPayload {
  url: string;
  quality: AudioQuality;
  embed_art: boolean;
  item_ids?: string[];
  items?: TrackItem[];
  collection_title?: string | null;
  collection_type?: LinkContentType | "single";
  collection_thumbnail?: string | null;
}

export async function startDownload(
  baseUrl: string,
  payload: StartDownloadPayload
): Promise<{ job_id: string }> {
  if (shouldUseOnDeviceEngine()) {
    return MusicFetcherNative.startDownload(payload);
  }
  const {
    items: _items,
    ...serverPayload
  } = payload;
  return requestJson<{ job_id: string }>(baseUrl, "/download", {
    method: "POST",
    body: JSON.stringify(serverPayload),
  });
}

export async function cancelDownload(
  baseUrl: string,
  jobId: string
): Promise<void> {
  if (shouldUseOnDeviceEngine()) {
    await MusicFetcherNative.cancelDownload({ jobId });
    return;
  }
  await requestJson<{ status: string }>(
    baseUrl,
    `/jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: "POST" }
  );
}

export async function getJobStatus(
  baseUrl: string,
  jobId: string
): Promise<JobStatusResponse> {
  if (shouldUseOnDeviceEngine()) {
    return MusicFetcherNative.getJobStatus({ jobId });
  }
  return requestJson<JobStatusResponse>(
    baseUrl,
    `/jobs/${encodeURIComponent(jobId)}`
  );
}

export async function checkServerHealth(baseUrl: string): Promise<boolean> {
  if (shouldUseOnDeviceEngine()) {
    try {
      const res = await MusicFetcherNative.checkHealth();
      return res.status === "ok";
    } catch {
      return false;
    }
  }
  try {
    const res = await requestJson<{ status: string }>(baseUrl, "/health");
    return res.status === "ok";
  } catch {
    return false;
  }
}

export async function updateOnDeviceExtractor(): Promise<string> {
  const res = await MusicFetcherNative.updateExtractor();
  return res.status;
}

export function buildFileUrl(baseUrl: string, downloadPath: string): string {
  if (
    downloadPath.startsWith("http://") ||
    downloadPath.startsWith("https://") ||
    downloadPath.startsWith("file://")
  ) {
    return downloadPath;
  }
  const cleanBase = sanitizeBaseUrl(baseUrl);
  const normalizedPath = downloadPath.startsWith("/")
    ? downloadPath
    : `/${downloadPath}`;
  return `${cleanBase}${normalizedPath}`;
}
