import { useState } from "react";
import { Link } from "react-router";
import { Capacitor } from "@capacitor/core";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Cpu,
  Folder,
  Moon,
  RefreshCw,
  Scale,
  Server,
  Sun,
} from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { checkServerHealth, updateOnDeviceExtractor } from "@/api/client";
import { AppShell } from "@/components/AppShell";
import { hapticLight } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { type ExecutionMode, useAppStore } from "@/store/useAppStore";
import type { AudioQuality, ThemeMode } from "@/types/music";

const QUALITY_OPTIONS: AudioQuality[] = ["128", "192", "320"];

export function SettingsPage() {
  const executionMode = useAppStore((s) => s.executionMode);
  const backendUrl = useAppStore((s) => s.backendUrl);
  const defaultQuality = useAppStore((s) => s.defaultQuality);
  const saveLocation = useAppStore((s) => s.saveLocation);
  const theme = useAppStore((s) => s.theme);
  const useCloudBackdrop = useAppStore((s) => s.useCloudBackdrop);
  const setExecutionMode = useAppStore((s) => s.setExecutionMode);
  const setBackendUrl = useAppStore((s) => s.setBackendUrl);
  const setDefaultQuality = useAppStore((s) => s.setDefaultQuality);
  const setSaveLocation = useAppStore((s) => s.setSaveLocation);
  const setTheme = useAppStore((s) => s.setTheme);
  const setUseCloudBackdrop = useAppStore((s) => s.setUseCloudBackdrop);

  const [editingLocation, setEditingLocation] = useState(false);
  const [locationDraft, setLocationDraft] = useState(saveLocation);
  const [testingHealth, setTestingHealth] = useState(false);
  const [updatingExtractor, setUpdatingExtractor] = useState(false);

  const isAndroidNative =
    Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

  const handleModeChange = (next: ExecutionMode) => {
    void hapticLight();
    setExecutionMode(next);
  };

  const handleUpdateExtractor = async () => {
    void hapticLight();
    setUpdatingExtractor(true);
    try {
      const status = await updateOnDeviceExtractor();
      toast.success(
        status === "ALREADY_UP_TO_DATE"
          ? "On-device extractor is up to date"
          : "On-device extractor updated"
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update extractor"
      );
    } finally {
      setUpdatingExtractor(false);
    }
  };

  const handleThemeChange = (next: ThemeMode) => {
    void hapticLight();
    setTheme(next);
  };

  const handleQualityChange = (next: AudioQuality) => {
    void hapticLight();
    setDefaultQuality(next);
  };

  const handleTestConnection = async () => {
    void hapticLight();
    setTestingHealth(true);
    const ok = await checkServerHealth(backendUrl);
    setTestingHealth(false);
    if (ok) {
      toast.success("Backend server is reachable");
    } else {
      toast.error("Cannot reach backend server");
    }
  };

  const handleSaveLocationConfirm = () => {
    void hapticLight();
    const trimmed = locationDraft.trim();
    if (trimmed) {
      setSaveLocation(trimmed);
      toast.success("Save location updated");
    }
    setEditingLocation(false);
  };

  const topBar = (
    <header className="relative z-10 flex items-center justify-between px-page-margin safe-top pb-3 max-w-md w-full mx-auto">
      <Link
        to="/"
        aria-label="Back to Home"
        onClick={() => void hapticLight()}
        className="inline-flex items-center justify-center w-9 h-9 rounded-full glass-pill text-surface-foreground transition-colors duration-state-change ease-state-change hover:bg-surface/80 dark:hover:bg-surface-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="h-[19px] w-[19px]" aria-hidden="true" />
      </Link>
      <span className="font-mono text-mono-sm text-surface-foreground/65 dark:text-surface-on-variant">
        v1.4.0
      </span>
    </header>
  );

  return (
    <AppShell topBar={topBar} showBottomNav={false}>
      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        className="flex-1 flex flex-col px-page-margin pt-2 pb-10 gap-gutter-md max-w-md w-full mx-auto"
      >
        {/* Page Title */}
        <section className="pb-1">
          <h1 className="font-display text-display-lg-mobile text-surface-foreground">
            Settings
          </h1>
        </section>

        {/* Backend & Audio Defaults Card */}
        <section aria-label="Backend and audio defaults">
          <article className="w-full rounded-xl glass-surface p-5 flex flex-col gap-5">
            {isAndroidNative && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant">
                      Download engine
                    </span>
                    <span className="font-body text-body-sm text-surface-foreground">
                      {executionMode === "on-device"
                        ? "Built-in yt-dlp + FFmpeg"
                        : "Remote Python server"}
                    </span>
                  </div>
                  <div
                    className="inline-flex items-center rounded-full glass-pill p-1 gap-1 shrink-0"
                    role="group"
                    aria-label="Execution mode"
                  >
                    <button
                      type="button"
                      aria-pressed={executionMode === "on-device"}
                      onClick={() => handleModeChange("on-device")}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-label text-label-md transition-colors duration-state-change ease-state-change",
                        executionMode === "on-device"
                          ? "bg-primary text-primary-foreground"
                          : "text-surface-foreground/65 dark:text-surface-on-variant hover:text-surface-foreground"
                      )}
                    >
                      <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Phone</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={executionMode === "server"}
                      onClick={() => handleModeChange("server")}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-label text-label-md transition-colors duration-state-change ease-state-change",
                        executionMode === "server"
                          ? "bg-primary text-primary-foreground"
                          : "text-surface-foreground/65 dark:text-surface-on-variant hover:text-surface-foreground"
                      )}
                    >
                      <Server className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Server</span>
                    </button>
                  </div>
                </div>

                {executionMode === "on-device" && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant">
                      Standalone APK mode active
                    </span>
                    <button
                      type="button"
                      disabled={updatingExtractor}
                      onClick={() => void handleUpdateExtractor()}
                      className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3 py-1.5 font-label text-label-md text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/20 disabled:opacity-50 shrink-0"
                    >
                      <RefreshCw
                        className={cn(
                          "h-3.5 w-3.5",
                          updatingExtractor && "animate-spin"
                        )}
                        aria-hidden="true"
                      />
                      <span>
                        {updatingExtractor ? "Updating..." : "Update yt-dlp"}
                      </span>
                    </button>
                  </div>
                )}

                <div className="h-px w-full bg-[var(--mf-divider)]" />
              </>
            )}

            {(!isAndroidNative || executionMode === "server") && (
              <>
                {/* Backend Server URL */}
                <div className="flex flex-col gap-2 w-full">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="backend-url-input"
                      className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant"
                    >
                      Backend server URL
                    </label>
                    <div className="flex items-center gap-3">
                      {!Capacitor.isNativePlatform() &&
                        typeof window !== "undefined" &&
                        /^https?:\/\//.test(window.location.origin) && (
                          <button
                            type="button"
                            onClick={() => {
                              void hapticLight();
                              setBackendUrl(window.location.origin);
                              toast.success("Set server URL to current host");
                            }}
                            className="font-label text-label-md text-surface-foreground/70 hover:text-surface-foreground underline-offset-2 hover:underline"
                          >
                            Use host
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => void handleTestConnection()}
                        disabled={testingHealth}
                        className="font-label text-label-md text-surface-foreground/70 hover:text-surface-foreground underline-offset-2 hover:underline"
                      >
                        {testingHealth ? "Checking..." : "Test"}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-full glass-pill px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-ring">
                    <Server
                      className="h-[18px] w-[18px] text-surface-foreground/65 dark:text-surface-on-variant shrink-0"
                      aria-hidden="true"
                    />
                    <input
                      id="backend-url-input"
                      type="url"
                      value={backendUrl}
                      onChange={(e) => setBackendUrl(e.target.value)}
                      placeholder="http://localhost:8000"
                      className="w-full bg-transparent border-0 p-0 font-mono text-mono-sm text-surface-foreground placeholder:text-surface-foreground/60 focus:ring-0 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="h-px w-full bg-[var(--mf-divider)]" />
              </>
            )}

            {/* Default Quality */}
            <div className="flex flex-col gap-2.5">
              <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant">
                Default quality
              </span>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Default bitrate">
                {QUALITY_OPTIONS.map((bitrate) => {
                  const selected = defaultQuality === bitrate;
                  return (
                    <button
                      key={bitrate}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleQualityChange(bitrate)}
                      className={cn(
                        "inline-flex items-center justify-center rounded-full py-2 px-1.5 font-mono text-mono-sm whitespace-nowrap transition-colors duration-state-change ease-state-change",
                        selected
                          ? "bg-primary border border-primary text-primary-foreground"
                          : "glass-pill text-surface-foreground/70 dark:text-surface-foreground/85 hover:bg-surface/80 dark:hover:bg-surface-foreground/15"
                      )}
                    >
                      <span>{bitrate} kbps</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px w-full bg-[var(--mf-divider)]" />

            {/* Save Location */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                <span className="font-label text-label-md text-surface-foreground/65 dark:text-surface-on-variant">
                  Save location
                </span>
                {editingLocation ? (
                  <input
                    type="text"
                    value={locationDraft}
                    onChange={(e) => setLocationDraft(e.target.value)}
                    aria-label="Save location path"
                    className="mt-1 w-full rounded-full glass-pill px-3 py-1 font-mono text-mono-sm text-surface-foreground focus:ring-2 focus:ring-ring focus:outline-none"
                  />
                ) : (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Folder className="h-4 w-4 text-surface-foreground shrink-0" aria-hidden="true" />
                    <span className="font-mono text-mono-sm text-surface-foreground truncate">
                      {saveLocation}
                    </span>
                  </div>
                )}
              </div>
              {editingLocation ? (
                <button
                  type="button"
                  onClick={handleSaveLocationConfirm}
                  aria-label="Save location"
                  className="inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground px-3.5 py-1.5 font-label text-label-md shrink-0 gap-1"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void hapticLight();
                    setLocationDraft(saveLocation);
                    setEditingLocation(true);
                  }}
                  className="inline-flex items-center justify-center rounded-full glass-pill px-3.5 py-1.5 font-label text-label-md text-surface-foreground hover:bg-surface/80 dark:hover:bg-surface-foreground/20 transition-colors duration-state-change ease-state-change shrink-0"
                >
                  <span>Change</span>
                </button>
              )}
            </div>
          </article>
        </section>

        {/* Appearance Card */}
        <section aria-label="Appearance">
          <article className="w-full rounded-xl glass-surface p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-lg text-surface-foreground">
                  Theme
                </span>
                <span className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant">
                  {theme === "dark" ? "Dark mode active" : "Light mode active"}
                </span>
              </div>
              <div
                className="inline-flex items-center rounded-full glass-pill p-1 gap-1"
                role="group"
                aria-label="Theme mode"
              >
                <button
                  type="button"
                  aria-pressed={theme === "light"}
                  onClick={() => handleThemeChange("light")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 font-label text-label-md transition-colors duration-state-change ease-state-change",
                    theme === "light"
                      ? "bg-primary text-primary-foreground"
                      : "text-surface-foreground/65 dark:text-surface-on-variant hover:text-surface-foreground"
                  )}
                >
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Light</span>
                </button>
                <button
                  type="button"
                  aria-pressed={theme === "dark"}
                  onClick={() => handleThemeChange("dark")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3 py-1 font-label text-label-md transition-colors duration-state-change ease-state-change",
                    theme === "dark"
                      ? "bg-primary text-primary-foreground"
                      : "text-surface-foreground/65 dark:text-surface-on-variant hover:text-surface-foreground"
                  )}
                >
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Dark</span>
                </button>
              </div>
            </div>

            <div className="h-px w-full bg-[var(--mf-divider)]" />

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-lg text-surface-foreground">
                  Moving cloud sky
                </span>
                <span className="font-body text-body-sm text-surface-foreground/65 dark:text-surface-on-variant">
                  Low-power live clouds (off saves battery)
                </span>
              </div>
              <input
                type="checkbox"
                checked={useCloudBackdrop}
                onChange={(e) => {
                  void hapticLight();
                  setUseCloudBackdrop(e.target.checked);
                }}
                className="h-4 w-4 accent-[var(--mf-sky-wave)]"
              />
            </label>
          </article>
        </section>

        {/* About Card */}
        <section aria-label="About music_fetcher">
          <article className="w-full rounded-xl glass-surface p-5 flex flex-col gap-4">
            <span className="font-label text-label-md text-surface-on-variant">
              About
            </span>

            <a
              href="https://github.com/Hitarth-Saparia/music_fetcher"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 py-0.5 text-surface-foreground hover:opacity-80 transition-opacity duration-state-change ease-state-change"
            >
              <div className="flex items-center gap-2.5">
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current shrink-0" aria-hidden="true">
                  <path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.64 3.01 8.58 7.18 9.97.52.1.72-.23.72-.5v-1.76c-2.92.63-3.54-1.41-3.54-1.41-.48-1.21-1.17-1.53-1.17-1.53-.95-.65.07-.64.07-.64 1.05.08 1.61 1.08 1.61 1.08.94 1.6 2.46 1.14 3.06.87.09-.68.37-1.14.67-1.4-2.33-.26-4.78-1.17-4.78-5.19 0-1.15.41-2.08 1.08-2.82-.11-.26-.47-1.33.1-2.78 0 0 .88-.28 2.89 1.08A10.05 10.05 0 0 1 12 6.58c.89 0 1.79.12 2.63.35 2.01-1.36 2.89-1.08 2.89-1.08.57 1.45.21 2.52.1 2.78.67.74 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.72.97.72 1.96v2.91c0 .27.19.6.72.5A10.5 10.5 0 0 0 22.5 12c0-5.8-4.7-10.5-10.5-10.5Z" />
                </svg>
                <div className="flex flex-col">
                  <span className="font-label text-label-lg text-surface-foreground">
                    GitHub repository
                  </span>
                  <span className="font-body text-body-sm text-surface-on-variant">
                    github.com/Hitarth-Saparia/music_fetcher
                  </span>
                </div>
              </div>
              <ArrowUpRight className="h-[18px] w-[18px] text-surface-on-variant" aria-hidden="true" />
            </a>

            <div className="h-px w-full bg-[var(--mf-divider)]" />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Scale className="h-5 w-5 text-surface-on-variant" aria-hidden="true" />
                <span className="font-label text-label-lg text-surface-foreground">
                  License
                </span>
              </div>
              <span className="font-mono text-mono-sm text-surface-on-variant">
                MIT License
              </span>
            </div>
          </article>
        </section>
      </motion.main>
    </AppShell>
  );
}
