import { useEffect, useState } from "react";
import { Disc3, Heart, Headphones, ListMusic } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Track } from "@/types/player";

export function EqualizerBars({ className }: { className?: string }) {
  return (
    <span
      aria-label="Playing"
      className={cn("inline-flex items-end gap-[2px] h-3.5 w-3.5", className)}
    >
      <span className="w-[3px] h-full rounded-full bg-accent eq-bar-1" />
      <span className="w-[3px] h-full rounded-full bg-accent eq-bar-2" />
      <span className="w-[3px] h-full rounded-full bg-accent eq-bar-3" />
    </span>
  );
}

export function TrackCover({
  src,
  alt,
  className,
  size = "md",
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const iconSize =
    size === "xl"
      ? "h-16 w-16"
      : size === "lg"
        ? "h-8 w-8"
        : size === "sm"
          ? "h-4 w-4"
          : "h-5 w-5";

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        onError={() => setFailed(true)}
        className={cn("object-cover bg-card select-none", className)}
        loading="lazy"
      />
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center bg-gradient-to-br from-[#38BDF8]/30 via-sky-500/20 to-[#0B1220]/70 text-inkMuted",
        className
      )}
    >
      <Disc3 className={iconSize} aria-hidden="true" />
    </div>
  );
}

export function PlaylistCover({
  playlistId,
  type,
  thumbnail,
  tracks,
  title,
  className,
}: {
  playlistId: string;
  type?: "album" | "playlist" | "custom" | "smart";
  thumbnail?: string | null;
  tracks: Track[];
  title: string;
  className?: string;
}) {
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [thumbnail]);

  if (playlistId === "smart-liked") {
    return (
      <div
        className={cn(
          "flex items-center justify-center bg-gradient-to-br from-sky-400 via-[#38BDF8] to-blue-700 text-white",
          className
        )}
      >
        <Heart className="h-1/2 w-1/2 fill-white" aria-hidden="true" />
      </div>
    );
  }

  if (playlistId === "smart-all") {
    return (
      <div
        className={cn(
          "flex items-center justify-center bg-gradient-to-br from-[#38BDF8] via-sky-600 to-[#0B1220] text-white",
          className
        )}
      >
        <Headphones className="h-1/2 w-1/2" aria-hidden="true" />
      </div>
    );
  }

  const isAlbum = type === "album" || playlistId.startsWith("album-");
  const uniqueCovers = Array.from(
    new Set(
      tracks.map((t) => t.thumbnail).filter((u): u is string => Boolean(u))
    )
  ).slice(0, 4);

  if (isAlbum) {
    if (thumbnail && !thumbFailed) {
      return (
        <img
          src={thumbnail}
          alt={title}
          onError={() => setThumbFailed(true)}
          className={cn("object-cover bg-card", className)}
          loading="lazy"
        />
      );
    }
    if (uniqueCovers.length > 0) {
      return (
        <TrackCover
          src={uniqueCovers[0]}
          alt={title}
          className={className}
          size="lg"
        />
      );
    }
  }

  if (!isAlbum && uniqueCovers.length >= 4) {
    return (
      <div
        className={cn(
          "grid grid-cols-2 grid-rows-2 overflow-hidden bg-card",
          className
        )}
      >
        {uniqueCovers.map((url, idx) => (
          <TrackCover
            key={`${playlistId}-cov-${idx}`}
            src={url}
            alt=""
            className="h-full w-full"
            size="sm"
          />
        ))}
      </div>
    );
  }

  if (thumbnail && !thumbFailed) {
    return (
      <img
        src={thumbnail}
        alt={title}
        onError={() => setThumbFailed(true)}
        className={cn("object-cover bg-card", className)}
        loading="lazy"
      />
    );
  }

  if (uniqueCovers.length > 0) {
    return (
      <TrackCover
        src={uniqueCovers[0]}
        alt={title}
        className={className}
        size="lg"
      />
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center bg-gradient-to-br from-sky-800/40 via-[#13263A]/70 to-[#0B1220]/90 text-inkMuted",
        className
      )}
    >
      <ListMusic className="h-2/5 w-2/5" aria-hidden="true" />
    </div>
  );
}
