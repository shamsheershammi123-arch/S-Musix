import {
  AUDIUS_APP_NAME,
  AUDIUS_HOSTS,
  fetchWithTimeout,
  normalizeAudiusTrack,
  type AudiusTrackRaw,
} from "@/lib/api-clients";
import { cleanTrackTitleForLyrics } from "@/lib/format";
import type { UnifiedTrack } from "@/types/music";

const NEGATIVE_WORDS = [
  "remix",
  "cover",
  "karaoke",
  "slowed",
  "reverb",
  "sped up",
  "nightcore",
  "8d",
  "mashup",
  "live",
];

export function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function normalizeTrackDedupeKey(title: string, artist: string): string {
  const cleanTitle = cleanTrackTitleForLyrics(title)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const cleanArtist = artist
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return `${cleanTitle.slice(0, 28)}::${cleanArtist.slice(0, 18)}`;
}

function jaccardOverlap(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersect = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersect += 1;
  }
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : intersect / union;
}

export function scoreAudiusCandidate(
  targetTitle: string,
  targetArtist: string,
  targetDuration: number,
  raw: AudiusTrackRaw
): number {
  const candTitle = raw.title || "";
  const candArtist = raw.user?.name || raw.user?.handle || "";
  const candDuration = typeof raw.duration === "number" ? raw.duration : 0;

  const lowerTarget = targetTitle.toLowerCase();
  const lowerCand = candTitle.toLowerCase();

  for (const word of NEGATIVE_WORDS) {
    if (lowerCand.includes(word) && !lowerTarget.includes(word)) {
      return 0;
    }
  }

  const targetTitleTokens = normalizeTokens(cleanTrackTitleForLyrics(targetTitle));
  const candTitleTokens = normalizeTokens(cleanTrackTitleForLyrics(candTitle));
  const titleScore = jaccardOverlap(targetTitleTokens, candTitleTokens);

  const cleanTargetArtist = targetArtist
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .trim()
    .toLowerCase();
  const lowerCandArtist = candArtist.toLowerCase();
  let artistScore = jaccardOverlap(
    normalizeTokens(cleanTargetArtist),
    normalizeTokens(lowerCandArtist)
  );
  if (
    cleanTargetArtist &&
    lowerCandArtist &&
    (lowerCandArtist.includes(cleanTargetArtist) || cleanTargetArtist.includes(lowerCandArtist))
  ) {
    artistScore = Math.max(artistScore, 0.9);
  }
  if (
    lowerCandArtist &&
    lowerTarget.includes(lowerCandArtist) &&
    lowerCandArtist.length >= 3
  ) {
    artistScore = Math.max(artistScore, 0.85);
  }

  let durationScore = 0.6;
  if (targetDuration > 0 && candDuration > 0) {
    const diff = Math.abs(targetDuration - candDuration);
    if (diff <= 4) durationScore = 1.0;
    else if (diff <= 10) durationScore = 0.85;
    else if (diff <= 20) durationScore = 0.4;
    else return 0;
  }

  return titleScore * 0.5 + artistScore * 0.3 + durationScore * 0.2;
}

export async function findBestAudiusMatch(
  rawTitle: string,
  rawArtist: string,
  durationSec = 0,
  timeoutMs = 2500
): Promise<{ track: UnifiedTrack | null; confidence: number }> {
  const cleanedTitle = cleanTrackTitleForLyrics(rawTitle) || rawTitle;
  const cleanedArtist = rawArtist
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .trim();
  const query = [cleanedTitle, cleanedArtist].filter(Boolean).join(" ").slice(0, 90);

  let bestScore = 0;
  let bestTrack: UnifiedTrack | null = null;

  for (const host of AUDIUS_HOSTS.slice(0, 2)) {
    try {
      const params = new URLSearchParams({
        query,
        limit: "8",
        app_name: AUDIUS_APP_NAME,
      });
      const res = await fetchWithTimeout(
        `${host}/v1/tracks/search?${params.toString()}`,
        { headers: { Accept: "application/json" } },
        timeoutMs
      );
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: AudiusTrackRaw[] };
      for (const raw of json.data || []) {
        if (raw.is_stream_gated) continue;
        const score = scoreAudiusCandidate(rawTitle, rawArtist, durationSec, raw);
        if (score > bestScore) {
          bestScore = score;
          bestTrack = normalizeAudiusTrack(raw, host);
        }
      }
      break;
    } catch {
      // try next host
    }
  }

  return { track: bestTrack, confidence: Number(bestScore.toFixed(3)) };
}
