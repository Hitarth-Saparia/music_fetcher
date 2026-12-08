import { useState } from "react";
import { useNavigate } from "react-router";
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Cpu, Download, FolderOpen, HardDriveDownload, RefreshCw, Server } from "lucide-react";
import { toast } from "sonner";
import { checkServerHealth, updateOnDeviceExtractor } from "@/api/client";
import { MusicFetcherNative } from "@/api/native-plugin";
import { PlayerShell } from "@/components/PlayerShell";
import { formatAudioQualityChip } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { type ExecutionMode, useAppStore } from "@/store/useAppStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { AudioQuality } from "@/types/music";

const QUALITY_OPTIONS: AudioQuality[] = ["m4a", "128", "192", "320"];

export function SettingsPage() {
  const navigate = useNavigate();

  // Player store
  const theme = usePlayerStore((s) => s.theme);
  const setTheme = usePlayerStore((s) => s.setTheme);
  const useCloudBackdrop = usePlayerStore((s) => s.useCloudBackdrop);
  const setUseCloudBackdrop = usePlayerStore((s) => s.setUseCloudBackdrop);
  const includeAllDeviceAudio = usePlayerStore((s) => s.includeAllDeviceAudio);
  const setIncludeAllDeviceAudio = usePlayerStore(
    (s) => s.setIncludeAllDeviceAudio
  );
  const serverUrl = usePlayerStore((s) => s.serverUrl);
  const setServerUrl = usePlayerStore((s) => s.setServerUrl);
  const syncDownloads = usePlayerStore((s) => s.syncDownloads);
  const importLocalFiles = usePlayerStore((s) => s.importLocalFiles);
  const tracks = usePlayerStore((s) => s.tracks);
  const syncedPlaylists = usePlayerStore((s) => s.syncedPlaylists);

  // Fetcher store
  const setAppTheme = useAppStore((s) => s.setTheme);
  const backendUrl = useAppStore((s) => s.backendUrl);
  const setBackendUrl = useAppStore((s) => s.setBackendUrl);
  const executionMode = useAppStore((s) => s.executionMode);
  const setExecutionMode = useAppStore((s) => s.setExecutionMode);
  const defaultQuality = useAppStore((s) => s.defaultQuality);
  const setDefaultQuality = useAppStore((s) => s.setDefaultQuality);
  const embedArt = useAppStore((s) => s.embedArt);
  const setEmbedArt = useAppStore((s) => s.setEmbedArt);
  const autoBackupToLocal = useAppStore((s) => s.autoBackupToLocal);
  const setAutoBackupToLocal = useAppStore((s) => s.setAutoBackupToLocal);
  const lastBackupAt = useAppStore((s) => s.lastBackupAt);
  const lastBackupSummary = useAppStore((s) => s.lastBackupSummary);
  const setBackupInfo = useAppStore((s) => s.setBackupInfo);

  const [urlDraft, setUrlDraft] = useState(backendUrl || serverUrl);
  const [updatingExtractor, setUpdatingExtractor] = useState(false);
  const [testingHealth, setTestingHealth] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  const isAndroidNative =
    Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

  const handleModeChange = (mode: ExecutionMode) => {
    setExecutionMode(mode);
    toast.success(
      mode === "on-device"
        ? "Using standalone Android download engine"
        : "Using backend server mode"
    );
  };

  const handleUpdateExtractor = async () => {
    setUpdatingExtractor(true);
    try {
      const status = await updateOnDeviceExtractor();
      toast.success(
        status === "ALREADY_UP_TO_DATE"
          ? "Download engine is up to date"
          : "Download engine updated"
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not update yt-dlp"
      );
    } finally {
      setUpdatingExtractor(false);
    }
  };

  const handleBackupToLocalStorage = async () => {
    setBackingUp(true);
    try {
      if (isAndroidNative) {
        const res = await MusicFetcherNative.backupLibraryToLocalStorage();
        if (res.totalCount === 0) {
          toast.info("No downloaded tracks to back up yet");
          return;
        }
        const summary =
          res.exportedCount > 0
            ? `Saved ${res.exportedCount} track${res.exportedCount === 1 ? "" : "s"} to ${res.destination}${
                res.skippedCount > 0 ? ` (${res.skippedCount} already backed up)` : ""
              }`
            : `All ${res.skippedCount} track${res.skippedCount === 1 ? "" : "s"} already backed up in ${res.destination}`;
        setBackupInfo(Date.now(), summary);
        if (res.failedCount > 0) {
          toast.error(`${summary} · ${res.failedCount} failed`);
        } else {
          toast.success(summary);
        }
      } else if (Capacitor.getPlatform() === "ios") {
        const savedTracks = useAppStore
          .getState()
          .library.filter((t) => Boolean(t.localUri));
        const files = savedTracks
          .map((t) => t.localUri!)
          .filter((uri) => uri.startsWith("file://"));
        if (files.length === 0) {
          toast.info("No offline tracks to export yet");
          return;
        }
        await Share.share({
          title: "Back Up Music Library",
          files,
        });
        const summary = `Opened iOS Share sheet for ${files.length} track${files.length === 1 ? "" : "s"}`;
        setBackupInfo(Date.now(), summary);
        toast.success(summary);
      } else {
        const exportable = tracks.filter((t) => Boolean(t.playbackUri));
        if (exportable.length === 0) {
          toast.info("No tracks available to save locally");
          return;
        }
        for (const t of exportable) {
          const href = t.playbackUri;
          if (!href) continue;
          const a = document.createElement("a");
          a.href = href;
          const extMatch = t.filename?.match(/\.[a-z0-9]+$/i);
          const ext = extMatch ? extMatch[0] : ".mp3";
          a.download = `${t.title.replace(/[\\/:*?"<>|]/g, "_")}${ext}`;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        const summary = `Started saving ${exportable.length} track${exportable.length === 1 ? "" : "s"} to browser Downloads`;
        setBackupInfo(Date.now(), summary);
        toast.success(summary);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Backup to local storage failed"
      );
    } finally {
      setBackingUp(false);
    }
  };

  const handleConnectServer = async (nextUrl: string) => {
    const clean = nextUrl.trim().replace(/\/+$/, "");
    setServerUrl(clean);
    setBackendUrl(clean);
    setTestingHealth(true);
    try {
      const ok = await checkServerHealth(clean);
      const count = await syncDownloads();
      if (ok) {
        toast.success(`Server connected · Synced ${count} tracks`);
      } else {
        toast.error("Cannot reach backend server");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not reach backend server"
      );
    } finally {
      setTestingHealth(false);
    }
  };

  return (
    <PlayerShell title="Settings">
      <div className="flex flex-col gap-4 mt-2">
        <section className="rounded-2xl mp-card p-4 flex flex-col gap-3">
          <h2 className="text-sm font-bold text-ink">
            Offline Library &amp; Downloader
          </h2>
          <p className="text-xs text-inkMuted">
            {tracks.length} tracks · {syncedPlaylists.length} albums &amp;
            playlists available offline.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                const n = await syncDownloads(true);
                toast.success(
                  `Synced ${n} downloaded track${n === 1 ? "" : "s"}`
                );
              }}
              className="rounded-full bg-accent text-accentInk px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Rescan Downloads
            </button>
            <button
              type="button"
              onClick={() => navigate("/fetch")}
              className="rounded-full mp-card px-4 py-2 text-xs font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-cardHover"
            >
              <Download className="w-3.5 h-3.5" />
              Fetch New Music
            </button>
          </div>
        </section>

        <section className="rounded-2xl mp-card p-4 flex flex-col gap-3">
          <h2 className="text-sm font-bold text-ink">Backup</h2>
          <p className="text-xs text-inkMuted">
            Downloads stay inside the app by default. Back up to save MP3 files
            to device local storage ({isAndroidNative ? "Music/Music Player Backup" : "Downloads"}).
          </p>
          {lastBackupSummary && lastBackupAt && (
            <p className="text-[11px] text-inkMuted rounded-xl mp-elevated px-3 py-2">
              {lastBackupSummary} · {new Date(lastBackupAt).toLocaleString()}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={backingUp}
              onClick={() => void handleBackupToLocalStorage()}
              className="rounded-full bg-accent text-accentInk px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <HardDriveDownload
                className={cn("w-3.5 h-3.5", backingUp && "animate-pulse")}
              />
              <span>
                {backingUp ? "Backing up..." : "Back Up to Local Storage"}
              </span>
            </button>
          </div>
          {isAndroidNative && (
            <label className="flex items-center justify-between cursor-pointer gap-3 pt-1">
              <div>
                <p className="text-sm text-ink">Auto-Backup New Downloads</p>
                <p className="text-xs text-inkMuted">
                  Automatically save new downloads to Music/Music Player Backup
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoBackupToLocal}
                onChange={(e) => setAutoBackupToLocal(e.target.checked)}
                className="w-4 h-4 accent-[var(--mp-accent)]"
              />
            </label>
          )}
        </section>

        <section className="rounded-2xl mp-card p-4 flex flex-col gap-4">
          <h2 className="text-sm font-bold text-ink">Appearance</h2>

          <div className="flex items-center justify-between">
            <span className="text-sm text-ink">Theme</span>
            <div className="flex gap-1 mp-elevated rounded-full p-1">
              {(["dark", "light"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTheme(t);
                    setAppTheme(t);
                  }}
                  className={cn(
                    "px-3 py-1 rounded-full text-xs font-semibold capitalize",
                    theme === t ? "bg-accent text-accentInk" : "text-inkMuted"
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-sm text-ink">Moving Cloud Background</p>
              <p className="text-xs text-inkMuted">
                Smooth 60 FPS WebGL sky backdrop
              </p>
            </div>
            <input
              type="checkbox"
              checked={useCloudBackdrop}
              onChange={(e) => setUseCloudBackdrop(e.target.checked)}
              className="w-4 h-4 accent-[var(--mp-accent)]"
            />
          </label>
        </section>

        <section className="rounded-2xl mp-card p-4 flex flex-col gap-4">
          <h2 className="text-sm font-bold text-ink">Downloader Settings</h2>

          {isAndroidNative && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-ink">Download Engine</p>
                  <p className="text-xs text-inkMuted">
                    {executionMode === "on-device"
                      ? "Standalone on-phone yt-dlp + ffmpeg"
                      : "Remote Docker / Python server"}
                  </p>
                </div>
                <div className="inline-flex items-center rounded-full mp-elevated p-1 gap-1 shrink-0">
                  <button
                    type="button"
                    aria-pressed={executionMode === "on-device"}
                    onClick={() => handleModeChange("on-device")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors",
                      executionMode === "on-device"
                        ? "bg-accent text-accentInk"
                        : "text-inkMuted"
                    )}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    <span>Phone</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={executionMode === "server"}
                    onClick={() => handleModeChange("server")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors",
                      executionMode === "server"
                        ? "bg-accent text-accentInk"
                        : "text-inkMuted"
                    )}
                  >
                    <Server className="h-3.5 w-3.5" />
                    <span>Server</span>
                  </button>
                </div>
              </div>

              {executionMode === "on-device" && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-inkMuted">
                    Keep YouTube / Spotify extractor current
                  </span>
                  <button
                    type="button"
                    disabled={updatingExtractor}
                    onClick={() => void handleUpdateExtractor()}
                    className="rounded-full mp-elevated px-3.5 py-1.5 text-xs font-semibold text-ink inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={cn(
                        "w-3.5 h-3.5",
                        updatingExtractor && "animate-spin"
                      )}
                    />
                    <span>
                      {updatingExtractor ? "Updating..." : "Update yt-dlp"}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-inkMuted">
                Default Audio Format
              </span>
              <span className="text-[11px] text-inkMuted">
                {defaultQuality === "m4a" ? "Original M4A (Cool & Small)" : `${defaultQuality} kbps MP3`}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {QUALITY_OPTIONS.map((bitrate) => (
                <button
                  key={bitrate}
                  type="button"
                  onClick={() => setDefaultQuality(bitrate)}
                  className={cn(
                    "rounded-full py-2 px-2 font-mono text-xs font-semibold transition-colors",
                    defaultQuality === bitrate
                      ? "bg-accent text-accentInk"
                      : "mp-elevated text-inkMuted hover:text-ink"
                  )}
                >
                  {formatAudioQualityChip(bitrate)}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between cursor-pointer gap-3">
            <div>
              <p className="text-sm text-ink">Embed Cover Art &amp; Tags</p>
              <p className="text-xs text-inkMuted">
                Saves thumbnail artwork &amp; metadata inside downloaded tracks
              </p>
            </div>
            <input
              type="checkbox"
              checked={embedArt}
              onChange={(e) => setEmbedArt(e.target.checked)}
              className="w-4 h-4 accent-[var(--mp-accent)]"
            />
          </label>
        </section>

        <section className="rounded-2xl mp-card p-4 flex flex-col gap-4">
          <h2 className="text-sm font-bold text-ink">Library Sources</h2>

          {isAndroidNative && (
            <label className="flex items-center justify-between cursor-pointer gap-3">
              <div>
                <p className="text-sm text-ink">Include All Device Audio</p>
                <p className="text-xs text-inkMuted">
                  When off, shows only tracks downloaded via music_fetcher
                </p>
              </div>
              <input
                type="checkbox"
                checked={includeAllDeviceAudio}
                onChange={async (e) => {
                  setIncludeAllDeviceAudio(e.target.checked);
                  await syncDownloads();
                }}
                className="w-4 h-4 accent-[var(--mp-accent)]"
              />
            </label>
          )}

          {(!isAndroidNative || executionMode === "server") && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await handleConnectServer(urlDraft);
              }}
              className="flex flex-col gap-2"
            >
              <label className="text-xs font-medium text-inkMuted">
                Backend Server URL (Docker / Server Mode)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  placeholder="http://localhost:8000"
                  className="flex-1 rounded-xl mp-elevated px-3 py-2 text-xs text-ink focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={testingHealth}
                  className="rounded-xl bg-accent text-accentInk px-4 py-2 text-xs font-bold disabled:opacity-50"
                >
                  {testingHealth ? "..." : "Connect"}
                </button>
              </div>
            </form>
          )}

          {!isAndroidNative && (
            <label className="rounded-xl mp-elevated px-4 py-3 text-xs font-semibold text-ink inline-flex items-center gap-2 cursor-pointer w-fit">
              <FolderOpen className="w-4 h-4 text-accent" />
              <span>Add Local MP3s / Music Folder</span>
              <input
                type="file"
                accept="audio/*,.mp3,.m4a,.wav,.flac"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    const n = importLocalFiles(e.target.files);
                    if (n > 0) toast.success(`Added ${n} audio files`);
                  }
                }}
              />
            </label>
          )}
        </section>
      </div>
    </PlayerShell>
  );
}
