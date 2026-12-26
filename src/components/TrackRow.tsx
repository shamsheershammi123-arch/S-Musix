"use client";

import React from "react";
import { Heart, ListMusic, ListPlus, Pause, Play, Radio } from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { ArtistLinks } from "@/components/ArtistLinks";
import { TrackContextMenu } from "@/components/TrackContextMenu";
import { usePlayer } from "@/contexts/PlayerContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { formatTime } from "@/lib/format";
import { getTrackKey, type PlayOptions, type UnifiedTrack } from "@/types/music";

interface TrackRowProps {
  track: UnifiedTrack;
  index?: number;
  queueContext?: UnifiedTrack[];
  subtitle?: string;
  trailing?: React.ReactNode;
  hideQueueButton?: boolean;
  playOptions?: PlayOptions;
  onPlayOverride?: (track: UnifiedTrack) => void;
}

export function TrackRow({
  track,
  index,
  queueContext,
  subtitle,
  trailing,
  hideQueueButton = false,
  playOptions,
  onPlayOverride,
}: TrackRowProps) {
  const { currentTrack, isPlaying, playTrack, togglePlay, addToQueue } = usePlayer();
  const { isLiked, toggleLike, openAddToPlaylist } = useLibrary();

  const isActive = currentTrack ? getTrackKey(currentTrack) === getTrackKey(track) : false;
  const liked = isLiked(track);

  const handleRowClick = () => {
    if (isActive) {
      togglePlay();
    } else if (onPlayOverride) {
      onPlayOverride(track);
    } else {
      playTrack(track, queueContext, playOptions);
    }
  };

  return (
    <div
      onClick={handleRowClick}
      className={`group flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-xl transition cursor-pointer ${
        isActive
          ? "bg-white/[0.09] ring-1 ring-emerald-400/35"
          : "hover:bg-white/[0.05]"
      }`}
    >
      {typeof index === "number" && (
        <div className="w-6 text-center shrink-0 hidden sm:flex items-center justify-center">
          {isActive && isPlaying ? (
            <div className="flex items-end gap-[2px] h-3.5">
              <span className="w-[3px] h-full bg-emerald-400 rounded-full origin-bottom eq-bar-1" />
              <span className="w-[3px] h-full bg-emerald-400 rounded-full origin-bottom eq-bar-2" />
              <span className="w-[3px] h-full bg-emerald-400 rounded-full origin-bottom eq-bar-3" />
            </div>
          ) : (
            <span className="text-xs font-medium text-zinc-500 group-hover:hidden">
              {index + 1}
            </span>
          )}
          {!(isActive && isPlaying) && (
            <Play className="w-3.5 h-3.5 text-zinc-100 fill-current hidden group-hover:block" />
          )}
        </div>
      )}

      <div className="smusix-keep-dark relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
        <Artwork
          src={track.thumbnailUrl}
          alt={track.title}
          source={track.source}
          className="w-full h-full"
          iconClassName="w-5 h-5"
        />
        <div
          className={`absolute inset-0 bg-black/50 flex items-center justify-center transition ${
            isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          {isActive && isPlaying ? (
            <Pause className="w-4 h-4 text-emerald-300 fill-current" />
          ) : (
            <Play className="w-4 h-4 text-white fill-current ml-0.5" />
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <p
            className={`text-sm font-medium truncate ${
              isActive ? "text-emerald-300" : "text-zinc-100"
            }`}
          >
            {track.title}
          </p>
          {track.isLive && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-bold uppercase shrink-0">
              <Radio className="w-2.5 h-2.5" />
              Live
            </span>
          )}
        </div>
        <p className="text-xs text-zinc-400 truncate mt-0.5">
          {subtitle || (track.isLive ? track.artist : <ArtistLinks artist={track.artist} />)}
        </p>
      </div>

      <span className="text-xs text-zinc-500 tabular-nums hidden md:inline shrink-0">
        {track.isLive ? "LIVE" : track.durationSec > 0 ? formatTime(track.durationSec) : "--:--"}
      </span>

      <div
        className="flex items-center gap-0.5 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => toggleLike(track)}
          aria-label={liked ? "Unlike" : "Like"}
          className={`p-1.5 rounded-lg transition cursor-pointer ${
            liked
              ? "text-rose-400"
              : "text-zinc-400 hover:text-zinc-100 sm:opacity-0 sm:group-hover:opacity-100"
          }`}
        >
          <Heart className={`w-4 h-4 ${liked ? "fill-current" : ""}`} />
        </button>
        {!hideQueueButton && (
          <button
            type="button"
            onClick={() => addToQueue(track)}
            title="Add to queue"
            aria-label="Add to queue"
            className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 opacity-0 group-hover:opacity-100 transition cursor-pointer"
          >
            <ListMusic className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => openAddToPlaylist(track)}
          title="Add to playlist"
          aria-label="Add to playlist"
          className="hidden sm:inline-flex p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 opacity-0 group-hover:opacity-100 transition cursor-pointer"
        >
          <ListPlus className="w-4 h-4" />
        </button>
        {trailing}
        <TrackContextMenu track={track} playOptions={playOptions} />
      </div>
    </div>
  );
}
