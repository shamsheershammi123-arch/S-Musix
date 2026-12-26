import { serverFetch } from "@/lib/server-fetch";
import type { UnifiedTrack } from "@/types/music";
import { decodeHtmlEntities, parseIsoDuration } from "@/lib/format";

export const AUDIUS_APP_NAME = "S-Musix";
export const AUDIUS_HOSTS = [
  "https://discoveryprovider.audius.co",
  "https://api.audius.co",
  "https://discoveryprovider2.audius.co",
];
export const AUDIUS_API_BASE = `${AUDIUS_HOSTS[0]}/v1`;

export async function fetchAudiusJson<T>(
  pathAndQuery: string,
  revalidate = 300
): Promise<{ data: T; host: string }> {
  let lastError: unknown = null;
  for (const host of AUDIUS_HOSTS) {
    try {
      const res = await fetchWithTimeout(
        `${host}/v1${pathAndQuery}`,
        {
          headers: { Accept: "application/json" },
          next: { revalidate },
        },
        7000
      );
      if (!res.ok) {
        lastError = new Error(`Audius host ${host} returned ${res.status}`);
        continue;
      }
      const data = (await res.json()) as T;
      return { data, host };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All Audius API hosts failed");
}

export interface AudiusTrackRaw {
  id: string;
  title?: string;
  genre?: string;
  duration?: number;
  play_count?: number;
  favorite_count?: number;
  is_stream_gated?: boolean;
  artwork?: {
    "150x150"?: string;
    "480x480"?: string;
    "1000x1000"?: string;
  } | null;
  user?: {
    name?: string;
    handle?: string;
  } | null;
}

export function normalizeAudiusTrack(
  raw: AudiusTrackRaw,
  host = AUDIUS_HOSTS[0]
): UnifiedTrack | null {
  if (!raw?.id || raw.is_stream_gated) return null;
  const thumb =
    raw.artwork?.["480x480"] ||
    raw.artwork?.["1000x1000"] ||
    raw.artwork?.["150x150"] ||
    null;

  return {
    id: `audius:${raw.id}`,
    source: "audius",
    externalId: raw.id,
    title: raw.title?.trim() || "Untitled Track",
    artist: raw.user?.name?.trim() || raw.user?.handle?.trim() || "Unknown Artist",
    album: raw.genre || "Audius",
    thumbnailUrl: thumb,
    durationSec: typeof raw.duration === "number" ? Math.round(raw.duration) : 0,
    streamUrl: `${host}/v1/tracks/${encodeURIComponent(raw.id)}/stream?app_name=${AUDIUS_APP_NAME}`,
    isLive: false,
    genre: raw.genre || undefined,
    playCount: raw.play_count,
    favoriteCount: raw.favorite_count,
  };
}

export interface RadioStationRaw {
  stationuuid: string;
  name?: string;
  url?: string;
  url_resolved?: string;
  favicon?: string;
  tags?: string;
  country?: string;
  countrycode?: string;
  votes?: number;
  codec?: string;
  bitrate?: number;
  lastcheckok?: number;
  hls?: number;
}

export function normalizeRadioStation(raw: RadioStationRaw): UnifiedTrack | null {
  if (!raw?.stationuuid) return null;
  const streamUrl = (raw.url_resolved || raw.url || "").trim();
  if (!streamUrl || !/^https?:\/\//i.test(streamUrl)) return null;
  if (raw.hls === 1) return null;

  const cleanTags = (raw.tags || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join(", ");

  const favicon =
    raw.favicon && /^https?:\/\//i.test(raw.favicon.trim())
      ? raw.favicon.trim()
      : null;

  return {
    id: `radio:${raw.stationuuid}`,
    source: "radio",
    externalId: raw.stationuuid,
    title: (raw.name || "Live Radio Station").replace(/\s+/g, " ").trim(),
    artist: raw.country || cleanTags || "Internet Radio",
    album: cleanTags || "Live Radio",
    thumbnailUrl: favicon,
    durationSec: 0,
    streamUrl,
    isLive: true,
    country: raw.country || undefined,
    countryCode: raw.countrycode || undefined,
    tags: cleanTags || undefined,
    bitrate: raw.bitrate || undefined,
    codec: raw.codec || undefined,
    favoriteCount: raw.votes,
  };
}

export interface YouTubeVideoRaw {
  id: string;
  snippet?: {
    title?: string;
    channelId?: string;
    channelTitle?: string;
    publishedAt?: string;
    thumbnails?: {
      maxres?: { url?: string };
      standard?: { url?: string };
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
  contentDetails?: {
    duration?: string;
  };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
  };
}

export function normalizeYouTubeVideo(raw: YouTubeVideoRaw): UnifiedTrack | null {
  if (!raw?.id || !raw.snippet) return null;
  const thumbs = raw.snippet.thumbnails;
  const thumbnailUrl =
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.standard?.url ||
    thumbs?.maxres?.url ||
    thumbs?.default?.url ||
    `https://i.ytimg.com/vi/${raw.id}/hqdefault.jpg`;

  return {
    id: `youtube:${raw.id}`,
    source: "youtube",
    externalId: raw.id,
    title: decodeHtmlEntities(raw.snippet.title || "YouTube Track"),
    artist: decodeHtmlEntities(raw.snippet.channelTitle || "YouTube Artist"),
    album: "New Releases",
    thumbnailUrl,
    durationSec: parseIsoDuration(raw.contentDetails?.duration),
    streamUrl: `https://www.youtube.com/watch?v=${raw.id}`,
    isLive: false,
    viewCount: raw.statistics?.viewCount ? Number(raw.statistics.viewCount) : undefined,
    favoriteCount: raw.statistics?.likeCount ? Number(raw.statistics.likeCount) : undefined,
    createdAt: raw.snippet.publishedAt,
    channelId: raw.snippet.channelId || undefined,
  };
}

export function isYouTubeKeyConfigured(): boolean {
  const key = process.env.YOUTUBE_API_KEY?.trim() || "";
  if (!key) return false;
  const lower = key.toLowerCase();
  if (
    lower.includes("your-youtube") ||
    lower.includes("your_youtube") ||
    lower.includes("placeholder") ||
    lower === "changeme" ||
    key.length < 20
  ) {
    return false;
  }
  return true;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit & { next?: { revalidate?: number } } = {},
  timeoutMs = 10000
): Promise<Response> {
  return serverFetch(url, init, { timeoutMs, retries: 1 });
}
