import { Capacitor } from "@capacitor/core";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

const memoryFallback = new Map<string, string>();

const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      if (typeof window !== "undefined" && window.localStorage && typeof window.localStorage.getItem === "function") {
        return window.localStorage.getItem(name);
      }
    } catch {
      // Fallback to memory storage
    }
    return memoryFallback.get(name) ?? null;
  },
  setItem: (name, value) => {
    try {
      if (typeof window !== "undefined" && window.localStorage && typeof window.localStorage.setItem === "function") {
        window.localStorage.setItem(name, value);
        return;
      }
    } catch {
      // Fallback to memory storage
    }
    memoryFallback.set(name, value);
  },
  removeItem: (name) => {
    try {
      if (typeof window !== "undefined" && window.localStorage && typeof window.localStorage.removeItem === "function") {
        window.localStorage.removeItem(name);
        return;
      }
    } catch {
      // Fallback to memory storage
    }
    memoryFallback.delete(name);
  },
};
import type {
  AudioQuality,
  JobStatus,
  LibraryTrack,
  QueueItem,
  ResolvedPreview,
  ThemeMode,
} from "@/types/music";

export type ExecutionMode = "on-device" | "server";

export function getDefaultExecutionMode(): ExecutionMode {
  return Capacitor.getPlatform() === "android" ? "on-device" : "server";
}

export function getDefaultBackendUrl(): string {
  if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() === "android") {
      return "http://10.0.2.2:8000";
    }
    return "http://localhost:8000";
  }
  if (
    typeof window !== "undefined" &&
    window.location?.origin &&
    /^https?:\/\//.test(window.location.origin) &&
    window.location.port !== "5173" &&
    window.location.port !== "4173"
  ) {
    return window.location.origin;
  }
  return "http://localhost:8000";
}

export function getDefaultSaveLocation(): string {
  if (Capacitor.getPlatform() === "android") {
    return "Music/music_fetcher";
  }
  return "~/Music/music_fetcher";
}

interface PlayerState {
  currentTrackId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
}

interface AppState {
  theme: ThemeMode;
  useCloudBackdrop: boolean;
  executionMode: ExecutionMode;
  backendUrl: string;
  defaultQuality: AudioQuality;
  saveLocation: string;
  embedArt: boolean;

  resolvedPreview: ResolvedPreview | null;
  queue: QueueItem[];
  library: LibraryTrack[];
  player: PlayerState;

  setTheme: (theme: ThemeMode) => void;
  setUseCloudBackdrop: (enabled: boolean) => void;
  setExecutionMode: (mode: ExecutionMode) => void;
  setBackendUrl: (url: string) => void;
  setDefaultQuality: (quality: AudioQuality) => void;
  setSaveLocation: (location: string) => void;
  setEmbedArt: (embed: boolean) => void;
  setResolvedPreview: (preview: ResolvedPreview | null) => void;

  enqueueItem: (item: QueueItem) => void;
  updateQueueItem: (
    id: string,
    patch: Partial<
      Pick<QueueItem, "status" | "progress" | "error" | "jobId" | "sizeBytes" | "fileCount">
    >
  ) => void;
  removeQueueItem: (id: string) => void;

  addLibraryTracks: (tracks: LibraryTrack[]) => void;
  updateLibraryTrack: (
    id: string,
    patch: Partial<Pick<LibraryTrack, "duration" | "sizeBytes">>
  ) => void;
  removeLibraryTrack: (id: string) => void;

  playTrack: (trackId: string) => void;
  togglePlayPause: () => void;
  setIsPlaying: (playing: boolean) => void;
  setPlayerProgress: (currentTime: number, duration: number) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: "light",
      useCloudBackdrop: false,
      executionMode: getDefaultExecutionMode(),
      backendUrl: getDefaultBackendUrl(),
      defaultQuality: "320",
      saveLocation: getDefaultSaveLocation(),
      embedArt: true,

      resolvedPreview: null,
      queue: [],
      library: [],
      player: {
        currentTrackId: null,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
      },

      setTheme: (theme) => set({ theme }),
      setUseCloudBackdrop: (useCloudBackdrop) => set({ useCloudBackdrop }),
      setExecutionMode: (executionMode) => set({ executionMode }),
      setBackendUrl: (backendUrl) => set({ backendUrl }),
      setDefaultQuality: (defaultQuality) => set({ defaultQuality }),
      setSaveLocation: (saveLocation) => set({ saveLocation }),
      setEmbedArt: (embedArt) => set({ embedArt }),
      setResolvedPreview: (resolvedPreview) => set({ resolvedPreview }),

      enqueueItem: (item) =>
        set((state) => ({
          queue: [item, ...state.queue],
        })),

      updateQueueItem: (id, patch) =>
        set((state) => ({
          queue: state.queue.map((q) => (q.id === id ? { ...q, ...patch } : q)),
        })),

      removeQueueItem: (id) =>
        set((state) => ({
          queue: state.queue.filter((q) => q.id !== id),
        })),

      addLibraryTracks: (tracks) =>
        set((state) => {
          const existingIds = new Set(state.library.map((t) => t.id));
          const fresh = tracks.filter((t) => !existingIds.has(t.id));
          if (fresh.length === 0) return state;
          return {
            library: [...fresh, ...state.library],
          };
        }),

      updateLibraryTrack: (id, patch) =>
        set((state) => ({
          library: state.library.map((t) =>
            t.id === id ? { ...t, ...patch } : t
          ),
        })),

      removeLibraryTrack: (id) =>
        set((state) => ({
          library: state.library.filter((t) => t.id !== id),
          player:
            state.player.currentTrackId === id
              ? { currentTrackId: null, isPlaying: false, currentTime: 0, duration: 0 }
              : state.player,
        })),

      playTrack: (trackId) =>
        set((state) => {
          if (state.player.currentTrackId === trackId) {
            return {
              player: {
                ...state.player,
                isPlaying: !state.player.isPlaying,
              },
            };
          }
          return {
            player: {
              currentTrackId: trackId,
              isPlaying: true,
              currentTime: 0,
              duration: 0,
            },
          };
        }),

      togglePlayPause: () =>
        set((state) => ({
          player: {
            ...state.player,
            isPlaying: state.player.currentTrackId ? !state.player.isPlaying : false,
          },
        })),

      setIsPlaying: (isPlaying) =>
        set((state) => ({
          player: {
            ...state.player,
            isPlaying,
          },
        })),

      setPlayerProgress: (currentTime, duration) =>
        set((state) => ({
          player: {
            ...state.player,
            currentTime,
            duration,
          },
        })),
    }),
    {
      name: "music_fetcher_store",
      version: 3,
      storage: createJSONStorage(() => safeStorage),
      migrate: (persistedState: unknown, version: number) => {
        const state = (persistedState ?? {}) as Partial<AppState>;
        let next = state;
        if (version < 2) {
          next = {
            ...next,
            executionMode: getDefaultExecutionMode(),
            saveLocation:
              Capacitor.getPlatform() === "android"
                ? "Music/music_fetcher"
                : next.saveLocation ?? "~/Music/music_fetcher",
          };
        }
        if (version < 3) {
          next = {
            ...next,
            useCloudBackdrop: false,
          };
        }
        return next;
      },
      partialize: (state) => ({
        theme: state.theme,
        useCloudBackdrop: state.useCloudBackdrop,
        executionMode: state.executionMode,
        backendUrl: state.backendUrl,
        defaultQuality: state.defaultQuality,
        saveLocation: state.saveLocation,
        embedArt: state.embedArt,
        library: state.library,
        queue: state.queue.map((item) => ({
          ...item,
          status: (item.status === "done" || item.status === "failed"
            ? item.status
            : "queued") as JobStatus,
        })),
      }),
    }
  )
);
