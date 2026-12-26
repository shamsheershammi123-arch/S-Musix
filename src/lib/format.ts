import type { SyncedLyricLine } from "@/types/music";

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatCompactNumber(value: number | undefined): string {
  if (!value || !Number.isFinite(value)) return "0";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.floor(value));
}

export function formatFileSize(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

/**
 * Parses YouTube ISO 8601 duration strings like "PT4M13S" or "PT1H2M5S" into seconds.
 */
export function parseIsoDuration(iso: string | undefined): number {
  if (!iso) return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Parses LRC synced lyrics lines (`[mm:ss.xx] lyric text`) into sorted time-tagged objects.
 */
export function parseLrc(lrc: string | null | undefined): SyncedLyricLine[] {
  if (!lrc) return [];
  const lines = lrc.split(/\r?\n/);
  const result: SyncedLyricLine[] = [];
  const timestampRegex = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const matches = [...rawLine.matchAll(timestampRegex)];
    if (matches.length === 0) continue;
    const text = rawLine.replace(timestampRegex, "").trim();
    for (const match of matches) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracStr = match[3] || "0";
      const frac = Number(fracStr) / Math.pow(10, fracStr.length);
      const timeSec = mins * 60 + secs + frac;
      if (Number.isFinite(timeSec)) {
        result.push({ timeSec, text: text || "♪" });
      }
    }
  }

  result.sort((a, b) => a.timeSec - b.timeSec);
  return result;
}

export function cleanTrackTitleForLyrics(rawTitle: string): string {
  return rawTitle
    .replace(/\((?:official\s*(?:music\s*)?(?:video|audio|lyric(?:s)?|visualizer|mv)|feat\.?[^)]*|ft\.?[^)]*|prod\.?[^)]*|full\s*(?:song|video)|4k|hd|remaster(?:ed)?)\)/gi, "")
    .replace(/\[(?:official\s*(?:music\s*)?(?:video|audio|lyric(?:s)?|visualizer|mv)|feat\.?[^\]]*|ft\.?[^\]]*|4k|hd)\]/gi, "")
    .replace(/\s*\|\s*.*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
