export type SpotifyEmbedType = "playlist" | "album";

export interface SpotifyEmbedRow {
  id: string;
  user_id: string;
  title: string;
  spotify_id: string;
  spotify_type: SpotifyEmbedType;
  original_url: string;
  created_at: string;
}

export interface ParsedSpotifyLink {
  spotifyType: SpotifyEmbedType;
  spotifyId: string;
  normalizedUrl: string;
}

const SPOTIFY_ID_REGEX = /^[A-Za-z0-9]{10,40}$/;

/**
 * Parses Spotify playlist/album links across standard web URLs, /intl-xx/ URLs,
 * /embed/ URLs, URLs with ?si=... query strings, and spotify:playlist:... URIs.
 */
export function parseSpotifyUrl(rawInput: string): ParsedSpotifyLink | null {
  const input = rawInput.trim();
  if (!input) return null;

  // Handle Spotify URI format: spotify:playlist:ID or spotify:album:ID
  const uriMatch = input.match(/^spotify:(playlist|album):([A-Za-z0-9]+)$/i);
  if (uriMatch) {
    const spotifyType = uriMatch[1].toLowerCase() as SpotifyEmbedType;
    const spotifyId = uriMatch[2];
    if (!SPOTIFY_ID_REGEX.test(spotifyId)) return null;
    return {
      spotifyType,
      spotifyId,
      normalizedUrl: `https://open.spotify.com/${spotifyType}/${spotifyId}`,
    };
  }

  // Handle web URLs (allow missing protocol like open.spotify.com/playlist/...)
  const candidate = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "open.spotify.com" && host !== "play.spotify.com") {
    return null;
  }

  // Path segments can look like:
  // /playlist/{id}
  // /intl-en/playlist/{id}
  // /embed/playlist/{id}
  // /embed/intl-en/album/{id}
  const segments = parsed.pathname.split("/").filter(Boolean);
  const filtered = segments.filter(
    (seg) => seg.toLowerCase() !== "embed" && !/^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(seg)
  );

  if (filtered.length < 2) return null;

  const typeRaw = filtered[0].toLowerCase();
  if (typeRaw !== "playlist" && typeRaw !== "album") return null;

  const spotifyId = filtered[1];
  if (!SPOTIFY_ID_REGEX.test(spotifyId)) return null;

  const spotifyType = typeRaw as SpotifyEmbedType;
  return {
    spotifyType,
    spotifyId,
    normalizedUrl: `https://open.spotify.com/${spotifyType}/${spotifyId}`,
  };
}

export function buildSpotifyEmbedUrl(type: SpotifyEmbedType, id: string): string {
  const safeType = type === "album" ? "album" : "playlist";
  return `https://open.spotify.com/embed/${safeType}/${encodeURIComponent(id)}?utm_source=generator&theme=0`;
}
