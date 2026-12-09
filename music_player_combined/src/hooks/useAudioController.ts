import { useEffect, useRef } from "react";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { MusicPlayerNative } from "@/api/native-player";
import { usePlayerStore } from "@/store/usePlayerStore";

/**
 * Coordinates offline playback across Android's Foreground MediaPlaybackService
 * (screen-off queue progression, AudioFocus, MediaSession lockscreen controls)
 * and HTML5 Audio fallback on Web/Desktop browsers.
 */
export function useAudioController(): void {
  const isAndroidNative =
    Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastCommandIdRef = useRef<number>(0);
  const prevPlayingRef = useRef<boolean>(false);

  const tracks = usePlayerStore((s) => s.tracks);
  const player = usePlayerStore((s) => s.player);
  const syncDownloads = usePlayerStore((s) => s.syncDownloads);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setPlaybackProgress = usePlayerStore((s) => s.setPlaybackProgress);
  const clearPendingSeek = usePlayerStore((s) => s.clearPendingSeek);
  const syncNativeTrackChange = usePlayerStore(
    (s) => s.syncNativeTrackChange
  );
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const eqEnabled = usePlayerStore((s) => s.eqEnabled);
  const eqPreset = usePlayerStore((s) => s.eqPreset);
  const crossfadeSeconds = usePlayerStore((s) => s.crossfadeSeconds);

  useEffect(() => {
    if (!isAndroidNative) return;
    void MusicPlayerNative.setEqualizer({
      enabled: eqEnabled,
      preset: eqPreset,
    }).catch(() => {});
  }, [isAndroidNative, eqEnabled, eqPreset]);

  useEffect(() => {
    if (!isAndroidNative) return;
    void MusicPlayerNative.setCrossfade({
      seconds: crossfadeSeconds,
    }).catch(() => {});
  }, [isAndroidNative, crossfadeSeconds]);

  // Sync downloaded tracks & playlists silently on launch and on resume
  useEffect(() => {
    void syncDownloads(false);
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    void CapApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) {
        void syncDownloads(false);
      }
    }).then((h) => {
      remove = () => void h.remove();
    });
    return () => remove?.();
  }, [syncDownloads]);

  // Attach native playback event listeners on Android
  useEffect(() => {
    if (!isAndroidNative) return;
    const handles: Array<{ remove: () => Promise<void> }> = [];
    let disposed = false;

    const attach = async () => {
      const h1 = await MusicPlayerNative.addListener("playerProgress", (ev) => {
        if (!disposed) {
          setPlaybackProgress(ev.position, ev.duration);
        }
      });
      const h2 = await MusicPlayerNative.addListener("playerState", (ev) => {
        if (!disposed) {
          prevPlayingRef.current = ev.isPlaying;
          setIsPlaying(ev.isPlaying);
          if (ev.duration > 0) {
            setPlaybackProgress(ev.position, ev.duration);
          }
        }
      });
      const h3 = await MusicPlayerNative.addListener("trackChanged", (ev) => {
        if (!disposed && ev.trackId) {
          prevPlayingRef.current = true;
          syncNativeTrackChange(ev.trackId, ev.index, ev.duration);
        }
      });
      const h4 = await MusicPlayerNative.addListener("trackEnded", () => {
        if (!disposed) {
          nextTrack(true);
        }
      });
      handles.push(h1, h2, h3, h4);
    };

    void attach();
    return () => {
      disposed = true;
      for (const h of handles) void h.remove();
    };
  }, [nextTrack, setIsPlaying, setPlaybackProgress, syncNativeTrackChange]);

  // Keep Android background service queue + repeat mode synchronized so lockscreen/screen-off works offline
  useEffect(() => {
    if (!isAndroidNative) return;
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const payload = player.queueIds
      .map((id) => trackMap.get(id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t))
      .map((t) => ({
        id: t.id,
        playbackUri: t.playbackUri,
        title: t.title,
        artist: t.artist,
        album: t.album || t.playlistTitle || "Downloaded Music",
        thumbnail: t.thumbnail,
        duration: t.duration,
      }));
    if (payload.length === 0) return;

    void MusicPlayerNative.setQueue({
      tracks: payload,
      currentIndex: player.currentIndex,
      repeatMode: player.repeat,
    }).catch(() => undefined);
  }, [isAndroidNative, player.currentIndex, player.queueIds, player.repeat, tracks]);

  useEffect(() => {
    if (!isAndroidNative || player.queueIds.length === 0) return;
    void MusicPlayerNative.setRepeatMode({ repeatMode: player.repeat }).catch(
      () => undefined
    );
  }, [isAndroidNative, player.queueIds.length, player.repeat]);

  // Initialize HTML5 Audio + MediaSession controls on iOS and Web/Desktop browsers
  useEffect(() => {
    if (isAndroidNative) return;
    const audio = new Audio();
    audio.preload = "metadata";
    htmlAudioRef.current = audio;

    const onTimeUpdate = () => {
      setPlaybackProgress(
        audio.currentTime || 0,
        Number.isFinite(audio.duration) ? audio.duration : 0
      );
    };
    const onEnded = () => nextTrack(true);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onTimeUpdate);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);

    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.setActionHandler("play", () => {
          void audio.play().catch(() => undefined);
        });
        navigator.mediaSession.setActionHandler("pause", () => audio.pause());
        navigator.mediaSession.setActionHandler("previoustrack", () =>
          prevTrack()
        );
        navigator.mediaSession.setActionHandler("nexttrack", () =>
          nextTrack(false)
        );
        navigator.mediaSession.setActionHandler("seekto", (details) => {
          if (typeof details.seekTime === "number") {
            audio.currentTime = details.seekTime;
          }
        });
      } catch {
        // Ignore unsupported actions in older WebViews
      }
    }

    return () => {
      audio.pause();
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onTimeUpdate);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
    };
  }, [isAndroidNative, nextTrack, prevTrack, setIsPlaying, setPlaybackProgress]);

  // Handle new track start command without racing with togglePlayPause
  useEffect(() => {
    const track = tracks.find((t) => t.id === player.currentTrackId);
    if (!track || player.activeCommandId === lastCommandIdRef.current) return;
    lastCommandIdRef.current = player.activeCommandId;
    prevPlayingRef.current = true;

    if (isAndroidNative) {
      void MusicPlayerNative.playTrack({
        trackId: track.id,
        uri: track.playbackUri,
        title: track.title,
        artist: track.artist,
        album: track.album || track.playlistTitle || "Downloaded Music",
        thumbnail: track.thumbnail,
        duration: track.duration,
        queueIndex: player.currentIndex,
      })
        .then((res) => {
          if (res?.duration > 0) setPlaybackProgress(0, res.duration);
        })
        .catch(() => setIsPlaying(false));
    } else if (htmlAudioRef.current) {
      const audio = htmlAudioRef.current;
      audio.src = track.playbackUri;
      audio.currentTime = 0;
      void audio.play().catch(() => setIsPlaying(false));
      if ("mediaSession" in navigator && typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.artist,
          album: track.album || track.playlistTitle || "Downloaded Music",
          artwork: track.thumbnail
            ? [{ src: track.thumbnail, sizes: "512x512", type: "image/jpeg" }]
            : [],
        });
      }
    }
  }, [
    isAndroidNative,
    player.activeCommandId,
    player.currentIndex,
    player.currentTrackId,
    setIsPlaying,
    setPlaybackProgress,
    tracks,
  ]);

  // Handle explicit Play/Pause toggles only
  useEffect(() => {
    if (!player.currentTrackId) return;
    if (player.isPlaying === prevPlayingRef.current) return;
    prevPlayingRef.current = player.isPlaying;

    if (isAndroidNative) {
      if (player.isPlaying) {
        void MusicPlayerNative.resume();
      } else {
        void MusicPlayerNative.pause();
      }
    } else if (htmlAudioRef.current && htmlAudioRef.current.src) {
      const audio = htmlAudioRef.current;
      if (player.isPlaying && audio.paused) {
        void audio.play().catch(() => setIsPlaying(false));
      } else if (!player.isPlaying && !audio.paused) {
        audio.pause();
      }
    }
  }, [isAndroidNative, player.currentTrackId, player.isPlaying, setIsPlaying]);

  // Handle Seek commands
  useEffect(() => {
    if (player.pendingSeekSec === null) return;
    const sec = player.pendingSeekSec;
    clearPendingSeek();
    if (isAndroidNative) {
      void MusicPlayerNative.seekTo({ positionSec: sec });
    } else if (htmlAudioRef.current) {
      htmlAudioRef.current.currentTime = sec;
    }
  }, [clearPendingSeek, isAndroidNative, player.pendingSeekSec]);

  // Handle timed sleep timer
  useEffect(() => {
    if (!player.sleepTimerEndAt || !player.isPlaying) return;
    const remaining = player.sleepTimerEndAt - Date.now();
    if (remaining <= 0) {
      setIsPlaying(false);
      setSleepTimer(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setIsPlaying(false);
      setSleepTimer(null);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [player.isPlaying, player.sleepTimerEndAt, setIsPlaying, setSleepTimer]);
}
