import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { ExternalLink, FolderOpen, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { MusicPlayerNative } from "@/api/native-player";
import { PlayerShell } from "@/components/PlayerShell";
import { cn } from "@/lib/utils";
import { usePlayerStore } from "@/store/usePlayerStore";

export function SettingsPage() {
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

  const [urlDraft, setUrlDraft] = useState(serverUrl);

  return (
    <PlayerShell title="Player Settings">
      <div className="flex flex-col gap-4 mt-2">
        <section className="rounded-2xl mp-card p-4 flex flex-col gap-3">
          <h2 className="text-sm font-bold text-ink">Connected Downloader</h2>
          <p className="text-xs text-inkMuted">
            {tracks.length} tracks · {syncedPlaylists.length} downloaded
            playlists synced from{" "}
            <span className="font-semibold text-ink">music_fetcher</span>.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                const n = await syncDownloads(true);
                toast.success(`Synced ${n} downloaded track${n === 1 ? "" : "s"}`);
              }}
              className="rounded-full bg-accent text-accentInk px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Rescan Downloads
            </button>
            {Capacitor.isNativePlatform() && (
              <button
                type="button"
                onClick={async () => {
                  const res = await MusicPlayerNative.openDownloaderApp().catch(
                    () => ({ opened: false })
                  );
                  if (!res.opened) {
                    toast.info("Open music_fetcher to fetch more music");
                  }
                }}
                className="rounded-full mp-card px-4 py-2 text-xs font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-cardHover"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open music_fetcher
              </button>
            )}
          </div>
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
                  onClick={() => setTheme(t)}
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
                Low-power live sky clouds (off saves battery)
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
          <h2 className="text-sm font-bold text-ink">Library Sources</h2>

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

          {Capacitor.getPlatform() !== "android" && (
            <>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setServerUrl(urlDraft);
                  const n = await syncDownloads();
                  toast.success(`Synced ${n} tracks from server`);
                }}
                className="flex flex-col gap-2"
              >
                <label className="text-xs font-medium text-inkMuted">
                  music_fetcher Server URL (for Web / Docker mode)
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
                    className="rounded-xl bg-accent text-accentInk px-4 py-2 text-xs font-bold"
                  >
                    Connect
                  </button>
                </div>
              </form>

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
            </>
          )}
        </section>
      </div>
    </PlayerShell>
  );
}
