import type { ReactNode } from "react";
import { PlayerShell } from "@/components/PlayerShell";

interface AppShellProps {
  children: ReactNode;
  showBottomNav?: boolean;
  topBar?: ReactNode;
  bottomAccessory?: ReactNode;
}

export function AppShell({
  children,
  showBottomNav = true,
  topBar,
  bottomAccessory,
}: AppShellProps) {
  return (
    <PlayerShell
      topBar={topBar}
      showBottomNav={showBottomNav}
      bottomAccessory={bottomAccessory}
    >
      {children}
    </PlayerShell>
  );
}
