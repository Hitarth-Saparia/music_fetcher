import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueuePage } from "@/features/queue/QueuePage";
import { useAppStore } from "@/store/useAppStore";

describe("QueuePage", () => {
  beforeEach(() => {
    useAppStore.setState({
      backendUrl: "http://localhost:8000",
      queue: [
        {
          id: "q1",
          jobId: "job1",
          url: "https://open.spotify.com/track/123",
          title: "Glass Horizon",
          artist: "Kiasmos",
          thumbnail: null,
          source: "spotify",
          quality: "320",
          embedArt: true,
          status: "downloading",
          progress: 64,
          createdAt: 1000,
        },
        {
          id: "q2",
          jobId: "job2",
          url: "https://youtu.be/abc",
          title: "Prism Drift",
          artist: "Jon Hopkins",
          thumbnail: null,
          source: "youtube",
          quality: "320",
          embedArt: true,
          status: "failed",
          progress: 38,
          error: "Network timeout",
          createdAt: 900,
        },
      ],
    });
  });

  it("renders status chips, progress percentages, cancels active downloads, and removes finished items", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <QueuePage />
      </MemoryRouter>
    );

    expect(screen.getByText("2 items")).toBeInTheDocument();
    expect(screen.getByText("Downloading")).toBeInTheDocument();
    expect(screen.getByText("64%")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Cancel Glass Horizon" })
    );
    expect(useAppStore.getState().queue[0].status).toBe("cancelled");

    await user.click(
      screen.getByRole("button", { name: "Remove Prism Drift" })
    );
    expect(screen.queryByText("Prism Drift")).not.toBeInTheDocument();
    expect(screen.getByText("1 item")).toBeInTheDocument();
  });

  it("retries a failed job", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ job_id: "job2-retry" }),
      })
    );

    render(
      <MemoryRouter>
        <QueuePage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole("button", { name: "Retry Prism Drift" }));
    expect(useAppStore.getState().queue[1].jobId).toBe("job2-retry");
    expect(useAppStore.getState().queue[1].status).toBe("queued");
  });

  it("shows downloaded song count for active playlist jobs", () => {
    useAppStore.setState({
      queue: [
        {
          id: "q-pl",
          jobId: "job-pl",
          url: "https://open.spotify.com/playlist/123",
          title: "Roadtrip Mix",
          artist: "12 selected",
          thumbnail: null,
          source: "spotify",
          quality: "m4a",
          embedArt: true,
          status: "downloading",
          progress: 25,
          completedCount: 3,
          totalCount: 12,
          createdAt: 1000,
        },
      ],
    });

    render(
      <MemoryRouter>
        <QueuePage />
      </MemoryRouter>
    );

    expect(
      screen.getByText(/3 \/ 12 songs downloaded/i)
    ).toBeInTheDocument();
  });
});
