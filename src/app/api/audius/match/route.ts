import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { findBestAudiusMatch } from "@/lib/track-match";

interface MatchResultPayload {
  matched: boolean;
  confidence: number;
  source: "cache" | "audius" | "none";
  track?: {
    id: string;
    externalId: string;
    title: string;
    artist: string;
    streamUrl: string;
    thumbnailUrl: string | null;
    durationSec: number;
  };
}

const memoryCache = new Map<string, { payload: MatchResultPayload; expiresAt: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const youtubeId = searchParams.get("youtubeId")?.trim() || "";
  const rawTitle = searchParams.get("title")?.trim() || "";
  const rawArtist = searchParams.get("artist")?.trim() || "";
  const duration = Number(searchParams.get("duration") || 0);

  if (!youtubeId || !rawTitle) {
    return NextResponse.json({ matched: false, confidence: 0, source: "none" } satisfies MatchResultPayload);
  }

  // 1. Check Supabase public.track_match_cache first
  try {
    const supabase = await createClient();
    const { data: cached } = await supabase
      .from("track_match_cache")
      .select("youtube_id, audius_track_id, audius_title, audius_artist, audius_stream_url, audius_thumbnail_url, confidence, matched")
      .eq("youtube_id", youtubeId)
      .maybeSingle();

    if (cached) {
      if (cached.matched && cached.audius_track_id && cached.audius_stream_url) {
        return NextResponse.json({
          matched: true,
          confidence: Number(cached.confidence || 1),
          source: "cache",
          track: {
            id: `audius:${cached.audius_track_id}`,
            externalId: cached.audius_track_id,
            title: cached.audius_title || rawTitle,
            artist: cached.audius_artist || rawArtist,
            streamUrl: cached.audius_stream_url,
            thumbnailUrl: cached.audius_thumbnail_url || null,
            durationSec: duration || 0,
          },
        } satisfies MatchResultPayload);
      }
      return NextResponse.json({
        matched: false,
        confidence: Number(cached.confidence || 0),
        source: "cache",
      } satisfies MatchResultPayload);
    }
  } catch {
    // non-fatal
  }

  // 2. Check server in-memory cache
  const mem = memoryCache.get(youtubeId);
  if (mem && mem.expiresAt > Date.now()) {
    return NextResponse.json({ ...mem.payload, source: "cache" });
  }

  // 3. Shared fast Audius lookup (tight 2500ms budget)
  const { track: bestTrack, confidence: bestScore } = await findBestAudiusMatch(
    rawTitle,
    rawArtist,
    duration,
    2500
  );

  const HIGH_CONFIDENCE = 0.85;
  const payload: MatchResultPayload =
    bestTrack && bestScore >= HIGH_CONFIDENCE
      ? {
          matched: true,
          confidence: bestScore,
          source: "audius",
          track: {
            id: bestTrack.id,
            externalId: bestTrack.externalId,
            title: bestTrack.title,
            artist: bestTrack.artist,
            streamUrl: bestTrack.streamUrl,
            thumbnailUrl: bestTrack.thumbnailUrl,
            durationSec: bestTrack.durationSec,
          },
        }
      : {
          matched: false,
          confidence: bestScore,
          source: "none",
        };

  memoryCache.set(youtubeId, {
    payload,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return NextResponse.json(payload);
}
