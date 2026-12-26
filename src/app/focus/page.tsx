"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CloudRain,
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { useAmbient } from "@/contexts/AmbientContext";
import type { AmbientLayerId } from "@/lib/ambient-audio";
import type { FocusSessionRow } from "@/types/music";

type PresetId = "25-5" | "50-10" | "custom";
type Phase = "focus" | "break";

const AMBIENT_CHANNELS: Array<{
  id: AmbientLayerId;
  label: string;
  desc: string;
  icon: typeof CloudRain;
  accent: string;
}> = [
  {
    id: "rain",
    label: "Rain",
    desc: "Filtered pink noise shimmer",
    icon: CloudRain,
    accent: "text-cyan-300",
  },
  {
    id: "brown",
    label: "Brown Noise",
    desc: "Deep warm rumble for focus",
    icon: Waves,
    accent: "text-indigo-300",
  },
  {
    id: "fireplace",
    label: "Fireplace",
    desc: "Hearth warmth & crisp crackle",
    icon: Flame,
    accent: "text-amber-300",
  },
  {
    id: "cafe",
    label: "Warm Cafe Drone",
    desc: "Soft harmonic pad & room tone",
    icon: Coffee,
    accent: "text-emerald-300",
  },
];

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function computeFocusStats(sessions: FocusSessionRow[]): {
  todayMinutes: number;
  streakDays: number;
} {
  const today = new Date();
  const todayKey = localDateKey(today);
  const daysWithSessions = new Set<string>();
  let todayMinutes = 0;

  for (const s of sessions) {
    const d = new Date(s.completed_at);
    const key = localDateKey(d);
    daysWithSessions.add(key);
    if (key === todayKey) {
      todayMinutes += s.duration_minutes || 0;
    }
  }

  let streakDays = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // Allow streak to stay active if user completed a session yesterday but hasn't finished today's yet
  if (!daysWithSessions.has(localDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (daysWithSessions.has(localDateKey(cursor))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { todayMinutes, streakDays };
}

export default function FocusPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user, openAuthModal } = useAuth();
  const { showToast } = useLibrary();
  const { isPlaying, fadeOutAndPause } = usePlayer();
  const { volumes, masterMuted, activeCount, setLayerVolume, toggleMasterMute, stopAll } =
    useAmbient();

  // Pomodoro state
  const [preset, setPreset] = useState<PresetId>("25-5");
  const [customFocusMin, setCustomFocusMin] = useState(35);
  const [customBreakMin, setCustomBreakMin] = useState(7);
  const [phase, setPhase] = useState<Phase>("focus");
  const [running, setRunning] = useState(false);
  const [autoFadeOnEnd, setAutoFadeOnEnd] = useState(true);

  const focusMinutes =
    preset === "25-5" ? 25 : preset === "50-10" ? 50 : Math.max(1, Math.min(180, customFocusMin));
  const breakMinutes =
    preset === "25-5" ? 5 : preset === "50-10" ? 10 : Math.max(1, Math.min(60, customBreakMin));

  const totalSec = (phase === "focus" ? focusMinutes : breakMinutes) * 60;
  const [remainingSec, setRemainingSec] = useState(25 * 60);

  // Focus stats from Supabase
  const [sessions, setSessions] = useState<FocusSessionRow[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);

  const autoFadeRef = useRef(autoFadeOnEnd);
  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    autoFadeRef.current = autoFadeOnEnd;
    isPlayingRef.current = isPlaying;
  }, [autoFadeOnEnd, isPlaying]);

  const loadSessions = useCallback(async () => {
    if (!user) {
      setSessions([]);
      return;
    }
    setLoadingStats(true);
    try {
      const { data } = await supabase
        .from("focus_sessions")
        .select("*")
        .order("completed_at", { ascending: false })
        .limit(365);
      setSessions((data || []) as FocusSessionRow[]);
    } finally {
      setLoadingStats(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadSessions();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadSessions]);

  const logCompletedFocusSession = useCallback(
    async (minutes: number) => {
      if (!user) return;
      const { data, error } = await supabase
        .from("focus_sessions")
        .insert({
          user_id: user.id,
          duration_minutes: Math.max(1, Math.min(240, Math.round(minutes))),
        })
        .select("*")
        .single();
      if (!error && data) {
        setSessions((prev) => [data as FocusSessionRow, ...prev]);
      }
    },
    [supabase, user]
  );

  // Countdown tick
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setRunning(false);
          if (phase === "focus") {
            void logCompletedFocusSession(focusMinutes);
            if (autoFadeRef.current && isPlayingRef.current) {
              fadeOutAndPause(8000);
              showToast(`Focus complete (${focusMinutes}m) — fading music out`, "success");
            } else {
              showToast(`Focus session complete (${focusMinutes}m)! Time for a break.`, "success");
            }
            setPhase("break");
            return breakMinutes * 60;
          }
          showToast("Break finished — ready for another focus block!");
          setPhase("focus");
          return focusMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, phase, focusMinutes, breakMinutes, logCompletedFocusSession, fadeOutAndPause, showToast]);

  const selectPreset = (nextPreset: PresetId) => {
    setRunning(false);
    setPhase("focus");
    setPreset(nextPreset);
    const mins =
      nextPreset === "25-5"
        ? 25
        : nextPreset === "50-10"
          ? 50
          : Math.max(1, Math.min(180, customFocusMin));
    setRemainingSec(mins * 60);
  };

  const resetTimer = () => {
    setRunning(false);
    setRemainingSec(totalSec);
  };

  const switchPhase = (nextPhase: Phase) => {
    setRunning(false);
    setPhase(nextPhase);
    setRemainingSec((nextPhase === "focus" ? focusMinutes : breakMinutes) * 60);
  };

  const progress = totalSec > 0 ? Math.max(0, Math.min(1, 1 - remainingSec / totalSec)) : 0;
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const minsDisplay = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const secsDisplay = String(remainingSec % 60).padStart(2, "0");

  const stats = useMemo(() => computeFocusStats(sessions), [sessions]);

  return (
    <div className="max-w-6xl mx-auto space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-cyan-400 text-xs font-semibold uppercase tracking-widest mb-1.5">
            <Timer className="w-3.5 h-3.5" />
            Deep Work &amp; Study
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Focus Mode
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Pomodoro timer, focus streaks &amp; live synthesized ambient sounds layered under any track.
          </p>
        </div>

        {/* Today's Stats & Streak */}
        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="glass-card rounded-2xl px-4 py-2.5 text-center min-w-[100px]">
            <p className="text-lg font-extrabold text-emerald-300 tabular-nums leading-none">
              {user ? (loadingStats ? "…" : `${stats.todayMinutes}m`) : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wider text-zinc-400 mt-1">Today</p>
          </div>
          <div className="glass-card rounded-2xl px-4 py-2.5 text-center min-w-[100px]">
            <p className="text-lg font-extrabold text-amber-300 tabular-nums leading-none inline-flex items-center gap-1">
              <Zap className="w-4 h-4 fill-amber-300" />
              {user ? (loadingStats ? "…" : `${stats.streakDays}d`) : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wider text-zinc-400 mt-1">Streak</p>
          </div>
        </div>
      </div>

      {!user && (
        <div className="glass-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
          <span>Sign in to save completed focus sessions and build your daily streak.</span>
          <button
            type="button"
            onClick={() => openAuthModal("Sign in to track your focus sessions & streaks.")}
            className="px-3.5 py-1.5 rounded-full bg-white text-zinc-950 font-semibold cursor-pointer"
          >
            Sign In
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-6 items-start">
        {/* Left: Pomodoro Circular Timer */}
        <div className="glass-panel rounded-3xl p-6 sm:p-8 flex flex-col items-center space-y-6 border border-white/10">
          {/* Presets */}
          <div className="inline-flex p-1 rounded-2xl bg-white/[0.05] border border-white/[0.07]">
            {(
              [
                { id: "25-5", label: "25 / 5" },
                { id: "50-10", label: "50 / 10" },
                { id: "custom", label: "Custom" },
              ] as Array<{ id: PresetId; label: string }>
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPreset(p.id)}
                className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  preset === p.id
                    ? "bg-white/15 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {preset === "custom" && (
            <div className="flex items-center gap-4 text-xs text-zinc-300">
              <label className="flex items-center gap-2">
                Focus
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={customFocusMin}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(180, Number(e.target.value) || 1));
                    setCustomFocusMin(val);
                    if (phase === "focus" && !running) setRemainingSec(val * 60);
                  }}
                  className="w-16 px-2.5 py-1.5 rounded-lg bg-white/[0.08] border border-white/15 text-center text-white focus:outline-none focus:border-emerald-400/60"
                />
                m
              </label>
              <label className="flex items-center gap-2">
                Break
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={customBreakMin}
                  onChange={(e) => {
                    const val = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                    setCustomBreakMin(val);
                    if (phase === "break" && !running) setRemainingSec(val * 60);
                  }}
                  className="w-16 px-2.5 py-1.5 rounded-lg bg-white/[0.08] border border-white/15 text-center text-white focus:outline-none focus:border-cyan-400/60"
                />
                m
              </label>
            </div>
          )}

          {/* Phase switcher */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => switchPhase("focus")}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider cursor-pointer transition ${
                phase === "focus"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Focus
            </button>
            <button
              type="button"
              onClick={() => switchPhase("break")}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider cursor-pointer transition ${
                phase === "break"
                  ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Break
            </button>
          </div>

          {/* Circular Progress Ring */}
          <div className="relative w-60 h-60 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 240 240">
              <circle
                cx="120"
                cy="120"
                r={radius}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="10"
                fill="none"
              />
              <circle
                cx="120"
                cy="120"
                r={radius}
                stroke={phase === "focus" ? "#34d399" : "#22d3ee"}
                strokeWidth="10"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-700 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-5xl font-extrabold tracking-tight tabular-nums text-white">
                {minsDisplay}:{secsDisplay}
              </span>
              <span className="text-xs uppercase tracking-[0.2em] text-zinc-400 mt-1.5">
                {phase === "focus" ? "Deep Focus" : "Short Break"}
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className={`inline-flex items-center gap-2 px-7 py-3 rounded-full text-sm font-bold shadow-lg transition cursor-pointer ${
                phase === "focus"
                  ? "bg-emerald-400 hover:bg-emerald-300 text-zinc-950"
                  : "bg-cyan-400 hover:bg-cyan-300 text-zinc-950"
              }`}
            >
              {running ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Start
                </>
              )}
            </button>
            <button
              type="button"
              onClick={resetTimer}
              aria-label="Reset timer"
              title="Reset timer"
              className="p-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* Auto-fade option */}
          <label className="w-full pt-3 border-t border-white/[0.07] flex items-center justify-between gap-3 text-xs text-zinc-300 cursor-pointer">
            <span>Auto-fade music when focus session ends</span>
            <input
              type="checkbox"
              checked={autoFadeOnEnd}
              onChange={(e) => setAutoFadeOnEnd(e.target.checked)}
              className="accent-emerald-400 w-4 h-4 cursor-pointer"
            />
          </label>
        </div>

        {/* Right: Web Audio API Ambient Sound Mixer */}
        <div className="glass-panel rounded-3xl p-6 sm:p-7 space-y-5 border border-white/10">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">Ambient Sound Mixer</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Synthesized locally via Web Audio API — layers smoothly underneath any music.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleMasterMute}
                aria-label={masterMuted ? "Unmute ambient sounds" : "Mute ambient sounds"}
                title={masterMuted ? "Unmute mixer" : "Mute mixer"}
                className={`p-2 rounded-full transition cursor-pointer ${
                  masterMuted
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-white/[0.08] text-zinc-200 hover:bg-white/[0.14]"
                }`}
              >
                {masterMuted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              {activeCount > 0 && (
                <button
                  type="button"
                  onClick={stopAll}
                  className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-300 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3.5">
            {AMBIENT_CHANNELS.map((channel) => {
              const Icon = channel.icon;
              const val = volumes[channel.id];
              const pct = Math.round(val * 100);
              const isActive = pct > 0 && !masterMuted;
              return (
                <div
                  key={channel.id}
                  className={`glass-card rounded-2xl p-4 space-y-2.5 transition ${
                    isActive ? "ring-1 ring-emerald-400/35 bg-white/[0.07]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white/[0.07] flex items-center justify-center shrink-0">
                        <Icon className={`w-4 h-4 ${channel.accent}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {channel.label}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">{channel.desc}</p>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-zinc-300 tabular-nums shrink-0">
                      {pct}%
                    </span>
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={val}
                    onChange={(e) => setLayerVolume(channel.id, Number(e.target.value))}
                    aria-label={`${channel.label} volume`}
                    className="smusix-range w-full"
                    style={{
                      background: `linear-gradient(to right, #34d399 ${pct}%, rgba(255,255,255,0.16) ${pct}%)`,
                      borderRadius: "9999px",
                      height: "5px",
                    }}
                  />
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-zinc-500">
            Tip: Ambient sounds keep playing smoothly when you navigate to Discover, Releases, or Library.
          </p>
        </div>
      </div>
    </div>
  );
}
