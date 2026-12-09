import { describe, expect, it } from "vitest";
import { findActiveLrcIndex, parseLrcLyrics } from "./lrc";

describe("parseLrcLyrics", () => {
  it("parses timestamped LRC lines and skips metadata tags", () => {
    const raw = `
[ar:The Weeknd]
[ti:Blinding Lights]
[00:12.50] I've been tryna call
[00:15.00] I've been on my own for long enough
[00:20.250] Maybe you can show me how to love
`;
    const parsed = parseLrcLyrics(raw);
    expect(parsed.isSynced).toBe(true);
    expect(parsed.lines).toEqual([
      { timeSec: 12.5, text: "I've been tryna call" },
      { timeSec: 15, text: "I've been on my own for long enough" },
      { timeSec: 20.25, text: "Maybe you can show me how to love" },
    ]);

    expect(findActiveLrcIndex(parsed.lines, 5)).toBe(-1);
    expect(findActiveLrcIndex(parsed.lines, 12.6)).toBe(0);
    expect(findActiveLrcIndex(parsed.lines, 16.0)).toBe(1);
    expect(findActiveLrcIndex(parsed.lines, 25.0)).toBe(2);
  });

  it("returns isSynced=false for plain-text lyrics", () => {
    const parsed = parseLrcLyrics("Line one\nLine two");
    expect(parsed.isSynced).toBe(false);
    expect(parsed.lines).toEqual([]);
  });
});
