import { useState } from "react";
import {
  FileText,
  Heart,
  ListEnd,
  ListPlus,
  Plus,
  SkipForward,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { TrackCover } from "@/components/CoverArt";
import { cn } from "@/lib/utils";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { Track } from "@/types/player";

interface TrackActionSheetProps {
  track: Track | null;
  customPlaylistId?: string | null;
  onClose: () => void;
  onOpenLyrics: (track: Track) => void;
}

export function TrackActionSheet({
  track,
  customPlaylistId,
  onClose,
  onOpenLyrics,
}: TrackActionSheetProps) {
  const likedTrackIds = usePlayerStore((s) => s.likedTrackIds);
  const customPlaylists = usePlayerStore((s) => s.customPlaylists);
  const toggleLike = usePlayerStore((s) => s.toggleLike);
  const playNextInQueue = usePlayerStore((s) => s.playNextInQueue);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const addTrackToPlaylist = usePlayerStore((s) => s.addTrackToPlaylist);
  const removeTrackFromPlaylist = usePlayerStore(
    (s) => s.removeTrackFromPlaylist
  );
  const createPlaylist = usePlayerStore((s) => s.createPlaylist);

  const [pickingPlaylist, setPickingPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");

  if (!track) return null;

  const isLiked = likedTrackIds.includes(track.id);

  const handleClose = () => {
    setPickingPlaylist(false);
    setNewPlaylistName("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-3"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md rounded-2xl mp-elevated p-4 flex flex-col gap-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 pb-2 border-b border-borderSubtle">
          <TrackCover
            src={track.thumbnail}
            alt={track.title}
            className="w-12 h-12 rounded-lg shrink-0"
          />
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-sm text-ink truncate">
              {track.title}
            </h3>
            <p className="text-xs text-inkMuted truncate">{track.artist}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close menu"
            className="w-8 h-8 rounded-full mp-card flex items-center justify-center text-inkMuted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {pickingPlaylist ? (
          <div className="flex flex-col gap-2.5">
            <p className="text-xs font-medium text-inkMuted">Add to Playlist</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPlaylistName.trim()) return;
                const plId = createPlaylist(newPlaylistName.trim(), track.id);
                if (plId) {
                  toast.success(`Added to "${newPlaylistName.trim()}"`);
                  handleClose();
                }
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist name..."
                className="flex-1 rounded-xl mp-card px-3 py-2 text-sm text-ink placeholder:text-inkMuted focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <button
                type="submit"
                className="rounded-xl bg-accent text-accentInk px-3.5 py-2 text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Create
              </button>
            </form>

            {customPlaylists.length > 0 && (
              <div className="max-h-48 overflow-y-auto flex flex-col gap-1">
                {customPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      addTrackToPlaylist(pl.id, track.id);
                      toast.success(`Added to "${pl.title}"`);
                      handleClose();
                    }}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-cardHover text-left"
                  >
                    <span className="text-sm font-medium text-ink truncate">
                      {pl.title}
                    </span>
                    <span className="text-xs text-inkMuted">
                      {pl.trackIds.length} tracks
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                toggleLike(track.id);
                toast.success(
                  isLiked ? "Removed from Liked Songs" : "Added to Liked Songs"
                );
                handleClose();
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-cardHover text-sm text-ink"
            >
              <Heart
                className={cn(
                  "w-4 h-4",
                  isLiked ? "fill-accent text-accent" : "text-inkMuted"
                )}
              />
              <span>
                {isLiked ? "Remove from Liked Songs" : "Add to Liked Songs"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                playNextInQueue(track.id);
                toast.success("Playing next");
                handleClose();
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-cardHover text-sm text-ink"
            >
              <SkipForward className="w-4 h-4 text-inkMuted" />
              <span>Play next</span>
            </button>

            <button
              type="button"
              onClick={() => {
                addToQueue(track.id);
                toast.success("Added to queue");
                handleClose();
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-cardHover text-sm text-ink"
            >
              <ListEnd className="w-4 h-4 text-inkMuted" />
              <span>Add to queue</span>
            </button>

            <button
              type="button"
              onClick={() => setPickingPlaylist(true)}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-cardHover text-sm text-ink"
            >
              <ListPlus className="w-4 h-4 text-inkMuted" />
              <span>Add to playlist</span>
            </button>

            {track.lyrics && (
              <button
                type="button"
                onClick={() => {
                  onOpenLyrics(track);
                  handleClose();
                }}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-cardHover text-sm text-ink"
              >
                <FileText className="w-4 h-4 text-inkMuted" />
                <span>View lyrics</span>
              </button>
            )}

            {customPlaylistId && (
              <button
                type="button"
                onClick={() => {
                  removeTrackFromPlaylist(customPlaylistId, track.id);
                  toast.success("Removed from playlist");
                  handleClose();
                }}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-cardHover text-sm text-rose-500"
              >
                <Trash2 className="w-4 h-4" />
                <span>Remove from this playlist</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
