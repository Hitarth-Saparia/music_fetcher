import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HomePage } from "@/features/home/HomePage";
import { useAppStore } from "@/store/useAppStore";

const mockNavigate = vi.fn();

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe("HomePage", () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    useAppStore.setState({
      backendUrl: "http://localhost:8000",
      defaultQuality: "320",
      embedArt: true,
      saveLocation: "~/Music/music_fetcher",
      queue: [],
      resolvedPreview: null,
    });
  });

  it("renders headline, input, quality chips, and source badge", () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: "Fetch any track." })
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Paste link here")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fetch" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "320 kbps" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByTestId("source-badge")).toHaveTextContent(
      "YouTube / Spotify"
    );
  });

  it("updates source badge when typing a Spotify link and toggles quality", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText("Paste link here");
    await user.type(
      input,
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"
    );
    expect(screen.getByTestId("source-badge")).toHaveTextContent(
      "Spotify playlist detected"
    );

    const chip192 = screen.getByRole("button", { name: "192 kbps" });
    await user.click(chip192);
    expect(chip192).toHaveAttribute("aria-pressed", "true");
  });

  it("resolves a single track and navigates to queue", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          source: "youtube",
          type: "video",
          title: "Glass Horizon",
          thumbnail: null,
          items: [
            {
              id: "vid1",
              title: "Glass Horizon",
              artist: "Kiasmos",
              duration: 222,
              thumbnail: null,
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ job_id: "job-yt-1" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    await user.type(
      screen.getByPlaceholderText("Paste link here"),
      "https://youtu.be/vid1"
    );
    await user.click(screen.getByRole("button", { name: "Fetch" }));

    expect(mockNavigate).toHaveBeenCalledWith("/queue");
    expect(useAppStore.getState().queue).toHaveLength(1);
    expect(useAppStore.getState().queue[0].title).toBe("Glass Horizon");
  });
});
