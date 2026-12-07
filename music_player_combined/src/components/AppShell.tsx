import type { ReactNode } from "react";
import { PlayerShell } from "@/components/PlayerShell";

interface AppShellProps {
  title?: string;
  children: ReactNode;
  showBottomNav?: boolean;
  topBar?: ReactNode;
  bottomAccessory?: ReactNode;
}

export function AppShell({
  title,
  children,
  showBottomNav = true,
  topBar,
  bottomAccessory,
}: AppShellProps) {
  return (
    <PlayerShell
      title={title}
      topBar={topBar}
      showBottomNav={showBottomNav}
      bottomAccessory={bottomAccessory}
    >
      {children}
    </PlayerShell>
  );
}
