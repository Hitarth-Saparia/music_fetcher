import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App, { handleAndroidBackButton } from "./App";
import { usePlayerStore } from "./store/usePlayerStore";

describe("Music Player App", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    usePlayerStore.setState({ theme: "dark", nowPlayingOpen: false });
    window.location.hash = "#/";
  });

  it("renders bottom navigation and empty state cleanly", () => {
    render(<App />);
    expect(
      screen.getByText(/Your Downloaded Music Appears Here/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Home/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Search/i })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Your Library/i })
    ).toBeInTheDocument();
  });

  it("minimizes on Android back button from Home and closes modal first", () => {
    const minimizeSpy = vi.fn();
    const historyBackSpy = vi
      .spyOn(window.history, "back")
      .mockImplementation(() => undefined);

    usePlayerStore.setState({ nowPlayingOpen: true });
    handleAndroidBackButton(true, minimizeSpy);
    expect(usePlayerStore.getState().nowPlayingOpen).toBe(false);
    expect(minimizeSpy).not.toHaveBeenCalled();

    window.location.hash = "#/search";
    handleAndroidBackButton(true, minimizeSpy);
    expect(historyBackSpy).toHaveBeenCalledTimes(1);

    window.location.hash = "#/";
    handleAndroidBackButton(true, minimizeSpy);
    expect(minimizeSpy).toHaveBeenCalledTimes(1);
  });
});
