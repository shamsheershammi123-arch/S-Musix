import { NextResponse, type NextRequest } from "next/server";
import {
  isYouTubeKeyConfigured,
  normalizeYouTubeVideo,
  type YouTubeVideoRaw,
} from "@/lib/api-clients";
import { serverFetch } from "@/lib/server-fetch";

const ALLOWED_REGIONS = new Set(["IN", "US", "GB", "KR", "JP", "GLOBAL"]);
const YOUTUBE_TIMEOUT_MS = 10000;

function extractYouTubeErrorMessage(errBody: unknown, status: number): string {
  const errorObj = (errBody as { error?: { message?: string; errors?: Array<{ reason?: string }> } })?.error;
  const message = errorObj?.message?.trim();
  const reason = errorObj?.errors?.[0]?.reason;
  if (message) {
    return reason ? `${message} (${reason})` : message;
  }
  return `YouTube API responded with status ${status}`;
}

export async function GET(request: NextRequest) {
  if (!isYouTubeKeyConfigured()) {
    return NextResponse.json({
      configured: false,
      tracks: [],
      message: "YOUTUBE_API_KEY is not configured in .env.local.",
    });
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawRegion = (searchParams.get("region") || "IN").toUpperCase();
    const region = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : "IN";

    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "snippet,contentDetails,statistics");
    url.searchParams.set("chart", "mostPopular");
    url.searchParams.set("videoCategoryId", "10");
    url.searchParams.set("maxResults", "25");
    if (region !== "GLOBAL") {
      url.searchParams.set("regionCode", region);
    }
    url.searchParams.set("key", process.env.YOUTUBE_API_KEY!.trim());

    const res = await serverFetch(
      url.toString(),
      { next: { revalidate: 1800 } },
      { timeoutMs: YOUTUBE_TIMEOUT_MS, retries: 1, label: "youtube/charts" }
    );

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const reason = extractYouTubeErrorMessage(errBody, res.status);
      console.error("[/api/youtube/charts] Upstream YouTube error:", {
        status: res.status,
        region,
        reason,
      });
      return NextResponse.json(
        { configured: true, error: reason },
        { status: res.status === 403 ? 403 : 502 }
      );
    }

    const json = (await res.json()) as { items?: YouTubeVideoRaw[] };
    const tracks = (json.items || [])
      .map(normalizeYouTubeVideo)
      .filter((t): t is NonNullable<typeof t> => t !== null);

    return NextResponse.json({ configured: true, region, tracks });
  } catch (err) {
    const isAbort =
      (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) ||
      (typeof err === "object" && err !== null && (err as { name?: string }).name === "AbortError");
    console.error("[/api/youtube/charts] Request failed:", err);
    const causeCode = (err as { cause?: { code?: string } })?.cause?.code;
    const message = isAbort
      ? "YouTube Data API request timed out. Please check your internet connection and retry."
      : causeCode
        ? `Network error reaching YouTube (${causeCode}). Please retry.`
        : err instanceof Error
          ? err.message
          : "Failed to load YouTube charts";
    return NextResponse.json(
      { configured: true, error: message },
      { status: isAbort ? 504 : 502 }
    );
  }
}
