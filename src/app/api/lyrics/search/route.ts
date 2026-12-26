import { NextResponse, type NextRequest } from "next/server";
import { fetchWithTimeout } from "@/lib/api-clients";
import type { LyricSearchHit } from "@/types/music";

interface LrcLibSearchRecord {
  id: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

function stripLrcTimestamps(text: string): string {
  return text.replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/g, "").trim();
}

function extractMatchingSnippet(
  record: LrcLibSearchRecord,
  phrase: string
): { snippet: string; matchedLine: string } {
  const sourceText = record.plainLyrics || (record.syncedLyrics ? stripLrcTimestamps(record.syncedLyrics) : "");
  if (!sourceText) {
    return { snippet: "", matchedLine: "" };
  }

  const lines = sourceText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const lowerPhrase = phrase.toLowerCase();
  const words = lowerPhrase.split(/\s+/).filter((w) => w.length >= 2);

  let matchIdx = lines.findIndex((l) => l.toLowerCase().includes(lowerPhrase));
  if (matchIdx === -1 && words.length > 0) {
    matchIdx = lines.findIndex((l) => {
      const low = l.toLowerCase();
      return words.filter((w) => low.includes(w)).length >= Math.min(2, words.length);
    });
  }
  if (matchIdx === -1) matchIdx = 0;

  const matchedLine = lines[matchIdx] || "";
  const prev = matchIdx > 0 ? lines[matchIdx - 1] : "";
  const next = matchIdx + 1 < lines.length ? lines[matchIdx + 1] : "";
  const snippet = [prev, matchedLine, next].filter(Boolean).join(" / ");
  return { snippet, matchedLine };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() || "";

  if (!q || q.length < 2) {
    return NextResponse.json({ results: [] as LyricSearchHit[] });
  }

  try {
    const url = new URL("https://lrclib.net/api/search");
    url.searchParams.set("q", q);

    const res = await fetchWithTimeout(
      url.toString(),
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "S-Musix v1.0",
        },
        next: { revalidate: 1800 },
      },
      15000
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `LRCLIB responded with status ${res.status}`, results: [] },
        { status: 502 }
      );
    }

    const raw = (await res.json()) as LrcLibSearchRecord[];
    const seen = new Set<string>();
    const results: LyricSearchHit[] = [];

    for (const rec of Array.isArray(raw) ? raw : []) {
      const trackName = rec.trackName?.trim() || "";
      const artistName = rec.artistName?.trim() || "";
      if (!trackName || (!rec.plainLyrics && !rec.syncedLyrics)) continue;

      const dedupeKey = `${trackName.toLowerCase()}::${artistName.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const { snippet, matchedLine } = extractMatchingSnippet(rec, q);
      results.push({
        id: rec.id,
        trackName,
        artistName: artistName || "Unknown Artist",
        albumName: rec.albumName?.trim() || undefined,
        duration: rec.duration ? Math.round(rec.duration) : 0,
        snippet,
        matchedLine,
      });

      if (results.length >= 16) break;
    }

    return NextResponse.json({ results });
  } catch (err) {
    const isAbort =
      err && typeof err === "object" && (err as { name?: string }).name === "AbortError";
    return NextResponse.json(
      {
        error: isAbort
          ? "LRCLIB lyrics search timed out after 15 seconds. Please retry."
          : err instanceof Error
            ? err.message
            : "Lyrics search failed",
        results: [],
      },
      { status: isAbort ? 504 : 502 }
    );
  }
}
