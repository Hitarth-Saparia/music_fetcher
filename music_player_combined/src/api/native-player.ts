import { type PluginListenerHandle, registerPlugin } from "@capacitor/core";
import type { RepeatMode, SyncLibraryResult } from "@/types/player";

export interface NativePlayerStateEvent {
  isPlaying: boolean;
  position: number;
  duration: number;
  trackId?: string;
  index?: number;
}

export interface NativeQueueTrackPayload {
  id: string;
  playbackUri: string;
  title: string;
  artist: string;
  album: string;
  thumbnail: string | null;
  duration: number;
}

export interface MusicPlayerPluginInterface {
  syncLibrary(options?: {
    includeAllDeviceAudio?: boolean;
    promptPermission?: boolean;
  }): Promise<SyncLibraryResult>;
  playTrack(options: {
    trackId: string;
    uri: string;
    title: string;
    artist: string;
    album?: string;
    thumbnail?: string | null;
    duration?: number;
    queueIndex?: number;
  }): Promise<{ duration: number }>;
  setQueue(options: {
    tracks: NativeQueueTrackPayload[];
    currentIndex: number;
    repeatMode: RepeatMode;
  }): Promise<void>;
  setRepeatMode(options: { repeatMode: RepeatMode }): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seekTo(options: { positionSec: number }): Promise<void>;
  stop(): Promise<void>;
  setEqualizer(options: { enabled: boolean; preset: string }): Promise<void>;
  setCrossfade(options: { seconds: number }): Promise<void>;
  setSystemBarsTheme(options: { dark: boolean }): Promise<void>;
  openDownloaderApp(): Promise<{ opened: boolean }>;
  addListener(
    eventName:
      | "playerState"
      | "playerProgress"
      | "trackChanged"
      | "trackEnded",
    listenerFunc: (data: NativePlayerStateEvent) => void
  ): Promise<PluginListenerHandle>;
}

export const MusicPlayerNative =
  registerPlugin<MusicPlayerPluginInterface>("MusicPlayer");
