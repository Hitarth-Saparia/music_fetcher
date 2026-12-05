import type { LinkContentType, LinkSource } from "@/types/music";

export interface LinkDetectionResult {
  isValid: boolean;
  source: LinkSource | null;
  kind: LinkContentType | null;
  normalizedUrl: string;
  badgeLabel: string;
  helperText: string;
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
]);

const SPOTIFY_HOST = "open.spotify.com";

function convertSpotifyUriToUrl(raw: string): string | null {
  const match = raw.match(/^spotify:(track|album|playlist):([A-Za-z0-9]+)$/i);
  if (!match) return null;
  return `https://open.spotify.com/${match[1].toLowerCase()}/${match[2]}`;
}

export function detectMusicLink(rawInput: string): LinkDetectionResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      isValid: false,
      source: null,
      kind: null,
      normalizedUrl: "",
      badgeLabel: "YouTube / Spotify",
      helperText: "Paste a link to begin",
    };
  }

  const normalized = convertSpotifyUriToUrl(trimmed) ?? trimmed;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      isValid: false,
      source: null,
      kind: null,
      normalizedUrl: trimmed,
      badgeLabel: "Invalid link",
      helperText: "Enter a valid YouTube or Spotify URL",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      isValid: false,
      source: null,
      kind: null,
      normalizedUrl: trimmed,
      badgeLabel: "Unsupported URL",
      helperText: "Use an https:// YouTube or Spotify link",
    };
  }

  const host = parsed.hostname.toLowerCase();

  if (host === SPOTIFY_HOST) {
    const path = parsed.pathname.toLowerCase();
    let kind: LinkContentType | null = null;
    if (path.includes("/playlist/")) kind = "playlist";
    else if (path.includes("/album/")) kind = "album";
    else if (path.includes("/track/")) kind = "track";

    if (!kind) {
      return {
        isValid: false,
        source: "spotify",
        kind: null,
        normalizedUrl: normalized,
        badgeLabel: "Spotify (unsupported path)",
        helperText: "Link must be a Spotify track, album, or playlist",
      };
    }

    return {
      isValid: true,
      source: "spotify",
      kind,
      normalizedUrl: normalized,
      badgeLabel: `Spotify ${kind} detected`,
      helperText: `Ready to fetch Spotify ${kind}`,
    };
  }

  if (YOUTUBE_HOSTS.has(host)) {
    const path = parsed.pathname.toLowerCase();
    const isPlaylist =
      parsed.searchParams.has("list") || path.includes("/playlist");
    const kind: LinkContentType = isPlaylist ? "playlist" : "video";

    return {
      isValid: true,
      source: "youtube",
      kind,
      normalizedUrl: normalized,
      badgeLabel: `YouTube ${kind} detected`,
      helperText:
        kind === "playlist"
          ? "Ready to preview YouTube playlist"
          : "Ready to fetch YouTube audio",
    };
  }

  return {
    isValid: false,
    source: null,
    kind: null,
    normalizedUrl: normalized,
    badgeLabel: "Unsupported source",
    helperText: "Only youtube.com, youtu.be, and open.spotify.com are supported",
  };
}
