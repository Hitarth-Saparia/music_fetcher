import { MoreVertical } from "lucide-react";
import { EqualizerBars, TrackCover } from "@/components/CoverArt";
import { formatDuration, formatFileSize } from "@/lib/formatters";
import { cn } from "@/lib/utils";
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

export function TrackRow({
  track,
  index,
  showIndex = false,
  isCurrent,
  isPlaying,
  onPlay,
  onMore,
}: TrackRowProps) {
  const sizeLabel = formatFileSize(track.sizeBytes);

  return (
    <div
      onClick={onPlay}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPlay();
        }
      }}
      className={cn(
        "flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors cursor-pointer",
        isCurrent ? "bg-accent/15" : "hover:bg-cardHover"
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
        {sizeLabel && (
          <span className="text-[10px] font-mono text-inkMuted/75">
            {sizeLabel}
          </span>
        )}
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
  );
}
