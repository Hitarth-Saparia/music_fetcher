import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { HashRouter, Navigate, Route, Routes } from "react-router";
import { Toaster } from "sonner";
import { MusicPlayerNative } from "@/api/native-player";
import { NowPlayingModal } from "@/components/MiniAndNowPlaying";
import { PlayerBackdrop } from "@/components/PlayerBackdrop";
import { FetchHomePage } from "@/features/fetch/FetchHomePage";
import { PlaylistPreviewPage } from "@/features/fetch/PlaylistPreviewPage";
import { QueuePage } from "@/features/fetch/QueuePage";
import { HomePage } from "@/features/home/HomePage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { PlaylistPage } from "@/features/playlist/PlaylistPage";
import { SearchPage } from "@/features/search/SearchPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { useAudioController } from "@/hooks/useAudioController";
import { useJobPolling } from "@/hooks/useJobPolling";
import { useAppStore } from "@/store/useAppStore";
import { usePlayerStore } from "@/store/usePlayerStore";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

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
    if (Capacitor.isNativePlatform()) {
      void StatusBar.setOverlaysWebView({ overlay: true }).catch(
        () => undefined
      );
      void StatusBar.setStyle({
        style: theme === "dark" ? Style.Dark : Style.Light,
      }).catch(() => undefined);
      void MusicPlayerNative.setSystemBarsTheme({
        dark: theme === "dark",
      }).catch(() => undefined);
    }
  }, [setAppTheme, theme]);

  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <HashRouter>
          <div className="relative min-h-dvh">
            <PlayerBackdrop />
            <PlayerRuntimeEffects />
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
            <NowPlayingModal />
            <Toaster position="top-center" richColors />
          </div>
        </HashRouter>
      </MotionConfig>
    </QueryClientProvider>
  );
}
