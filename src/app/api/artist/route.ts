import { NextResponse, type NextRequest } from "next/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  fetchWithTimeout,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";
import { normalizeTrackDedupeKey } from "@/lib/track-match";
import type {
  AlbumSummary,
  ArtistDetailResponse,
  SimilarArtist,
  UnifiedTrack,
} from "@/types/music";

const ARTIST_CACHE_TTL_MS = 30 * 60 * 1000;
const artistCache = new Map<string, { payload: ArtistDetailResponse; expiresAt: number }>();

interface ITunesEntry {
  wrapperType?: string;
  artistId?: number;
  collectionId?: number;
  trackId?: number;
  artistName?: string;
  collectionName?: string;
  trackName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackCount?: number;
  trackTimeMillis?: number;
  collectionType?: string;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const name = searchParams.get("name")?.trim() || "";
  const idParam = searchParams.get("id")?.trim() || "";
  const rawCountry = (searchParams.get("country") || "IN").toUpperCase();
  const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "IN";

  if (!name && !idParam) {
    return NextResponse.json({ error: "Artist name or id is required." }, { status: 400 });
  }

  const cacheKey = `${country}:${idParam}:${name.toLowerCase()}`;
  const cached = artistCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload);
  }

  // Step 1: Identify iTunes artist ID, canonical name, genre
  let artistId = /^\d+$/.test(idParam) ? idParam : "";
  let canonicalName = name;
  let genre = "";
  let artworkUrl: string | null = null;

  if (!artistId && name) {
    try {
      const searchUrl = new URL("https://itunes.apple.com/search");
      searchUrl.searchParams.set("term", name);
      searchUrl.searchParams.set("media", "music");
      searchUrl.searchParams.set("entity", "musicArtist");
      searchUrl.searchParams.set("country", country);
      searchUrl.searchParams.set("limit", "5");

      const res = await fetchWithTimeout(searchUrl.toString(), { next: { revalidate: 1800 } }, 7000);
      if (res.ok) {
        const json = (await res.json()) as { results?: ITunesEntry[] };
        const items = json.results || [];
        const exact = items.find(
          (i) => i.artistName?.toLowerCase() === name.toLowerCase()
        );
        const match = exact || items[0];
        if (match?.artistId) {
          artistId = String(match.artistId);
          canonicalName = match.artistName || canonicalName;
          genre = match.primaryGenreName || "";
        }
      }
    } catch {
      // non-fatal
    }
  }

  // Step 2: Parallel fetch top songs, albums, Audius tracks, and genre peers (0 YouTube quota)
  const [songsRes, albumsRes, audiusRes, genrePeersRes] = await Promise.allSettled([
    artistId
      ? (async () => {
          const url = new URL("https://itunes.apple.com/lookup");
          url.searchParams.set("id", artistId);
          url.searchParams.set("entity", "song");
          url.searchParams.set("country", country);
          url.searchParams.set("limit", "25");
          const res = await fetchWithTimeout(url.toString(), { next: { revalidate: 1800 } }, 7000);
          if (!res.ok) return [] as ITunesEntry[];
          const json = (await res.json()) as { results?: ITunesEntry[] };
          return json.results || [];
        })()
      : (async () => {
          const url = new URL("https://itunes.apple.com/search");
          url.searchParams.set("term", canonicalName);
          url.searchParams.set("media", "music");
          url.searchParams.set("entity", "song");
          url.searchParams.set("country", country);
          url.searchParams.set("limit", "20");
          const res = await fetchWithTimeout(url.toString(), { next: { revalidate: 1800 } }, 7000);
          if (!res.ok) return [] as ITunesEntry[];
          const json = (await res.json()) as { results?: ITunesEntry[] };
          return json.results || [];
        })(),
    artistId
      ? (async () => {
          const url = new URL("https://itunes.apple.com/lookup");
          url.searchParams.set("id", artistId);
          url.searchParams.set("entity", "album");
          url.searchParams.set("country", country);
          url.searchParams.set("limit", "16");
          const res = await fetchWithTimeout(url.toString(), { next: { revalidate: 1800 } }, 7000);
          if (!res.ok) return [] as ITunesEntry[];
          const json = (await res.json()) as { results?: ITunesEntry[] };
          return json.results || [];
        })()
      : (async () => {
          const url = new URL("https://itunes.apple.com/search");
          url.searchParams.set("term", canonicalName);
          url.searchParams.set("media", "music");
          url.searchParams.set("entity", "album");
          url.searchParams.set("country", country);
          url.searchParams.set("limit", "12");
          const res = await fetchWithTimeout(url.toString(), { next: { revalidate: 1800 } }, 7000);
          if (!res.ok) return [] as ITunesEntry[];
          const json = (await res.json()) as { results?: ITunesEntry[] };
          return json.results || [];
        })(),
    (async () => {
      const params = new URLSearchParams({
        query: canonicalName,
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
      const url = new URL("https://itunes.apple.com/search");
      url.searchParams.set("term", genre || canonicalName);
      url.searchParams.set("media", "music");
      url.searchParams.set("entity", "song");
      url.searchParams.set("country", country);
      url.searchParams.set("limit", "20");
      const res = await fetchWithTimeout(url.toString(), { next: { revalidate: 1800 } }, 7000);
      if (!res.ok) return [] as ITunesEntry[];
      const json = (await res.json()) as { results?: ITunesEntry[] };
      return json.results || [];
    })(),
  ]);

  const topSongs: UnifiedTrack[] = [];
  const songSeen = new Set<string>();
  const addSong = (tr: UnifiedTrack) => {
    const dk = normalizeTrackDedupeKey(tr.title, tr.artist);
    if (songSeen.has(dk)) return;
    songSeen.add(dk);
    topSongs.push(tr);
  };

  if (songsRes.status === "fulfilled") {
    for (const item of songsRes.value) {
      if (item.wrapperType === "artist" && item.artistName) {
        canonicalName = item.artistName;
        genre = item.primaryGenreName || genre;
        continue;
      }
      if (!item.trackName || !item.artistName) continue;
      const art = item.artworkUrl100?.replace("100x100bb", "500x500bb") || null;
      if (!artworkUrl && art) artworkUrl = art;
      if (!genre && item.primaryGenreName) genre = item.primaryGenreName;
      const idStr = String(item.trackId || `${item.trackName}-${item.artistName}`);
      addSong({
        id: `itunes:${idStr}`,
        source: "audius",
        externalId: `itunes-${idStr}`,
        title: item.trackName,
        artist: item.artistName,
        album: item.collectionName || "",
        thumbnailUrl: art,
        durationSec: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 0,
        streamUrl: "",
        isLive: false,
        genre: item.primaryGenreName,
        albumId: item.collectionId ? String(item.collectionId) : undefined,
        artistId: item.artistId ? String(item.artistId) : artistId || undefined,
        needsResolve: true,
        catalogSource: "itunes",
      });
    }
  }

  // Include matching Audius tracks if user clicked an indie/Audius artist
  if (audiusRes.status === "fulfilled") {
    for (const tr of audiusRes.value) {
      if (!artworkUrl && tr.thumbnailUrl) artworkUrl = tr.thumbnailUrl;
      if (
        topSongs.length < 8 ||
        tr.artist.toLowerCase().includes(canonicalName.toLowerCase().split(" ")[0] || "")
      ) {
        addSong(tr);
      }
    }
  }

  const albums: AlbumSummary[] = [];
  const albumSeen = new Set<string>();
  if (albumsRes.status === "fulfilled") {
    for (const item of albumsRes.value) {
      if (item.wrapperType !== "collection" || !item.collectionId || !item.collectionName) {
        continue;
      }
      const key = item.collectionName.toLowerCase();
      if (albumSeen.has(key)) continue;
      albumSeen.add(key);
      const art = item.artworkUrl100?.replace("100x100bb", "500x500bb") || null;
      if (!artworkUrl && art) artworkUrl = art;
      const releaseYear = item.releaseDate ? Number(item.releaseDate.slice(0, 4)) : undefined;
      albums.push({
        id: String(item.collectionId),
        title: item.collectionName,
        artist: item.artistName || canonicalName,
        artistId: item.artistId ? String(item.artistId) : artistId || undefined,
        artworkUrl: art,
        releaseYear: releaseYear && Number.isFinite(releaseYear) ? releaseYear : undefined,
        trackCount: item.trackCount,
        genre: item.primaryGenreName,
      });
    }
  }

  const similarArtists: SimilarArtist[] = [];
  const artistSeen = new Set<string>([canonicalName.toLowerCase()]);
  if (genrePeersRes.status === "fulfilled") {
    for (const item of genrePeersRes.value) {
      if (!item.artistName) continue;
      const low = item.artistName.toLowerCase();
      if (artistSeen.has(low)) continue;
      artistSeen.add(low);
      similarArtists.push({
        id: `itunes-artist:${item.artistId || item.artistName}`,
        name: item.artistName,
        genre: item.primaryGenreName,
        artworkUrl: item.artworkUrl100?.replace("100x100bb", "300x300bb") || null,
        source: "itunes",
      });
      if (similarArtists.length >= 10) break;
    }
  }

  const payload: ArtistDetailResponse = {
    artist: {
      id: artistId || undefined,
      name: canonicalName || "Artist",
      genre: genre || undefined,
      artworkUrl,
    },
    topSongs: topSongs.slice(0, 20),
    albums: albums.slice(0, 14),
    similarArtists,
  };

  artistCache.set(cacheKey, { payload, expiresAt: Date.now() + ARTIST_CACHE_TTL_MS });
  if (artistCache.size > 200) {
    const oldest = artistCache.keys().next().value;
    if (oldest) artistCache.delete(oldest);
  }

  return NextResponse.json(payload);
}
