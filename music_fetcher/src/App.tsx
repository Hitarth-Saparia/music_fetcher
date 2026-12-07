import { Suspense, lazy, useEffect } from "react";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { HashRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { WaveBackground } from "@/components/WaveBackground";
import { Toaster } from "@/components/ui/sonner";
import { HomePage } from "@/features/home/HomePage";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { useJobPolling } from "@/hooks/useJobPolling";
import { useThemeSync } from "@/hooks/useThemeSync";

const PlaylistPreviewPage = lazy(() =>
  import("@/features/preview/PlaylistPreviewPage").then((m) => ({
    default: m.PlaylistPreviewPage,
  }))
);
const QueuePage = lazy(() =>
  import("@/features/queue/QueuePage").then((m) => ({
    default: m.QueuePage,
  }))
);
const LibraryPage = lazy(() =>
  import("@/features/library/LibraryPage").then((m) => ({
    default: m.LibraryPage,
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
  const hash = window.location.hash;
  const isHomeRoute = !hash || hash === "#" || hash === "#/";
  if (!isHomeRoute && canGoBack) {
    window.history.back();
    return;
  }
  onMinimize();
}

function AppRuntime() {
  useThemeSync();
  useJobPolling();
  useAudioPlayer();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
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

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-surface text-surface-foreground">
        <WaveBackground />
        <Suspense fallback={<div className="min-h-dvh" />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/preview" element={<PlaylistPreviewPage />} />
            <Route path="/queue" element={<QueuePage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </Suspense>
        <Toaster />
      </div>
    </MotionConfig>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <AppRuntime />
      </HashRouter>
    </QueryClientProvider>
  );
}

export default App;
