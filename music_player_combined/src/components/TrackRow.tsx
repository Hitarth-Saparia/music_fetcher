import { useRef, useState, type TouchEvent } from "react";
import { ListPlus, MoreVertical } from "lucide-react";
import { toast } from "sonner";
import { EqualizerBars, TrackCover } from "@/components/CoverArt";
import { formatDuration } from "@/lib/formatters";
import { hapticLight, hapticMedium } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { Track } from "@/types/player";

interface TrackRowProps {
  track: Track;
  index?: number;
  showIndex?: boolean;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: () => void;
  onMore: () => void;
}

const SWIPE_THRESHOLD = 64;
const MAX_SWIPE = 88;

export function TrackRow({
  track,
  index,
  showIndex = false,
  isCurrent,
  isPlaying,
  onPlay,
  onMore,
}: TrackRowProps) {
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const [swipeX, setSwipeX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const horizontalLockedRef = useRef(false);
  const thresholdHitRef = useRef(false);
  const suppressClickRef = useRef(false);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    horizontalLockedRef.current = false;
    thresholdHitRef.current = false;
    suppressClickRef.current = false;
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    const t = e.touches[0];
    if (!start || !t) return;

    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!horizontalLockedRef.current) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        touchStartRef.current = null;
        return;
      }
      if (dx > 12 && dx > Math.abs(dy) * 1.35) {
        horizontalLockedRef.current = true;
        suppressClickRef.current = true;
        setIsSwiping(true);
      } else {
        return;
      }
    }

    const clamped = Math.max(0, Math.min(MAX_SWIPE, dx));
    setSwipeX(clamped);

    if (clamped >= SWIPE_THRESHOLD && !thresholdHitRef.current) {
      thresholdHitRef.current = true;
      void hapticLight();
    } else if (clamped < SWIPE_THRESHOLD) {
      thresholdHitRef.current = false;
    }
  };

  const handleTouchEnd = () => {
    if (horizontalLockedRef.current && swipeX >= SWIPE_THRESHOLD) {
      addToQueue(track.id);
      void hapticMedium();
      toast.success(`Added "${track.title}" to queue`);
    }
    touchStartRef.current = null;
    horizontalLockedRef.current = false;
    thresholdHitRef.current = false;
    setIsSwiping(false);
    setSwipeX(0);
  };

  return (
    <div className="relative overflow-hidden rounded-xl">
      {swipeX > 0 && (
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-y-0 left-0 flex items-center gap-1.5 pl-4 pr-6 rounded-xl transition-colors",
            swipeX >= SWIPE_THRESHOLD
              ? "bg-emerald-500 text-white"
              : "bg-accent/80 text-accentInk"
          )}
          style={{ width: Math.max(swipeX + 16, 48) }}
        >
          <ListPlus className="w-4 h-4 shrink-0" />
          <span className="text-xs font-semibold">Queue</span>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onClick={() => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          onPlay();
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPlay();
          }
        }}
        style={{
          transform: swipeX > 0 ? `translateX(${swipeX}px)` : undefined,
          transition: isSwiping ? "none" : "transform 180ms ease-out",
        }}
        className={cn(
          "relative flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors cursor-pointer",
          isCurrent ? "bg-accent/15" : "hover:bg-cardHover bg-transparent"
        )}
      >
      {showIndex && index !== undefined ? (
        <div className="w-6 text-center shrink-0">
          {isCurrent && isPlaying ? (
            <EqualizerBars className="mx-auto" />
          ) : (
            <span
              className={cn(
                "text-xs font-mono tabular-nums",
                isCurrent ? "text-accent font-bold" : "text-inkMuted"
              )}
            >
              {index + 1}
            </span>
          )}
        </div>
      ) : null}

      <TrackCover
        src={track.thumbnail}
        alt={track.title}
        className="w-11 h-11 rounded-lg shrink-0"
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {!showIndex && isCurrent && isPlaying && (
            <EqualizerBars className="shrink-0" />
          )}
          <p
            className={cn(
              "text-sm font-semibold truncate",
              isCurrent ? "text-accent" : "text-ink"
            )}
          >
            {track.title}
          </p>
        </div>
        <p className="text-xs text-inkMuted truncate">
          {track.artist}
          {track.playlistTitle ? ` · ${track.playlistTitle}` : ""}
        </p>
      </div>

      <div className="flex flex-col items-end shrink-0 tabular-nums mr-1">
        <span className="text-[11px] font-mono text-inkMuted">
          {formatDuration(track.duration)}
        </span>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onMore();
        }}
        aria-label={`More options for ${track.title}`}
        className="w-8 h-8 rounded-full flex items-center justify-center text-inkMuted hover:text-ink hover:bg-card shrink-0"
      >
        <MoreVertical className="w-4 h-4" />
      </button>
      </div>
    </div>
  );
}
