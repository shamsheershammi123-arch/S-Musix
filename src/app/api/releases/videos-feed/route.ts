import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  isYouTubeKeyConfigured,
  normalizeYouTubeVideo,
  type YouTubeVideoRaw,
} from "@/lib/api-clients";
import { cleanTrackSeed, serverFetch, withHardTimeout } from "@/lib/server-fetch";
import { normalizeTrackDedupeKey } from "@/lib/track-match";
import {
  DEVOTIONAL_NOISE_REGEX,
  LANGUAGE_CHANNEL_MAP,
  LANGUAGE_LABELS,
  NON_MUSIC_CLIP_REGEX,
  buildTasteProfile,
  scoreVideoForTaste,
  selectChannelsForProfile,
  type TasteChannelSignal,
  type TasteLanguage,
  type TasteTrackSignal,
} from "@/lib/taste-profile";
import type { HistoryTrackRow, LikedTrackRow, UnifiedTrack } from "@/types/music";

const ALLOWED_REGIONS = new Set(["IN", "US", "GB", "KR", "JP", "GLOBAL"]);
const RSS_TTL_MS = 15 * 60 * 1000;
const CHARTS_TTL_MS = 30 * 60 * 1000;
const ARTIST_SEARCH_TTL_MS = 60 * 60 * 1000;
const VIDEO_CHANNEL_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_DAILY_DISCOVERY_SEARCHES = 25;

// In-memory server caches (safe on single Node.js host & warm serverless instances)
const rssCache = new Map<string, { videoIds: string[]; expiresAt: number }>();
const uulfCache = new Map<string, { videoIds: string[]; expiresAt: number }>();
const chartsCache = new Map<string, { tracks: UnifiedTrack[]; expiresAt: number }>();
const videoChannelCache = new Map<
  string,
  { channelId: string; channelTitle: string; expiresAt: number }
>();
const artistSearchCache = new Map<string, { tracks: UnifiedTrack[]; expiresAt: number }>();
let dailySearchBucket = { day: "", count: 0 };

interface RequestBody {
  region?: string;
  mode?: "for_you" | "charts";
  recentTracks?: TasteTrackSignal[];
  recentSearches?: string[];
  topChannels?: TasteChannelSignal[];
  inferredLanguages?: string[];
  browsedLanguages?: string[];
  filterTag?: string | null;
  excludeVideoIds?: string[];
  refreshNonce?: number;
}

function canRunDiscoverySearch(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (dailySearchBucket.day !== today) {
    dailySearchBucket = { day: today, count: 0 };
  }
  return dailySearchBucket.count < MAX_DAILY_DISCOVERY_SEARCHES;
}

function recordDiscoverySearch(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (dailySearchBucket.day !== today) {
    dailySearchBucket = { day: today, count: 0 };
  }
  dailySearchBucket.count += 1;
}

function extractYouTubeErrorMessage(errBody: unknown, status: number): string {
  const errorObj = (
    errBody as { error?: { message?: string; errors?: Array<{ reason?: string }> } }
  )?.error;
  const message = errorObj?.message?.trim();
  const reason = errorObj?.errors?.[0]?.reason;
  if (message) {
    return reason ? `${message} (${reason})` : message;
  }
  return `YouTube API responded with status ${status}`;
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = ((Math.abs(Math.floor(seed)) || 1) * 1664525 + 1013904223) >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function normalizeExcludedVideoId(raw: string): string {
  return raw.startsWith("youtube:") ? raw.slice(8) : raw;
}

async function fetchChannelRssIds(channelId: string): Promise<string[]> {
  const cached = rssCache.get(channelId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.videoIds;
  }

  try {
    const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
    const res = await serverFetch(
      url,
      {
        cache: "no-store",
        headers: {
          Accept: "application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8",
          "User-Agent": "S-Musix/1.0",
        },
      },
      { timeoutMs: 7000, retries: 1, label: "videos-feed/rss" }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const matches = Array.from(xml.matchAll(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/g));
    const videoIds = Array.from(new Set(matches.map((m) => m[1]))).slice(0, 15);
    rssCache.set(channelId, { videoIds, expiresAt: Date.now() + RSS_TTL_MS });
    return videoIds;
  } catch {
    return [];
  }
}

async function fetchUulfPlaylistIds(channelId: string, apiKey: string): Promise<string[]> {
  if (!channelId.startsWith("UC")) return [];
  const cached = uulfCache.get(channelId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.videoIds;
  }

  try {
    const playlistId = `UULF${channelId.slice(2)}`;
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    url.searchParams.set("part", "contentDetails");
    url.searchParams.set("maxResults", "12");
    url.searchParams.set("playlistId", playlistId);
    url.searchParams.set("key", apiKey);

    const res = await serverFetch(
      url.toString(),
      { next: { revalidate: 900 } },
      { timeoutMs: 8000, retries: 1, label: "videos-feed/uulf" }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      items?: Array<{ contentDetails?: { videoId?: string } }>;
    };
    const videoIds = (json.items || [])
      .map((i) => i.contentDetails?.videoId)
      .filter((id): id is string => Boolean(id && /^[A-Za-z0-9_-]{11}$/.test(id)));
    uulfCache.set(channelId, { videoIds, expiresAt: Date.now() + RSS_TTL_MS });
    return videoIds;
  } catch {
    return [];
  }
}

async function hydrateVideosByIds(
  ids: string[],
  apiKey: string
): Promise<UnifiedTrack[]> {
  const uniqueIds = Array.from(
    new Set(ids.filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id)))
  ).slice(0, 50);
  if (uniqueIds.length === 0) return [];

  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet,contentDetails,statistics");
  url.searchParams.set("id", uniqueIds.join(","));
  url.searchParams.set("key", apiKey);

  const res = await serverFetch(
    url.toString(),
    { next: { revalidate: 900 } },
    { timeoutMs: 9000, retries: 1, label: "videos-feed/hydrate" }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    console.error("[/api/releases/videos-feed] videos.list hydrate error:", {
      status: res.status,
      reason: extractYouTubeErrorMessage(errBody, res.status),
    });
    return [];
  }

  const json = (await res.json()) as { items?: YouTubeVideoRaw[] };
  return (json.items || [])
    .map(normalizeYouTubeVideo)
    .filter((t): t is UnifiedTrack => t !== null);
}

async function resolveMissingVideoChannels(
  videoIds: string[],
  apiKey: string
): Promise<{ map: Map<string, { channelId: string; channelTitle: string }>; quotaUsed: number }> {
  const result = new Map<string, { channelId: string; channelTitle: string }>();
  const missing: string[] = [];

  for (const id of videoIds.slice(0, 12)) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
    const cached = videoChannelCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      result.set(id, { channelId: cached.channelId, channelTitle: cached.channelTitle });
    } else {
      missing.push(id);
    }
  }

  if (missing.length === 0) {
    return { map: result, quotaUsed: 0 };
  }

  try {
    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "snippet");
    url.searchParams.set("id", missing.slice(0, 10).join(","));
    url.searchParams.set("key", apiKey);

    const res = await serverFetch(
      url.toString(),
      { next: { revalidate: 3600 } },
      { timeoutMs: 7000, retries: 1, label: "videos-feed/resolve-channels" }
    );
    if (!res.ok) return { map: result, quotaUsed: 1 };
    const json = (await res.json()) as { items?: YouTubeVideoRaw[] };
    for (const item of json.items || []) {
      const chId = item.snippet?.channelId;
      const chTitle = item.snippet?.channelTitle || "";
      if (item.id && chId) {
        videoChannelCache.set(item.id, {
          channelId: chId,
          channelTitle: chTitle,
          expiresAt: Date.now() + VIDEO_CHANNEL_TTL_MS,
        });
        result.set(item.id, { channelId: chId, channelTitle: chTitle });
      }
    }
    return { map: result, quotaUsed: 1 };
  } catch {
    return { map: result, quotaUsed: 0 };
  }
}

async function fetchRegionalCharts(
  region: string,
  apiKey: string
): Promise<{ tracks: UnifiedTrack[]; quotaUsed: number; error?: string }> {
  const cached = chartsCache.get(region);
  if (cached && cached.expiresAt > Date.now()) {
    return { tracks: cached.tracks, quotaUsed: 0 };
  }

  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet,contentDetails,statistics");
  url.searchParams.set("chart", "mostPopular");
  url.searchParams.set("videoCategoryId", "10");
  url.searchParams.set("maxResults", "25");
  if (region !== "GLOBAL") {
    url.searchParams.set("regionCode", region);
  }
  url.searchParams.set("key", apiKey);

  const res = await serverFetch(
    url.toString(),
    { next: { revalidate: 1800 } },
    { timeoutMs: 10000, retries: 1, label: "videos-feed/charts" }
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    const reason = extractYouTubeErrorMessage(errBody, res.status);
    console.error("[/api/releases/videos-feed] Charts error:", { status: res.status, region, reason });
    return { tracks: [], quotaUsed: 1, error: reason };
  }

  const json = (await res.json()) as { items?: YouTubeVideoRaw[] };
  const tracks = (json.items || [])
    .map(normalizeYouTubeVideo)
    .filter((t): t is UnifiedTrack => t !== null);
  chartsCache.set(region, { tracks, expiresAt: Date.now() + CHARTS_TTL_MS });
  return { tracks, quotaUsed: 1 };
}

async function fetchArtistDiscovery(
  artistQuery: string,
  apiKey: string
): Promise<{ tracks: UnifiedTrack[]; quotaUsed: number }> {
  const cleanArtist = cleanTrackSeed(artistQuery, 36);
  if (cleanArtist.length < 3) return { tracks: [], quotaUsed: 0 };

  const cacheKey = cleanArtist.toLowerCase();
  const cached = artistSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { tracks: cached.tracks, quotaUsed: 0 };
  }

  if (!canRunDiscoverySearch()) {
    return { tracks: [], quotaUsed: 0 };
  }

  try {
    recordDiscoverySearch();
    const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
    searchUrl.searchParams.set("part", "snippet");
    searchUrl.searchParams.set("type", "video");
    searchUrl.searchParams.set("videoCategoryId", "10");
    searchUrl.searchParams.set("maxResults", "12");
    searchUrl.searchParams.set("q", `${cleanArtist} official music video`);
    searchUrl.searchParams.set("key", apiKey);

    const searchRes = await serverFetch(
      searchUrl.toString(),
      { next: { revalidate: 3600 } },
      { timeoutMs: 9000, retries: 1, label: "videos-feed/artist-search" }
    );
    if (!searchRes.ok) {
      return { tracks: [], quotaUsed: 100 };
    }
    const searchJson = (await searchRes.json()) as {
      items?: Array<{ id?: { videoId?: string }; snippet?: YouTubeVideoRaw["snippet"] }>;
    };
    const ids = (searchJson.items || [])
      .map((i) => i.id?.videoId)
      .filter((id): id is string => Boolean(id));

    if (ids.length === 0) {
      artistSearchCache.set(cacheKey, { tracks: [], expiresAt: Date.now() + ARTIST_SEARCH_TTL_MS });
      return { tracks: [], quotaUsed: 100 };
    }

    const hydrated = await hydrateVideosByIds(ids, apiKey);
    const tracks =
      hydrated.length > 0
        ? hydrated
        : (searchJson.items || [])
            .filter((i) => i.id?.videoId && i.snippet)
            .map((i) => normalizeYouTubeVideo({ id: i.id!.videoId!, snippet: i.snippet }))
            .filter((t): t is UnifiedTrack => t !== null);

    artistSearchCache.set(cacheKey, { tracks, expiresAt: Date.now() + ARTIST_SEARCH_TTL_MS });
    return { tracks, quotaUsed: 101 };
  } catch {
    return { tracks: [], quotaUsed: 0 };
  }
}

export async function POST(request: NextRequest) {
  if (!isYouTubeKeyConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        tracks: [],
        message: "YOUTUBE_API_KEY is not configured in .env.local.",
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  const apiKey = process.env.YOUTUBE_API_KEY!.trim();

  try {
    const body = (await request.json().catch(() => ({}))) as RequestBody;
    const rawRegion = (body.region || "IN").toUpperCase();
    const region = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : "IN";
    const mode = body.mode === "charts" ? "charts" : "for_you";
    const refreshNonce = Number(body.refreshNonce || 0);
    const filterTag = typeof body.filterTag === "string" ? body.filterTag.trim() : null;

    const excludeSet = new Set(
      (Array.isArray(body.excludeVideoIds) ? body.excludeVideoIds : [])
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .map((id) => normalizeExcludedVideoId(id.trim()))
        .slice(0, 120)
    );

    // 1. Standard Trending Charts mode
    if (mode === "charts") {
      const charts = await fetchRegionalCharts(region, apiKey);
      if (charts.error && charts.tracks.length === 0) {
        return NextResponse.json(
          { configured: true, mode, region, error: charts.error, tracks: [] },
          { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } }
        );
      }
      return NextResponse.json(
        {
          configured: true,
          mode,
          region,
          tracks: charts.tracks,
          tasteBadges: [],
          languages: [],
          usedChannels: [],
          quotaUnitsEstimate: charts.quotaUsed,
          degraded: false,
          subtitle: `Top trending music videos in ${region === "GLOBAL" ? "Global" : region}`,
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    // 2. Personalized "For You" mode
    const clientTracks = (Array.isArray(body.recentTracks) ? body.recentTracks : []).slice(0, 25);
    const clientSearches = (Array.isArray(body.recentSearches) ? body.recentSearches : [])
      .filter((s): s is string => typeof s === "string" && s.trim().length >= 2)
      .slice(0, 12);
    const clientChannels = (Array.isArray(body.topChannels) ? body.topChannels : []).slice(0, 15);
    const browsedLanguages = (Array.isArray(body.browsedLanguages) ? body.browsedLanguages : [])
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .slice(0, 8);
    const inferredLanguagesHint = (
      Array.isArray(body.inferredLanguages) ? body.inferredLanguages : []
    )
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .slice(0, 6);

    const serverTracks: TasteTrackSignal[] = [];
    const cacheYtIds: string[] = [];

    // Pull signed-in user's listening history / likes + public track_match_cache YouTube IDs
    try {
      const supabase = await createClient();
      const [{ data: claimsData }, { data: cacheRows }] = await Promise.all([
        supabase.auth.getClaims(),
        supabase
          .from("track_match_cache")
          .select("youtube_id, audius_title, audius_artist, matched")
          .eq("matched", true)
          .limit(30),
      ]);

      for (const row of cacheRows || []) {
        if (row.youtube_id && /^[A-Za-z0-9_-]{11}$/.test(row.youtube_id)) {
          cacheYtIds.push(row.youtube_id);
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
            .limit(15),
        ]);
        for (const h of (histRes.data || []) as HistoryTrackRow[]) {
          if (h.source === "radio") continue;
          serverTracks.push({
            id: `${h.source}:${h.external_id}`,
            source: h.source,
            externalId: h.external_id,
            title: h.title,
            artist: h.artist || "",
            playedAt: h.played_at,
          });
        }
        for (const l of (likedRes.data || []) as LikedTrackRow[]) {
          if (l.source === "radio") continue;
          serverTracks.push({
            id: `${l.source}:${l.external_id}`,
            source: l.source,
            externalId: l.external_id,
            title: l.title,
            artist: l.artist || "",
            playedAt: l.created_at,
          });
        }
      }
    } catch {
      // Non-fatal: continue with client signals
    }

    // Deduplicate combined track signals, prioritizing client live/recent signals
    const mergedTracks: TasteTrackSignal[] = [];
    const seenTrackIds = new Set<string>();
    for (const tr of [...clientTracks, ...serverTracks]) {
      const key = tr.id || `${tr.source || ""}:${tr.externalId || tr.title || ""}`;
      if (seenTrackIds.has(key)) continue;
      seenTrackIds.add(key);
      mergedTracks.push(tr);
    }

    // If caller passed an explicit profile override (e.g., inferredLanguages without server tracks mixing),
    // respect client tracks & hints cleanly
    let quotaUnits = 0;

    // Resolve missing channelIds for up to 10 recent YouTube video IDs (1 quota unit, 24h cached)
    const missingChannelVideoIds = mergedTracks
      .filter((t) => t.source === "youtube" && !t.channelId && t.externalId)
      .map((t) => t.externalId!)
      .slice(0, 10);

    if (missingChannelVideoIds.length > 0 && inferredLanguagesHint.length === 0) {
      const resolved = await withHardTimeout(
        resolveMissingVideoChannels(missingChannelVideoIds, apiKey),
        6000,
        { map: new Map<string, { channelId: string; channelTitle: string }>(), quotaUsed: 0 }
      );
      quotaUnits += resolved.quotaUsed;
      for (const tr of mergedTracks) {
        if (tr.source === "youtube" && !tr.channelId && tr.externalId) {
          const hit = resolved.map.get(tr.externalId);
          if (hit) tr.channelId = hit.channelId;
        }
      }
    }

    const profile = buildTasteProfile({
      recentTracks: mergedTracks,
      recentSearches: clientSearches,
      topChannels: clientChannels,
      browsedLanguages,
      inferredLanguages: inferredLanguagesHint,
      region,
    });

    const selectedChannels = selectChannelsForProfile(profile, filterTag, 6);

    // Fetch latest videos from selected channels via ZERO-QUOTA RSS (with UULF fallback)
    const channelVideoLists = await withHardTimeout(
      Promise.allSettled(
        selectedChannels.map(async (ch) => {
          const rssIds = await fetchChannelRssIds(ch.channelId);
          if (rssIds.length >= 4) {
            return { channelId: ch.channelId, videoIds: rssIds, usedUulf: false };
          }
          const uulfIds = await fetchUulfPlaylistIds(ch.channelId, apiKey);
          const combined = Array.from(new Set([...rssIds, ...uulfIds]));
          return { channelId: ch.channelId, videoIds: combined, usedUulf: uulfIds.length > 0 };
        })
      ),
      8000,
      []
    );

    const perChannelIds: string[][] = [];
    for (const res of channelVideoLists) {
      if (res.status !== "fulfilled") continue;
      if (res.value.usedUulf) quotaUnits += 1;
      if (res.value.videoIds.length > 0) perChannelIds.push(res.value.videoIds);
    }

    // Round-robin pick up to 44 IDs across channels so every matched label is represented fairly
    const candidateIds: string[] = [];
    const seenIds = new Set<string>();
    const maxLen = Math.max(0, ...perChannelIds.map((list) => list.length));
    for (let i = 0; i < maxLen && candidateIds.length < 44; i++) {
      for (const list of perChannelIds) {
        const id = list[i];
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        candidateIds.push(id);
        if (candidateIds.length >= 44) break;
      }
    }

    // Add a few cached YouTube IDs from track_match_cache into the same single hydration batch
    for (const id of cacheYtIds) {
      if (candidateIds.length >= 50) break;
      if (!seenIds.has(id)) {
        seenIds.add(id);
        candidateIds.push(id);
      }
    }

    // Hydrate candidate IDs (1 batched videos.list call = 1 quota unit) + regional charts in parallel
    const [hydratedRes, chartsRes] = await Promise.allSettled([
      candidateIds.length > 0
        ? withHardTimeout(hydrateVideosByIds(candidateIds, apiKey), 9000, [] as UnifiedTrack[])
        : Promise.resolve([] as UnifiedTrack[]),
      withHardTimeout(fetchRegionalCharts(region, apiKey), 9000, {
        tracks: [] as UnifiedTrack[],
        quotaUsed: 0,
      }),
    ]);

    if (candidateIds.length > 0) quotaUnits += 1;
    const channelTracks = hydratedRes.status === "fulfilled" ? hydratedRes.value : [];
    const chartsTracks =
      chartsRes.status === "fulfilled"
        ? chartsRes.value.tracks
        : [];
    if (chartsRes.status === "fulfilled") {
      quotaUnits += chartsRes.value.quotaUsed;
    }

    // Filter Shorts (< 75s), live/promos/trailers, and off-taste devotional noise
    const isFullMusicVideo = (t: UnifiedTrack): boolean => {
      if (t.durationSec > 0 && t.durationSec < 75) return false;
      if (t.durationSec === 0 && /\bshorts\b/i.test(t.title)) return false;
      if (NON_MUSIC_CLIP_REGEX.test(t.title)) return false;
      if (!profile.devotionalOptIn && DEVOTIONAL_NOISE_REGEX.test(`${t.title} ${t.artist}`)) {
        return false;
      }
      return true;
    };

    const filteredChannelTracks = channelTracks.filter(isFullMusicVideo);

    // Optional quota-safe artist discovery (max 1 cached search.list call) when top/filtered artist has < 4 hits
    let discoveryTracks: UnifiedTrack[] = [];
    const discoveryTarget =
      filterTag && !(filterTag.toLowerCase() in LANGUAGE_CHANNEL_MAP)
        ? filterTag
        : profile.topArtists[0] || "";

    if (discoveryTarget.length >= 3) {
      const targetLower = discoveryTarget.toLowerCase();
      const matchingCount = filteredChannelTracks.filter((t) =>
        `${t.title} ${t.artist}`.toLowerCase().includes(targetLower)
      ).length;

      if (matchingCount < 4) {
        const disc = await withHardTimeout(
          fetchArtistDiscovery(discoveryTarget, apiKey),
          9000,
          { tracks: [] as UnifiedTrack[], quotaUsed: 0 }
        );
        quotaUnits += disc.quotaUsed;
        discoveryTracks = disc.tracks.filter(isFullMusicVideo);
      }
    }

    // Only keep items from regional charts that match the user's taste profile (strict noise removal)
    const tasteMatchedCharts = chartsTracks.filter((t) => {
      if (!isFullMusicVideo(t)) return false;
      return scoreVideoForTaste(t, profile, filterTag) >= 4;
    });

    const allCandidates = [...discoveryTracks, ...filteredChannelTracks, ...tasteMatchedCharts];

    // Deduplicate by title/artist key & score against taste profile
    const deduped = new Map<string, { track: UnifiedTrack; score: number }>();
    for (const track of allCandidates) {
      const dk = normalizeTrackDedupeKey(track.title, track.artist);
      const score = scoreVideoForTaste(track, profile, filterTag);
      const prev = deduped.get(dk);
      if (!prev || score > prev.score) {
        deduped.set(dk, { track, score });
      }
    }

    // Drop heavily negative candidates when we already have good matches
    const allScored = Array.from(deduped.values());
    const strongPool = allScored.filter((x) => x.score >= 0);
    const workingPool = strongPool.length >= 6 ? strongPool : allScored;

    // Partition into "fresh" (not in excludeVideoIds) vs "previously shown"
    const fresh = workingPool.filter((x) => !excludeSet.has(x.track.externalId));
    const shown = workingPool.filter((x) => excludeSet.has(x.track.externalId));

    // Bucket by score tier and shuffle inside each tier using refreshNonce so every refresh rotates nicely
    const rotateRanked = (items: Array<{ track: UnifiedTrack; score: number }>): UnifiedTrack[] => {
      const sorted = [...items].sort((a, b) => b.score - a.score);
      const tierHigh = sorted.filter((x) => x.score >= 12).map((x) => x.track);
      const tierMid = sorted.filter((x) => x.score >= 4 && x.score < 12).map((x) => x.track);
      const tierLow = sorted.filter((x) => x.score < 4).map((x) => x.track);
      const seed = refreshNonce * 131 + (Date.now() % 10000);
      return [
        ...seededShuffle(tierHigh, seed + 1),
        ...seededShuffle(tierMid, seed + 2),
        ...seededShuffle(tierLow, seed + 3),
      ];
    };

    const rotated = [...rotateRanked(fresh), ...rotateRanked(shown)];
    const finalTracks = rotated.slice(0, 20);
    const degraded = filteredChannelTracks.length === 0 && discoveryTracks.length === 0;

    const topLangLabels = profile.languages.slice(0, 2).map((l) => LANGUAGE_LABELS[l.language]);
    const subtitleParts = [...topLangLabels, ...profile.topArtists.slice(0, 2)];
    const subtitle = filterTag
      ? `Filtered for ${
          filterTag.toLowerCase() in LANGUAGE_CHANNEL_MAP
            ? LANGUAGE_LABELS[filterTag.toLowerCase() as TasteLanguage]
            : filterTag
        }`
      : subtitleParts.length > 0
        ? `Based on: ${Array.from(new Set(subtitleParts)).join(" • ")}`
        : "Personalized full music videos from your listening taste";

    return NextResponse.json(
      {
        configured: true,
        mode: "for_you",
        region,
        tracks: finalTracks,
        tasteBadges: profile.badges,
        languages: profile.languages.map((l) => l.language),
        usedChannels: selectedChannels.map((c) => ({
          channelId: c.channelId,
          channelTitle: c.channelTitle,
        })),
        signature: profile.signature,
        quotaUnitsEstimate: quotaUnits,
        degraded,
        subtitle,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    console.error("[/api/releases/videos-feed] Request failed:", err);
    const message = err instanceof Error ? err.message : "Failed to load personalized video feed";
    return NextResponse.json(
      { configured: true, error: message, tracks: [] },
      { status: 502, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
