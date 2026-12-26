import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";
import { cleanTrackSeed, serverFetch, withHardTimeout } from "@/lib/server-fetch";
import { splitArtistCredits } from "@/lib/artists";
import { normalizeTrackDedupeKey } from "@/lib/track-match";
import {
  dbRowToUnifiedTrack,
  type ArtistMix,
  type HistoryTrackRow,
  type LikedTrackRow,
  type UnifiedTrack,
} from "@/types/music";

const MIX_CACHE_TTL_MS = 30 * 60 * 1000;
const mixCache = new Map<string, { mix: ArtistMix; expiresAt: number }>();

const DEFAULT_REGIONAL_ARTISTS = [
  "Arijit Singh",
  "Anirudh Ravichander",
  "Shreya Ghoshal",
  "A.R. Rahman",
  "Pritam",
  "The Weeknd",
];

interface ITunesTrackItem {
  wrapperType?: string;
  trackId?: number;
  artistId?: number;
  collectionId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
}

function itunesToCatalogTrack(item: ITunesTrackItem): UnifiedTrack | null {
  if (!item.trackName || !item.artistName) return null;
  const artwork = item.artworkUrl100?.replace("100x100bb", "500x500bb") || null;
  const idStr = String(item.trackId || `${item.trackName}-${item.artistName}`);
  return {
    id: `itunes:${idStr}`,
    source: "audius",
    externalId: `itunes-${idStr}`,
    title: item.trackName,
    artist: item.artistName,
    album: item.collectionName || "",
    thumbnailUrl: artwork,
    durationSec: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 0,
    streamUrl: "",
    isLive: false,
    genre: item.primaryGenreName,
    albumId: item.collectionId ? String(item.collectionId) : undefined,
    artistId: item.artistId ? String(item.artistId) : undefined,
    needsResolve: true,
    catalogSource: "itunes",
  };
}

async function buildArtistMix(
  artistName: string,
  country: string,
  cachedPool: UnifiedTrack[]
): Promise<ArtistMix | null> {
  const cleanedSeed = cleanTrackSeed(artistName, 40) || artistName.slice(0, 40);
  const key = `${country}:${cleanedSeed.toLowerCase()}`;
  const cached = mixCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.mix;
  }

  const [itunesRes, audiusRes] = await Promise.allSettled([
    withHardTimeout(
      (async () => {
        const url = new URL("https://itunes.apple.com/search");
        url.searchParams.set("term", cleanedSeed);
        url.searchParams.set("media", "music");
        url.searchParams.set("entity", "song");
        url.searchParams.set("country", country);
        url.searchParams.set("limit", "10");
        const res = await serverFetch(
          url.toString(),
          { next: { revalidate: 1800 } },
          { timeoutMs: 8000, retries: 1, label: "mixes/itunes" }
        );
        if (!res.ok) return [] as ITunesTrackItem[];
        const json = (await res.json()) as { results?: ITunesTrackItem[] };
        return json.results || [];
      })(),
      8000,
      [] as ITunesTrackItem[]
    ),
    withHardTimeout(
      (async () => {
        const params = new URLSearchParams({
          query: cleanedSeed,
          limit: "6",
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
      8000,
      [] as UnifiedTrack[]
    ),
  ]);

  const seen = new Set<string>();
  const tracks: UnifiedTrack[] = [];
  const pushTrack = (t: UnifiedTrack) => {
    const dk = normalizeTrackDedupeKey(t.title, t.artist);
    if (seen.has(dk)) return;
    seen.add(dk);
    tracks.push(t);
  };

  // Prefer zero-quota cached Audius matches for this artist first
  const lowerArtist = artistName.toLowerCase();
  for (const c of cachedPool) {
    if (c.artist.toLowerCase().includes(lowerArtist)) {
      pushTrack(c);
    }
  }

  if (itunesRes.status === "fulfilled") {
    for (const item of itunesRes.value) {
      const tr = itunesToCatalogTrack(item);
      if (tr) pushTrack(tr);
    }
  }

  if (audiusRes.status === "fulfilled") {
    for (const tr of audiusRes.value.slice(0, 4)) {
      pushTrack(tr);
    }
  }

  if (tracks.length === 0) return null;

  const finalTracks = tracks.slice(0, 12);
  const subtitleArtists = Array.from(
    new Set(
      finalTracks
        .flatMap((t) => splitArtistCredits(t.artist))
        .filter((n) => n.toLowerCase() !== lowerArtist)
    )
  ).slice(0, 2);

  const mix: ArtistMix = {
    id: `mix:${encodeURIComponent(artistName.toLowerCase())}`,
    title: `${artistName} Mix`,
    subtitle:
      subtitleArtists.length > 0
        ? `With ${subtitleArtists.join(", ")} and more`
        : `Top tracks & radio picks for ${artistName}`,
    seedArtist: artistName,
    artworkUrl: finalTracks.find((t) => t.thumbnailUrl)?.thumbnailUrl || null,
    accentSeed: artistName,
    tracks: finalTracks,
  };

  mixCache.set(key, { mix, expiresAt: Date.now() + MIX_CACHE_TTL_MS });
  if (mixCache.size > 120) {
    const oldest = mixCache.keys().next().value;
    if (oldest) mixCache.delete(oldest);
  }
  return mix;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawCountry = (searchParams.get("country") || "IN").toUpperCase();
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "IN";

  const artistScores = new Map<string, { name: string; score: number }>();
  const addScore = (rawArtist: string | null | undefined, weight: number) => {
    for (const part of splitArtistCredits(rawArtist)) {
      const lower = part.toLowerCase();
      if (
        lower.length < 2 ||
        lower === "unknown artist" ||
        lower === "live radio" ||
        lower === "various artists"
      ) {
        continue;
      }
      const existing = artistScores.get(lower);
      if (existing) {
        existing.score += weight;
      } else {
        artistScores.set(lower, { name: part, score: weight });
      }
    }
  };

  const cachedPool: UnifiedTrack[] = [];
  const personalFallbackTracks: UnifiedTrack[] = [];
  let personalized = false;

  try {
    const supabase = await createClient();
    const [{ data: claimsData }, { data: cacheRows }] = await Promise.all([
      supabase.auth.getClaims(),
      supabase
        .from("track_match_cache")
        .select(
          "audius_track_id, audius_title, audius_artist, audius_stream_url, audius_thumbnail_url, matched"
        )
        .eq("matched", true)
        .limit(40),
    ]);

    for (const row of cacheRows || []) {
      if (row.audius_track_id && row.audius_stream_url && row.audius_title) {
        cachedPool.push({
          id: `audius:${row.audius_track_id}`,
          source: "audius",
          externalId: row.audius_track_id,
          title: row.audius_title,
          artist: row.audius_artist || "Unknown Artist",
          album: "Audius",
          thumbnailUrl: row.audius_thumbnail_url || null,
          durationSec: 0,
          streamUrl: row.audius_stream_url,
          isLive: false,
        });
      }
    }

    if (claimsData?.claims?.sub) {
      const [historyRes, likedRes] = await Promise.all([
        supabase
          .from("listening_history")
          .select("*")
          .order("played_at", { ascending: false })
          .limit(60),
        supabase
          .from("liked_tracks")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(40),
      ]);

      for (const row of (historyRes.data || []) as HistoryTrackRow[]) {
        if (row.source !== "radio") {
          addScore(cleanTrackSeed(row.artist, 35) || row.artist, 1);
          personalFallbackTracks.push(dbRowToUnifiedTrack(row));
        }
      }
      for (const row of (likedRes.data || []) as LikedTrackRow[]) {
        if (row.source !== "radio") {
          addScore(cleanTrackSeed(row.artist, 35) || row.artist, 2);
          personalFallbackTracks.push(dbRowToUnifiedTrack(row));
        }
      }
    }
  } catch {
    // non-fatal — fall back cleanly to regional artists
  }

  let seedArtists = Array.from(artistScores.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.name);

  if (seedArtists.length > 0) {
    personalized = true;
  }

  if (seedArtists.length < 6) {
    const existingLower = new Set(seedArtists.map((n) => n.toLowerCase()));
    for (const fallback of DEFAULT_REGIONAL_ARTISTS) {
      if (seedArtists.length >= 6) break;
      if (!existingLower.has(fallback.toLowerCase())) {
        seedArtists.push(fallback);
        existingLower.add(fallback.toLowerCase());
      }
    }
  }

  seedArtists = seedArtists.slice(0, 6);

  const mixResults = await Promise.allSettled(
    seedArtists.map((artist) => buildArtistMix(artist, country, cachedPool))
  );

  const mixes = mixResults
    .filter((r): r is PromiseFulfilledResult<ArtistMix | null> => r.status === "fulfilled")
    .map((r) => r.value)
    .filter((m): m is ArtistMix => m !== null);

  // Guaranteed HTTP 200 Supabase fallback if external APIs timed out or failed
  if (mixes.length === 0) {
    const fallbackPool = [...personalFallbackTracks, ...cachedPool];
    const seen = new Set<string>();
    const deduped = fallbackPool.filter((t) => {
      const dk = normalizeTrackDedupeKey(t.title, t.artist);
      if (seen.has(dk)) return false;
      seen.add(dk);
      return true;
    });

    if (deduped.length > 0) {
      mixes.push({
        id: "mix:supabase-fallback",
        title: personalFallbackTracks.length > 0 ? "Your Replay Mix" : "Quick Replay Mix",
        subtitle: "Served instantly from your saved library & cache while external feeds reconnect",
        seedArtist: deduped[0].artist || "S-Musix",
        artworkUrl: deduped.find((t) => t.thumbnailUrl)?.thumbnailUrl || null,
        accentSeed: "Replay",
        tracks: deduped.slice(0, 12),
      });
    }
  }

  return NextResponse.json({
    personalized,
    mixes,
    degraded: mixes.some((m) => m.id === "mix:supabase-fallback"),
  });
}
