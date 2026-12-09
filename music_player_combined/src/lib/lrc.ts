export interface LrcLine {
  timeSec: number;
  text: string;
}

export interface ParsedLrc {
  isSynced: boolean;
  lines: LrcLine[];
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const METADATA_TAG_RE = /^\[(ar|ti|al|au|length|by|offset|re|ve):.*\]$/i;

/**
 * Parse LRC-formatted lyrics into sorted timestamped lines.
 * Falls back to `isSynced: false` when no timestamps are present.
 */
export function parseLrcLyrics(raw: string | null | undefined): ParsedLrc {
  if (!raw || !raw.trim()) {
    return { isSynced: false, lines: [] };
  }

  const parsed: LrcLine[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || METADATA_TAG_RE.test(trimmed)) continue;

    TIMESTAMP_RE.lastIndex = 0;
    const times: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = TIMESTAMP_RE.exec(trimmed)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] ?? "";
      const frac =
        fracRaw.length === 0
          ? 0
          : Number(fracRaw) / Math.pow(10, fracRaw.length);
      times.push(mins * 60 + secs + frac);
    }

    if (times.length === 0) continue;
    const text = trimmed.replace(TIMESTAMP_RE, "").trim();
    if (!text) continue;

    for (const timeSec of times) {
      parsed.push({ timeSec, text });
    }
  }

  if (parsed.length === 0) {
    return { isSynced: false, lines: [] };
  }

  parsed.sort((a, b) => a.timeSec - b.timeSec);
  return { isSynced: true, lines: parsed };
}

/**
 * Return the index of the currently active LRC line for `positionSec`, or -1 before the first line.
 */
export function findActiveLrcIndex(lines: LrcLine[], positionSec: number): number {
  if (lines.length === 0) return -1;
  const target = positionSec + 0.15;
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeSec <= target) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}
