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
  type HistoryTrackRow,
  type LikedTrackRow,
  type UnifiedTrack,
} from "@/types/music";

interface RecentTrackInput {
  id?: string;
  title?: string;
  artist?: string;
}

interface RequestBody {
  recentTracks?: RecentTrackInput[];
  recentSearches?: string[];
  region?: string;
  excludeIds?: string[];
  refreshNonce?: number;
}

interface ITunesSong {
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

const DEFAULT_SEEDS: Record<string, string[]> = {
  IN: ["Arijit Singh", "Anirudh Ravichander", "Shreya Ghoshal", "Bollywood latest", "Telugu hits"],
  US: ["The Weeknd", "Sabrina Carpenter", "Billie Eilish", "Pop rising", "R&B chill"],
  GB: ["Dua Lipa", "Central Cee", "Raye", "UK top pop", "Indie rock UK"],
  KR: ["NewJeans", "Jungkook", "IU", "K-Pop hits", "Seoul R&B"],
  JP: ["YOASOBI", "Ado", "Kenshi Yonezu", "J-Pop trending", "City Pop"],
  GLOBAL: ["Pop hits", "Indie chill", "Electronic dance", "Arijit Singh", "The Weeknd"],
};

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = (Math.abs(Math.floor(seed)) || 1) * 1664525 + 1013904223;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function itunesToTrack(item: ITunesSong): UnifiedTrack | null {
  if (!item.trackName || !item.artistName) return null;
  const idStr = String(item.trackId || `${item.trackName}-${item.artistName}`);
  return {
    id: `itunes:${idStr}`,
    source: "audius",
    externalId: `itunes-${idStr}`,
    title: item.trackName,
    artist: item.artistName,
    album: item.collectionName || "",
    thumbnailUrl: item.artworkUrl100?.replace("100x100bb", "500x500bb") || null,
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

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as RequestBody;
    const rawRegion = (body.region || "IN").toUpperCase();
    const regionKey = rawRegion === "GLOBAL" ? "GLOBAL" : /^[A-Z]{2}$/.test(rawRegion) ? rawRegion : "IN";
    const country = regionKey === "GLOBAL" ? "IN" : regionKey;
    const refreshNonce = Number(body.refreshNonce || 0);
    const excludeSet = new Set(
      (Array.isArray(body.excludeIds) ? body.excludeIds : [])
        .filter((x): x is string => typeof x === "string")
        .slice(0, 100)
    );

    const clientTracks = (Array.isArray(body.recentTracks) ? body.recentTracks : []).slice(0, 15);
    const clientSearches = (Array.isArray(body.recentSearches) ? body.recentSearches : [])
      .filter((s): s is string => typeof s === "string" && s.trim().length >= 2)
      .slice(0, 10);

    // Merge server-side listening_history + liked_tracks (when signed in) + public track_match_cache (0 YouTube quota)
    const serverHistory: RecentTrackInput[] = [];
    const fallbackDbTracks: UnifiedTrack[] = [];
    const cacheTracks: UnifiedTrack[] = [];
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
          .limit(30),
      ]);

      for (const row of cacheRows || []) {
        if (row.audius_track_id && row.audius_stream_url && row.audius_title) {
          cacheTracks.push({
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
        const [histRes, likedRes] = await Promise.all([
          supabase
            .from("listening_history")
            .select("*")
            .order("played_at", { ascending: false })
            .limit(20),
          supabase
            .from("liked_tracks")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(20),
        ]);
        for (const h of (histRes.data || []) as HistoryTrackRow[]) {
          if (h.source !== "radio" && h.title) {
            serverHistory.push({
              id: `${h.source}:${h.external_id}`,
              title: h.title,
              artist: h.artist || "",
            });
            fallbackDbTracks.push(dbRowToUnifiedTrack(h));
          }
        }
        for (const l of (likedRes.data || []) as LikedTrackRow[]) {
          if (l.source !== "radio" && l.title) {
            fallbackDbTracks.push(dbRowToUnifiedTrack(l));
          }
        }
      }
    } catch {
      // Non-fatal — continue with client seeds
    }

    const mergedTracks = [...clientTracks, ...serverHistory];
    const artistSeeds: string[] = [];
    const songSeeds: string[] = [];
    const trackSeen = new Set<string>();

    for (const tr of mergedTracks) {
      const cleanedTitle = cleanTrackSeed(tr.title, 36);
      const cleanedArtist = cleanTrackSeed(splitArtistCredits(tr.artist)[0] || tr.artist, 24);
      if (cleanedTitle) {
        const dk = normalizeTrackDedupeKey(cleanedTitle, cleanedArtist);
        if (!trackSeen.has(dk)) {
          trackSeen.add(dk);
          songSeeds.push(cleanTrackSeed(cleanedTitle, 40));
        }
      }
      for (const name of splitArtistCredits(tr.artist)) {
        const cleanName = cleanTrackSeed(name, 32);
        if (
          cleanName.length >= 2 &&
          !artistSeeds.some((a) => a.toLowerCase() === cleanName.toLowerCase()) &&
          cleanName.toLowerCase() !== "unknown artist"
        ) {
          artistSeeds.push(cleanName);
        }
      }
    }

    const cleanSearches = clientSearches
      .map((s) => cleanTrackSeed(s, 40))
      .filter((s) => s.length >= 2);

    // Build rotating seed pool combining cleaned latest plays, top artists, searches, and regional defaults
    const userSeeds = Array.from(
      new Set([
        ...cleanSearches.slice(0, 4),
        ...artistSeeds.slice(0, 5),
        ...songSeeds.slice(0, 4),
      ])
    );

    const hasPersonalSeeds = userSeeds.length > 0;
    const basePool = hasPersonalSeeds
      ? userSeeds
      : DEFAULT_SEEDS[regionKey] || DEFAULT_SEEDS.IN;

    // Rotate starting offset using refreshNonce so every refresh pulls fresh blends
    const rot = Math.abs(refreshNonce) % basePool.length;
    const rotatedPool = [...basePool.slice(rot), ...basePool.slice(0, rot)];
    const chosenSeeds = rotatedPool.slice(0, 3);

    // Fetch iTunes & Audius in parallel with hard 8-second cap (0 YouTube quota!)
    const [itunesResults, audiusSearchRes, audiusTrendingRes] = await Promise.allSettled([
      withHardTimeout(
        Promise.allSettled(
          chosenSeeds.map(async (term) => {
            const url = new URL("https://itunes.apple.com/search");
            url.searchParams.set("term", term);
            url.searchParams.set("media", "music");
            url.searchParams.set("entity", "song");
            url.searchParams.set("country", country);
            url.searchParams.set("limit", "12");
            const res = await serverFetch(
              url.toString(),
              { cache: "no-store" },
              { timeoutMs: 8000, retries: 1, label: "recommended/itunes" }
            );
            if (!res.ok) return [] as ITunesSong[];
            const json = (await res.json()) as { results?: ITunesSong[] };
            return json.results || [];
          })
        ),
        8000,
        []
      ),
      withHardTimeout(
        (async () => {
          const q = cleanTrackSeed(chosenSeeds[0] || "chill pop", 32);
          const params = new URLSearchParams({
            query: q,
            limit: "10",
            app_name: AUDIUS_APP_NAME,
          });
          const { data, host } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
            `/tracks/search?${params.toString()}`,
            300
          );
          return (data.data || [])
            .map((r) => normalizeAudiusTrack(r, host))
            .filter((t): t is UnifiedTrack => t !== null);
        })(),
        8000,
        [] as UnifiedTrack[]
      ),
      withHardTimeout(
        (async () => {
          const params = new URLSearchParams({
            time: "week",
            limit: "12",
            app_name: AUDIUS_APP_NAME,
          });
          const { data, host } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
            `/tracks/trending?${params.toString()}`,
            300
          );
          return (data.data || [])
            .map((r) => normalizeAudiusTrack(r, host))
            .filter((t): t is UnifiedTrack => t !== null);
        })(),
        8000,
        [] as UnifiedTrack[]
      ),
    ]);

    const pool: UnifiedTrack[] = [];

    if (itunesResults.status === "fulfilled") {
      for (const sub of itunesResults.value) {
        if (sub.status !== "fulfilled") continue;
        for (const item of sub.value) {
          const tr = itunesToTrack(item);
          if (tr) pool.push(tr);
        }
      }
    }

    if (audiusSearchRes.status === "fulfilled") {
      pool.push(...audiusSearchRes.value.slice(0, 8));
    }

    if (cacheTracks.length > 0) {
      pool.push(...cacheTracks.slice(0, 8));
    }

    if (audiusTrendingRes.status === "fulfilled") {
      pool.push(...audiusTrendingRes.value.slice(0, 8));
    }

    // Immediate Supabase fallback if external APIs timed out or failed
    const usedFallback = pool.length === 0 && fallbackDbTracks.length > 0;
    if (pool.length === 0) {
      pool.push(...fallbackDbTracks, ...cacheTracks);
    }

    // Shuffle deterministically with refreshNonce + timestamp bucket so every refresh looks genuinely new
    const shuffled = seededShuffle(pool, refreshNonce * 97 + Date.now() % 10000);

    const seenKeys = new Set<string>();
    const recentIds = new Set(mergedTracks.map((t) => t.id).filter((x): x is string => Boolean(x)));

    // First pass: strictly skip excludeIds & exact recently played track IDs
    const primary: UnifiedTrack[] = [];
    const backup: UnifiedTrack[] = [];

    for (const tr of shuffled) {
      const dk = normalizeTrackDedupeKey(tr.title, tr.artist);
      if (seenKeys.has(dk)) continue;
      seenKeys.add(dk);

      if (excludeSet.has(tr.id) || recentIds.has(tr.id)) {
        backup.push(tr);
      } else {
        primary.push(tr);
      }
    }

    const finalTracks = [...primary, ...backup].slice(0, 10);

    const subtitle = usedFallback
      ? "Served from your listening history & likes while external feeds reconnect"
      : hasPersonalSeeds
        ? `Updated from your recent listens & searches · ${chosenSeeds.slice(0, 3).join(", ")}`
        : `Fresh ${regionKey === "GLOBAL" ? "global" : regionKey} picks · Play or search to personalize`;

    return NextResponse.json(
      {
        tracks: finalTracks,
        seedsUsed: chosenSeeds,
        personalized: hasPersonalSeeds,
        degraded: usedFallback,
        subtitle,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load recommendations";
    return NextResponse.json(
      { error: message, tracks: [] },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
