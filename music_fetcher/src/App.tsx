import { HashRouter, Route, Routes } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { WaveBackground } from "@/components/WaveBackground";
import { Toaster } from "@/components/ui/sonner";
import { HomePage } from "@/features/home/HomePage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { PlaylistPreviewPage } from "@/features/preview/PlaylistPreviewPage";
import { QueuePage } from "@/features/queue/QueuePage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { useJobPolling } from "@/hooks/useJobPolling";
import { useThemeSync } from "@/hooks/useThemeSync";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

function AppRuntime() {
  useThemeSync();
  useJobPolling();
  useAudioPlayer();

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-surface text-surface-foreground">
        <WaveBackground />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/preview" element={<PlaylistPreviewPage />} />
          <Route path="/queue" element={<QueuePage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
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
