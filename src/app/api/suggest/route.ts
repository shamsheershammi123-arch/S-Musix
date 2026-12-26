import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";
import { cleanTrackSeed, serverFetch } from "@/lib/server-fetch";
import type { AlbumSummary, SuggestArtist, SuggestResponse, SuggestSong } from "@/types/music";

const SUGGEST_CACHE_TTL_MS = 15 * 60 * 1000;
const suggestCache = new Map<string, { payload: SuggestResponse; expiresAt: number }>();

const TRENDING_FALLBACK_TTL_MS = 15 * 60 * 1000;
let trendingCache: { queries: string[]; expiresAt: number } | null = null;

interface ITunesResultItem {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  artistId?: number;
  collectionId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  trackTimeMillis?: number;
  releaseDate?: string;
  trackCount?: number;
}

async function getTrendingQueries(): Promise<string[]> {
  if (trendingCache && trendingCache.expiresAt > Date.now()) {
    return trendingCache.queries;
  }

  try {
    const params = new URLSearchParams({
      time: "week",
      limit: "8",
      app_name: AUDIUS_APP_NAME,
    });
    const { data } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
      `/tracks/trending?${params.toString()}`,
      900
    );
    const derived = (data.data || [])
      .map((t) => {
        const artist = t.user?.name?.trim();
        const title = t.title?.trim();
        if (title && title.length <= 36) return title;
        return artist && artist.length <= 30 ? artist : null;
      })
      .filter((x): x is string => Boolean(x));

    const unique = Array.from(new Set(derived)).slice(0, 8);
    if (unique.length > 0) {
      trendingCache = { queries: unique, expiresAt: Date.now() + TRENDING_FALLBACK_TTL_MS };
      return unique;
    }
  } catch {
    // ignore transient failure
  }
  return [];
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() || "";
  const rawCountry = (searchParams.get("country") || "IN").toUpperCase();
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "IN";
  const mode = searchParams.get("mode");

  // Empty-input trending suggestions (zero YouTube quota)
  if (mode === "trending" || q.length < 2) {
    const trending = await getTrendingQueries();
    return NextResponse.json({
      queries: [],
      artists: [],
      songs: [],
      trending,
    } satisfies SuggestResponse);
  }

  const cleanedQ = cleanTrackSeed(q, 40) || q;

  const cacheKey = `${country}:${cleanedQ.toLowerCase()}`;
  const cached = suggestCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload);
  }

  // Parallel zero-quota suggestion sources (one slow API never blocks the dropdown)
  const [itunesRes, itunesAlbumsRes, audiusRes, supabaseRes] = await Promise.allSettled([
    (async () => {
      const url = new URL("https://itunes.apple.com/search");
      url.searchParams.set("term", cleanedQ);
      url.searchParams.set("media", "music");
      url.searchParams.set("entity", "song,musicArtist");
      url.searchParams.set("country", country);
      url.searchParams.set("limit", "6");
      const res = await serverFetch(
        url.toString(),
        { next: { revalidate: 900 } },
        { timeoutMs: 6500, retries: 1, label: "suggest/itunes" }
      );
      if (!res.ok) return [] as ITunesResultItem[];
      const json = (await res.json()) as { results?: ITunesResultItem[] };
      return json.results || [];
    })(),
    (async () => {
      const url = new URL("https://itunes.apple.com/search");
      url.searchParams.set("term", cleanedQ);
      url.searchParams.set("media", "music");
      url.searchParams.set("entity", "album");
      url.searchParams.set("country", country);
      url.searchParams.set("limit", "4");
      const res = await serverFetch(
        url.toString(),
        { next: { revalidate: 900 } },
        { timeoutMs: 6500, retries: 1, label: "suggest/itunes-albums" }
      );
      if (!res.ok) return [] as ITunesResultItem[];
      const json = (await res.json()) as { results?: ITunesResultItem[] };
      return json.results || [];
    })(),
    (async () => {
      const params = new URLSearchParams({
        query: cleanedQ,
        limit: "4",
        app_name: AUDIUS_APP_NAME,
      });
      const { data, host } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
        `/tracks/search?${params.toString()}`,
        900
      );
      return (data.data || [])
        .map((r) => normalizeAudiusTrack(r, host))
        .filter((t): t is NonNullable<typeof t> => t !== null);
    })(),
    (async () => {
      const supabase = await createClient();
      const pattern = `%${q.replace(/[%_,]/g, "")}%`;
      const [cacheRows, claimsRes] = await Promise.all([
        supabase
          .from("track_match_cache")
          .select("youtube_id, audius_track_id, audius_title, audius_artist, audius_stream_url, audius_thumbnail_url, matched")
          .or(`audius_title.ilike.${pattern},audius_artist.ilike.${pattern}`)
          .limit(3),
        supabase.auth.getClaims(),
      ]);

      let historyRows: Array<{
        id: string;
        source: string;
        external_id: string;
        title: string;
        artist: string;
        thumbnail_url: string | null;
        duration_sec: number;
      }> = [];

      if (claimsRes.data?.claims?.sub) {
        const { data: hData } = await supabase
          .from("listening_history")
          .select("id, source, external_id, title, artist, thumbnail_url, duration_sec")
          .or(`title.ilike.${pattern},artist.ilike.${pattern}`)
          .order("played_at", { ascending: false })
          .limit(4);
        historyRows = hData || [];
      }

      return { cacheRows: cacheRows.data || [], historyRows };
    })(),
  ]);

  const artists: SuggestArtist[] = [];
  const songs: SuggestSong[] = [];
  const albums: AlbumSummary[] = [];
  const querySet = new Set<string>();
  const artistSeen = new Set<string>();
  const songSeen = new Set<string>();
  const albumSeen = new Set<string>();

  const pushArtist = (artist: SuggestArtist) => {
    const key = artist.name.trim().toLowerCase();
    if (!key || artistSeen.has(key)) return;
    artistSeen.add(key);
    artists.push(artist);
    querySet.add(artist.name.trim());
  };

  const pushSong = (song: SuggestSong) => {
    const key = `${song.title.toLowerCase()}::${song.artist.toLowerCase()}`;
    if (!song.title.trim() || songSeen.has(key)) return;
    songSeen.add(key);
    songs.push(song);
    querySet.add(`${song.title.trim()} ${song.artist.trim()}`.trim());
  };

  // 1. User history & local track_match_cache hits first
  if (supabaseRes.status === "fulfilled") {
    for (const h of supabaseRes.value.historyRows) {
      pushSong({
        id: `history:${h.source}:${h.external_id}`,
        title: h.title,
        artist: h.artist || "Unknown Artist",
        artworkUrl: h.thumbnail_url?.startsWith("cover:") ? null : h.thumbnail_url,
        durationSec: h.duration_sec || 0,
        source: "history",
      });
    }
    for (const c of supabaseRes.value.cacheRows) {
      if (c.matched && c.audius_title) {
        pushSong({
          id: `cache:${c.youtube_id}`,
          title: c.audius_title,
          artist: c.audius_artist || "Unknown Artist",
          artworkUrl: c.audius_thumbnail_url || null,
          durationSec: 0,
          source: "cache",
        });
      }
    }
  }

  // 2. iTunes Search API mainstream Indian & global results
  if (itunesRes.status === "fulfilled") {
    for (const item of itunesRes.value) {
      const artwork =
        item.artworkUrl100?.replace("100x100bb", "300x300bb") ||
        item.artworkUrl60 ||
        null;
      if (item.wrapperType === "artist" && item.artistName) {
        pushArtist({
          id: `itunes-artist:${item.artistId || item.artistName}`,
          name: item.artistName,
          genre: item.primaryGenreName,
          artworkUrl: artwork,
          source: "itunes",
        });
      } else if (item.wrapperType === "collection" && item.collectionId && item.collectionName) {
        const key = item.collectionName.toLowerCase();
        if (!albumSeen.has(key)) {
          albumSeen.add(key);
          const releaseYear = item.releaseDate
            ? Number(item.releaseDate.slice(0, 4))
            : undefined;
          albums.push({
            id: String(item.collectionId),
            title: item.collectionName,
            artist: item.artistName || "Unknown Artist",
            artistId: item.artistId ? String(item.artistId) : undefined,
            artworkUrl: artwork,
            releaseYear: releaseYear && Number.isFinite(releaseYear) ? releaseYear : undefined,
            trackCount: item.trackCount,
            genre: item.primaryGenreName,
          });
        }
      } else if (item.trackName && item.artistName) {
        pushSong({
          id: `itunes-song:${item.trackId || item.trackName}`,
          title: item.trackName,
          artist: item.artistName,
          album: item.collectionName,
          artworkUrl: artwork,
          durationSec: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 0,
          source: "itunes",
        });
      }
    }
  }

  // 2b. iTunes Albums (parallel lookup so albums never get starved by song results)
  if (itunesAlbumsRes.status === "fulfilled") {
    for (const item of itunesAlbumsRes.value) {
      if (item.wrapperType !== "collection" || !item.collectionId || !item.collectionName) {
        continue;
      }
      const key = item.collectionName.toLowerCase();
      if (albumSeen.has(key)) continue;
      albumSeen.add(key);
      const releaseYear = item.releaseDate ? Number(item.releaseDate.slice(0, 4)) : undefined;
      albums.push({
        id: String(item.collectionId),
        title: item.collectionName,
        artist: item.artistName || "Unknown Artist",
        artistId: item.artistId ? String(item.artistId) : undefined,
        artworkUrl:
          item.artworkUrl100?.replace("100x100bb", "300x300bb") || item.artworkUrl60 || null,
        releaseYear: releaseYear && Number.isFinite(releaseYear) ? releaseYear : undefined,
        trackCount: item.trackCount,
        genre: item.primaryGenreName,
      });
    }
  }

  // 3. Audius ad-free audio results
  if (audiusRes.status === "fulfilled") {
    for (const tr of audiusRes.value) {
      pushSong({
        id: tr.id,
        title: tr.title,
        artist: tr.artist,
        album: tr.album,
        artworkUrl: tr.thumbnailUrl,
        durationSec: tr.durationSec,
        source: "audius",
        track: tr,
      });
    }
  }

  const payload: SuggestResponse = {
    queries: Array.from(querySet).slice(0, 6),
    artists: artists.slice(0, 4),
    songs: songs.slice(0, 8),
    albums: albums.slice(0, 4),
  };

  suggestCache.set(cacheKey, {
    payload,
    expiresAt: Date.now() + SUGGEST_CACHE_TTL_MS,
  });

  // Cap cache growth cleanly
  if (suggestCache.size > 300) {
    const oldestKey = suggestCache.keys().next().value;
    if (oldestKey) suggestCache.delete(oldestKey);
  }

  return NextResponse.json(payload);
}
