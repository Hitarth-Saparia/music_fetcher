import { Suspense, lazy, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import { useJobPolling } from "@/hooks/useJobPolling";
import { useAppStore } from "@/store/useAppStore";
import { usePlayerStore } from "@/store/usePlayerStore";

const FetchHomePage = lazy(() =>
  import("@/features/fetch/FetchHomePage").then((m) => ({
    default: m.FetchHomePage,
  }))
);
const PlaylistPreviewPage = lazy(() =>
  import("@/features/fetch/PlaylistPreviewPage").then((m) => ({
    default: m.PlaylistPreviewPage,
  }))
);
const QueuePage = lazy(() =>
  import("@/features/fetch/QueuePage").then((m) => ({
    default: m.QueuePage,
  }))
);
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

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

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
  const setAppTheme = useAppStore((s) => s.setTheme);
  useAudioController();
  useJobPolling();

  useEffect(() => {
    setAppTheme(theme);
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.style.colorScheme = "dark";
    } else {
      root.classList.remove("dark");
      root.style.colorScheme = "light";
    }
    const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.content = theme === "dark" ? "#0B1220" : "#EEF6FF";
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
  }, [setAppTheme, theme]);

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
          boxShadow: "var(--mf-glass-shadow)",
          padding: "10px 14px",
        },
      }}
    />
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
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
                <Route
                  path="/artist/:name"
                  element={<PlaylistPage mode="artist" />}
                />
                <Route path="/fetch" element={<FetchHomePage />} />
                <Route path="/preview" element={<PlaylistPreviewPage />} />
                <Route path="/queue" element={<QueuePage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
            <NowPlayingModal />
            <ThemedToaster />
          </div>
        </HashRouter>
      </MotionConfig>
    </QueryClientProvider>
  );
}
