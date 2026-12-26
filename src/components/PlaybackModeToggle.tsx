"use client";

import React from "react";
import { Clapperboard, ExternalLink, Headphones } from "lucide-react";
import { usePlayer } from "@/contexts/PlayerContext";
import type { PlaybackMode } from "@/types/music";

interface PlaybackModeToggleProps {
  compact?: boolean;
  /** When true, disables/locks the Video button for audio-only tracks or Discover forced audio-only mode */
  respectAudioOnlyTrack?: boolean;
}

export function PlaybackModeToggle({
  compact = false,
  respectAudioOnlyTrack = false,
}: PlaybackModeToggleProps) {
  const {
    currentTrack,
    playbackMode,
    forceAudioOnly,
    resolvedYouTubeId,
    setPlaybackMode,
    openTrackInVideoMode,
  } = usePlayer();

  const isDiscoverAudioLocked = respectAudioOnlyTrack && forceAudioOnly;
  const isAudioOnlySource =
    respectAudioOnlyTrack &&
    Boolean(currentTrack) &&
    currentTrack?.source !== "youtube" &&
    !resolvedYouTubeId;
  const videoDisabled = isDiscoverAudioLocked || isAudioOnlySource;
  const canOpenVideoInReleases =
    isDiscoverAudioLocked &&
    Boolean(currentTrack?.source === "youtube" || resolvedYouTubeId);

  const handleSelect = (mode: PlaybackMode) => {
    if (mode === "video" && videoDisabled) return;
    setPlaybackMode(mode);
  };

  return (
    <div className="inline-flex flex-col items-center gap-1 shrink-0">
      <div
        role="group"
        aria-label="Playback mode"
        className={`inline-flex items-center rounded-full bg-white/[0.07] border border-white/[0.1] backdrop-blur-md ${
          compact ? "p-0.5" : "p-1"
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelect("audio")}
          aria-pressed={videoDisabled ? true : playbackMode === "audio"}
          className={`inline-flex items-center gap-1.5 rounded-full font-medium transition cursor-pointer whitespace-nowrap ${
            compact ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs"
          } ${
            videoDisabled || playbackMode === "audio"
              ? "bg-emerald-400 text-zinc-950 font-semibold shadow"
              : "text-zinc-300 hover:text-white"
          }`}
        >
          <Headphones className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
          Audio
        </button>

        {!isDiscoverAudioLocked && (
          <button
            type="button"
            onClick={() => handleSelect("video")}
            disabled={videoDisabled}
            aria-pressed={playbackMode === "video" && !videoDisabled}
            title={isAudioOnlySource ? "Audio-only track" : "Switch to widescreen Video mode"}
            className={`inline-flex items-center gap-1.5 rounded-full font-medium transition whitespace-nowrap ${
              compact ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs"
            } ${
              videoDisabled
                ? "text-zinc-500 opacity-50 cursor-not-allowed"
                : playbackMode === "video"
                  ? "bg-rose-500 text-white font-semibold shadow cursor-pointer"
                  : "text-zinc-300 hover:text-white cursor-pointer"
            }`}
          >
            <Clapperboard className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
            Video
          </button>
        )}
      </div>

      {isDiscoverAudioLocked ? (
        canOpenVideoInReleases ? (
          <button
            type="button"
            onClick={openTrackInVideoMode}
            className="inline-flex items-center gap-1 text-[10px] text-rose-300 hover:text-rose-200 transition cursor-pointer"
          >
            Open in Video Mode
            <ExternalLink className="w-2.5 h-2.5" />
          </button>
        ) : (
          <span className="text-[10px] text-zinc-400 leading-none">
            Audio-only on Discover
          </span>
        )
      ) : isAudioOnlySource ? (
        <span className="text-[10px] text-zinc-400 leading-none">Audio-only track</span>
      ) : null}
    </div>
  );
}
