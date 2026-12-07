import { act, render, screen } from "@testing-library/react";
import { Capacitor } from "@capacitor/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import App, { handleAndroidBackButton } from "./App";
import { usePlayerStore } from "./store/usePlayerStore";

describe("Music Player Combined App", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    usePlayerStore.setState({ theme: "dark", nowPlayingOpen: false });
    window.location.hash = "#/";
  });

  it("renders bottom navigation (Home, Search, Your Library, Fetch) and empty state cleanly", () => {
    render(<App />);
    expect(
      screen.getByText(/Your Downloaded Music Appears Here/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Home/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Search/i })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Your Library/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Fetch/i })).toBeInTheDocument();
  });

  it("updates Home greeting in real time across morning, afternoon, and evening", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 11, 59, 50));

    render(<App />);
    expect(screen.getByText("Good morning")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.getByText("Good afternoon")).toBeInTheDocument();

    act(() => {
      vi.setSystemTime(new Date(2026, 11, 6, 17, 0, 1));
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.getByText("Good evening")).toBeInTheDocument();
  });

  it("renders Backup to Local Storage option in Settings", async () => {
    window.location.hash = "#/settings";
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: /^Backup$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Back Up to Local Storage/i })
    ).toBeInTheDocument();
  });

  it("minimizes app on Android back button from Home and navigates back on sub-routes", () => {
    const minimizeSpy = vi.fn();
    const historyBackSpy = vi
      .spyOn(window.history, "back")
      .mockImplementation(() => undefined);

    usePlayerStore.setState({ nowPlayingOpen: true });
    handleAndroidBackButton(true, minimizeSpy);
    expect(usePlayerStore.getState().nowPlayingOpen).toBe(false);
    expect(minimizeSpy).not.toHaveBeenCalled();

    window.location.hash = "#/queue";
    handleAndroidBackButton(true, minimizeSpy);
    expect(historyBackSpy).toHaveBeenCalledTimes(1);
    expect(minimizeSpy).not.toHaveBeenCalled();

    window.location.hash = "#/";
    handleAndroidBackButton(true, minimizeSpy);
    expect(minimizeSpy).toHaveBeenCalledTimes(1);
  });

  it("renders cleanly under iOS platform without calling Android-only plugins", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    vi.spyOn(Capacitor, "getPlatform").mockReturnValue("ios");

    window.location.hash = "#/settings";
    render(<App />);
    expect(
      await screen.findByRole("button", { name: /Back Up to Local Storage/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Add Local MP3s/i)).toBeInTheDocument();
  });
});
