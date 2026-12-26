"use client";

import React, { useRef, useState } from "react";
import {
  AlignLeft,
  ChevronDown,
  Clock,
  Gauge,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { ArtistLinks } from "@/components/ArtistLinks";
import { DeviceSwitcherButton } from "@/components/DeviceSwitcherButton";
import { TrackContextMenu } from "@/components/TrackContextMenu";
import { AudioVisualizer } from "@/components/AudioVisualizer";
import { TrackBookmarks } from "@/components/TrackBookmarks";
import { LyricsView } from "@/components/LyricsView";
import { QueueView } from "@/components/QueueView";
import { PlaybackModeToggle } from "@/components/PlaybackModeToggle";
import { usePlayer } from "@/contexts/PlayerContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { formatTime } from "@/lib/format";
import type { SleepTimerOption, TrackBookmarkRow } from "@/types/music";

const SLEEP_OPTIONS: SleepTimerOption[] = [0, 15, 30, 60];

export function NowPlayingSheet() {
  const {
    currentTrack,
    activeAudioEngine,
    playbackMode,
    forceAudioOnly,
    resolvedYouTubeId,
    matchedAudiusActive,
    isPlaying,
    isLoading,
    playbackError,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    dspActive,
    loopA,
    loopB,
    cycleABLoop,
    openAudioFx,
    openDeskMode,
    showRemainingTime,
    sleepTimerMinutes,
    sleepTimerRemainingSec,
    sleepFading,
    stopAfterCurrent,
    toggleStopAfterCurrent,
    toggleShowRemainingTime,
    isNowPlayingOpen,
    nowPlayingTab,
    accentRgb,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    setSleepTimer,
    closeNowPlaying,
    setNowPlayingTab,
  } = usePlayer();
  const { isLiked, toggleLike, openAddToPlaylist } = useLibrary();

  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const [bookmarks, setBookmarks] = useState<TrackBookmarkRow[]>([]);
  const headerTouchYRef = useRef<number | null>(null);
  const artTouchRef = useRef<{ x: number; y: number } | null>(null);

  if (!isNowPlayingOpen || !currentTrack) return null;

  const liked = isLiked(currentTrack);
  const progressPct =
    duration > 0 && !currentTrack.isLive ? Math.min(100, (currentTime / duration) * 100) : 0;
  const remainingSec = Math.max(0, duration - currentTime);
  const rightTimeLabel =
    showRemainingTime && duration > 0 ? `-${formatTime(remainingSec)}` : formatTime(duration);

  const isUsingYouTubeIframe =
    activeAudioEngine === "youtube" &&
    Boolean(currentTrack.source === "youtube" || resolvedYouTubeId);
  const isVideoStage = isUsingYouTubeIframe && !forceAudioOnly && playbackMode === "video";

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col overflow-hidden animate-sheet-up bg-[#09090b]"
      style={{
        backgroundImage: `radial-gradient(circle at 25% 15%, rgba(${accentRgb}, 0.34), transparent 55%), radial-gradient(circle at 80% 80%, rgba(${accentRgb}, 0.18), transparent 55%)`,
      }}
    >
      {/* Top header with drag-down close gesture, Audio/Video toggle, Devices, Sleep & Menu */}
      <div
        className="flex items-center justify-between gap-2 px-3 sm:px-8 py-3.5 border-b border-white/[0.06] shrink-0"
        onTouchStart={(e) => {
          headerTouchYRef.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(e) => {
          const startY = headerTouchYRef.current;
          const endY = e.changedTouches[0]?.clientY;
          headerTouchYRef.current = null;
          if (startY !== null && typeof endY === "number" && endY - startY >= 90) {
            closeNowPlaying();
          }
        }}
      >
        <button
          type="button"
          onClick={closeNowPlaying}
          aria-label="Close Now Playing"
          className="p-2 rounded-full hover:bg-white/10 text-zinc-200 transition cursor-pointer shrink-0"
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        <div className="flex flex-col items-center gap-1 min-w-0">
          <PlaybackModeToggle compact respectAudioOnlyTrack />
          <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-400 font-semibold truncate max-w-[160px] sm:max-w-xs">
            {currentTrack.source.toUpperCase()}
            {matchedAudiusActive ? " · AUDIO STREAM" : ""}
          </p>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={openAudioFx}
            title="Audio FX & Equalizer"
            aria-label="Open Audio FX and Equalizer"
            className={`p-2 rounded-full transition cursor-pointer ${
              dspActive
                ? "text-emerald-300 hover:bg-emerald-500/15"
                : "text-zinc-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={openDeskMode}
            title="Desk / Driving Mode"
            aria-label="Open Desk or Driving Mode"
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 text-xs font-medium transition cursor-pointer"
          >
            <Gauge className="w-4 h-4" />
            <span className="hidden sm:inline">Desk</span>
          </button>

          <DeviceSwitcherButton buttonClassName="p-2 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition cursor-pointer" />

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setSleepMenuOpen((v) => !v)}
              aria-label="Sleep timer and playback options"
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                sleepFading
                  ? "bg-amber-500/25 text-amber-300 border border-amber-500/40 animate-pulse"
                  : sleepTimerMinutes > 0 || stopAfterCurrent
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "text-zinc-300 hover:bg-white/10"
              }`}
            >
              <Clock className="w-4 h-4" />
              {sleepTimerRemainingSec
                ? formatTime(sleepTimerRemainingSec)
                : stopAfterCurrent
                  ? "Stop"
                  : ""}
            </button>

            {sleepMenuOpen && (
              <div className="absolute right-0 mt-2 w-52 rounded-xl glass-panel p-1.5 shadow-2xl z-20 border border-white/15">
                <p className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                  Sleep Timer (30s fade)
                </p>
                {SLEEP_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setSleepTimer(opt);
                      setSleepMenuOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                      sleepTimerMinutes === opt
                        ? "bg-emerald-500/20 text-emerald-300 font-semibold"
                        : "text-zinc-200 hover:bg-white/10"
                    }`}
                  >
                    {opt === 0 ? "Off" : `${opt} minutes`}
                  </button>
                ))}
                <div className="my-1.5 border-t border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    toggleStopAfterCurrent();
                    setSleepMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                    stopAfterCurrent
                      ? "bg-amber-500/20 text-amber-300 font-semibold"
                      : "text-zinc-200 hover:bg-white/10"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Square className="w-3 h-3 fill-current" />
                    Stop After Current Song
                  </span>
                  {stopAfterCurrent && (
                    <span className="text-[10px] uppercase font-bold">On</span>
                  )}
                </button>
              </div>
            )}
          </div>

          <TrackContextMenu
            track={currentTrack}
            onBeforeNavigate={closeNowPlaying}
            buttonClassName="p-2 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          />
        </div>
      </div>

      {/* Main two-column desktop / stacked mobile layout */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-10 py-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div
          className={`max-w-5xl mx-auto grid grid-cols-1 gap-8 items-start ${
            isVideoStage ? "lg:grid-cols-[minmax(480px,1fr)_360px]" : "lg:grid-cols-[1fr_400px]"
          }`}
        >
          {/* Left: Artwork / Video Stage Slot + Info + Transport */}
          <div className="flex flex-col items-center w-full min-w-0">
            {isUsingYouTubeIframe ? (
              isVideoStage ? (
                /* Widescreen 16:9 slot — YouTubeDock mirrors this exact rect (>=480x270 desktop, full-width mobile) */
                <div
                  id="smusix-np-yt-slot"
                  className="w-full max-w-[640px] lg:min-w-[480px] aspect-video rounded-2xl mb-6 bg-black/50 ring-1 ring-white/10"
                  aria-label="YouTube widescreen video player"
                />
              ) : (
                /* Audio Mode compliant 200x200 floating rounded album-art dock slot */
                <div
                  id="smusix-np-yt-slot"
                  className="w-[200px] h-[200px] rounded-2xl mb-6 bg-black/50 ring-1 ring-white/10 shrink-0"
                  aria-label="YouTube audio mode mini dock"
                />
              )
            ) : (
              /* Pure audio experience: crisp large cover artwork with swipe next/prev */
              <div
                className="w-full max-w-[320px] sm:max-w-[340px] aspect-square rounded-3xl overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/10 mb-6 bg-zinc-900 touch-pan-y"
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  artTouchRef.current = t ? { x: t.clientX, y: t.clientY } : null;
                }}
                onTouchEnd={(e) => {
                  const start = artTouchRef.current;
                  const t = e.changedTouches[0];
                  artTouchRef.current = null;
                  if (!start || !t) return;
                  const dx = t.clientX - start.x;
                  const dy = t.clientY - start.y;
                  if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                    if (dx < 0) nextTrack();
                    else prevTrack();
                  }
                }}
              >
                <Artwork
                  src={currentTrack.thumbnailUrl}
                  alt={currentTrack.title}
                  source={currentTrack.source}
                  iconClassName="w-16 h-16"
                />
              </div>
            )}

            <AudioVisualizer />

            <div className="w-full max-w-md flex items-center justify-between gap-4 mb-4">
              <div className="min-w-0">
                <h2 className="text-xl sm:text-2xl font-bold text-white truncate">
                  {currentTrack.title}
                </h2>
                <p className="text-sm text-zinc-300 truncate mt-0.5">
                  <ArtistLinks artist={currentTrack.artist} onNavigate={closeNowPlaying} />
                </p>
                {playbackError && (
                  <p className="text-xs text-rose-400 mt-1">{playbackError}</p>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleLike(currentTrack)}
                  aria-label={liked ? "Unlike" : "Like"}
                  className={`p-2.5 rounded-full transition cursor-pointer ${
                    liked
                      ? "text-rose-400 bg-rose-500/10"
                      : "text-zinc-300 hover:bg-white/10"
                  }`}
                >
                  <Heart className={`w-5 h-5 ${liked ? "fill-current" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={() => openAddToPlaylist(currentTrack)}
                  aria-label="Add to playlist"
                  className="p-2.5 rounded-full text-zinc-300 hover:bg-white/10 transition cursor-pointer"
                >
                  <ListPlus className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Seek scrubber with A–B range overlay & bookmark ticks */}
            <div className="w-full max-w-md mb-4">
              {currentTrack.isLive ? (
                <div className="flex items-center justify-center gap-2 py-2 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-300 text-xs font-semibold">
                  <Radio className="w-4 h-4 animate-pulse" />
                  LIVE INTERNET RADIO STREAM
                </div>
              ) : (
                <>
                  <div className="relative flex items-center">
                    {duration > 0 && loopA !== null && loopB !== null && (
                      <div
                        className="absolute h-[7px] rounded-full bg-cyan-400/45 border border-cyan-300/70 pointer-events-none z-0"
                        style={{
                          left: `${Math.min(100, (loopA / duration) * 100)}%`,
                          width: `${Math.max(1.5, ((loopB - loopA) / duration) * 100)}%`,
                        }}
                      />
                    )}
                    {duration > 0 &&
                      bookmarks.map((bm) => (
                        <button
                          key={`dot-${bm.id}`}
                          type="button"
                          title={`${bm.label} (${formatTime(Number(bm.timestamp_sec))})`}
                          aria-label={`Jump to ${bm.label}`}
                          onClick={() => seekTo(Number(bm.timestamp_sec))}
                          className="absolute w-2 h-2 -translate-x-1/2 rounded-full bg-emerald-300 ring-1 ring-black/60 z-10 hover:scale-125 transition cursor-pointer"
                          style={{
                            left: `${Math.min(99, Math.max(1, (Number(bm.timestamp_sec) / duration) * 100))}%`,
                          }}
                        />
                      ))}
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, duration)}
                      step={0.5}
                      value={Math.min(currentTime, Math.max(1, duration))}
                      onChange={(e) => seekTo(Number(e.target.value))}
                      aria-label="Seek track"
                      className="smusix-range w-full relative z-[5]"
                      style={{
                        background: `linear-gradient(to right, #ffffff ${progressPct}%, rgba(255,255,255,0.2) ${progressPct}%)`,
                        borderRadius: "9999px",
                        height: "5px",
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums mt-2">
                    <span>{formatTime(currentTime)}</span>

                    <button
                      type="button"
                      onClick={cycleABLoop}
                      aria-label="Toggle A-B section loop"
                      title="Tap once for A, twice for B, third time to clear"
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider transition cursor-pointer ${
                        loopA !== null && loopB !== null
                          ? "bg-cyan-400/20 text-cyan-200 border border-cyan-400/50"
                          : loopA !== null
                            ? "bg-amber-400/20 text-amber-200 border border-amber-400/40"
                            : "bg-white/[0.06] text-zinc-400 hover:text-white border border-white/[0.08]"
                      }`}
                    >
                      {loopA !== null && loopB !== null
                        ? `Loop ${formatTime(loopA)}–${formatTime(loopB)}`
                        : loopA !== null
                          ? `A ${formatTime(loopA)} → ?`
                          : "A–B"}
                    </button>

                    <button
                      type="button"
                      onClick={toggleShowRemainingTime}
                      title={showRemainingTime ? "Show total duration" : "Show remaining time"}
                      aria-label="Toggle remaining time countdown"
                      className="hover:text-white transition cursor-pointer"
                    >
                      {rightTimeLabel}
                    </button>
                  </div>
                </>
              )}
            </div>

            <TrackBookmarks onBookmarksChange={setBookmarks} />

            {/* Transport controls */}
            <div className="flex items-center justify-center gap-6 mb-6">
              <button
                type="button"
                onClick={toggleShuffle}
                aria-label="Shuffle"
                className={`p-2 rounded-full transition cursor-pointer ${
                  shuffle ? "text-emerald-400" : "text-zinc-400 hover:text-white"
                }`}
              >
                <Shuffle className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={prevTrack}
                aria-label="Previous"
                className="p-2 rounded-full text-zinc-100 hover:bg-white/10 transition cursor-pointer"
              >
                <SkipBack className="w-7 h-7 fill-current" />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="w-16 h-16 rounded-full bg-white text-zinc-950 flex items-center justify-center hover:scale-105 transition shadow-2xl cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-1" />
                )}
              </button>
              <button
                type="button"
                onClick={nextTrack}
                aria-label="Next"
                className="p-2 rounded-full text-zinc-100 hover:bg-white/10 transition cursor-pointer"
              >
                <SkipForward className="w-7 h-7 fill-current" />
              </button>
              <button
                type="button"
                onClick={cycleRepeat}
                aria-label={`Repeat ${repeat}`}
                className={`p-2 rounded-full transition cursor-pointer ${
                  repeat !== "off" ? "text-emerald-400" : "text-zinc-400 hover:text-white"
                }`}
              >
                {repeat === "one" ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
              </button>
            </div>

            {/* Volume slider */}
            <div className="w-full max-w-xs flex items-center gap-3">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? "Unmute" : "Mute"}
                className="text-zinc-400 hover:text-white cursor-pointer"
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
                className="smusix-range flex-1"
                style={{
                  background: `linear-gradient(to right, #ffffff ${(isMuted ? 0 : volume) * 100}%, rgba(255,255,255,0.2) ${(isMuted ? 0 : volume) * 100}%)`,
                  borderRadius: "9999px",
                  height: "4px",
                }}
              />
            </div>
          </div>

          {/* Right: Lyrics / Queue card */}
          <div className="glass-panel rounded-3xl flex flex-col overflow-hidden h-[460px] lg:h-[580px]">
            <div className="grid grid-cols-2 p-1.5 bg-white/[0.04] border-b border-white/[0.07] shrink-0">
              <button
                type="button"
                onClick={() => setNowPlayingTab("lyrics")}
                className={`flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                  nowPlayingTab === "lyrics"
                    ? "bg-white/15 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <AlignLeft className="w-4 h-4" />
                Lyrics
              </button>
              <button
                type="button"
                onClick={() => setNowPlayingTab("queue")}
                className={`flex items-center justify-center gap-2 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                  nowPlayingTab === "queue"
                    ? "bg-white/15 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <ListMusic className="w-4 h-4" />
                Queue
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {nowPlayingTab === "lyrics" ? <LyricsView /> : <QueueView />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
