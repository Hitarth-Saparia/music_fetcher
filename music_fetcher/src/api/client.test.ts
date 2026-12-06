import { describe, expect, it, vi } from "vitest";
import {
  ApiError,
  buildFileUrl,
  getJobStatus,
  resolveLink,
  startDownload,
} from "@/api/client";

describe("api client", () => {
  it("resolves a link via POST /resolve", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        source: "youtube",
        type: "video",
        title: "Test Song",
        thumbnail: "https://example.com/thumb.jpg",
        items: [
          {
            id: "abc",
            title: "Test Song",
            artist: "Artist",
            duration: 185,
            thumbnail: "https://example.com/thumb.jpg",
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await resolveLink(
      "http://localhost:8000/",
      "https://youtu.be/abc"
    );
    expect(res.source).toBe("youtube");
    expect(res.items).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8000/resolve",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ url: "https://youtu.be/abc" }),
      })
    );
  });

  it("throws ApiError with detail message on HTTP error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ detail: "Only youtube.com supported" }),
      })
    );

    await expect(
      resolveLink("http://localhost:8000", "https://example.com")
    ).rejects.toThrowError(new ApiError("Only youtube.com supported", 400));
  });

  it("starts download and polls job status", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ job_id: "job123" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          job_id: "job123",
          status: "downloading",
          progress: 42,
          files: [],
        }),
      });
    vi.stubGlobal("fetch", mockFetch);

    const started = await startDownload("http://localhost:8000", {
      url: "https://youtu.be/abc",
      quality: "320",
      embed_art: true,
    });
    expect(started.job_id).toBe("job123");

    const status = await getJobStatus("http://localhost:8000", "job123");
    expect(status.status).toBe("downloading");
    expect(status.progress).toBe(42);
  });

  it("builds file stream URLs cleanly", () => {
    expect(
      buildFileUrl("http://10.0.2.2:8000/", "/files/job123/song.mp3")
    ).toBe("http://10.0.2.2:8000/files/job123/song.mp3");
    expect(
      buildFileUrl("http://localhost:8000", "file:///data/user/0/song.mp3")
    ).toBe("file:///data/user/0/song.mp3");
  });
});
