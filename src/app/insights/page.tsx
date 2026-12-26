"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Clock,
  Disc3,
  Download,
  Flame,
  Heart,
  Loader2,
  Music2,
  Sparkles,
  Timer,
  User2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { TrackRow } from "@/components/TrackRow";
import { TrackListSkeleton } from "@/components/Skeletons";
import { getArtistHref } from "@/lib/artists";
import {
  computeInsights,
  formatHourLabel,
  type InsightsTimeframe,
} from "@/lib/insights";
import { downloadWrappedCard } from "@/lib/wrapped-card";
import type { FocusSessionRow, HistoryTrackRow, LikedTrackRow } from "@/types/music";

const TIMEFRAME_OPTIONS: Array<{ id: InsightsTimeframe; label: string }> = [
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "all", label: "All Time" },
];

export default function InsightsPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user, loading: authLoading, openAuthModal } = useAuth();
  const { showToast } = useLibrary();

  const [timeframe, setTimeframe] = useState<InsightsTimeframe>("30d");
  const [history, setHistory] = useState<HistoryTrackRow[]>([]);
  const [likedTracks, setLikedTracks] = useState<LikedTrackRow[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSessionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) {
      setHistory([]);
      setLikedTracks([]);
      setFocusSessions([]);
      return;
    }
    setLoading(true);
    try {
      const [histRes, likedRes, focusRes] = await Promise.all([
        supabase
          .from("listening_history")
          .select("*")
          .eq("user_id", user.id)
          .order("played_at", { ascending: false })
          .limit(500),
        supabase
          .from("liked_tracks")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("focus_sessions")
          .select("*")
          .eq("user_id", user.id)
          .order("completed_at", { ascending: false })
          .limit(300),
      ]);

      setHistory((histRes.data || []) as HistoryTrackRow[]);
      setLikedTracks((likedRes.data || []) as LikedTrackRow[]);
      setFocusSessions((focusRes.data || []) as FocusSessionRow[]);
    } finally {
      setLoading(false);
    }
  }, [user, supabase]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  const insights = useMemo(
    () =>
      computeInsights({
        history,
        likedTracks,
        focusSessions,
        timeframe,
      }),
    [history, likedTracks, focusSessions, timeframe]
  );

  const maxHourly = Math.max(1, ...insights.hourlyPlays);
  const displayName =
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email?.split("@")[0] ||
    "Music Lover";

  // SVG Donut chart segments for Source Breakdown
  const donutTotal = Math.max(
    1,
    insights.sourceBreakdown.reduce((sum, s) => sum + s.count, 0)
  );
  const RADIUS = 54;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  const donutSegments = useMemo(() => {
    const active = insights.sourceBreakdown.filter((s) => s.count > 0);
    return active.reduce<Array<(typeof active)[number] & { dash: number; offset: number }>>(
      (acc, item) => {
        const prev = acc[acc.length - 1];
        const offset = prev ? prev.offset + prev.dash : 0;
        const dash = (item.count / donutTotal) * CIRCUMFERENCE;
        acc.push({ ...item, dash, offset });
        return acc;
      },
      []
    );
  }, [insights.sourceBreakdown, donutTotal, CIRCUMFERENCE]);

  const handleDownloadCard = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const ok = await downloadWrappedCard(insights, displayName);
      if (ok) {
        showToast("Wrapped Card downloaded (1080×1350 PNG)", "success");
      } else {
        showToast("Couldn't generate Wrapped Card.", "error");
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-semibold uppercase tracking-widest mb-1.5">
            <BarChart3 className="w-3.5 h-3.5" />
            Personal Analytics
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            S-Musix Wrapped
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Your top tracks, favorite artists, peak listening hours, and shareable summary card.
          </p>
        </div>

        {user && (
          <button
            type="button"
            disabled={exporting || loading}
            onClick={() => void handleDownloadCard()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50 self-start sm:self-auto"
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            Download Wrapped Card
          </button>
        )}
      </div>

      {authLoading ? (
        <TrackListSkeleton count={5} />
      ) : !user ? (
        <div className="glass-panel rounded-3xl p-8 sm:p-12 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center text-emerald-400 mx-auto mb-4">
            <BarChart3 className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">
            Unlock your S-Musix Wrapped
          </h2>
          <p className="text-sm text-zinc-400 mb-6 leading-relaxed">
            Sign in to track your minutes listened, daily streaks, peak hours, top artists, and
            download your shareable 1080×1350 Wrapped Card.
          </p>
          <button
            type="button"
            onClick={() => openAuthModal("Sign in to view your listening analytics.")}
            className="px-6 py-2.5 rounded-full bg-white text-zinc-950 text-sm font-semibold hover:bg-zinc-200 transition cursor-pointer"
          >
            Sign In / Create Account
          </button>
        </div>
      ) : (
        <>
          {/* Timeframe switcher + Persona badge */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex p-1 rounded-2xl glass-card self-start">
              {TIMEFRAME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTimeframe(opt.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                    timeframe === opt.id
                      ? "bg-emerald-400 text-zinc-950 font-semibold"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl glass-card border border-emerald-400/25 self-start sm:self-auto">
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="text-xs leading-tight">
                <span className="font-bold text-white">{insights.persona.title}</span>
                <span className="text-zinc-400 hidden md:inline">
                  {" "}
                  · {insights.persona.subtitle}
                </span>
              </div>
            </div>
          </div>

          {loading ? (
            <TrackListSkeleton count={6} />
          ) : (
            <>
              {/* KPI Stat Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                    Minutes Listened
                  </span>
                  <p className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                    {insights.totalMinutes.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-zinc-500">{insights.timeframeLabel}</p>
                </div>

                <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
                    <Music2 className="w-3.5 h-3.5 text-indigo-400" />
                    Tracks Played
                  </span>
                  <p className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                    {insights.totalTracksPlayed.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    <Heart className="w-3 h-3 inline text-rose-400 mr-1" />
                    {insights.likedCount} liked
                  </p>
                </div>

                <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
                    <Flame className="w-3.5 h-3.5 text-rose-400" />
                    Daily Streak
                  </span>
                  <p className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                    {insights.streakDays}{" "}
                    <span className="text-sm font-semibold text-zinc-400">
                      {insights.streakDays === 1 ? "day" : "days"}
                    </span>
                  </p>
                  <p className="text-[11px] text-zinc-500">Consecutive listening days</p>
                </div>

                <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
                    <Timer className="w-3.5 h-3.5 text-cyan-400" />
                    Focus Minutes
                  </span>
                  <p className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                    {insights.focusMinutes.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-zinc-500">From Focus Mode</p>
                </div>
              </div>

              {/* Charts Grid: Peak Hours + Source Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-4">
                {/* Peak Listening Hours (0–23h) */}
                <div className="glass-panel rounded-3xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-white">Peak Listening Hours</h2>
                      <p className="text-xs text-zinc-400">
                        {insights.peakHourPlays > 0
                          ? `Most active around ${formatHourLabel(insights.peakHour)} (${insights.peakHourPlays} plays)`
                          : "Start playing music to populate hourly activity"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-end gap-[3px] sm:gap-1.5 h-44 pt-4">
                    {insights.hourlyPlays.map((count, hour) => {
                      const pct = count > 0 ? Math.max(8, Math.round((count / maxHourly) * 100)) : 4;
                      const isPeak = count > 0 && hour === insights.peakHour;
                      return (
                        <div
                          key={hour}
                          title={`${formatHourLabel(hour)} · ${count} ${count === 1 ? "play" : "plays"}`}
                          className="group flex-1 flex flex-col items-center justify-end h-full gap-1 min-w-0"
                        >
                          <div
                            className={`w-full rounded-t-md transition-all duration-300 ${
                              isPeak
                                ? "bg-emerald-400"
                                : count > 0
                                  ? "bg-indigo-400/75 group-hover:bg-emerald-400/80"
                                  : "bg-white/[0.08]"
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[10px] text-zinc-500 font-mono">
                    <span>12 AM</span>
                    <span>6 AM</span>
                    <span>12 PM</span>
                    <span>6 PM</span>
                    <span>11 PM</span>
                  </div>
                </div>

                {/* Music Source Breakdown (SVG Donut + Bars) */}
                <div className="glass-panel rounded-3xl p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Disc3 className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-base font-bold text-white">Source Breakdown</h2>
                  </div>

                  <div className="flex items-center gap-5">
                    <div className="relative w-32 h-32 shrink-0">
                      <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                        <circle
                          cx="70"
                          cy="70"
                          r={RADIUS}
                          fill="none"
                          stroke="rgba(148,163,184,0.2)"
                          strokeWidth="18"
                        />
                        {donutSegments.map((seg) => (
                          <circle
                            key={seg.source}
                            cx="70"
                            cy="70"
                            r={RADIUS}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth="18"
                            strokeDasharray={`${seg.dash} ${CIRCUMFERENCE - seg.dash}`}
                            strokeDashoffset={-seg.offset}
                          />
                        ))}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-lg font-extrabold text-white tabular-nums">
                          {insights.totalTracksPlayed}
                        </span>
                        <span className="text-[9px] uppercase tracking-wider text-zinc-500">
                          plays
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 space-y-2.5 min-w-0">
                      {insights.sourceBreakdown.map((item) => (
                        <div key={item.source} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 text-zinc-200 font-medium">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              {item.label}
                            </span>
                            <span className="text-zinc-400 font-mono text-[11px] tabular-nums">
                              {item.percentage}% ({item.count})
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${item.percentage}%`,
                                backgroundColor: item.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Top 5 Tracks & Top 5 Artists */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3">
                  <h2 className="text-base sm:text-lg font-bold text-white px-1">
                    Top 5 Tracks
                  </h2>
                  {insights.topTracks.length === 0 ? (
                    <p className="text-sm text-zinc-400 px-1 py-6 text-center">
                      No plays recorded in this timeframe yet.
                    </p>
                  ) : (
                    <div className="space-y-0.5">
                      {insights.topTracks.map((item, idx) => (
                        <TrackRow
                          key={item.key}
                          track={item.track}
                          index={idx}
                          queueContext={insights.topTracks.map((t) => t.track)}
                          subtitle={`${item.artist} · ${item.playCount} ${item.playCount === 1 ? "play" : "plays"}`}
                        />
                      ))}
                    </div>
                  )}
                </section>

                <section className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3">
                  <h2 className="text-base sm:text-lg font-bold text-white px-1">
                    Top 5 Artists
                  </h2>
                  {insights.topArtists.length === 0 ? (
                    <p className="text-sm text-zinc-400 px-1 py-6 text-center">
                      No artist plays recorded in this timeframe yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {insights.topArtists.map((artist, idx) => (
                        <Link
                          key={artist.name}
                          href={getArtistHref(artist.name)}
                          className="flex items-center gap-3 p-2.5 rounded-2xl glass-card hover:ring-1 hover:ring-emerald-400/40 transition"
                        >
                          <span className="text-sm font-bold text-zinc-500 w-5 text-center tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center">
                            {artist.thumbnailUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={artist.thumbnailUrl}
                                alt={artist.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User2 className="w-5 h-5 text-zinc-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white truncate">
                              {artist.name}
                            </p>
                            <p className="text-xs text-zinc-400">
                              {artist.playCount} {artist.playCount === 1 ? "play" : "plays"}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
