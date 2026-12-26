"use client";

import React, { useEffect, useState } from "react";
import { Heart, Loader2, Pause, Play, SkipBack, SkipForward, Sun, X } from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { usePlayer } from "@/contexts/PlayerContext";
import { useLibrary } from "@/contexts/LibraryContext";

function formatClock(now: Date): { time: string; date: string } {
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const date = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  return { time, date };
}

export function DeskDrivingMode() {
  const {
    isDeskModeOpen,
    closeDeskMode,
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    accentRgb,
    togglePlay,
    nextTrack,
    prevTrack,
  } = usePlayer();
  const { isLiked, toggleLike } = useLibrary();

  const [now, setNow] = useState<Date | null>(null);
  const [wakeHeld, setWakeHeld] = useState(false);

  // Live clock tick
  useEffect(() => {
    if (!isDeskModeOpen) return;
    const init = window.setTimeout(() => setNow(new Date()), 0);
    const interval = window.setInterval(() => setNow(new Date()), 1000);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDeskMode();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(interval);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isDeskModeOpen, closeDeskMode]);

  // Dedicated Screen Wake Lock automatically held while Desk/Driving Mode is open & visible
  useEffect(() => {
    if (!isDeskModeOpen) return;
    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;

    const release = async () => {
      if (sentinel && !sentinel.released) {
        try {
          await sentinel.release();
        } catch {
          // ignore
        }
      }
      sentinel = null;
      if (!cancelled) setWakeHeld(false);
    };

    const acquire = async () => {
      if (document.hidden) return;
      if (!("wakeLock" in navigator) || typeof navigator.wakeLock?.request !== "function") return;
      try {
        const s = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await s.release().catch(() => {});
          return;
        }
        sentinel = s;
        setWakeHeld(true);
        s.addEventListener("release", () => {
          if (!cancelled) setWakeHeld(false);
        });
      } catch {
        if (!cancelled) setWakeHeld(false);
      }
    };

    const id = window.setTimeout(() => void acquire(), 0);
    const onVisibility = () => {
      if (document.hidden) void release();
      else void acquire();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", onVisibility);
      void release();
    };
  }, [isDeskModeOpen]);

  if (!isDeskModeOpen || !currentTrack) return null;

  const liked = isLiked(currentTrack);
  const progressPct =
    duration > 0 && !currentTrack.isLive ? Math.min(100, (currentTime / duration) * 100) : 0;
  const clock = now ? formatClock(now) : { time: "--:--", date: "" };

  return (
    <div
      className="smusix-keep-dark fixed inset-0 z-[95] bg-[#050506] flex flex-col justify-between p-6 sm:p-10 select-none overflow-hidden animate-fade-in"
      style={{
        backgroundImage: `radial-gradient(circle at 50% 20%, rgba(${accentRgb}, 0.25), transparent 60%)`,
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Desk and Driving Mode"
    >
      {/* Top Bar: Wake Lock status + Exit */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-xs text-zinc-300">
          <Sun className={`w-3.5 h-3.5 ${wakeHeld ? "text-amber-300" : "text-zinc-500"}`} />
          <span>{wakeHeld ? "Screen Awake" : "Desk / Driving Mode"}</span>
        </div>

        <button
          type="button"
          onClick={closeDeskMode}
          aria-label="Exit Desk and Driving Mode"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-sm font-semibold transition cursor-pointer"
        >
          <X className="w-4 h-4" />
          Exit
        </button>
      </div>

      {/* Center: Giant Clock + Large Artwork + Bold Track Meta */}
      <div className="flex-1 flex flex-col items-center justify-center gap-6 sm:gap-8 min-h-0 py-4">
        <div className="text-center">
          <div className="text-6xl sm:text-8xl font-black tracking-tight text-white tabular-nums leading-none">
            {clock.time}
          </div>
          {clock.date && (
            <p className="text-sm sm:text-base text-zinc-400 font-medium mt-2 uppercase tracking-widest">
              {clock.date}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-5 sm:gap-8 max-w-2xl w-full">
          <div className="w-40 h-40 sm:w-52 sm:h-52 rounded-3xl overflow-hidden bg-zinc-900 ring-2 ring-white/15 shadow-2xl shrink-0">
            <Artwork
              src={currentTrack.thumbnailUrl}
              alt={currentTrack.title}
              source={currentTrack.source}
              iconClassName="w-16 h-16"
            />
          </div>
          <div className="text-center sm:text-left min-w-0">
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white line-clamp-2 leading-tight">
              {currentTrack.title}
            </h2>
            <p className="text-base sm:text-xl text-zinc-300 font-medium mt-2 truncate">
              {currentTrack.artist}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom: Oversized High-Contrast Controls + Thin Progress */}
      <div className="space-y-6 pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-center gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => toggleLike(currentTrack)}
            aria-label={liked ? "Unlike" : "Like"}
            className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center border transition cursor-pointer ${
              liked
                ? "bg-rose-500/20 border-rose-400/50 text-rose-400"
                : "bg-white/[0.08] border-white/15 text-zinc-100 hover:bg-white/15"
            }`}
          >
            <Heart className={`w-7 h-7 ${liked ? "fill-current" : ""}`} />
          </button>

          <button
            type="button"
            onClick={prevTrack}
            aria-label="Previous track"
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/[0.1] border border-white/20 text-white hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
          >
            <SkipBack className="w-8 h-8 fill-current" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white text-zinc-950 hover:scale-105 flex items-center justify-center shadow-2xl transition cursor-pointer"
          >
            {isLoading ? (
              <Loader2 className="w-9 h-9 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-9 h-9 fill-current" />
            ) : (
              <Play className="w-9 h-9 fill-current ml-1" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            aria-label="Next track"
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/[0.1] border border-white/20 text-white hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
          >
            <SkipForward className="w-8 h-8 fill-current" />
          </button>
        </div>

        {!currentTrack.isLive && (
          <div className="w-full max-w-2xl mx-auto h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
