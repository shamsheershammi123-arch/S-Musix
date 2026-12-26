import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  fetchWithTimeout,
  isYouTubeKeyConfigured,
  normalizeYouTubeVideo,
  type YouTubeVideoRaw,
} from "@/lib/api-clients";
import { findBestAudiusMatch } from "@/lib/track-match";
import type { UnifiedTrack } from "@/types/music";

const RESOLVE_CACHE_TTL_MS = 30 * 60 * 1000;
const ytResolveCache = new Map<string, { track: UnifiedTrack | null; expiresAt: number }>();

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const title = searchParams.get("title")?.trim() || "";
  const artist = searchParams.get("artist")?.trim() || "";
  const duration = Number(searchParams.get("duration") || 0);
  const youtubeId = searchParams.get("youtubeId")?.trim() || "";

  if (!title) {
    return NextResponse.json({ resolved: false, error: "Track title is required." }, { status: 400 });
  }

  // 1. Check Supabase track_match_cache first (0 quota)
  try {
    const supabase = await createClient();
    if (youtubeId) {
      const { data: cached } = await supabase
        .from("track_match_cache")
        .select("*")
        .eq("youtube_id", youtubeId)
        .maybeSingle();

      if (cached?.matched && cached.audius_track_id && cached.audius_stream_url) {
        return NextResponse.json({
          resolved: true,
          via: "cache",
          track: {
            id: `audius:${cached.audius_track_id}`,
            source: "audius",
            externalId: cached.audius_track_id,
            title: cached.audius_title || title,
            artist: cached.audius_artist || artist,
            album: "Audius",
            thumbnailUrl: cached.audius_thumbnail_url || null,
            durationSec: duration || 0,
            streamUrl: cached.audius_stream_url,
            isLive: false,
          } satisfies UnifiedTrack,
        });
      }
    }
  } catch {
    // non-fatal
  }

  // 2. High-confidence Audius HTML5 audio lookup
  const { track: audiusTrack, confidence } = await findBestAudiusMatch(title, artist, duration, 2800);
  if (audiusTrack && confidence >= 0.85) {
    return NextResponse.json({
      resolved: true,
      via: "audius",
      confidence,
      track: audiusTrack,
    });
  }

  // 3. Quota-guarded YouTube official audio fallback (30-min server cache)
  const ytKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
  const cachedYt = ytResolveCache.get(ytKey);
  if (cachedYt && cachedYt.expiresAt > Date.now()) {
    if (cachedYt.track) {
      return NextResponse.json({ resolved: true, via: "youtube-cache", track: cachedYt.track });
    }
    return NextResponse.json({ resolved: false, error: "No playable audio stream found." }, { status: 404 });
  }

  if (isYouTubeKeyConfigured()) {
    try {
      const apiKey = process.env.YOUTUBE_API_KEY!.trim();
      const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
      searchUrl.searchParams.set("part", "snippet");
      searchUrl.searchParams.set("type", "video");
      searchUrl.searchParams.set("videoCategoryId", "10");
      searchUrl.searchParams.set("maxResults", "3");
      searchUrl.searchParams.set("q", `${title} ${artist} official audio`.trim());
      searchUrl.searchParams.set("key", apiKey);

      const res = await fetchWithTimeout(searchUrl.toString(), { next: { revalidate: 1800 } }, 15000);
      if (res.ok) {
        const json = (await res.json()) as {
          items?: Array<{ id?: { videoId?: string }; snippet?: YouTubeVideoRaw["snippet"] }>;
        };
        const first = (json.items || []).find((i) => i.id?.videoId && i.snippet);
        if (first?.id?.videoId && first.snippet) {
          const ytTrack = normalizeYouTubeVideo({ id: first.id.videoId, snippet: first.snippet });
          if (ytTrack) {
            ytTrack.durationSec = duration || ytTrack.durationSec;
            ytResolveCache.set(ytKey, { track: ytTrack, expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS });
            return NextResponse.json({ resolved: true, via: "youtube", track: ytTrack });
          }
        }
      }
    } catch {
      // ignore fallback errors
    }
  }

  ytResolveCache.set(ytKey, { track: null, expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS });
  return NextResponse.json(
    { resolved: false, error: "No playable stream matched this track." },
    { status: 404 }
  );
}
