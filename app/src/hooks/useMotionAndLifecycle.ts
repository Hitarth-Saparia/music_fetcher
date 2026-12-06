import { useEffect, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

export interface WaveRuntimeState {
  isPlaying: boolean;
  isForeground: boolean;
  reduceMotion: boolean;
  isLowEndDevice: boolean;
  webglSupported: boolean;
}

function detectWebGLSupport(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const ctx =
      canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    return Boolean(ctx);
  } catch {
    return false;
  }
}

function detectLowEndDevice(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const memory = nav.deviceMemory;
  const cores = navigator.hardwareConcurrency;
  if (typeof memory === "number" && memory <= 4) return true;
  if (typeof cores === "number" && cores <= 4) return true;
  return false;
}

export function useWaveRuntime(): WaveRuntimeState {
  const [reduceMotion, setReduceMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  const [isForeground, setIsForeground] = useState<boolean>(() => {
    if (typeof document === "undefined") return true;
    return document.visibilityState !== "hidden";
  });
  const [webglSupported] = useState<boolean>(() => detectWebGLSupport());
  const [isLowEndDevice] = useState<boolean>(() => detectLowEndDevice());

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => {
      setReduceMotion(event.matches);
    };
    setReduceMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      setIsForeground(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let removeCapListener: (() => void) | undefined;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener("appStateChange", ({ isActive }) => {
        setIsForeground(isActive);
      }).then((handle) => {
        removeCapListener = () => {
          void handle.remove();
        };
      });
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      removeCapListener?.();
    };
  }, []);

  return {
    isPlaying: isForeground && !reduceMotion && webglSupported,
    isForeground,
    reduceMotion,
    isLowEndDevice,
    webglSupported,
  };
}
