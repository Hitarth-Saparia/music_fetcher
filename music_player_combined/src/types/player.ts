export type TrackSource = "music_fetcher" | "mediastore" | "server" | "local";

export type RepeatMode = "off" | "all" | "one";

export interface Track {
  id: string;
  filename: string;
  title: string;
  artist: string;
  album?: string | null;
  duration: number;
  sizeBytes?: number;
  thumbnail: string | null;
  lyrics?: string | null;
  playbackUri: string;
  source: TrackSource;
  playlistId?: string | null;
  playlistTitle?: string | null;
  addedAt: number;
}

export interface Playlist {
  id: string;
  title: string;
  type: "playlist" | "album" | "custom" | "smart";
  thumbnail: string | null;
  source: TrackSource | "user";
  createdAt: number;
  trackIds: string[];
}

export interface SyncLibraryResult {
  playlists: Array<{
    id: string;
    title: string;
    type?: "playlist" | "album";
    thumbnail?: string | null;
    source?: TrackSource;
    createdAt?: number;
    trackIds: string[];
  }>;
  tracks: Array<{
    id: string;
    filename: string;
    title: string;
    artist: string;
    album?: string | null;
    duration: number;
    sizeBytes?: number;
    thumbnail?: string | null;
    lyrics?: string | null;
    playbackUri: string;
    source: TrackSource;
    playlistId?: string | null;
    playlistTitle?: string | null;
    addedAt?: number;
  }>;
  musicFetcherInstalled?: boolean;
  permissionMissing?: boolean;
}
