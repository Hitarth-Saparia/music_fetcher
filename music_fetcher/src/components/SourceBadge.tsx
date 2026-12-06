import { AudioLines, Link2, PlayCircle, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LinkSource } from "@/types/music";

interface SourceBadgeProps {
  source: LinkSource | null;
  label: string;
  isError?: boolean;
  className?: string;
}

export function SourceBadge({
  source,
  label,
  isError = false,
  className,
}: SourceBadgeProps) {
  return (
    <div
      data-testid="source-badge"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full glass-pill px-3 py-1 font-label text-label-md transition-colors duration-surface-enter ease-surface-enter",
        isError
          ? "text-error"
          : "text-surface-foreground/70 dark:text-surface-on-variant",
        className
      )}
    >
      {isError ? (
        <AlertCircle className="h-[15px] w-[15px] text-error shrink-0" aria-hidden="true" />
      ) : source === "spotify" ? (
        <AudioLines
          className="h-[15px] w-[15px] text-spotify-badge dark:text-sky-wave shrink-0"
          aria-hidden="true"
        />
      ) : source === "youtube" ? (
        <PlayCircle
          className="h-[15px] w-[15px] text-youtube-badge dark:text-sky-wave shrink-0"
          aria-hidden="true"
        />
      ) : (
        <Link2
          className="h-[15px] w-[15px] text-surface-foreground/65 dark:text-surface-on-variant shrink-0"
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </div>
  );
}
