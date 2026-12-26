"use client";

import React, { useRef } from "react";
import {
  AlignLeft,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { ArtistLinks } from "@/components/ArtistLinks";
import { DeviceSwitcherButton } from "@/components/DeviceSwitcherButton";
import { usePlayer } from "@/contexts/PlayerContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { formatTime } from "@/lib/format";

export function PlayerBar() {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    playbackError,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    showRemainingTime,
    dspActive,
    sidePanelTab,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleShowRemainingTime,
    openAudioFx,
    openNowPlaying,
    toggleSidePanel,
  } = usePlayer();
  const { isLiked, toggleLike } = useLibrary();

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);

  if (!currentTrack) return null;

  const liked = isLiked(currentTrack);
  const progressPct =
    duration > 0 && !currentTrack.isLive ? Math.min(100, (currentTime / duration) * 100) : 0;
  const remainingSec = Math.max(0, duration - currentTime);
  const rightTimeLabel =
    showRemainingTime && duration > 0 ? `-${formatTime(remainingSec)}` : formatTime(duration);

  const handleMiniTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    swipedRef.current = false;
  };

  const handleMiniTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      swipedRef.current = true;
      if (dx < 0) nextTrack();
      else prevTrack();
    }
  };

  return (
    <>
      {/* Mobile floating mini-player cleanly above the 64px bottom nav bar */}
      <div
        className="lg:hidden fixed left-3 right-3 z-40 rounded-2xl glass-panel shadow-2xl overflow-hidden touch-pan-y"
        style={{
          bottom: "calc(var(--bottom-nav-h) + var(--safe-bottom) + 10px)",
        }}
        onTouchStart={handleMiniTouchStart}
        onTouchEnd={handleMiniTouchEnd}
      >
        <div
          onClick={() => {
            if (swipedRef.current) {
              swipedRef.current = false;
              return;
            }
            openNowPlaying();
          }}
          className="flex items-center gap-3 px-3 py-2.5 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
            <Artwork
              src={currentTrack.thumbnailUrl}
              alt={currentTrack.title}
              source={currentTrack.source}
              iconClassName="w-4 h-4"
            />
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-zinc-100 truncate leading-tight">
              {currentTrack.title}
            </p>
            <p className="text-xs text-zinc-400 truncate mt-0.5 flex items-center gap-1.5">
              {currentTrack.isLive && (
                <span className="inline-flex items-center gap-0.5 text-rose-400 font-semibold text-[10px]">
                  <Radio className="w-2.5 h-2.5" />
                  LIVE
                </span>
              )}
              <span className="truncate">
                {playbackError ? playbackError : currentTrack.artist}
              </span>
            </p>
          </div>

          <div
            className="flex items-center gap-1 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => toggleLike(currentTrack)}
              aria-label={liked ? "Unlike" : "Like"}
              className={`p-2 rounded-full transition cursor-pointer ${
                liked ? "text-rose-400" : "text-zinc-300"
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? "fill-current" : ""}`} />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="w-9 h-9 rounded-full bg-white text-zinc-950 flex items-center justify-center shadow cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              aria-label="Next track"
              className="p-1.5 rounded-full text-zinc-300 hover:text-white cursor-pointer"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
          </div>
        </div>

        {/* Thin bottom progress bar */}
        {!currentTrack.isLive && (
          <div className="h-[2.5px] w-full bg-white/10">
            <div
              className="h-full bg-emerald-400 transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Desktop sticky bottom player bar */}
      <footer className="hidden lg:flex fixed bottom-0 left-0 right-0 z-40 h-[84px] glass-panel border-t border-white/10 items-center px-5 gap-6">
        {/* Track info */}
        <div
          onClick={() => openNowPlaying()}
          className="flex items-center gap-3 w-[280px] shrink-0 min-w-0 cursor-pointer group"
        >
          <div className="w-13 h-13 rounded-xl overflow-hidden bg-zinc-900 shrink-0 shadow-lg">
            <Artwork
              src={currentTrack.thumbnailUrl}
              alt={currentTrack.title}
              source={currentTrack.source}
              iconClassName="w-5 h-5"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-zinc-100 truncate group-hover:text-emerald-300 transition">
              {currentTrack.title}
            </p>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {playbackError ? (
                <span className="text-rose-400">{playbackError}</span>
              ) : (
                <ArtistLinks artist={currentTrack.artist} />
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleLike(currentTrack);
            }}
            aria-label={liked ? "Unlike" : "Like"}
            className={`p-2 rounded-full transition cursor-pointer shrink-0 ${
              liked ? "text-rose-400 hover:bg-rose-500/10" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? "fill-current" : ""}`} />
          </button>
        </div>

        {/* Center transport & seek bar */}
        <div className="flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto gap-1.5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Shuffle"
              className={`p-1.5 rounded-full transition cursor-pointer ${
                shuffle ? "text-emerald-400" : "text-zinc-400 hover:text-white"
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={prevTrack}
              aria-label="Previous track"
              className="p-1.5 rounded-full text-zinc-200 hover:text-white transition cursor-pointer"
            >
              <SkipBack className="w-5 h-5 fill-current" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="w-10 h-10 rounded-full bg-white text-zinc-950 flex items-center justify-center hover:scale-105 transition shadow-lg cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              aria-label="Next track"
              className="p-1.5 rounded-full text-zinc-200 hover:text-white transition cursor-pointer"
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>
            <button
              type="button"
              onClick={cycleRepeat}
              aria-label={`Repeat: ${repeat}`}
              className={`p-1.5 rounded-full transition cursor-pointer ${
                repeat !== "off" ? "text-emerald-400" : "text-zinc-400 hover:text-white"
              }`}
            >
              {repeat === "one" ? (
                <Repeat1 className="w-4 h-4" />
              ) : (
                <Repeat className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="w-full flex items-center gap-2.5">
            {currentTrack.isLive ? (
              <div className="w-full flex items-center justify-center gap-2 text-xs text-rose-400 font-semibold">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                LIVE BROADCAST
              </div>
            ) : (
              <>
                <span className="text-[11px] text-zinc-400 tabular-nums w-10 text-right">
                  {formatTime(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.5}
                  value={Math.min(currentTime, Math.max(1, duration))}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Seek timeline"
                  className="smusix-range flex-1"
                  style={{
                    background: `linear-gradient(to right, #34d399 ${progressPct}%, rgba(255,255,255,0.16) ${progressPct}%)`,
                    borderRadius: "9999px",
                    height: "4px",
                  }}
                />
                <button
                  type="button"
                  onClick={toggleShowRemainingTime}
                  title={showRemainingTime ? "Show total duration" : "Show remaining time"}
                  aria-label="Toggle remaining time countdown"
                  className="text-[11px] text-zinc-400 hover:text-zinc-100 tabular-nums w-11 text-left cursor-pointer transition"
                >
                  {rightTimeLabel}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Right utilities */}
        <div className="flex items-center justify-end gap-1 w-[310px] shrink-0">
          <button
            type="button"
            onClick={openAudioFx}
            title="Audio FX & Equalizer"
            aria-label="Open Audio FX and Equalizer"
            className={`p-2 rounded-lg transition cursor-pointer ${
              dspActive
                ? "text-emerald-400 hover:bg-emerald-500/10"
                : "text-zinc-400 hover:text-white hover:bg-white/[0.06]"
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <DeviceSwitcherButton />
          <button
            type="button"
            onClick={() => toggleSidePanel("lyrics")}
            title="Lyrics"
            aria-label="Toggle lyrics panel"
            className={`p-2 rounded-lg transition cursor-pointer ${
              sidePanelTab === "lyrics"
                ? "text-emerald-400 bg-emerald-500/10"
                : "text-zinc-400 hover:text-white hover:bg-white/[0.06]"
            }`}
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleSidePanel("queue")}
            title="Up Next Queue"
            aria-label="Toggle queue panel"
            className={`p-2 rounded-lg transition cursor-pointer ${
              sidePanelTab === "queue"
                ? "text-emerald-400 bg-emerald-500/10"
                : "text-zinc-400 hover:text-white hover:bg-white/[0.06]"
            }`}
          >
            <ListMusic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={isMuted ? "Unmute" : "Mute"}
            className="p-2 rounded-lg text-zinc-400 hover:text-white transition cursor-pointer"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={isMuted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Volume"
            className="smusix-range w-24"
            style={{
              background: `linear-gradient(to right, #f4f4f5 ${(isMuted ? 0 : volume) * 100}%, rgba(255,255,255,0.16) ${(isMuted ? 0 : volume) * 100}%)`,
              borderRadius: "9999px",
              height: "4px",
            }}
          />
          <button
            type="button"
            onClick={() => openNowPlaying()}
            title="Full-screen Now Playing"
            aria-label="Open Now Playing view"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </>
  );
}
