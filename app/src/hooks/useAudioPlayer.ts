import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";
import { useAppStore } from "@/store/useAppStore";

export function useAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const library = useAppStore((s) => s.library);
  const player = useAppStore((s) => s.player);
  const setIsPlaying = useAppStore((s) => s.setIsPlaying);
  const setPlayerProgress = useAppStore((s) => s.setPlayerProgress);

  const currentTrack =
    library.find((t) => t.id === player.currentTrackId) ?? null;
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "metadata";
    audioRef.current = audio;

    const onTimeUpdate = () => {
      setPlayerProgress(audio.currentTime || 0, audio.duration || 0);
    };
    const onLoadedMetadata = () => {
      const actualDuration =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.round(audio.duration)
          : 0;
      setPlayerProgress(audio.currentTime || 0, audio.duration || 0);
      const track = currentTrackRef.current;
      if (track && track.duration <= 0 && actualDuration > 0) {
        useAppStore
          .getState()
          .updateLibraryTrack(track.id, { duration: actualDuration });
      }
    };
    const onEnded = () => {
      setIsPlaying(false);
      setPlayerProgress(0, audio.duration || 0);
    };
    const onError = () => {
      setIsPlaying(false);
      toast.error("Unable to stream audio from server");
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    return () => {
      audio.pause();
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audioRef.current = null;
    };
  }, [setIsPlaying, setPlayerProgress]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!currentTrack) {
      audio.pause();
      audio.removeAttribute("src");
      return;
    }

    const playableSrc =
      Capacitor.isNativePlatform() && currentTrack.localUri
        ? Capacitor.convertFileSrc(currentTrack.localUri)
        : currentTrack.audioUrl;

    if (audio.src !== playableSrc) {
      audio.src = playableSrc;
      audio.load();
    }

    if (player.isPlaying) {
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      audio.pause();
    }
  }, [currentTrack, player.isPlaying, setIsPlaying]);

  return { currentTrack };
}
