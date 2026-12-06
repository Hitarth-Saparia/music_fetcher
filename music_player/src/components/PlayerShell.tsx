import { type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router";
import {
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
import { usePlayerStore } from "@/store/usePlayerStore";

interface PlayerShellProps {
  title: string;
  children: ReactNode;
}

export function PlayerShell({ title, children }: PlayerShellProps) {
  const navigate = useNavigate();
  const theme = usePlayerStore((s) => s.theme);
  const setTheme = usePlayerStore((s) => s.setTheme);
  const isSyncing = usePlayerStore((s) => s.isSyncing);
  const syncDownloads = usePlayerStore((s) => s.syncDownloads);

  const handleSync = async () => {
    const count = await syncDownloads(true);
    toast.success(`Synced ${count} downloaded track${count === 1 ? "" : "s"}`);
  };

  return (
    <div className="relative z-10 min-h-dvh flex flex-col">
      <header className="w-full max-w-2xl mx-auto px-4 safe-top pb-2 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-ink truncate">
          {title}
        </h1>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSync}
            aria-label="Sync downloaded tracks"
            title="Sync downloaded tracks"
            className="w-9 h-9 rounded-full mp-card flex items-center justify-center text-ink hover:bg-cardHover"
          >
            <RefreshCw
              className={cn("w-4 h-4", isSyncing && "animate-spin text-accent")}
            />
          </button>
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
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

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 pb-44">
        {children}
      </main>

      <div className="fixed bottom-0 inset-x-0 z-30 flex flex-col">
        <div className="w-full max-w-2xl mx-auto">
          <MiniPlayer />
        </div>
        <nav
          aria-label="Primary navigation"
          className="w-full mp-nav safe-bottom"
        >
          <div className="grid grid-cols-3 max-w-2xl mx-auto px-4 pt-2">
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
          </div>
        </nav>
      </div>
    </div>
  );
}
