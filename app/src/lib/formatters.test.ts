import { describe, expect, it } from "vitest";
import { formatDuration, formatFileSize } from "./formatters";

describe("formatDuration", () => {
  it("returns an em-dash for zero, negative, or non-finite values", () => {
    expect(formatDuration(0)).toBe("—");
    expect(formatDuration(-5)).toBe("—");
    expect(formatDuration(Number.NaN)).toBe("—");
  });

  it("formats seconds into m:ss and h m", () => {
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(215)).toBe("3:35");
    expect(formatDuration(3665)).toBe("1h 1m");
  });
});

describe("formatFileSize", () => {
  it("returns empty string for missing or non-positive sizes", () => {
    expect(formatFileSize(undefined)).toBe("");
    expect(formatFileSize(0)).toBe("");
    expect(formatFileSize(-10)).toBe("");
  });

  it("formats bytes, kilobytes, and megabytes cleanly", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(820 * 1024)).toBe("820 KB");
    expect(formatFileSize(4.2 * 1024 * 1024)).toBe("4.2 MB");
  });
});
