import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { Home, Library, ListMusic, Settings } from "lucide-react";
import { hapticLight } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

interface AppShellProps {
  children: ReactNode;
  showBottomNav?: boolean;
  topBar?: ReactNode;
  bottomAccessory?: ReactNode;
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.64 3.01 8.58 7.18 9.97.52.1.72-.23.72-.5v-1.76c-2.92.63-3.54-1.41-3.54-1.41-.48-1.21-1.17-1.53-1.17-1.53-.95-.65.07-.64.07-.64 1.05.08 1.61 1.08 1.61 1.08.94 1.6 2.46 1.14 3.06.87.09-.68.37-1.14.67-1.4-2.33-.26-4.78-1.17-4.78-5.19 0-1.15.41-2.08 1.08-2.82-.11-.26-.47-1.33.1-2.78 0 0 .88-.28 2.89 1.08A10.05 10.05 0 0 1 12 6.58c.89 0 1.79.12 2.63.35 2.01-1.36 2.89-1.08 2.89-1.08.57 1.45.21 2.52.1 2.78.67.74 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.72.97.72 1.96v2.91c0 .27.19.6.72.5A10.5 10.5 0 0 0 22.5 12c0-5.8-4.7-10.5-10.5-10.5Z" />
    </svg>
  );
}

export function DefaultTopBar() {
  return (
    <header className="relative z-10 flex items-center justify-between px-page-margin safe-top pb-2 max-w-md w-full mx-auto">
      <Link
        to="/"
        onClick={() => void hapticLight()}
        className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-surface-foreground tracking-tight min-h-[44px]"
      >
        <span>music_fetcher</span>
      </Link>
      <div className="flex items-center gap-2">
        <Link
          to="/settings"
          onClick={() => void hapticLight()}
          aria-label="Open settings"
          className="inline-flex items-center justify-center w-9 h-9 rounded-full glass-pill text-surface-foreground transition-colors duration-state-change ease-state-change hover:bg-surface/80 dark:hover:bg-surface-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </Link>
        <a
          href="https://github.com/Hitarth-Saparia/music_fetcher"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="View project on GitHub"
          className="inline-flex items-center justify-center w-9 h-9 rounded-full glass-pill text-surface-foreground transition-colors duration-state-change ease-state-change hover:bg-surface/80 dark:hover:bg-surface-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <GitHubIcon />
        </a>
      </div>
    </header>
  );
}

export function AppShell({
  children,
  showBottomNav = true,
  topBar,
  bottomAccessory,
}: AppShellProps) {
  const { pathname } = useLocation();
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

  const navItems = [
    { to: "/", label: "Home", icon: Home },
    { to: "/queue", label: "Queue", icon: ListMusic, badge: activeQueueCount },
    { to: "/library", label: "Library", icon: Library },
  ];

  return (
    <div className="relative z-10 min-h-[100dvh] w-full flex flex-col justify-between">
      {topBar ?? <DefaultTopBar />}

      <div
        className={cn(
          "flex-1 flex flex-col",
          showBottomNav && bottomAccessory
            ? "pb-40"
            : showBottomNav || bottomAccessory
              ? "pb-24"
              : ""
        )}
      >
        {children}
      </div>

      {(bottomAccessory || showBottomNav) && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex flex-col">
          {bottomAccessory}
          {showBottomNav && (
            <nav aria-label="Primary navigation" className="w-full glass-nav safe-bottom">
              <div className="grid grid-cols-3 max-w-md mx-auto px-gutter-md pt-2">
                {navItems.map(({ to, label, icon: Icon, badge }) => {
                  const active = pathname === to;
                  return (
                    <Link
                      key={to}
                      to={to}
                      aria-current={active ? "page" : undefined}
                      onClick={() => void hapticLight()}
                      className={cn(
                        "relative flex flex-col items-center justify-center gap-1 py-1.5 min-h-[44px] transition-colors duration-state-change ease-state-change",
                        active
                          ? "text-surface-foreground"
                          : "text-surface-on-variant hover:text-surface-foreground"
                      )}
                    >
                      <span className="relative inline-flex">
                        <Icon
                          className="h-[22px] w-[22px]"
                          strokeWidth={active ? 2.4 : 1.8}
                          aria-hidden="true"
                        />
                        {badge !== undefined && badge > 0 && (
                          <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground font-mono text-[10px] leading-4 text-center tabular-nums">
                            {badge}
                          </span>
                        )}
                      </span>
                      <span className="font-label text-label-md">{label}</span>
                    </Link>
                  );
                })}
              </div>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
