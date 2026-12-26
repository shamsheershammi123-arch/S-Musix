import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  fetchWithTimeout,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";
import { normalizeTrackDedupeKey } from "@/lib/track-match";
import type { UnifiedTrack } from "@/types/music";

const REGIONAL_CACHE_TTL_MS = 30 * 60 * 1000;
const regionalCache = new Map<string, { tracks: UnifiedTrack[]; expiresAt: number }>();

const LANGUAGE_QUERIES: Record<string, { itunes: string; audius: string }> = {
  Telugu: { itunes: "telugu latest hits", audius: "telugu" },
  Bollywood: { itunes: "bollywood latest hits", audius: "bollywood" },
  Tamil: { itunes: "tamil latest hits", audius: "tamil" },
  Hindi: { itunes: "hindi top songs", audius: "hindi" },
  Punjabi: { itunes: "punjabi latest hits", audius: "punjabi" },
  Malayalam: { itunes: "malayalam hits", audius: "malayalam" },
  Kannada: { itunes: "kannada hits", audius: "kannada" },
  Pop: { itunes: "pop hits", audius: "pop" },
};

interface ITunesSongItem {
  trackId?: number;
  artistId?: number;
  collectionId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  releaseDate?: string;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawLang = searchParams.get("lang")?.trim() || "Bollywood";
  const matchedKey =
    Object.keys(LANGUAGE_QUERIES).find((k) => k.toLowerCase() === rawLang.toLowerCase()) ||
    "Bollywood";
  const rawCountry = (searchParams.get("country") || "IN").toUpperCase();
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "IN";

  const cacheKey = `${country}:${matchedKey}`;
  const cached = regionalCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({
      language: matchedKey,
      tracks: cached.tracks,
    });
  }

  const terms = LANGUAGE_QUERIES[matchedKey];

  const [itunesRes, audiusRes, cacheRes] = await Promise.allSettled([
    (async () => {
      const url = new URL("https://itunes.apple.com/search");
      url.searchParams.set("term", terms.itunes);
      url.searchParams.set("media", "music");
      url.searchParams.set("entity", "song");
      url.searchParams.set("country", country);
      url.searchParams.set("limit", "20");
      const res = await fetchWithTimeout(url.toString(), { next: { revalidate: 1800 } }, 8000);
      if (!res.ok) return [] as ITunesSongItem[];
      const json = (await res.json()) as { results?: ITunesSongItem[] };
      return json.results || [];
    })(),
    (async () => {
      const params = new URLSearchParams({
        query: terms.audius,
        limit: "8",
        app_name: AUDIUS_APP_NAME,
      });
      const { data, host } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
        `/tracks/search?${params.toString()}`,
        1800
      );
      return (data.data || [])
        .map((r) => normalizeAudiusTrack(r, host))
        .filter((t): t is UnifiedTrack => t !== null);
    })(),
    (async () => {
      const supabase = await createClient();
      const pattern = `%${terms.audius.replace(/[%_,]/g, "")}%`;
      const { data } = await supabase
        .from("track_match_cache")
        .select(
          "audius_track_id, audius_title, audius_artist, audius_stream_url, audius_thumbnail_url, matched"
        )
        .eq("matched", true)
        .or(`audius_title.ilike.${pattern},audius_artist.ilike.${pattern}`)
        .limit(6);
      return (data || [])
        .filter((r) => r.audius_track_id && r.audius_stream_url && r.audius_title)
        .map(
          (r): UnifiedTrack => ({
            id: `audius:${r.audius_track_id}`,
            source: "audius",
            externalId: r.audius_track_id,
            title: r.audius_title,
            artist: r.audius_artist || "Unknown Artist",
            album: "Audius",
            thumbnailUrl: r.audius_thumbnail_url || null,
            durationSec: 0,
            streamUrl: r.audius_stream_url,
            isLive: false,
          })
        );
    })(),
  ]);

  const seen = new Set<string>();
  const tracks: UnifiedTrack[] = [];
  const push = (t: UnifiedTrack) => {
    const dk = normalizeTrackDedupeKey(t.title, t.artist);
    if (seen.has(dk)) return;
    seen.add(dk);
    tracks.push(t);
  };

  if (itunesRes.status === "fulfilled") {
    for (const item of itunesRes.value) {
      if (!item.trackName || !item.artistName) continue;
      const idStr = String(item.trackId || `${item.trackName}-${item.artistName}`);
      push({
        id: `itunes:${idStr}`,
        source: "audius",
        externalId: `itunes-${idStr}`,
        title: item.trackName,
        artist: item.artistName,
        album: item.collectionName || matchedKey,
        thumbnailUrl: item.artworkUrl100?.replace("100x100bb", "500x500bb") || null,
        durationSec: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 0,
        streamUrl: "",
        isLive: false,
        genre: item.primaryGenreName || matchedKey,
        albumId: item.collectionId ? String(item.collectionId) : undefined,
        artistId: item.artistId ? String(item.artistId) : undefined,
        needsResolve: true,
        catalogSource: "itunes",
      });
    }
  }

  if (cacheRes.status === "fulfilled") {
    for (const tr of cacheRes.value) push(tr);
  }
  if (audiusRes.status === "fulfilled") {
    for (const tr of audiusRes.value.slice(0, 6)) push(tr);
  }

  const finalTracks = tracks.slice(0, 20);
  regionalCache.set(cacheKey, {
    tracks: finalTracks,
    expiresAt: Date.now() + REGIONAL_CACHE_TTL_MS,
  });

  return NextResponse.json({
    language: matchedKey,
    tracks: finalTracks,
  });
}
