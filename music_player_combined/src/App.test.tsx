import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "./App";

describe("Music Player Combined App", () => {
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
});
