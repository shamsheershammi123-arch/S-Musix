import { fetchWithTimeout } from "@/lib/api-clients";
import type { SimilarArtist, UnifiedTrack } from "@/types/music";

let cachedToken: { token: string; expiresAt: number } | null = null;

export function isSpotifyApiConfigured(): boolean {
  const id = process.env.SPOTIFY_CLIENT_ID?.trim() || "";
  const secret = process.env.SPOTIFY_CLIENT_SECRET?.trim() || "";
  if (!id || !secret) return false;
  if (id.toLowerCase().includes("your-") || secret.toLowerCase().includes("your-")) {
    return false;
  }
  return true;
}

async function getSpotifyAccessToken(): Promise<string | null> {
  if (!isSpotifyApiConfigured()) return null;
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) {
    return cachedToken.token;
  }

  const id = process.env.SPOTIFY_CLIENT_ID!.trim();
  const secret = process.env.SPOTIFY_CLIENT_SECRET!.trim();
  const creds = Buffer.from(`${id}:${secret}`).toString("base64");

  const res = await fetchWithTimeout(
    "https://accounts.spotify.com/api/token",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${creds}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    },
    8000
  );

  if (!res.ok) {
    console.error("[spotify-api] Token fetch failed with status:", res.status);
    return null;
  }

  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) return null;
  cachedToken = {
    token: json.access_token,
    expiresAt: Date.now() + Math.max(60, (json.expires_in || 3600) - 60) * 1000,
  };
  return cachedToken.token;
}

interface SpotifyTrackRaw {
  id?: string;
  name?: string;
  duration_ms?: number;
  external_urls?: { spotify?: string };
  album?: {
    name?: string;
    images?: Array<{ url?: string; width?: number }>;
  };
  artists?: Array<{ name?: string }>;
}

interface SpotifyArtistRaw {
  id?: string;
  name?: string;
  genres?: string[];
  images?: Array<{ url?: string; width?: number }>;
}

function normalizeSpotifyTrack(raw: SpotifyTrackRaw): UnifiedTrack | null {
  if (!raw?.id || !raw.name) return null;
  const thumb = raw.album?.images?.[0]?.url || raw.album?.images?.[1]?.url || null;
  const artist = (raw.artists || [])
    .map((a) => a.name?.trim())
    .filter(Boolean)
    .join(", ");

  return {
    id: `spotify:${raw.id}`,
    source: "spotify",
    externalId: raw.id,
    title: raw.name.trim(),
    artist: artist || "Unknown Artist",
    album: raw.album?.name?.trim() || "Spotify",
    thumbnailUrl: thumb,
    durationSec: raw.duration_ms ? Math.round(raw.duration_ms / 1000) : 0,
    streamUrl: raw.external_urls?.spotify || `https://open.spotify.com/track/${raw.id}`,
    isLive: false,
  };
}

/**
 * Calls Spotify Web API GET /v1/search strictly with limit <= 10.
 * Never calls deprecated /v1/recommendations or /v1/artists/{id}/related-artists.
 */
export async function searchSpotifyTracks(query: string, limit = 10): Promise<UnifiedTrack[]> {
  if (!query.trim() || !isSpotifyApiConfigured()) return [];
  const token = await getSpotifyAccessToken();
  if (!token) return [];

  const safeLimit = Math.min(10, Math.max(1, limit));
  const url = new URL("https://api.spotify.com/v1/search");
  url.searchParams.set("q", query.trim());
  url.searchParams.set("type", "track");
  url.searchParams.set("limit", String(safeLimit));

  const res = await fetchWithTimeout(
    url.toString(),
    { headers: { Authorization: `Bearer ${token}` } },
    8000
  );
  if (!res.ok) return [];

  const json = (await res.json()) as { tracks?: { items?: SpotifyTrackRaw[] } };
  return (json.tracks?.items || [])
    .map(normalizeSpotifyTrack)
    .filter((t): t is UnifiedTrack => t !== null);
}

export async function searchSpotifyTracksAndArtists(
  query: string,
  limit = 10
): Promise<{ tracks: UnifiedTrack[]; artists: SimilarArtist[] }> {
  if (!query.trim() || !isSpotifyApiConfigured()) {
    return { tracks: [], artists: [] };
  }
  const token = await getSpotifyAccessToken();
  if (!token) return { tracks: [], artists: [] };

  const safeLimit = Math.min(10, Math.max(1, limit));
  const url = new URL("https://api.spotify.com/v1/search");
  url.searchParams.set("q", query.trim());
  url.searchParams.set("type", "track,artist");
  url.searchParams.set("limit", String(safeLimit));

  const res = await fetchWithTimeout(
    url.toString(),
    { headers: { Authorization: `Bearer ${token}` } },
    8000
  );
  if (!res.ok) return { tracks: [], artists: [] };

  const json = (await res.json()) as {
    tracks?: { items?: SpotifyTrackRaw[] };
    artists?: { items?: SpotifyArtistRaw[] };
  };

  const tracks = (json.tracks?.items || [])
    .map(normalizeSpotifyTrack)
    .filter((t): t is UnifiedTrack => t !== null);

  const artists: SimilarArtist[] = (json.artists?.items || [])
    .filter((a) => Boolean(a?.id && a?.name))
    .map((a) => ({
      id: `spotify-artist:${a.id}`,
      name: a.name!.trim(),
      genre: a.genres?.[0] || undefined,
      artworkUrl: a.images?.[0]?.url || a.images?.[1]?.url || null,
      source: "spotify" as const,
    }));

  return { tracks, artists };
}
