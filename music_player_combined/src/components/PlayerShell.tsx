import { type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import {
  Download,
  Home,
  Library,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { MiniPlayer } from "@/components/MiniAndNowPlaying";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { usePlayerStore } from "@/store/usePlayerStore";

interface PlayerShellProps {
  title?: string;
  children: ReactNode;
  topBar?: ReactNode;
  showBottomNav?: boolean;
  bottomAccessory?: ReactNode;
}

export function PlayerShell({
  title,
  children,
  topBar,
  showBottomNav = true,
  bottomAccessory,
}: PlayerShellProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const theme = usePlayerStore((s) => s.theme);
  const setTheme = usePlayerStore((s) => s.setTheme);
  const setAppTheme = useAppStore((s) => s.setTheme);
  const isSyncing = usePlayerStore((s) => s.isSyncing);
  const syncDownloads = usePlayerStore((s) => s.syncDownloads);

  const activeQueueCount = useAppStore(
    (s) =>
      s.queue.filter(
        (q) =>
          q.status === "queued" ||
          q.status === "downloading" ||
          q.status === "converting" ||
          q.status === "tagging"
      ).length
  );

  const handleSync = async () => {
    const count = await syncDownloads(true);
    toast.success(`Synced ${count} downloaded track${count === 1 ? "" : "s"}`);
  };

  const handleToggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setAppTheme(next);
  };

  const isFetchSection =
    pathname === "/fetch" || pathname === "/queue" || pathname === "/preview";

  return (
    <div className="relative z-10 min-h-dvh flex flex-col">
      {topBar !== undefined ? (
        topBar
      ) : (
        <header className="w-full max-w-2xl mx-auto px-4 safe-top pb-2 flex items-center justify-between gap-3">
          {title ? (
            <h1 className="text-2xl font-bold tracking-tight text-ink truncate">
              {title}
            </h1>
          ) : (
            <span className="font-mono text-sm font-semibold tracking-tight text-ink">
              music_player
            </span>
          )}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSync}
              aria-label="Sync downloaded tracks"
              title="Sync downloaded tracks"
              className="w-9 h-9 rounded-full mp-card flex items-center justify-center text-ink hover:bg-cardHover"
            >
              <RefreshCw
                className={cn(
                  "w-4 h-4",
                  isSyncing && "animate-spin text-accent"
                )}
              />
            </button>
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              className="w-9 h-9 rounded-full mp-card flex items-center justify-center text-ink hover:bg-cardHover"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate("/settings")}
              aria-label="Player settings"
              className="w-9 h-9 rounded-full mp-card flex items-center justify-center text-ink hover:bg-cardHover"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 pb-44 flex flex-col">
        {children}
      </main>

      {(showBottomNav || bottomAccessory) && (
        <div className="fixed bottom-0 inset-x-0 z-30 flex flex-col">
          {bottomAccessory ?? (
            <div className="w-full max-w-2xl mx-auto">
              <MiniPlayer />
            </div>
          )}
          {showBottomNav && (
            <nav
              aria-label="Primary navigation"
              className="w-full mp-nav safe-bottom"
            >
              <div className="grid grid-cols-4 max-w-2xl mx-auto px-2 pt-2">
                <NavLink
                  to="/"
                  end
                  className={({ isActive }) =>
                    cn(
                      "flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] text-xs font-medium transition-colors",
                      isActive ? "text-accent" : "text-inkMuted hover:text-ink"
                    )
                  }
                >
                  <Home className="w-[22px] h-[22px]" />
                  <span>Home</span>
                </NavLink>
                <NavLink
                  to="/search"
                  className={({ isActive }) =>
                    cn(
                      "flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] text-xs font-medium transition-colors",
                      isActive ? "text-accent" : "text-inkMuted hover:text-ink"
                    )
                  }
                >
                  <Search className="w-[22px] h-[22px]" />
                  <span>Search</span>
                </NavLink>
                <NavLink
                  to="/library"
                  className={({ isActive }) =>
                    cn(
                      "flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] text-xs font-medium transition-colors",
                      isActive ? "text-accent" : "text-inkMuted hover:text-ink"
                    )
                  }
                >
                  <Library className="w-[22px] h-[22px]" />
                  <span>Your Library</span>
                </NavLink>
                <NavLink
                  to="/fetch"
                  className={cn(
                    "relative flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] text-xs font-medium transition-colors",
                    isFetchSection
                      ? "text-accent"
                      : "text-inkMuted hover:text-ink"
                  )}
                >
                  <span className="relative inline-flex">
                    <Download className="w-[22px] h-[22px]" />
                    {activeQueueCount > 0 && (
                      <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-accent text-accentInk font-mono text-[10px] leading-4 font-bold text-center tabular-nums">
                        {activeQueueCount}
                      </span>
                    )}
                  </span>
                  <span>Fetch</span>
                </NavLink>
              </div>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
