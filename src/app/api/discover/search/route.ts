import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  AUDIUS_APP_NAME,
  fetchAudiusJson,
  isYouTubeKeyConfigured,
  normalizeAudiusTrack,
  normalizeYouTubeVideo,
  type AudiusTrackRaw,
  type YouTubeVideoRaw,
} from "@/lib/api-clients";
import { cleanTrackSeed, serverFetch } from "@/lib/server-fetch";
import { isSpotifyApiConfigured, searchSpotifyTracks } from "@/lib/spotify-api";
import { normalizeTrackDedupeKey } from "@/lib/track-match";
import type {
  AlbumSummary,
  DiscoverSearchResponse,
  SimilarArtist,
  UnifiedTrack,
  UploadedTrackRow,
} from "@/types/music";

interface ITunesCatalogEntry {
  wrapperType?: string;
  artistId?: number;
  artistName?: string;
  collectionId?: number;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackCount?: number;
}

const YT_DISCOVER_CACHE_TTL_MS = 30 * 60 * 1000;
const ytDiscoverCache = new Map<string, { tracks: UnifiedTrack[]; expiresAt: number }>();

async function searchYouTubeAudio(query: string): Promise<UnifiedTrack[]> {
  const key = query.trim().toLowerCase();
  const cached = ytDiscoverCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.tracks;
  }

  // Check Supabase track_match_cache first for 0-quota instant hits
  const cachedMatches: UnifiedTrack[] = [];
  try {
    const supabase = await createClient();
    const pattern = `%${query.replace(/[%_,]/g, "")}%`;
    const { data } = await supabase
      .from("track_match_cache")
      .select("youtube_id, audius_title, audius_artist, audius_thumbnail_url, audius_stream_url, matched")
      .or(`audius_title.ilike.${pattern},audius_artist.ilike.${pattern}`)
      .limit(5);

    for (const row of data || []) {
      if (row.youtube_id && row.audius_title) {
        cachedMatches.push({
          id: `youtube:${row.youtube_id}`,
          source: "youtube",
          externalId: row.youtube_id,
          title: row.audius_title,
          artist: row.audius_artist || "YouTube",
          album: "YouTube Audio",
          thumbnailUrl: row.audius_thumbnail_url || `https://i.ytimg.com/vi/${row.youtube_id}/hqdefault.jpg`,
          durationSec: 0,
          streamUrl: `https://www.youtube.com/watch?v=${row.youtube_id}`,
          isLive: false,
        });
      }
    }
  } catch {
    // non-fatal
  }

  if (!isYouTubeKeyConfigured()) {
    return cachedMatches;
  }

  // ONE quota-guarded search.list call (videoCategoryId=10, official audio, maxResults=10, 15s timeout)
  const apiKey = process.env.YOUTUBE_API_KEY!.trim();
  const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
  searchUrl.searchParams.set("part", "snippet");
  searchUrl.searchParams.set("type", "video");
  searchUrl.searchParams.set("videoCategoryId", "10");
  searchUrl.searchParams.set("maxResults", "10");
  searchUrl.searchParams.set("q", `${query} official audio`);
  searchUrl.searchParams.set("key", apiKey);

  const searchRes = await serverFetch(
    searchUrl.toString(),
    { next: { revalidate: 1800 } },
    { timeoutMs: 10000, retries: 1, label: "discover/youtube" }
  );

  if (!searchRes.ok) {
    const errBody = await searchRes.json().catch(() => null);
    console.error("[/api/discover/search] YouTube error:", {
      status: searchRes.status,
      query,
      message: errBody?.error?.message,
    });
    return cachedMatches;
  }

  const searchJson = (await searchRes.json()) as {
    items?: Array<{ id?: { videoId?: string }; snippet?: YouTubeVideoRaw["snippet"] }>;
  };

  const snippetTracks = (searchJson.items || [])
    .filter((i) => i.id?.videoId && i.snippet)
    .map((i) => normalizeYouTubeVideo({ id: i.id!.videoId!, snippet: i.snippet }))
    .filter((t): t is UnifiedTrack => t !== null);

  // Merge any cached hits & dedupe by video id
  const seen = new Set<string>();
  const combined = [...snippetTracks, ...cachedMatches].filter((t) => {
    if (seen.has(t.externalId)) return false;
    seen.add(t.externalId);
    return true;
  });

  ytDiscoverCache.set(key, {
    tracks: combined,
    expiresAt: Date.now() + YT_DISCOVER_CACHE_TTL_MS,
  });

  return combined;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() || "";
  const rawSource = (searchParams.get("source") || "all").toLowerCase();
  const source: DiscoverSearchResponse["source"] =
    rawSource === "audius" ||
    rawSource === "spotify" ||
    rawSource === "youtube" ||
    rawSource === "cloud"
      ? rawSource
      : "all";

  const spotifyConfigured = isSpotifyApiConfigured();
  const youtubeConfigured = isYouTubeKeyConfigured();

  if (!query) {
    return NextResponse.json({
      query: "",
      source,
      tracks: [],
      counts: { all: 0, audius: 0, spotify: 0, youtube: 0, cloud: 0 },
      spotifyConfigured,
      youtubeConfigured,
      cloudAuthenticated: false,
    } satisfies DiscoverSearchResponse);
  }

  let cloudAuthenticated = false;
  const warnings: string[] = [];

  const [audiusRes, cloudRes, spotifyRes, youtubeRes, itunesCatalogRes] = await Promise.allSettled([
    // 1. Audius (always queried)
    (async () => {
      const params = new URLSearchParams({
        query,
        limit: "15",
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
    // 2. My Cloud (logged-in user's uploaded_tracks filtered by title/artist)
    (async () => {
      const supabase = await createClient();
      const { data: claimsData } = await supabase.auth.getClaims();
      const userId = claimsData?.claims?.sub;
      if (!userId) return [] as UnifiedTrack[];
      cloudAuthenticated = true;

      const pattern = `%${query.replace(/[%_,]/g, "")}%`;
      const { data, error } = await supabase
        .from("uploaded_tracks")
        .select("*")
        .or(`title.ilike.${pattern},artist.ilike.${pattern},album.ilike.${pattern}`)
        .order("created_at", { ascending: false })
        .limit(15);

      if (error || !data) return [] as UnifiedTrack[];
      const rows = data as UploadedTrackRow[];

      const coverPaths = rows
        .map((r) => (r.cover_url?.startsWith("cover:") ? r.cover_url.slice(6) : null))
        .filter((p): p is string => Boolean(p));

      const signedCovers: Record<string, string> = {};
      if (coverPaths.length > 0) {
        const { data: signed } = await supabase.storage
          .from("user-tracks")
          .createSignedUrls(coverPaths, 3600);
        for (const item of signed || []) {
          if (item.path && item.signedUrl) signedCovers[item.path] = item.signedUrl;
        }
      }

      return rows.map((row): UnifiedTrack => {
        const coverPath = row.cover_url?.startsWith("cover:") ? row.cover_url.slice(6) : null;
        return {
          id: `upload:${row.id}`,
          source: "upload",
          externalId: row.id,
          title: row.title,
          artist: row.artist || "Unknown Artist",
          album: row.album || "My Cloud",
          thumbnailUrl:
            coverPath && signedCovers[coverPath]
              ? signedCovers[coverPath]
              : row.cover_url && !row.cover_url.startsWith("cover:")
                ? row.cover_url
                : null,
          durationSec: row.duration_sec || 0,
          streamUrl: "",
          storagePath: row.storage_path,
          coverPath,
          fileSizeBytes: row.file_size_bytes,
          isLive: false,
        };
      });
    })(),
    // 3. Spotify (optional — limit <= 10)
    spotifyConfigured ? searchSpotifyTracks(query, 10) : Promise.resolve([] as UnifiedTrack[]),
    // 4. YouTube (cache + single quota-guarded official audio search)
    searchYouTubeAudio(query),
    // 5. Structured Artists & Albums via free iTunes Search (0 YouTube quota)
    (async () => {
      const url = new URL("https://itunes.apple.com/search");
      url.searchParams.set("term", cleanTrackSeed(query, 40) || query);
      url.searchParams.set("media", "music");
      url.searchParams.set("entity", "musicArtist,album");
      url.searchParams.set("country", "IN");
      url.searchParams.set("limit", "12");
      const res = await serverFetch(
        url.toString(),
        { next: { revalidate: 1800 } },
        { timeoutMs: 8000, retries: 1, label: "discover/itunes" }
      );
      if (!res.ok) return [] as ITunesCatalogEntry[];
      const json = (await res.json()) as { results?: ITunesCatalogEntry[] };
      return json.results || [];
    })(),
  ]);

  const audiusTracks = audiusRes.status === "fulfilled" ? audiusRes.value : [];
  if (audiusRes.status === "rejected") warnings.push("Audius search temporarily unavailable.");

  const cloudTracks = cloudRes.status === "fulfilled" ? cloudRes.value : [];
  const spotifyTracks = spotifyRes.status === "fulfilled" ? spotifyRes.value : [];
  const youtubeTracks = youtubeRes.status === "fulfilled" ? youtubeRes.value : [];
  if (youtubeRes.status === "rejected") warnings.push("YouTube audio search timed out.");

  const artists: SimilarArtist[] = [];
  const albums: AlbumSummary[] = [];
  const artistSeen = new Set<string>();
  const albumSeen = new Set<string>();
  if (itunesCatalogRes.status === "fulfilled") {
    for (const item of itunesCatalogRes.value) {
      const art = item.artworkUrl100?.replace("100x100bb", "400x400bb") || null;
      if (item.wrapperType === "artist" && item.artistName) {
        const key = item.artistName.toLowerCase();
        if (!artistSeen.has(key)) {
          artistSeen.add(key);
          artists.push({
            id: `itunes-artist:${item.artistId || item.artistName}`,
            name: item.artistName,
            genre: item.primaryGenreName,
            artworkUrl: art,
            source: "itunes",
          });
        }
      } else if (item.wrapperType === "collection" && item.collectionId && item.collectionName) {
        const key = `${item.collectionName.toLowerCase()}::${(item.artistName || "").toLowerCase()}`;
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
            artworkUrl: art,
            releaseYear: releaseYear && Number.isFinite(releaseYear) ? releaseYear : undefined,
            trackCount: item.trackCount,
            genre: item.primaryGenreName,
          });
        }
      }
    }
  }

  // Deduplicate near-identical tracks inside the combined `all` view while preserving source order:
  // My Cloud -> Audius (ad-free HTML5) -> Spotify -> YouTube
  const seenKeys = new Set<string>();
  const allDeduped: UnifiedTrack[] = [];
  for (const track of [...cloudTracks, ...audiusTracks, ...spotifyTracks, ...youtubeTracks]) {
    const key = normalizeTrackDedupeKey(track.title, track.artist);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    allDeduped.push(track);
  }

  let selectedTracks: UnifiedTrack[];
  switch (source) {
    case "audius":
      selectedTracks = audiusTracks;
      break;
    case "spotify":
      selectedTracks = spotifyTracks;
      break;
    case "youtube":
      selectedTracks = youtubeTracks;
      break;
    case "cloud":
      selectedTracks = cloudTracks;
      break;
    default:
      selectedTracks = allDeduped;
  }

  return NextResponse.json({
    query,
    source,
    tracks: selectedTracks,
    artists: artists.slice(0, 6),
    albums: albums.slice(0, 6),
    counts: {
      all: allDeduped.length,
      audius: audiusTracks.length,
      spotify: spotifyTracks.length,
      youtube: youtubeTracks.length,
      cloud: cloudTracks.length,
    },
    spotifyConfigured,
    youtubeConfigured,
    cloudAuthenticated,
    warnings: warnings.length > 0 ? warnings : undefined,
  } satisfies DiscoverSearchResponse);
}
