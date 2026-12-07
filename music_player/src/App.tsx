import { Suspense, lazy, useEffect } from "react";
import { MotionConfig } from "framer-motion";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { HashRouter, Navigate, Route, Routes } from "react-router";
import { Toaster } from "sonner";
import { MusicPlayerNative } from "@/api/native-player";
import { NowPlayingModal } from "@/components/MiniAndNowPlaying";
import { PlayerBackdrop } from "@/components/PlayerBackdrop";
import { HomePage } from "@/features/home/HomePage";
import { useAudioController } from "@/hooks/useAudioController";
import { usePlayerStore } from "@/store/usePlayerStore";

const LibraryPage = lazy(() =>
  import("@/features/library/LibraryPage").then((m) => ({
    default: m.LibraryPage,
  }))
);
const PlaylistPage = lazy(() =>
  import("@/features/playlist/PlaylistPage").then((m) => ({
    default: m.PlaylistPage,
  }))
);
const SearchPage = lazy(() =>
  import("@/features/search/SearchPage").then((m) => ({
    default: m.SearchPage,
  }))
);
const SettingsPage = lazy(() =>
  import("@/features/settings/SettingsPage").then((m) => ({
    default: m.SettingsPage,
  }))
);

export function handleAndroidBackButton(
  canGoBack: boolean,
  onMinimize: () => void = () => {
    void CapApp.minimizeApp().catch(() => undefined);
  }
): void {
  if (usePlayerStore.getState().nowPlayingOpen) {
    usePlayerStore.getState().setNowPlayingOpen(false);
    return;
  }
  const hash = window.location.hash;
  const isHomeRoute = !hash || hash === "#" || hash === "#/";
  if (!isHomeRoute && canGoBack) {
    window.history.back();
    return;
  }
  onMinimize();
}

function PlayerRuntimeEffects() {
  const theme = usePlayerStore((s) => s.theme);
  useAudioController();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.style.colorScheme = "dark";
    } else {
      root.classList.remove("dark");
      root.style.colorScheme = "light";
    }
    if (Capacitor.isNativePlatform()) {
      void StatusBar.setOverlaysWebView({ overlay: true }).catch(
        () => undefined
      );
      void StatusBar.setStyle({
        style: theme === "dark" ? Style.Dark : Style.Light,
      }).catch(() => undefined);
      if (Capacitor.getPlatform() === "android") {
        void MusicPlayerNative.setSystemBarsTheme({
          dark: theme === "dark",
        }).catch(() => undefined);
      }
    }
  }, [theme]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    let disposed = false;
    let handle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener("backButton", ({ canGoBack }) => {
      handleAndroidBackButton(canGoBack);
    }).then((h) => {
      if (disposed) {
        void h.remove();
      } else {
        handle = h;
      }
    });
    return () => {
      disposed = true;
      void handle?.remove();
    };
  }, []);

  return null;
}

function ThemedToaster() {
  const theme = usePlayerStore((s) => s.theme);
  const topOffset = "calc(var(--mp-safe-top, env(safe-area-inset-top, 0px)) + 12px)";
  return (
    <Toaster
      position="top-center"
      theme={theme}
      duration={2500}
      offset={{
        top: topOffset,
        left: "16px",
        right: "16px",
      }}
      mobileOffset={{
        top: topOffset,
        left: "16px",
        right: "16px",
      }}
      toastOptions={{
        style: {
          borderRadius: "16px",
          background: "var(--mp-bg-elevated)",
          color: "var(--mp-text)",
          border: "1px solid var(--mp-border)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          padding: "10px 14px",
        },
      }}
    />
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <div className="relative min-h-dvh">
          <PlayerBackdrop />
          <PlayerRuntimeEffects />
          <Suspense fallback={<div className="min-h-dvh" />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/library" element={<LibraryPage />} />
              <Route
                path="/playlist/:id"
                element={<PlaylistPage mode="playlist" />}
              />
              <Route path="/artist/:name" element={<PlaylistPage mode="artist" />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          <NowPlayingModal />
          <ThemedToaster />
        </div>
      </HashRouter>
    </MotionConfig>
  );
}
