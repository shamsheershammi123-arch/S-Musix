import type { UnifiedTrack } from "@/types/music";

const RECENT_TRACKS_KEY = "s-musix:recentTracks";
const LEARNED_CHANNELS_KEY = "s-musix:learnedChannels";
const BROWSED_LANGUAGES_KEY = "s-musix:browsedLanguages";
const MAX_RECENT_TRACKS = 25;
const MAX_LEARNED_CHANNELS = 25;
const MAX_BROWSED_LANGUAGES = 12;

export interface RecentTrackSeed {
  id: string;
  title: string;
  artist: string;
  source: UnifiedTrack["source"];
  externalId: string;
  playedAt: string;
  channelId?: string;
}

export interface LearnedChannel {
  channelId: string;
  channelTitle: string;
  playCount: number;
  lastPlayedAt: string;
}

export function readRecentTracks(): RecentTrackSeed[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_TRACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentTrackSeed =>
          Boolean(x && typeof x === "object" && typeof x.title === "string" && x.title.trim())
      )
      .slice(0, MAX_RECENT_TRACKS);
  } catch {
    return [];
  }
}

export function readLearnedChannels(): LearnedChannel[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LEARNED_CHANNELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is LearnedChannel =>
          Boolean(
            x &&
              typeof x === "object" &&
              typeof x.channelId === "string" &&
              /^UC[A-Za-z0-9_-]{18,}$/.test(x.channelId)
          )
      )
      .slice(0, MAX_LEARNED_CHANNELS);
  } catch {
    return [];
  }
}

export function pushLearnedChannel(channelId: string, channelTitle: string): void {
  if (typeof window === "undefined") return;
  const cleanId = channelId.trim();
  if (!/^UC[A-Za-z0-9_-]{18,}$/.test(cleanId)) return;
  const now = new Date().toISOString();
  const prev = readLearnedChannels();
  const existing = prev.find((c) => c.channelId === cleanId);
  const updated: LearnedChannel = existing
    ? {
        channelId: cleanId,
        channelTitle: channelTitle.trim() || existing.channelTitle,
        playCount: existing.playCount + 1,
        lastPlayedAt: now,
      }
    : {
        channelId: cleanId,
        channelTitle: channelTitle.trim() || "YouTube Channel",
        playCount: 1,
        lastPlayedAt: now,
      };
  const next = [updated, ...prev.filter((c) => c.channelId !== cleanId)]
    .sort((a, b) => {
      if (b.playCount !== a.playCount) return b.playCount - a.playCount;
      return b.lastPlayedAt.localeCompare(a.lastPlayedAt);
    })
    .slice(0, MAX_LEARNED_CHANNELS);
  try {
    window.localStorage.setItem(LEARNED_CHANNELS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function readBrowsedLanguages(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(BROWSED_LANGUAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .slice(0, MAX_BROWSED_LANGUAGES);
  } catch {
    return [];
  }
}

export function pushBrowsedLanguage(language: string): void {
  if (typeof window === "undefined") return;
  const clean = language.trim();
  if (!clean) return;
  const prev = readBrowsedLanguages().filter(
    (l) => l.toLowerCase() !== clean.toLowerCase()
  );
  const next = [clean, ...prev].slice(0, MAX_BROWSED_LANGUAGES);
  try {
    window.localStorage.setItem(BROWSED_LANGUAGES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function pushRecentTrack(track: UnifiedTrack): void {
  if (typeof window === "undefined" || track.isLive) return;
  const channelId =
    track.source === "youtube" && track.channelId && /^UC[A-Za-z0-9_-]{18,}$/.test(track.channelId)
      ? track.channelId
      : undefined;
  const entry: RecentTrackSeed = {
    id: track.id,
    title: track.title,
    artist: track.artist || "",
    source: track.source,
    externalId: track.externalId,
    playedAt: new Date().toISOString(),
    ...(channelId ? { channelId } : {}),
  };
  const prev = readRecentTracks().filter((x) => x.id !== entry.id);
  const next = [entry, ...prev].slice(0, MAX_RECENT_TRACKS);
  try {
    window.localStorage.setItem(RECENT_TRACKS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  if (channelId) {
    pushLearnedChannel(channelId, track.artist || "");
  }
}
