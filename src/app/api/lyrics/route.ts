import { NextResponse, type NextRequest } from "next/server";
import { fetchWithTimeout } from "@/lib/api-clients";
import { cleanTrackTitleForLyrics, parseLrc } from "@/lib/format";
import type { LyricsResult } from "@/types/music";

interface LrcLibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const HEADERS = {
  Accept: "application/json",
  "User-Agent": "S-Musix v1.0",
};

function toLyricsResult(record: LrcLibRecord | null | undefined): LyricsResult {
  if (!record || (!record.syncedLyrics && !record.plainLyrics && !record.instrumental)) {
    return {
      found: false,
      instrumental: false,
      syncedLyrics: null,
      plainLyrics: null,
      parsedLines: [],
    };
  }
  return {
    found: true,
    instrumental: Boolean(record.instrumental),
    trackName: record.trackName,
    artistName: record.artistName,
    syncedLyrics: record.syncedLyrics || null,
    plainLyrics: record.plainLyrics || null,
    parsedLines: parseLrc(record.syncedLyrics),
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawTrack = searchParams.get("track")?.trim() || "";
  const rawArtist = searchParams.get("artist")?.trim() || "";
  const album = searchParams.get("album")?.trim() || "";
  const durationParam = Number(searchParams.get("duration") || 0);

  if (!rawTrack) {
    return NextResponse.json(toLyricsResult(null));
  }

  const trackName = cleanTrackTitleForLyrics(rawTrack) || rawTrack;
  const artistName = rawArtist
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .trim();

  try {
    // 1. Exact match via /api/get
    if (artistName) {
      const getUrl = new URL("https://lrclib.net/api/get");
      getUrl.searchParams.set("track_name", trackName);
      getUrl.searchParams.set("artist_name", artistName);
      if (album && album !== "Audius" && album !== "New Releases" && album !== "Live Radio") {
        getUrl.searchParams.set("album_name", album);
      }
      if (durationParam > 0 && Number.isFinite(durationParam)) {
        getUrl.searchParams.set("duration", String(Math.round(durationParam)));
      }

      const getRes = await fetchWithTimeout(
        getUrl.toString(),
        { headers: HEADERS, next: { revalidate: 3600 } },
        7000
      );
      if (getRes.ok) {
        const record = (await getRes.json()) as LrcLibRecord;
        const result = toLyricsResult(record);
        if (result.found) return NextResponse.json(result);
      }
    }

    // 2. Fallback to /api/search
    const searchUrl = new URL("https://lrclib.net/api/search");
    searchUrl.searchParams.set("q", [trackName, artistName].filter(Boolean).join(" "));

    const searchRes = await fetchWithTimeout(
      searchUrl.toString(),
      { headers: HEADERS, next: { revalidate: 3600 } },
      7000
    );

    if (searchRes.ok) {
      const records = (await searchRes.json()) as LrcLibRecord[];
      if (Array.isArray(records) && records.length > 0) {
        // Prefer records with synced lyrics and closest duration
        const sorted = [...records].sort((a, b) => {
          const aSynced = a.syncedLyrics ? 1 : 0;
          const bSynced = b.syncedLyrics ? 1 : 0;
          if (aSynced !== bSynced) return bSynced - aSynced;
          if (durationParam > 0) {
            const aDiff = Math.abs((a.duration || 0) - durationParam);
            const bDiff = Math.abs((b.duration || 0) - durationParam);
            return aDiff - bDiff;
          }
          return 0;
        });
        const best = sorted.find((r) => r.syncedLyrics || r.plainLyrics || r.instrumental);
        if (best) return NextResponse.json(toLyricsResult(best));
      }
    }

    return NextResponse.json(toLyricsResult(null));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lyrics service unavailable";
    return NextResponse.json({ ...toLyricsResult(null), error: message }, { status: 200 });
  }
}
