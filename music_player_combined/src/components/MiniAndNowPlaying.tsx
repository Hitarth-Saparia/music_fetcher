import { useEffect, useMemo, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  Reorder,
  useDragControls,
} from "framer-motion";
import {
  ChevronDown,
  Clock,
  FileText,
  GripVertical,
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { EqualizerBars, TrackCover } from "@/components/CoverArt";
import { formatDuration } from "@/lib/formatters";
import { hapticLight } from "@/lib/haptics";
import { findActiveLrcIndex, parseLrcLyrics } from "@/lib/lrc";
import { cn } from "@/lib/utils";
import { type EqPreset, usePlayerStore } from "@/store/usePlayerStore";
import type { Track } from "@/types/player";

interface UpcomingQueueEntry {
  uid: string;
  trackId: string;
  queueIndex: number;
  track: Track;
}

function QueueReorderRow({
  entry,
  onPlay,
  onRemove,
}: {
  entry: UpcomingQueueEntry;
  onPlay: () => void;
  onRemove: () => void;
}) {
  const dragControls = useDragControls();

  return (
    <Reorder.Item
      value={entry}
      dragListener={false}
      dragControls={dragControls}
      className="flex items-center gap-2.5 px-2 py-2 rounded-xl bg-transparent hover:bg-cardHover select-none"
      whileDrag={{
        scale: 1.02,
        backgroundColor: "rgba(56, 189, 248, 0.16)",
        boxShadow: "0 8px 24px -8px rgba(0, 0, 0, 0.25)",
      }}
    >
      <button
        type="button"
        onClick={onPlay}
        className="flex items-center gap-3 min-w-0 flex-1 text-left"
      >
        <TrackCover
          src={entry.track.thumbnail}
          alt={entry.track.title}
          className="w-10 h-10 rounded-md shrink-0"
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate text-ink">
            {entry.track.title}
          </p>
          <p className="text-xs text-inkMuted truncate">{entry.track.artist}</p>
        </div>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        aria-label={`Remove ${entry.track.title} from queue`}
        className="p-1.5 rounded-full text-inkMuted hover:text-ink hover:bg-card shrink-0"
      >
        <X className="w-4 h-4" />
      </button>

      <button
        type="button"
        aria-label={`Reorder ${entry.track.title}`}
        onPointerDown={(e) => {
          e.preventDefault();
          dragControls.start(e);
        }}
        className="p-1.5 text-inkMuted hover:text-ink cursor-grab active:cursor-grabbing touch-none shrink-0"
      >
        <GripVertical className="w-4 h-4" />
      </button>
    </Reorder.Item>
  );
}

export function MiniPlayer() {
  const tracks = usePlayerStore((s) => s.tracks);
  const player = usePlayerStore((s) => s.player);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const toggleLike = usePlayerStore((s) => s.toggleLike);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const setNowPlayingOpen = usePlayerStore((s) => s.setNowPlayingOpen);

  const track = tracks.find((t) => t.id === player.currentTrackId);
  if (!track) return null;

  const isLiked = likedTrackIds.includes(track.id);
  const totalDur = player.duration > 0 ? player.duration : track.duration || 0;
  const pct =
    totalDur > 0 ? Math.min(100, (player.position / totalDur) * 100) : 0;

  return (
    <div className="px-2 pb-1.5">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setNowPlayingOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setNowPlayingOpen(true);
        }}
        className="relative overflow-hidden rounded-xl mp-elevated px-2.5 py-2 flex items-center gap-2.5 shadow-lg cursor-pointer"
      >
        <TrackCover
          src={track.thumbnail}
          alt={track.title}
          className="w-10 h-10 rounded-lg shrink-0"
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-ink truncate">
            {track.title}
          </p>
          <p className="text-[11px] text-inkMuted truncate">{track.artist}</p>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleLike(track.id);
          }}
          aria-label={isLiked ? "Unlike" : "Like"}
          className="p-2 text-inkMuted hover:text-ink"
        >
          <Heart
            className={cn("w-4 h-4", isLiked && "fill-accent text-accent")}
          />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlayPause();
          }}
          aria-label={player.isPlaying ? "Pause" : "Play"}
          className="p-2 text-ink"
        >
          {player.isPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current" />
          )}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            nextTrack(false);
          }}
          aria-label="Next track"
          className="p-1.5 text-inkMuted hover:text-ink"
        >
          <SkipForward className="w-4 h-4" />
        </button>

        <div className="absolute bottom-0 left-2 right-2 h-[2px] bg-borderSubtle rounded-full overflow-hidden">
          <div
            className="h-full bg-accent transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function NowPlayingModal() {
  const nowPlayingOpen = usePlayerStore((s) => s.nowPlayingOpen);
  const setNowPlayingOpen = usePlayerStore((s) => s.setNowPlayingOpen);
  const tracks = usePlayerStore((s) => s.tracks);
  const player = usePlayerStore((s) => s.player);
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const toggleLike = usePlayerStore((s) => s.toggleLike);
  const playAtQueueIndex = usePlayerStore((s) => s.playAtQueueIndex);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const setUpcomingQueue = usePlayerStore((s) => s.setUpcomingQueue);
  const clearUpcomingQueue = usePlayerStore((s) => s.clearUpcomingQueue);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const eqEnabled = usePlayerStore((s) => s.eqEnabled);
  const eqPreset = usePlayerStore((s) => s.eqPreset);
  const crossfadeSeconds = usePlayerStore((s) => s.crossfadeSeconds);
  const setEqualizer = usePlayerStore((s) => s.setEqualizer);
  const setCrossfade = usePlayerStore((s) => s.setCrossfade);

  const [panel, setPanel] = useState<"art" | "lyrics" | "queue">("art");
  const [showSleepPicker, setShowSleepPicker] = useState(false);
  const [showAudioFx, setShowAudioFx] = useState(false);
  const [dragSec, setDragSec] = useState<number | null>(null);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setDragSec(null);
  }, [player.currentTrackId]);

  const track = tracks.find((t) => t.id === player.currentTrackId);
  const totalDur =
    player.duration > 0 ? player.duration : track?.duration || 0;
  const shownPosition = dragSec !== null ? dragSec : player.position;
  const isLiked = track ? likedTrackIds.includes(track.id) : false;

  const upcomingEntries = useMemo<UpcomingQueueEntry[]>(() => {
    const startIdx = Math.max(0, player.currentIndex + 1);
    const seen = new Map<string, number>();
    const entries: UpcomingQueueEntry[] = [];
    for (let i = startIdx; i < player.queueIds.length; i++) {
      const id = player.queueIds[i];
      const found = tracks.find((t) => t.id === id);
      if (!found) continue;
      const count = seen.get(id) ?? 0;
      seen.set(id, count + 1);
      entries.push({
        uid: `${id}::${count}`,
        trackId: id,
        queueIndex: i,
        track: found,
      });
    }
    return entries;
  }, [player.currentIndex, player.queueIds, tracks]);

  const sleepActive =
    player.sleepAtTrackEnd ||
    (player.sleepTimerEndAt !== null && player.sleepTimerEndAt > Date.now());
  const audioFxActive = eqEnabled || crossfadeSeconds > 0;

  const parsedLyrics = useMemo(
    () => parseLrcLyrics(track?.lyrics),
    [track?.lyrics]
  );
  const activeLrcIndex = useMemo(
    () =>
      parsedLyrics.isSynced
        ? findActiveLrcIndex(parsedLyrics.lines, shownPosition)
        : -1,
    [parsedLyrics, shownPosition]
  );

  useEffect(() => {
    if (panel !== "lyrics" || activeLrcIndex < 0) return;
    activeLyricRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [panel, activeLrcIndex]);

  return (
    <AnimatePresence>
      {nowPlayingOpen && track && (
        <motion.div
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", damping: 32, stiffness: 320 }}
          className="fixed inset-0 z-50 bg-canvas flex flex-col px-5 safe-top safe-bottom overflow-hidden"
        >
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-accent/25 via-transparent to-transparent" />

          {/* Header */}
          <header className="relative z-10 flex items-center justify-between pb-3">
            <button
              type="button"
              onClick={() => setNowPlayingOpen(false)}
              aria-label="Minimize player"
              className="w-10 h-10 rounded-full mp-card flex items-center justify-center text-ink"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
            <div className="text-center min-w-0 px-2">
              <p className="text-[10px] uppercase tracking-widest text-inkMuted font-semibold">
                {track.playlistTitle
                  ? "Playing from playlist"
                  : "Offline library"}
              </p>
              <p className="text-xs font-semibold text-ink truncate max-w-[200px]">
                {track.playlistTitle || track.album || "All Downloads"}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setShowAudioFx((v) => !v);
                  setShowSleepPicker(false);
                }}
                aria-label="Equalizer and crossfade"
                className={cn(
                  "w-10 h-10 rounded-full mp-card flex items-center justify-center",
                  audioFxActive ? "text-accent" : "text-ink"
                )}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSleepPicker((v) => !v);
                  setShowAudioFx(false);
                }}
                aria-label="Sleep timer"
                className={cn(
                  "w-10 h-10 rounded-full mp-card flex items-center justify-center",
                  sleepActive ? "text-accent" : "text-ink"
                )}
              >
                <Clock className="w-4 h-4" />
              </button>
            </div>
          </header>

          {showAudioFx && (
            <div className="relative z-20 mb-3 rounded-2xl mp-elevated p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  Equalizer
                </span>
                <button
                  type="button"
                  onClick={() => setEqualizer(!eqEnabled, eqPreset)}
                  className={cn(
                    "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                    eqEnabled
                      ? "bg-accent text-accentInk"
                      : "mp-card text-inkMuted"
                  )}
                >
                  {eqEnabled ? "On" : "Off"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "flat", label: "Flat" },
                    { id: "bass_boost", label: "Bass Boost" },
                    { id: "vocal", label: "Vocal" },
                    { id: "treble", label: "Treble" },
                    { id: "pop", label: "Pop" },
                    { id: "rock", label: "Rock" },
                  ] as Array<{ id: EqPreset; label: string }>
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setEqualizer(true, preset.id)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                      eqEnabled && eqPreset === preset.id
                        ? "bg-accent text-accentInk"
                        : "mp-card text-ink hover:bg-cardHover"
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-border/40">
                <span className="text-xs font-semibold text-ink">
                  Crossfade
                </span>
                <div className="flex items-center gap-1.5">
                  {[0, 2, 4, 6, 8].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setCrossfade(sec)}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
                        crossfadeSeconds === sec
                          ? "bg-accent text-accentInk"
                          : "mp-card text-ink hover:bg-cardHover"
                      )}
                    >
                      {sec === 0 ? "Off" : `${sec}s`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {showSleepPicker && (
            <div className="relative z-20 mb-3 rounded-2xl mp-elevated p-3 flex flex-wrap gap-2 justify-center">
              {[
                { label: "Off", val: null as null },
                { label: "15m", val: 15 },
                { label: "30m", val: 30 },
                { label: "60m", val: 60 },
                { label: "End of track", val: "track_end" as const },
              ].map((opt) => (
                <button
                  key={String(opt.label)}
                  type="button"
                  onClick={() => {
                    setSleepTimer(opt.val);
                    setShowSleepPicker(false);
                  }}
                  className="rounded-full mp-card px-3 py-1.5 text-xs font-medium text-ink hover:bg-cardHover"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Main stage: Cover OR Lyrics OR Queue */}
          <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center">
            {panel === "art" && (
              <div className="flex items-center justify-center my-auto">
                <TrackCover
                  src={track.thumbnail}
                  alt={track.title}
                  className="w-full max-w-[300px] aspect-square rounded-2xl shadow-2xl"
                  size="xl"
                />
              </div>
            )}

            {panel === "lyrics" && (
              <div className="h-full rounded-2xl mp-card p-4 overflow-y-auto">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-inkMuted">
                    {parsedLyrics.isSynced ? "Synced Lyrics" : "Lyrics"}
                  </p>
                  {parsedLyrics.isSynced && (
                    <span className="text-[11px] text-inkMuted">
                      Tap a line to seek
                    </span>
                  )}
                </div>
                {parsedLyrics.isSynced ? (
                  <div className="flex flex-col gap-3 py-4">
                    {parsedLyrics.lines.map((line, idx) => {
                      const isActive = idx === activeLrcIndex;
                      const isPast = activeLrcIndex >= 0 && idx < activeLrcIndex;
                      return (
                        <button
                          key={`${line.timeSec}-${idx}`}
                          ref={isActive ? activeLyricRef : undefined}
                          type="button"
                          onClick={() => {
                            void hapticLight();
                            seekTo(line.timeSec);
                          }}
                          className={cn(
                            "text-left text-lg leading-snug transition-all duration-200 rounded-lg px-1 py-0.5",
                            isActive
                              ? "text-ink font-bold scale-[1.02] origin-left"
                              : isPast
                                ? "text-inkMuted/60 font-medium hover:text-ink"
                                : "text-inkMuted font-medium hover:text-ink"
                          )}
                        >
                          {line.text}
                        </button>
                      );
                    })}
                  </div>
                ) : track.lyrics ? (
                  <p className="whitespace-pre-wrap text-base leading-relaxed text-ink font-medium">
                    {track.lyrics}
                  </p>
                ) : (
                  <p className="text-sm text-inkMuted">
                    No saved lyrics found for this track. Spotify tracks
                    downloaded with music_fetcher include lyrics offline.
                  </p>
                )}
              </div>
            )}

            {panel === "queue" && (
              <div className="h-full rounded-2xl mp-card p-3 overflow-y-auto flex flex-col gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-inkMuted px-2 py-1">
                    Now Playing
                  </p>
                  <div className="flex items-center gap-3 px-2 py-2 rounded-xl bg-accent/15">
                    <TrackCover
                      src={track.thumbnail}
                      alt={track.title}
                      className="w-10 h-10 rounded-md shrink-0"
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate text-accent">
                        {track.title}
                      </p>
                      <p className="text-xs text-inkMuted truncate">
                        {track.artist}
                      </p>
                    </div>
                    {player.isPlaying && <EqualizerBars />}
                  </div>
                </div>

                <div className="flex items-center justify-between px-2 pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-inkMuted">
                    Next in Queue ({upcomingEntries.length})
                  </p>
                  {upcomingEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={clearUpcomingQueue}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-inkMuted hover:text-ink hover:bg-cardHover"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear queue
                    </button>
                  )}
                </div>

                {upcomingEntries.length === 0 ? (
                  <p className="text-xs text-inkMuted px-2 py-4 text-center">
                    No upcoming songs. Tap ⋮ on any song to Add to Queue or
                    Play Next.
                  </p>
                ) : (
                  <Reorder.Group
                    axis="y"
                    values={upcomingEntries}
                    onReorder={(reordered) =>
                      setUpcomingQueue(reordered.map((item) => item.trackId))
                    }
                    className="flex flex-col gap-0.5"
                  >
                    {upcomingEntries.map((entry) => (
                      <QueueReorderRow
                        key={entry.uid}
                        entry={entry}
                        onPlay={() => playAtQueueIndex(entry.queueIndex)}
                        onRemove={() => removeFromQueue(entry.queueIndex)}
                      />
                    ))}
                  </Reorder.Group>
                )}
              </div>
            )}
          </div>

          {/* Track info + Like */}
          <div className="relative z-10 mt-3 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold text-ink truncate">
                {track.title}
              </h2>
              <p className="text-sm text-inkMuted truncate">{track.artist}</p>
            </div>
            <button
              type="button"
              onClick={() => toggleLike(track.id)}
              aria-label={isLiked ? "Unlike song" : "Like song"}
              className="p-2"
            >
              <Heart
                className={cn(
                  "w-6 h-6 transition-transform active:scale-90",
                  isLiked ? "fill-accent text-accent" : "text-inkMuted"
                )}
              />
            </button>
          </div>

          {/* Seek slider with jitter-free local drag */}
          <div className="relative z-10 mt-3">
            <input
              type="range"
              aria-label="Seek position"
              min={0}
              max={Math.max(1, Math.round(totalDur))}
              value={Math.min(
                Math.max(0, Math.round(shownPosition)),
                Math.max(1, Math.round(totalDur))
              )}
              onChange={(e) => setDragSec(Number(e.target.value))}
              onMouseUp={() => {
                if (dragSec !== null) {
                  seekTo(dragSec);
                  setDragSec(null);
                }
              }}
              onTouchEnd={() => {
                if (dragSec !== null) {
                  seekTo(dragSec);
                  setDragSec(null);
                }
              }}
              className="w-full accent-[var(--mp-accent)] h-2 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-inkMuted mt-1 tabular-nums">
              <span>{formatDuration(shownPosition)}</span>
              <span>{formatDuration(totalDur)}</span>
            </div>
          </div>

          {/* Primary transport controls */}
          <div className="relative z-10 mt-2 flex items-center justify-between px-2">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Toggle shuffle"
              className={cn(
                "p-2",
                player.shuffle ? "text-accent" : "text-inkMuted hover:text-ink"
              )}
            >
              <Shuffle className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={prevTrack}
              aria-label="Previous track"
              className="p-2 text-ink active:scale-90 transition-transform"
            >
              <SkipBack className="w-7 h-7 fill-current" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={player.isPlaying ? "Pause" : "Play"}
              className="w-16 h-16 rounded-full bg-accent text-accentInk flex items-center justify-center shadow-lg active:scale-95 transition-transform"
            >
              {player.isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => nextTrack(false)}
              aria-label="Next track"
              className="p-2 text-ink active:scale-90 transition-transform"
            >
              <SkipForward className="w-7 h-7 fill-current" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              aria-label={`Repeat mode ${player.repeat}`}
              className={cn(
                "p-2",
                player.repeat !== "off"
                  ? "text-accent"
                  : "text-inkMuted hover:text-ink"
              )}
            >
              {player.repeat === "one" ? (
                <Repeat1 className="w-5 h-5" />
              ) : (
                <Repeat className="w-5 h-5" />
              )}
            </button>
          </div>

          {/* Bottom panel switcher: Art / Lyrics / Queue */}
          <div className="relative z-10 mt-3 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setPanel("art")}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
                panel === "art"
                  ? "bg-accent text-accentInk"
                  : "mp-card text-inkMuted"
              )}
            >
              Artwork
            </button>
            <button
              type="button"
              onClick={() => setPanel(panel === "lyrics" ? "art" : "lyrics")}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors",
                panel === "lyrics"
                  ? "bg-accent text-accentInk"
                  : "mp-card text-inkMuted"
              )}
            >
              <FileText className="w-3.5 h-3.5" />
              Lyrics
            </button>
            <button
              type="button"
              onClick={() => setPanel(panel === "queue" ? "art" : "queue")}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors",
                panel === "queue"
                  ? "bg-accent text-accentInk"
                  : "mp-card text-inkMuted"
              )}
            >
              <ListMusic className="w-3.5 h-3.5" />
              Queue ({upcomingEntries.length})
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
