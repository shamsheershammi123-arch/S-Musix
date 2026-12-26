import { NextResponse, type NextRequest } from "next/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";
import { cleanTrackSeed, serverFetch } from "@/lib/server-fetch";
import {
  isSpotifyApiConfigured,
  searchSpotifyTracksAndArtists,
} from "@/lib/spotify-api";
import type { SimilarArtist, SimilarResponse, SimilarSong } from "@/types/music";

const SIMILAR_CACHE_TTL_MS = 30 * 60 * 1000;
const similarCache = new Map<string, { payload: SimilarResponse; expiresAt: number }>();

interface ITunesItem {
  wrapperType?: string;
  kind?: string;
  artistId?: number;
  trackId?: number;
  artistName?: string;
  trackName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("query")?.trim() || "";
  const artistHint = searchParams.get("artist")?.trim() || "";
  const trackHint = searchParams.get("track")?.trim() || "";
  const rawCountry = (searchParams.get("country") || "IN").toUpperCase();
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "IN";

  const rawSeed = [trackHint, artistHint].filter(Boolean).join(" ") || query;
  const seedTerm = cleanTrackSeed(rawSeed, 40) || rawSeed.slice(0, 40);
  if (!seedTerm) {
    return NextResponse.json({
      similarArtists: [],
      similarSongs: [],
      relatedQueries: [],
    } satisfies SimilarResponse);
  }

  const cacheKey = `${country}:${seedTerm.toLowerCase()}`;
  const cached = similarCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload);
  }

  // Step 1: Identify primary artist & genre via iTunes Search API
  let matchedArtistId: number | null = null;
  let matchedArtistName = artistHint;
  let matchedGenre = "";
  let matchedTrackName = trackHint;

  try {
    const searchUrl = new URL("https://itunes.apple.com/search");
    searchUrl.searchParams.set("term", seedTerm);
    searchUrl.searchParams.set("media", "music");
    searchUrl.searchParams.set("entity", "song");
    searchUrl.searchParams.set("country", country);
    searchUrl.searchParams.set("limit", "5");

    const res = await serverFetch(
      searchUrl.toString(),
      { next: { revalidate: 1800 } },
      { timeoutMs: 8000, retries: 1, label: "similar/itunes-seed" }
    );
    if (res.ok) {
      const json = (await res.json()) as { results?: ITunesItem[] };
      const first = json.results?.[0];
      if (first) {
        matchedArtistId = first.artistId || null;
        matchedArtistName = first.artistName || matchedArtistName;
        matchedGenre = first.primaryGenreName || "";
        matchedTrackName = first.trackName || matchedTrackName;
      }
    }
  } catch {
    // non-fatal
  }

  // Step 2: Fetch artist top tracks + same-genre songs/artists + Audius + optional Spotify in parallel
  const genreQuery = matchedGenre
    ? `${matchedGenre} ${country === "IN" ? "India" : ""}`.trim()
    : matchedArtistName || query;

  const [artistTopRes, genreItunesRes, audiusRes, spotifyRes] = await Promise.allSettled([
    matchedArtistId
      ? (async () => {
          const url = new URL("https://itunes.apple.com/lookup");
          url.searchParams.set("id", String(matchedArtistId));
          url.searchParams.set("entity", "song");
          url.searchParams.set("limit", "10");
          const res = await serverFetch(
            url.toString(),
            { next: { revalidate: 1800 } },
            { timeoutMs: 8000, retries: 1, label: "similar/itunes-lookup" }
          );
          if (!res.ok) return [] as ITunesItem[];
          const json = (await res.json()) as { results?: ITunesItem[] };
          return (json.results || []).filter((r) => r.wrapperType === "track");
        })()
      : Promise.resolve([] as ITunesItem[]),
    (async () => {
      const url = new URL("https://itunes.apple.com/search");
      url.searchParams.set("term", genreQuery);
      url.searchParams.set("media", "music");
      url.searchParams.set("entity", "song");
      url.searchParams.set("country", country);
      url.searchParams.set("limit", "15");
      const res = await serverFetch(
        url.toString(),
        { next: { revalidate: 1800 } },
        { timeoutMs: 8000, retries: 1, label: "similar/itunes-genre" }
      );
      if (!res.ok) return [] as ITunesItem[];
      const json = (await res.json()) as { results?: ITunesItem[] };
      return json.results || [];
    })(),
    (async () => {
      const params = new URLSearchParams({
        query: matchedGenre || matchedArtistName || query,
        limit: "8",
        app_name: AUDIUS_APP_NAME,
      });
      const { data, host } = await fetchAudiusJson<{ data?: AudiusTrackRaw[] }>(
        `/tracks/search?${params.toString()}`,
        1800
      );
      return (data.data || [])
        .map((r) => normalizeAudiusTrack(r, host))
        .filter((t): t is NonNullable<typeof t> => t !== null);
    })(),
    isSpotifyApiConfigured()
      ? searchSpotifyTracksAndArtists(matchedArtistName || matchedGenre || query, 10)
      : Promise.resolve({ tracks: [], artists: [] as SimilarArtist[] }),
  ]);

  const similarArtists: SimilarArtist[] = [];
  const artistSeen = new Set<string>();
  const addArtist = (artist: SimilarArtist) => {
    const key = artist.name.trim().toLowerCase();
    if (!key || artistSeen.has(key)) return;
    artistSeen.add(key);
    similarArtists.push(artist);
  };

  const similarSongs: SimilarSong[] = [];
  const songSeen = new Set<string>();
  const addSong = (song: SimilarSong) => {
    const key = `${song.title.toLowerCase().trim()}::${song.artist.toLowerCase().trim()}`;
    if (!song.title.trim() || songSeen.has(key)) return;
    // Skip exact searched song itself if matched
    if (
      matchedTrackName &&
      song.title.toLowerCase().trim() === matchedTrackName.toLowerCase().trim() &&
      song.artist.toLowerCase().includes(matchedArtistName.toLowerCase().split(" ")[0] || "___")
    ) {
      return;
    }
    songSeen.add(key);
    similarSongs.push(song);
  };

  // Same-genre artists & songs (iTunes)
  if (genreItunesRes.status === "fulfilled") {
    for (const item of genreItunesRes.value) {
      const artwork = item.artworkUrl100?.replace("100x100bb", "300x300bb") || null;
      if (item.artistName) {
        addArtist({
          id: `itunes-artist:${item.artistId || item.artistName}`,
          name: item.artistName,
          genre: item.primaryGenreName,
          artworkUrl: artwork,
          source: "itunes",
        });
      }
      if (item.trackName && item.artistName) {
        addSong({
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

  // More top tracks by matched artist
  if (artistTopRes.status === "fulfilled") {
    for (const item of artistTopRes.value) {
      const artwork = item.artworkUrl100?.replace("100x100bb", "300x300bb") || null;
      if (item.trackName && item.artistName) {
        addSong({
          id: `itunes-top:${item.trackId || item.trackName}`,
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

  // Optional Spotify results (strictly limit <= 10)
  if (spotifyRes.status === "fulfilled") {
    for (const a of spotifyRes.value.artists) addArtist(a);
    for (const t of spotifyRes.value.tracks) {
      addSong({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        artworkUrl: t.thumbnailUrl,
        durationSec: t.durationSec,
        source: "spotify",
        track: t,
      });
    }
  }

  // Ad-free Audius alternatives
  if (audiusRes.status === "fulfilled") {
    for (const tr of audiusRes.value.slice(0, 6)) {
      addSong({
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

  // Related 1-tap refinement search chips
  const relatedQueries: string[] = [];
  if (matchedArtistName) {
    relatedQueries.push(`${matchedArtistName} latest hits`);
    relatedQueries.push(`${matchedArtistName} best songs`);
  }
  if (matchedTrackName) {
    relatedQueries.push(`${matchedTrackName} acoustic`);
    relatedQueries.push(`Songs like ${matchedTrackName}`);
  } else if (query) {
    relatedQueries.push(`${query} acoustic`);
    relatedQueries.push(`${query} official audio`);
  }
  if (matchedGenre) {
    relatedQueries.push(`Top ${matchedGenre} songs`);
  }

  const payload: SimilarResponse = {
    matchedArtist: matchedArtistName || undefined,
    matchedGenre: matchedGenre || undefined,
    similarArtists: similarArtists.slice(0, 12),
    similarSongs: similarSongs.slice(0, 12),
    relatedQueries: Array.from(new Set(relatedQueries)).slice(0, 6),
  };

  similarCache.set(cacheKey, {
    payload,
    expiresAt: Date.now() + SIMILAR_CACHE_TTL_MS,
  });

  if (similarCache.size > 200) {
    const oldestKey = similarCache.keys().next().value;
    if (oldestKey) similarCache.delete(oldestKey);
  }

  return NextResponse.json(payload);
}
