import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { useAppStore } from "@/store/useAppStore";

export function useThemeSync(): void {
  const theme = useAppStore((s) => s.theme);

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
      void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
      void StatusBar.setStyle({
        style: theme === "dark" ? Style.Dark : Style.Light,
      }).catch(() => {});
    }
  }, [theme]);
}
