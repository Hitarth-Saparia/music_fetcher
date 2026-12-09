import { Capacitor } from "@capacitor/core";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { MusicPlayerNative } from "@/api/native-player";
import type { Playlist, RepeatMode, Track } from "@/types/player";

export type EqPreset = "flat" | "bass_boost" | "vocal" | "treble" | "pop" | "rock";

export interface PlaybackState {
  currentTrackId: string | null;
  queueIds: string[];
  originalQueueIds: string[];
  currentIndex: number;
  isPlaying: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  sleepTimerEndAt: number | null;
  sleepAtTrackEnd: boolean;
  activeCommandId: number;
  pendingSeekSec: number | null;
}

export interface PlayerStore {
  theme: "dark" | "light";
  useCloudBackdrop: boolean;
  includeAllDeviceAudio: boolean;
  serverUrl: string;
  isSyncing: boolean;
  lastSyncAt: number | null;
  musicFetcherInstalled: boolean;
  permissionMissing: boolean;
  nowPlayingOpen: boolean;
  eqEnabled: boolean;
  eqPreset: EqPreset;
  crossfadeSeconds: number;

  tracks: Track[];
  syncedPlaylists: Playlist[];
  customPlaylists: Playlist[];
  likedTrackIds: string[];
  recentTrackIds: string[];
  player: PlaybackState;

  setTheme: (theme: "dark" | "light") => void;
  setUseCloudBackdrop: (enabled: boolean) => void;
  setIncludeAllDeviceAudio: (enabled: boolean) => void;
  setServerUrl: (url: string) => void;
  setNowPlayingOpen: (open: boolean) => void;

  syncDownloads: (promptPermission?: boolean) => Promise<number>;
  addTracksFromFetcher: (
    tracks: Array<{
      id: string;
      filename: string;
      title: string;
      artist: string;
      duration: number;
      sizeBytes?: number;
      thumbnail: string | null;
      audioUrl: string;
      localUri?: string;
      source: "youtube" | "spotify";
      addedAt: number;
      lyrics?: string | null;
      collectionTitle?: string | null;
      collectionType?: "album" | "playlist" | null;
      collectionThumbnail?: string | null;
      jobId?: string;
    }>
  ) => void;
  importLocalFiles: (files: FileList) => number;

  playPlaylist: (trackIds: string[], startTrackId?: string, forceShuffle?: boolean) => void;
  playSingleTrack: (trackId: string, contextTrackIds?: string[]) => void;
  syncNativeTrackChange: (trackId: string, index?: number, duration?: number) => void;
  addToQueue: (trackId: string) => void;
  playNextInQueue: (trackId: string) => void;
  playAtQueueIndex: (queueIndex: number) => void;
  removeFromQueue: (queueIndex: number) => void;
  setUpcomingQueue: (upcomingIds: string[]) => void;
  clearUpcomingQueue: () => void;
  togglePlayPause: () => void;
  setIsPlaying: (playing: boolean) => void;
  setPlaybackProgress: (position: number, duration?: number) => void;
  seekTo: (sec: number) => void;
  clearPendingSeek: () => void;
  nextTrack: (autoAdvance?: boolean) => void;
  prevTrack: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setSleepTimer: (mode: number | "track_end" | null) => void;
  setEqualizer: (enabled: boolean, preset: EqPreset) => void;
  setCrossfade: (seconds: number) => void;

  toggleLike: (trackId: string) => void;
  createPlaylist: (title: string, initialTrackId?: string) => string;
  renamePlaylist: (playlistId: string, title: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
}

function shuffleIds(ids: string[], keepFirstId?: string): string[] {
  const rest = keepFirstId ? ids.filter((id) => id !== keepFirstId) : [...ids];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return keepFirstId ? [keepFirstId, ...rest] : rest;
}

const DEFAULT_PLAYBACK: PlaybackState = {
  currentTrackId: null,
  queueIds: [],
  originalQueueIds: [],
  currentIndex: -1,
  isPlaying: false,
  position: 0,
  duration: 0,
  shuffle: false,
  repeat: "off",
  sleepTimerEndAt: null,
  sleepAtTrackEnd: false,
  activeCommandId: 0,
  pendingSeekSec: null,
};

function resolveThumbUri(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (raw.startsWith("file://")) {
    return Capacitor.convertFileSrc(raw);
  }
  return raw;
}

export const usePlayerStore = create<PlayerStore>()(
  persist(
    (set, get) => ({
      theme: "dark",
      useCloudBackdrop: true,
      eqEnabled: false,
      eqPreset: "flat",
      crossfadeSeconds: 0,
      includeAllDeviceAudio: false,
      serverUrl: "",
      isSyncing: false,
      lastSyncAt: null,
      musicFetcherInstalled: true,
      permissionMissing: false,
      nowPlayingOpen: false,

      tracks: [],
      syncedPlaylists: [],
      customPlaylists: [],
      likedTrackIds: [],
      recentTrackIds: [],
      player: DEFAULT_PLAYBACK,

      setTheme: (theme) => set({ theme }),
      setUseCloudBackdrop: (useCloudBackdrop) => set({ useCloudBackdrop }),
      setIncludeAllDeviceAudio: (includeAllDeviceAudio) =>
        set({ includeAllDeviceAudio }),
      setServerUrl: (serverUrl) => set({ serverUrl: serverUrl.trim() }),
      setNowPlayingOpen: (nowPlayingOpen) => set({ nowPlayingOpen }),

      syncDownloads: async (promptPermission = false) => {
        set({ isSyncing: true });
        try {
          let incomingTracks: Track[] = [];
          let incomingPlaylists: Playlist[] = [];
          let musicFetcherInstalled = true;
          let permissionMissing = false;

          if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
            const res = await MusicPlayerNative.syncLibrary({
              includeAllDeviceAudio: get().includeAllDeviceAudio,
              promptPermission,
            });
            musicFetcherInstalled = res.musicFetcherInstalled ?? true;
            permissionMissing = Boolean(res.permissionMissing);
            incomingTracks = (res.tracks ?? []).map((t) => ({
              id: t.id,
              filename: t.filename,
              title: t.title,
              artist: t.artist,
              album: t.album ?? null,
              duration: t.duration || 0,
              sizeBytes: t.sizeBytes,
              thumbnail: resolveThumbUri(t.thumbnail),
              lyrics: t.lyrics ?? null,
              playbackUri: t.playbackUri,
              source: t.source,
              playlistId: t.playlistId ?? null,
              playlistTitle: t.playlistTitle ?? null,
              addedAt: t.addedAt ?? Date.now(),
            }));
            incomingPlaylists = (res.playlists ?? []).map((pl) => ({
              id: pl.id,
              title: pl.title,
              type: pl.type === "album" ? "album" : "playlist",
              thumbnail: resolveThumbUri(pl.thumbnail),
              source: pl.source ?? "music_fetcher",
              createdAt: pl.createdAt ?? Date.now(),
              trackIds: pl.trackIds ?? [],
            }));
          } else {
            const baseUrl = get().serverUrl.replace(/\/+$/, "");
            if (baseUrl) {
              const resp = await fetch(`${baseUrl}/library`);
              if (resp.ok) {
                const data = (await resp.json()) as {
                  playlists?: Array<{
                    id: string;
                    title: string;
                    type?: "playlist" | "album";
                    thumbnail?: string | null;
                    createdAt?: number;
                    trackIds?: string[];
                  }>;
                  tracks?: Array<{
                    id: string;
                    filename: string;
                    title: string;
                    artist: string;
                    duration?: number;
                    sizeBytes?: number;
                    thumbnail?: string | null;
                    lyrics?: string | null;
                    download_url: string;
                    playlistId?: string | null;
                    playlistTitle?: string | null;
                    addedAt?: number;
                  }>;
                };
                incomingTracks = (data.tracks ?? []).map((t) => ({
                  id: t.id,
                  filename: t.filename,
                  title: t.title,
                  artist: t.artist,
                  duration: t.duration || 0,
                  sizeBytes: t.sizeBytes,
                  thumbnail: t.thumbnail ?? null,
                  lyrics: t.lyrics ?? null,
                  playbackUri: t.download_url.startsWith("http")
                    ? t.download_url
                    : `${baseUrl}${t.download_url}`,
                  source: "server",
                  playlistId: t.playlistId ?? null,
                  playlistTitle: t.playlistTitle ?? null,
                  addedAt: t.addedAt ?? Date.now(),
                }));
                incomingPlaylists = (data.playlists ?? []).map((pl) => ({
                  id: pl.id,
                  title: pl.title,
                  type: pl.type === "album" ? "album" : "playlist",
                  thumbnail: pl.thumbnail ?? null,
                  source: "server",
                  createdAt: pl.createdAt ?? Date.now(),
                  trackIds: pl.trackIds ?? [],
                }));
              }
            }
          }

          set((state) => {
            // Preserve local blob-imported tracks on Web and offline Directory.Data tracks on iOS
            const keepClientTracks =
              Capacitor.getPlatform() === "android"
                ? []
                : state.tracks.filter(
                    (t) =>
                      t.source === "local" ||
                      (Capacitor.getPlatform() === "ios" &&
                        t.source === "music_fetcher")
                  );
            const merged = [...incomingTracks];
            const existingIds = new Set(merged.map((t) => t.id));
            for (const local of keepClientTracks) {
              if (!existingIds.has(local.id)) merged.push(local);
            }
            return {
              tracks: merged,
              syncedPlaylists: incomingPlaylists,
              musicFetcherInstalled,
              permissionMissing,
              lastSyncAt: Date.now(),
            };
          });
          return incomingTracks.length;
        } catch {
          return get().tracks.length;
        } finally {
          set({ isSyncing: false });
        }
      },

      addTracksFromFetcher: (fetcherTracks) => {
        if (!fetcherTracks.length) return;
        const mapped: Track[] = fetcherTracks.map((t) => {
          const playable =
            t.localUri && Capacitor.isNativePlatform()
              ? Capacitor.convertFileSrc(t.localUri)
              : t.audioUrl;
          const playlistId =
            t.collectionTitle && t.jobId ? `pl-${t.jobId}` : null;
          return {
            id: t.id,
            filename: t.filename,
            title: t.title,
            artist: t.artist,
            album: t.collectionTitle ?? null,
            duration: t.duration || 0,
            sizeBytes: t.sizeBytes,
            thumbnail: t.thumbnail,
            lyrics: t.lyrics ?? null,
            playbackUri: playable,
            source: "music_fetcher",
            playlistId,
            playlistTitle: t.collectionTitle ?? null,
            addedAt: t.addedAt,
          };
        });
        set((state) => {
          const existing = new Set(state.tracks.map((x) => x.id));
          const fresh = mapped.filter((x) => !existing.has(x.id));
          if (fresh.length === 0) return state;
          const firstWithCol = fetcherTracks.find(
            (t) => t.collectionTitle && t.jobId
          );
          let nextPlaylists = state.syncedPlaylists;
          if (firstWithCol?.collectionTitle && firstWithCol.jobId) {
            const plId = `pl-${firstWithCol.jobId}`;
            const plTrackIds = mapped.map((m) => m.id);
            const existsPl = state.syncedPlaylists.some((p) => p.id === plId);
            if (!existsPl) {
              nextPlaylists = [
                {
                  id: plId,
                  title: firstWithCol.collectionTitle,
                  type: firstWithCol.collectionType === "album" ? "album" : "playlist",
                  thumbnail: firstWithCol.collectionThumbnail ?? mapped[0]?.thumbnail ?? null,
                  source: "music_fetcher",
                  createdAt: Date.now(),
                  trackIds: plTrackIds,
                },
                ...state.syncedPlaylists,
              ];
            }
          }
          return {
            tracks: [...fresh, ...state.tracks],
            syncedPlaylists: nextPlaylists,
          };
        });
      },

      importLocalFiles: (files) => {
        const added: Track[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (
            !file.type.startsWith("audio/") &&
            !/\.(mp3|m4a|wav|ogg|flac)$/i.test(file.name)
          ) {
            continue;
          }
          const cleanName = file.name.replace(/\.[^/.]+$/, "");
          const parts = cleanName.split(" - ");
          const artist = parts.length > 1 ? parts[0].trim() : "Local Audio";
          const title =
            parts.length > 1 ? parts.slice(1).join(" - ").trim() : cleanName;
          const relativeFolder =
            file.webkitRelativePath && file.webkitRelativePath.includes("/")
              ? file.webkitRelativePath.split("/")[0]
              : null;
          added.push({
            id: `local-${file.name}-${file.size}`,
            filename: file.name,
            title,
            artist,
            duration: 0,
            sizeBytes: file.size,
            thumbnail: null,
            playbackUri: URL.createObjectURL(file),
            source: "local",
            playlistId: relativeFolder ? `pl-local-${relativeFolder}` : null,
            playlistTitle: relativeFolder,
            addedAt: file.lastModified || Date.now(),
          });
        }
        if (added.length === 0) return 0;

        set((state) => {
          const byId = new Map(state.tracks.map((t) => [t.id, t]));
          for (const t of added) byId.set(t.id, t);

          const folderGroups = new Map<string, Track[]>();
          for (const t of added) {
            if (t.playlistId && t.playlistTitle) {
              const arr = folderGroups.get(t.playlistId) ?? [];
              arr.push(t);
              folderGroups.set(t.playlistId, arr);
            }
          }
          const nextPlaylists = [...state.syncedPlaylists];
          for (const [plId, group] of folderGroups.entries()) {
            if (!nextPlaylists.some((p) => p.id === plId)) {
              nextPlaylists.unshift({
                id: plId,
                title: group[0].playlistTitle || "Imported Folder",
                type: "playlist",
                thumbnail: null,
                source: "local",
                createdAt: Date.now(),
                trackIds: group.map((g) => g.id),
              });
            }
          }
          return {
            tracks: Array.from(byId.values()),
            syncedPlaylists: nextPlaylists,
          };
        });
        return added.length;
      },

      playPlaylist: (trackIds, startTrackId, forceShuffle) => {
        if (trackIds.length === 0) return;
        const shuffle =
          forceShuffle !== undefined ? forceShuffle : get().player.shuffle;
        const initialId =
          startTrackId && trackIds.includes(startTrackId)
            ? startTrackId
            : shuffle
              ? trackIds[Math.floor(Math.random() * trackIds.length)]
              : trackIds[0];
        const queueIds = shuffle
          ? shuffleIds(trackIds, initialId)
          : [...trackIds];
        const currentIndex = Math.max(0, queueIds.indexOf(initialId));

        set((state) => ({
          recentTrackIds: [
            initialId,
            ...state.recentTrackIds.filter((id) => id !== initialId),
          ].slice(0, 30),
          player: {
            ...state.player,
            currentTrackId: initialId,
            queueIds,
            originalQueueIds: [...trackIds],
            currentIndex,
            isPlaying: true,
            position: 0,
            shuffle,
            activeCommandId: state.player.activeCommandId + 1,
          },
        }));
      },

      playSingleTrack: (trackId, contextTrackIds) => {
        const list =
          contextTrackIds && contextTrackIds.length > 0
            ? contextTrackIds
            : get().tracks.map((t) => t.id);
        const ensured = list.includes(trackId) ? list : [trackId, ...list];
        get().playPlaylist(ensured, trackId);
      },

      syncNativeTrackChange: (trackId, index, duration) =>
        set((state) => {
          const foundIdx =
            typeof index === "number" &&
            index >= 0 &&
            state.player.queueIds[index] === trackId
              ? index
              : state.player.queueIds.indexOf(trackId);
          return {
            recentTrackIds: [
              trackId,
              ...state.recentTrackIds.filter((id) => id !== trackId),
            ].slice(0, 30),
            player: {
              ...state.player,
              currentTrackId: trackId,
              currentIndex:
                foundIdx >= 0 ? foundIdx : state.player.currentIndex,
              isPlaying: true,
              position: 0,
              duration:
                duration && duration > 0 ? duration : state.player.duration,
            },
          };
        }),

      addToQueue: (trackId) => {
        set((state) => {
          if (!state.player.currentTrackId) {
            return {
              player: {
                ...state.player,
                currentTrackId: trackId,
                queueIds: [trackId],
                originalQueueIds: [trackId],
                currentIndex: 0,
                isPlaying: true,
                activeCommandId: state.player.activeCommandId + 1,
              },
            };
          }
          return {
            player: {
              ...state.player,
              queueIds: [...state.player.queueIds, trackId],
              originalQueueIds: [...state.player.originalQueueIds, trackId],
            },
          };
        });
      },

      playNextInQueue: (trackId) => {
        set((state) => {
          if (!state.player.currentTrackId) {
            return {
              player: {
                ...state.player,
                currentTrackId: trackId,
                queueIds: [trackId],
                originalQueueIds: [trackId],
                currentIndex: 0,
                isPlaying: true,
                activeCommandId: state.player.activeCommandId + 1,
              },
            };
          }
          const nextQueue = [...state.player.queueIds];
          nextQueue.splice(state.player.currentIndex + 1, 0, trackId);
          return {
            player: {
              ...state.player,
              queueIds: nextQueue,
              originalQueueIds: [...state.player.originalQueueIds, trackId],
            },
          };
        });
      },

      playAtQueueIndex: (queueIndex) => {
        const { player } = get();
        if (queueIndex < 0 || queueIndex >= player.queueIds.length) return;
        const targetId = player.queueIds[queueIndex];
        set((state) => ({
          recentTrackIds: [
            targetId,
            ...state.recentTrackIds.filter((id) => id !== targetId),
          ].slice(0, 30),
          player: {
            ...state.player,
            currentIndex: queueIndex,
            currentTrackId: targetId,
            position: 0,
            isPlaying: true,
            activeCommandId: state.player.activeCommandId + 1,
          },
        }));
      },

      removeFromQueue: (queueIndex) => {
        set((state) => {
          const { queueIds, currentIndex } = state.player;
          if (queueIndex < 0 || queueIndex >= queueIds.length) return state;

          const nextQueue = queueIds.filter((_, idx) => idx !== queueIndex);
          if (nextQueue.length === 0) {
            return {
              player: {
                ...state.player,
                currentTrackId: null,
                queueIds: [],
                originalQueueIds: [],
                currentIndex: -1,
                isPlaying: false,
                position: 0,
                duration: 0,
              },
            };
          }

          if (queueIndex === currentIndex) {
            const nextIdx = Math.min(currentIndex, nextQueue.length - 1);
            const nextId = nextQueue[nextIdx];
            return {
              player: {
                ...state.player,
                queueIds: nextQueue,
                originalQueueIds: nextQueue,
                currentIndex: nextIdx,
                currentTrackId: nextId,
                position: 0,
                activeCommandId: state.player.activeCommandId + 1,
              },
            };
          }

          const adjustedIndex =
            queueIndex < currentIndex ? currentIndex - 1 : currentIndex;
          return {
            player: {
              ...state.player,
              queueIds: nextQueue,
              originalQueueIds: state.player.shuffle
                ? state.player.originalQueueIds
                : nextQueue,
              currentIndex: adjustedIndex,
            },
          };
        });
      },

      setUpcomingQueue: (upcomingIds) => {
        set((state) => {
          const { queueIds, currentIndex, shuffle, originalQueueIds } =
            state.player;
          const prefix =
            currentIndex >= 0
              ? queueIds.slice(0, currentIndex + 1)
              : [];
          const nextQueue = [...prefix, ...upcomingIds];
          return {
            player: {
              ...state.player,
              queueIds: nextQueue,
              originalQueueIds: shuffle ? originalQueueIds : nextQueue,
            },
          };
        });
      },

      clearUpcomingQueue: () => {
        set((state) => {
          const { queueIds, currentIndex, shuffle, originalQueueIds } =
            state.player;
          if (currentIndex < 0) {
            return {
              player: {
                ...state.player,
                queueIds: [],
                originalQueueIds: [],
              },
            };
          }
          const kept = queueIds.slice(0, currentIndex + 1);
          return {
            player: {
              ...state.player,
              queueIds: kept,
              originalQueueIds: shuffle ? originalQueueIds : kept,
            },
          };
        });
      },

      togglePlayPause: () =>
        set((state) => ({
          player: {
            ...state.player,
            isPlaying: !state.player.isPlaying,
          },
        })),

      setIsPlaying: (isPlaying) =>
        set((state) => ({
          player: { ...state.player, isPlaying },
        })),

      setPlaybackProgress: (position, duration) =>
        set((state) => ({
          player: {
            ...state.player,
            position,
            duration:
              duration !== undefined && duration > 0
                ? duration
                : state.player.duration,
          },
        })),

      seekTo: (sec) =>
        set((state) => ({
          player: {
            ...state.player,
            position: Math.max(0, sec),
            pendingSeekSec: Math.max(0, sec),
          },
        })),

      clearPendingSeek: () =>
        set((state) => ({
          player: { ...state.player, pendingSeekSec: null },
        })),

      nextTrack: (autoAdvance = false) => {
        const { player } = get();
        if (player.queueIds.length === 0) return;

        if (autoAdvance && player.sleepAtTrackEnd) {
          set((state) => ({
            player: {
              ...state.player,
              isPlaying: false,
              sleepAtTrackEnd: false,
              sleepTimerEndAt: null,
            },
          }));
          return;
        }

        if (autoAdvance && player.repeat === "one" && player.currentTrackId) {
          set((state) => ({
            player: {
              ...state.player,
              position: 0,
              isPlaying: true,
              activeCommandId: state.player.activeCommandId + 1,
            },
          }));
          return;
        }

        const nextIdx = player.currentIndex + 1;
        if (nextIdx >= player.queueIds.length) {
          if (player.repeat === "all") {
            const firstId = player.queueIds[0];
            set((state) => ({
              recentTrackIds: [
                firstId,
                ...state.recentTrackIds.filter((id) => id !== firstId),
              ].slice(0, 30),
              player: {
                ...state.player,
                currentIndex: 0,
                currentTrackId: firstId,
                position: 0,
                isPlaying: true,
                activeCommandId: state.player.activeCommandId + 1,
              },
            }));
          } else {
            set((state) => ({
              player: {
                ...state.player,
                isPlaying: false,
                position: 0,
              },
            }));
          }
          return;
        }

        const nextId = player.queueIds[nextIdx];
        set((state) => ({
          recentTrackIds: [
            nextId,
            ...state.recentTrackIds.filter((id) => id !== nextId),
          ].slice(0, 30),
          player: {
            ...state.player,
            currentIndex: nextIdx,
            currentTrackId: nextId,
            position: 0,
            isPlaying: true,
            activeCommandId: state.player.activeCommandId + 1,
          },
        }));
      },

      prevTrack: () => {
        const { player } = get();
        if (player.queueIds.length === 0) return;
        if (player.position > 3) {
          get().seekTo(0);
          return;
        }
        const prevIdx =
          player.currentIndex > 0
            ? player.currentIndex - 1
            : player.repeat === "all"
              ? player.queueIds.length - 1
              : 0;
        const prevId = player.queueIds[prevIdx];
        set((state) => ({
          recentTrackIds: [
            prevId,
            ...state.recentTrackIds.filter((id) => id !== prevId),
          ].slice(0, 30),
          player: {
            ...state.player,
            currentIndex: prevIdx,
            currentTrackId: prevId,
            position: 0,
            isPlaying: true,
            activeCommandId: state.player.activeCommandId + 1,
          },
        }));
      },

      toggleShuffle: () =>
        set((state) => {
          const nextShuffle = !state.player.shuffle;
          const currentId = state.player.currentTrackId;
          const base =
            state.player.originalQueueIds.length > 0
              ? state.player.originalQueueIds
              : state.player.queueIds;
          const nextQueue = nextShuffle
            ? shuffleIds(base, currentId ?? undefined)
            : [...base];
          const nextIndex = currentId
            ? Math.max(0, nextQueue.indexOf(currentId))
            : 0;
          return {
            player: {
              ...state.player,
              shuffle: nextShuffle,
              queueIds: nextQueue,
              currentIndex: nextIndex,
            },
          };
        }),

      cycleRepeat: () =>
        set((state) => {
          const next: RepeatMode =
            state.player.repeat === "off"
              ? "all"
              : state.player.repeat === "all"
                ? "one"
                : "off";
          return {
            player: { ...state.player, repeat: next },
          };
        }),

      setSleepTimer: (mode) =>
        set((state) => {
          if (mode === null) {
            return {
              player: {
                ...state.player,
                sleepTimerEndAt: null,
                sleepAtTrackEnd: false,
              },
            };
          }
          if (mode === "track_end") {
            return {
              player: {
                ...state.player,
                sleepTimerEndAt: null,
                sleepAtTrackEnd: true,
              },
            };
          }
          return {
            player: {
              ...state.player,
              sleepTimerEndAt: Date.now() + mode * 60_000,
              sleepAtTrackEnd: false,
            },
          };
        }),

      setEqualizer: (enabled, preset) => {
        set({ eqEnabled: enabled, eqPreset: preset });
        if (Capacitor.isNativePlatform()) {
          void MusicPlayerNative.setEqualizer({ enabled, preset }).catch(() => {});
        }
      },

      setCrossfade: (seconds) => {
        const clamped = Math.max(0, Math.min(12, seconds));
        set({ crossfadeSeconds: clamped });
        if (Capacitor.isNativePlatform()) {
          void MusicPlayerNative.setCrossfade({ seconds: clamped }).catch(() => {});
        }
      },

      toggleLike: (trackId) =>
        set((state) => {
          const exists = state.likedTrackIds.includes(trackId);
          return {
            likedTrackIds: exists
              ? state.likedTrackIds.filter((id) => id !== trackId)
              : [trackId, ...state.likedTrackIds],
          };
        }),

      createPlaylist: (title, initialTrackId) => {
        const clean = title.trim() || "My Playlist";
        const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const next: Playlist = {
          id,
          title: clean,
          type: "custom",
          thumbnail: null,
          source: "user",
          createdAt: Date.now(),
          trackIds: initialTrackId ? [initialTrackId] : [],
        };
        set((state) => ({
          customPlaylists: [next, ...state.customPlaylists],
        }));
        return id;
      },

      renamePlaylist: (playlistId, title) =>
        set((state) => ({
          customPlaylists: state.customPlaylists.map((p) =>
            p.id === playlistId ? { ...p, title: title.trim() || p.title } : p
          ),
        })),

      deletePlaylist: (playlistId) =>
        set((state) => ({
          customPlaylists: state.customPlaylists.filter(
            (p) => p.id !== playlistId
          ),
        })),

      addTrackToPlaylist: (playlistId, trackId) =>
        set((state) => ({
          customPlaylists: state.customPlaylists.map((p) =>
            p.id === playlistId && !p.trackIds.includes(trackId)
              ? { ...p, trackIds: [...p.trackIds, trackId] }
              : p
          ),
        })),

      removeTrackFromPlaylist: (playlistId, trackId) =>
        set((state) => ({
          customPlaylists: state.customPlaylists.map((p) =>
            p.id === playlistId
              ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) }
              : p
          ),
        })),
    }),
    {
      name: "music_player_state_v1",
      partialize: (state) => ({
        theme: state.theme,
        useCloudBackdrop: state.useCloudBackdrop,
        includeAllDeviceAudio: state.includeAllDeviceAudio,
        serverUrl: state.serverUrl,
        eqEnabled: state.eqEnabled,
        eqPreset: state.eqPreset,
        crossfadeSeconds: state.crossfadeSeconds,
        customPlaylists: state.customPlaylists,
        likedTrackIds: state.likedTrackIds,
        recentTrackIds: state.recentTrackIds,
        // Keep local file tracks out of persisted blob URLs on web; native URIs persist cleanly
        tracks: Capacitor.isNativePlatform() ? state.tracks : [],
        syncedPlaylists: Capacitor.isNativePlatform()
          ? state.syncedPlaylists
          : [],
      }),
    }
  )
);
