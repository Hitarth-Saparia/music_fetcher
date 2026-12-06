import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/store/useAppStore";
import { LibraryPage } from "./LibraryPage";

describe("LibraryPage (Download History)", () => {
  beforeEach(() => {
    useAppStore.setState({
      library: [],
      player: {
        currentTrackId: null,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
      },
    });
  });

  it("groups album downloads into a collection entry and reveals songs on click", () => {
    useAppStore.setState({
      library: [
        {
          id: "single-1",
          jobId: "job-single",
          filename: "Starboy.mp3",
          title: "Starboy",
          artist: "The Weeknd",
          duration: 230,
          sizeBytes: 5_242_880,
          thumbnail: null,
          audioUrl: "file:///Starboy.mp3",
          source: "spotify",
          quality: "320",
          addedAt: 200,
          lyrics: "I'm tryna put you in the worst mood",
        },
        {
          id: "album-1",
          jobId: "job-album",
          filename: "Alone Again.mp3",
          title: "Alone Again",
          artist: "The Weeknd",
          duration: 250,
          sizeBytes: 4_194_304,
          thumbnail: null,
          audioUrl: "file:///Alone%20Again.mp3",
          source: "spotify",
          quality: "320",
          addedAt: 300,
          collectionTitle: "After Hours",
          collectionType: "album",
          collectionThumbnail: null,
        },
        {
          id: "album-2",
          jobId: "job-album",
          filename: "Blinding Lights.mp3",
          title: "Blinding Lights",
          artist: "The Weeknd",
          duration: 200,
          sizeBytes: 3_145_728,
          thumbnail: null,
          audioUrl: "file:///Blinding%20Lights.mp3",
          source: "spotify",
          quality: "320",
          addedAt: 301,
          collectionTitle: "After Hours",
          collectionType: "album",
          collectionThumbnail: null,
        },
      ],
    });

    render(
      <MemoryRouter>
        <LibraryPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Download History")).toBeInTheDocument();
    // Collection appears as one grouped entry; its child songs are hidden until clicked
    expect(screen.getByText("After Hours")).toBeInTheDocument();
    expect(screen.getByText(/Album · 2 songs · 7\.0 MB/)).toBeInTheDocument();
    expect(screen.queryByText("Alone Again")).not.toBeInTheDocument();

    // Single track appears directly with file size and duration
    expect(screen.getByRole("heading", { name: "Starboy" })).toBeInTheDocument();
    expect(screen.getByText("The Weeknd · 5.0 MB")).toBeInTheDocument();
    expect(screen.getByText("3:50")).toBeInTheDocument();

    // Open lyrics dialog for Starboy
    fireEvent.click(screen.getByRole("button", { name: "View lyrics for Starboy" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "I'm tryna put you in the worst mood"
    );
    fireEvent.click(screen.getByRole("button", { name: "Close lyrics" }));

    // Click album collection to view its downloaded songs
    fireEvent.click(screen.getByText("After Hours"));
    expect(screen.getByText("Alone Again")).toBeInTheDocument();
    expect(screen.getByText("Blinding Lights")).toBeInTheDocument();
    expect(screen.getByText("4:10")).toBeInTheDocument();
    expect(screen.getByText("3:20")).toBeInTheDocument();

    // Navigate back to Download History
    fireEvent.click(screen.getByRole("button", { name: /Download history/i }));
    expect(screen.getByText("Download History")).toBeInTheDocument();
  });
});
