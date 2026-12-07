import { beforeEach, describe, expect, it } from "vitest";
import { usePlayerStore } from "@/store/usePlayerStore";

describe("usePlayerStore", () => {
  beforeEach(() => {
    usePlayerStore.setState({
      tracks: [
        {
          id: "t1",
          filename: "one.mp3",
          title: "Sunset Drive",
          artist: "Artist A",
          duration: 180,
          thumbnail: null,
          playbackUri: "https://example.com/one.mp3",
          source: "music_fetcher",
          playlistId: "pl-1",
          playlistTitle: "Chill Mix",
          addedAt: 1000,
        },
        {
          id: "t2",
          filename: "two.mp3",
          title: "Midnight Clouds",
          artist: "Artist B",
          duration: 210,
          thumbnail: null,
          playbackUri: "https://example.com/two.mp3",
          source: "music_fetcher",
          playlistId: "pl-1",
          playlistTitle: "Chill Mix",
          addedAt: 2000,
        },
      ],
      syncedPlaylists: [
        {
          id: "pl-1",
          title: "Chill Mix",
          type: "playlist",
          thumbnail: null,
          source: "music_fetcher",
          createdAt: 1000,
          trackIds: ["t1", "t2"],
        },
      ],
      customPlaylists: [],
      likedTrackIds: [],
      recentTrackIds: [],
      player: {
        currentTrackId: null,
        queueIds: [],
        originalQueueIds: [],
        currentIndex: -1,
        isPlaying: false,
        position: 0,
        duration: 0,
        shuffle: false,
        repeat: "off",
        sleepTimerEndAt: null,
        sleepAtTrackEnd: false,
        activeCommandId: 0,
        pendingSeekSec: null,
      },
    });
  });

  it("plays a playlist and advances next / previous tracks", () => {
    const store = usePlayerStore.getState();
    store.playPlaylist(["t1", "t2"], "t1", false);

    expect(usePlayerStore.getState().player.currentTrackId).toBe("t1");
    expect(usePlayerStore.getState().player.isPlaying).toBe(true);

    usePlayerStore.getState().nextTrack(false);
    expect(usePlayerStore.getState().player.currentTrackId).toBe("t2");

    usePlayerStore.getState().prevTrack();
    expect(usePlayerStore.getState().player.currentTrackId).toBe("t1");
  });

  it("creates custom playlists and manages likes cleanly", () => {
    const store = usePlayerStore.getState();
    store.toggleLike("t1");
    expect(usePlayerStore.getState().likedTrackIds).toEqual(["t1"]);

    const plId = store.createPlaylist("Gym Beats", "t1");
    usePlayerStore.getState().addTrackToPlaylist(plId, "t2");

    const created = usePlayerStore
      .getState()
      .customPlaylists.find((p) => p.id === plId);
    expect(created?.title).toBe("Gym Beats");
    expect(created?.trackIds).toEqual(["t1", "t2"]);
  });

  it("supports Spotify-style queue editing (add, play next, reorder, remove, clear)", () => {
    const store = usePlayerStore.getState();
    store.playPlaylist(["t1", "t2"], "t1", false);
    usePlayerStore.getState().playNextInQueue("t1");
    usePlayerStore.getState().addToQueue("t2");
    expect(usePlayerStore.getState().player.queueIds).toEqual([
      "t1",
      "t1",
      "t2",
      "t2",
    ]);

    usePlayerStore.getState().setUpcomingQueue(["t2", "t1"]);
    expect(usePlayerStore.getState().player.queueIds).toEqual([
      "t1",
      "t2",
      "t1",
    ]);

    usePlayerStore.getState().removeFromQueue(1);
    expect(usePlayerStore.getState().player.queueIds).toEqual(["t1", "t1"]);

    usePlayerStore.getState().playAtQueueIndex(1);
    expect(usePlayerStore.getState().player.currentIndex).toBe(1);

    usePlayerStore.getState().clearUpcomingQueue();
    expect(usePlayerStore.getState().player.queueIds).toEqual(["t1", "t1"]);
  });
});
