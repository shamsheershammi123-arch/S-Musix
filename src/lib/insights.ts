import { splitArtistCredits } from "@/lib/artists";
import {
  dbRowToUnifiedTrack,
  type FocusSessionRow,
  type HistoryTrackRow,
  type LikedTrackRow,
  type TrackSource,
  type UnifiedTrack,
} from "@/types/music";

export type InsightsTimeframe = "7d" | "30d" | "all";

export interface TopTrackStat {
  key: string;
  title: string;
  artist: string;
  source: TrackSource;
  playCount: number;
  minutesListened: number;
  track: UnifiedTrack;
}

export interface TopArtistStat {
  name: string;
  playCount: number;
  thumbnailUrl: string | null;
}

export interface SourceBreakdownStat {
  source: TrackSource;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface InsightsSummary {
  timeframe: InsightsTimeframe;
  timeframeLabel: string;
  totalMinutes: number;
  totalTracksPlayed: number;
  likedCount: number;
  focusMinutes: number;
  streakDays: number;
  topTracks: TopTrackStat[];
  topArtists: TopArtistStat[];
  hourlyPlays: number[]; // length 24 (0..23 local hour)
  peakHour: number;
  peakHourPlays: number;
  sourceBreakdown: SourceBreakdownStat[];
  persona: {
    title: string;
    subtitle: string;
  };
}

const SOURCE_META: Record<TrackSource, { label: string; color: string }> = {
  audius: { label: "Audius", color: "#34d399" },
  youtube: { label: "YouTube", color: "#fb7185" },
  upload: { label: "My Cloud", color: "#818cf8" },
  radio: { label: "Radio", color: "#f59e0b" },
  spotify: { label: "Spotify", color: "#22c55e" },
};

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeDailyStreak(isoDates: string[]): number {
  const daySet = new Set<string>();
  for (const raw of isoDates) {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) daySet.add(toLocalDayKey(dt));
  }
  if (daySet.size === 0) return 0;

  const cursor = new Date();
  if (!daySet.has(toLocalDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!daySet.has(toLocalDayKey(cursor))) return 0;
  }

  let streak = 0;
  while (daySet.has(toLocalDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

export function computeInsights(params: {
  history: HistoryTrackRow[];
  likedTracks: LikedTrackRow[];
  focusSessions: FocusSessionRow[];
  timeframe: InsightsTimeframe;
}): InsightsSummary {
  const { history, likedTracks, focusSessions, timeframe } = params;
  const now = Date.now();
  const cutoffMs =
    timeframe === "7d"
      ? now - 7 * 24 * 60 * 60 * 1000
      : timeframe === "30d"
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;

  const timeframeLabel =
    timeframe === "7d" ? "Last 7 Days" : timeframe === "30d" ? "Last 30 Days" : "All Time";

  const filteredHistory =
    cutoffMs > 0 ? history.filter((r) => new Date(r.played_at).getTime() >= cutoffMs) : history;
  const filteredLikes =
    cutoffMs > 0
      ? likedTracks.filter((r) => new Date(r.created_at).getTime() >= cutoffMs)
      : likedTracks;
  const filteredFocus =
    cutoffMs > 0
      ? focusSessions.filter((r) => new Date(r.completed_at).getTime() >= cutoffMs)
      : focusSessions;

  let totalSeconds = 0;
  const hourlyPlays = new Array<number>(24).fill(0);
  const trackMap = new Map<string, TopTrackStat>();
  const artistMap = new Map<string, TopArtistStat>();
  const sourceCounts = new Map<TrackSource, number>();

  for (const row of filteredHistory) {
    const dur = row.duration_sec > 0 ? row.duration_sec : 180; // graceful 3-min estimate for live/unknown
    totalSeconds += dur;

    const playedDate = new Date(row.played_at);
    if (!Number.isNaN(playedDate.getTime())) {
      hourlyPlays[playedDate.getHours()] += 1;
    }

    sourceCounts.set(row.source, (sourceCounts.get(row.source) || 0) + 1);

    const key = `${row.source}:${row.external_id}`;
    const existingTrack = trackMap.get(key);
    const thumbClean = row.thumbnail_url?.startsWith("cover:") ? null : row.thumbnail_url;
    if (existingTrack) {
      existingTrack.playCount += 1;
      existingTrack.minutesListened += dur / 60;
    } else {
      trackMap.set(key, {
        key,
        title: row.title,
        artist: row.artist || "Unknown Artist",
        source: row.source,
        playCount: 1,
        minutesListened: dur / 60,
        track: dbRowToUnifiedTrack(row, {
          coverPath:
            row.source === "upload" && row.thumbnail_url?.startsWith("cover:")
              ? row.thumbnail_url.slice(6)
              : null,
          thumbnailUrl: thumbClean,
        }),
      });
    }

    if (row.source !== "radio") {
      for (const artistName of splitArtistCredits(row.artist)) {
        const lower = artistName.toLowerCase();
        if (lower === "unknown artist" || lower === "various artists") continue;
        const existingArtist = artistMap.get(lower);
        if (existingArtist) {
          existingArtist.playCount += 1;
          if (!existingArtist.thumbnailUrl && thumbClean) {
            existingArtist.thumbnailUrl = thumbClean;
          }
        } else {
          artistMap.set(lower, {
            name: artistName,
            playCount: 1,
            thumbnailUrl: thumbClean,
          });
        }
      }
    }
  }

  const topTracks = Array.from(trackMap.values())
    .sort((a, b) => b.playCount - a.playCount || b.minutesListened - a.minutesListened)
    .slice(0, 5);

  const topArtists = Array.from(artistMap.values())
    .sort((a, b) => b.playCount - a.playCount)
    .slice(0, 5);

  let peakHour = 21;
  let peakHourPlays = 0;
  hourlyPlays.forEach((count, hr) => {
    if (count > peakHourPlays) {
      peakHourPlays = count;
      peakHour = hr;
    }
  });

  const totalCount = filteredHistory.length || 1;
  const sourceOrder: TrackSource[] = ["audius", "youtube", "upload", "radio", "spotify"];
  const sourceBreakdown: SourceBreakdownStat[] = sourceOrder
    .map((src) => {
      const count = sourceCounts.get(src) || 0;
      return {
        source: src,
        label: SOURCE_META[src].label,
        color: SOURCE_META[src].color,
        count,
        percentage: filteredHistory.length > 0 ? Math.round((count / totalCount) * 100) : 0,
      };
    })
    .filter((s) => s.count > 0 || s.source !== "spotify");

  const focusMinutes = filteredFocus.reduce((acc, s) => acc + (s.duration_minutes || 0), 0);
  const streakDays = computeDailyStreak(history.map((h) => h.played_at));
  const totalMinutes = Math.round(totalSeconds / 60);

  // Determine listening persona from real stats
  const topSource = [...sourceBreakdown].sort((a, b) => b.count - a.count)[0];
  let persona = {
    title: "Music Explorer",
    subtitle: "Press play on a few tracks to reveal your listening vibe.",
  };

  if (filteredHistory.length > 0) {
    if (focusMinutes >= 60) {
      persona = {
        title: "Deep Focus Listener",
        subtitle: `${focusMinutes} minutes locked in with Pomodoro & music.`,
      };
    } else if (peakHourPlays > 0 && (peakHour >= 22 || peakHour < 5)) {
      persona = {
        title: "Night Owl",
        subtitle: `Peaking around ${formatHourLabel(peakHour)} when the world slows down.`,
      };
    } else if (peakHourPlays > 0 && peakHour >= 5 && peakHour < 11) {
      persona = {
        title: "Early Bird",
        subtitle: `Starting mornings strong around ${formatHourLabel(peakHour)}.`,
      };
    } else if (topSource?.source === "upload" && topSource.percentage >= 40) {
      persona = {
        title: "Cloud Archivist",
        subtitle: "Curating your own private library above everything else.",
      };
    } else if (topSource?.source === "radio" && topSource.percentage >= 40) {
      persona = {
        title: "Radio Wanderer",
        subtitle: "Tuning in to live broadcasts from around the globe.",
      };
    } else if (topSource?.source === "youtube" && topSource.percentage >= 50) {
      persona = {
        title: "Chart Explorer",
        subtitle: "Always first on trending releases & music videos.",
      };
    } else {
      persona = {
        title: "Audius Connoisseur",
        subtitle: "Streaming ad-free gems and fresh discoveries nonstop.",
      };
    }
  }

  return {
    timeframe,
    timeframeLabel,
    totalMinutes,
    totalTracksPlayed: filteredHistory.length,
    likedCount: filteredLikes.length,
    focusMinutes,
    streakDays,
    topTracks,
    topArtists,
    hourlyPlays,
    peakHour,
    peakHourPlays,
    sourceBreakdown,
    persona,
  };
}
