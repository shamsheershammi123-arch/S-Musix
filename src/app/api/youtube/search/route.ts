import { NextResponse, type NextRequest } from "next/server";
import {
  isYouTubeKeyConfigured,
  normalizeYouTubeVideo,
  type YouTubeVideoRaw,
} from "@/lib/api-clients";
import { serverFetch } from "@/lib/server-fetch";

const YOUTUBE_TIMEOUT_MS = 10000;

function extractYouTubeErrorMessage(errBody: unknown, status: number): string {
  const errorObj = (errBody as { error?: { message?: string; errors?: Array<{ reason?: string }> } })?.error;
  const message = errorObj?.message?.trim();
  const reason = errorObj?.errors?.[0]?.reason;
  if (message) {
    return reason ? `${message} (${reason})` : message;
  }
  return `YouTube Search responded with status ${status}`;
}

export async function GET(request: NextRequest) {
  if (!isYouTubeKeyConfigured()) {
    return NextResponse.json({
      configured: false,
      tracks: [],
      message: "YOUTUBE_API_KEY is not configured in .env.local.",
    });
  }

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() || "";
  const mode = searchParams.get("mode") === "audio" ? "audio" : "video";
  if (!query) {
    return NextResponse.json({ configured: true, tracks: [] });
  }

  try {
    const apiKey = process.env.YOUTUBE_API_KEY!.trim();

    const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
    searchUrl.searchParams.set("part", "snippet");
    searchUrl.searchParams.set("type", "video");
    searchUrl.searchParams.set("videoCategoryId", "10");
    searchUrl.searchParams.set("maxResults", "15");
    searchUrl.searchParams.set("q", query);
    searchUrl.searchParams.set("key", apiKey);

    const searchRes = await serverFetch(
      searchUrl.toString(),
      { next: { revalidate: 900 } },
      { timeoutMs: YOUTUBE_TIMEOUT_MS, retries: 1, label: "youtube/search" }
    );

    if (!searchRes.ok) {
      const errBody = await searchRes.json().catch(() => null);
      const reason = extractYouTubeErrorMessage(errBody, searchRes.status);
      console.error("[/api/youtube/search] Upstream YouTube search error:", {
        status: searchRes.status,
        query,
        reason,
      });
      return NextResponse.json(
        { configured: true, error: reason },
        { status: searchRes.status === 403 ? 403 : 502 }
      );
    }

    const searchJson = (await searchRes.json()) as {
      items?: Array<{ id?: { videoId?: string }; snippet?: YouTubeVideoRaw["snippet"] }>;
    };

    const videoIds = (searchJson.items || [])
      .map((item) => item.id?.videoId)
      .filter((id): id is string => Boolean(id));

    if (videoIds.length === 0) {
      return NextResponse.json({ configured: true, tracks: [] });
    }

    // Fetch duration and view counts in a single batched videos.list call (1 quota unit)
    try {
      const detailUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
      detailUrl.searchParams.set("part", "snippet,contentDetails,statistics");
      detailUrl.searchParams.set("id", videoIds.join(","));
      detailUrl.searchParams.set("key", apiKey);

      const detailRes = await serverFetch(
        detailUrl.toString(),
        { next: { revalidate: 900 } },
        { timeoutMs: YOUTUBE_TIMEOUT_MS, retries: 1, label: "youtube/videos" }
      );

      if (detailRes.ok) {
        const detailJson = (await detailRes.json()) as { items?: YouTubeVideoRaw[] };
        const byId = new Map((detailJson.items || []).map((v) => [v.id, v]));
        const rawTracks = videoIds
          .map((id) => byId.get(id))
          .filter((v): v is YouTubeVideoRaw => Boolean(v))
          .map(normalizeYouTubeVideo)
          .filter((t): t is NonNullable<typeof t> => t !== null);

        // In Audio mode, softly prefer YouTube Music "Topic" art tracks & Official Audio (zero extra quota)
        const tracks =
          mode === "audio"
            ? rawTracks
                .map((track, idx) => {
                  const title = track.title.toLowerCase();
                  const artist = track.artist.toLowerCase();
                  let score = 0;
                  if (artist.endsWith("- topic")) score += 5;
                  if (/\bofficial\s+audio\b|\baudio\b/.test(title)) score += 3;
                  if (/\blyric(s)?\b|\bvisualizer\b/.test(title)) score += 1.5;
                  if (/\bofficial\s+(music\s+)?video\b|\b4k\s+video\b/.test(title)) score -= 1.5;
                  if (/\breaction\b|\binterview\b|\bshorts\b|\blive\b/.test(title)) score -= 2;
                  return { track, score, idx };
                })
                .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
                .map((entry) => entry.track)
            : rawTracks;

        return NextResponse.json({ configured: true, mode, tracks });
      }

      const detailErr = await detailRes.json().catch(() => null);
      console.warn("[/api/youtube/search] Details enrichment failed, falling back to snippets:", {
        status: detailRes.status,
        reason: extractYouTubeErrorMessage(detailErr, detailRes.status),
      });
    } catch (detailErr) {
      console.warn(
        "[/api/youtube/search] Details enrichment timed out/errored, falling back to snippets:",
        detailErr
      );
    }

    // Fallback to snippet-only results if details call fails or times out
    const tracks = (searchJson.items || [])
      .filter((item) => item.id?.videoId && item.snippet)
      .map((item) => normalizeYouTubeVideo({ id: item.id!.videoId!, snippet: item.snippet }))
      .filter((t): t is NonNullable<typeof t> => t !== null);

    return NextResponse.json({ configured: true, tracks });
  } catch (err) {
    const isAbort =
      (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) ||
      (typeof err === "object" && err !== null && (err as { name?: string }).name === "AbortError");
    console.error("[/api/youtube/search] Request failed:", { query, err });
    const message = isAbort
      ? "YouTube search timed out after 15 seconds. Please check your internet connection and retry."
      : err instanceof Error
        ? err.message
        : "Failed to search YouTube Music";
    return NextResponse.json(
      { configured: true, error: message },
      { status: isAbort ? 504 : 502 }
    );
  }
}
