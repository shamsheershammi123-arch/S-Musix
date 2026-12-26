"use client";

import React from "react";
import { Heart, ListMusic, ListPlus, Pause, Play, Radio } from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { ArtistLinks } from "@/components/ArtistLinks";
import { TrackContextMenu } from "@/components/TrackContextMenu";
import { usePlayer } from "@/contexts/PlayerContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { formatCompactNumber, formatTime } from "@/lib/format";
import { getTrackKey, type PlayOptions, type UnifiedTrack } from "@/types/music";

interface TrackCardProps {
  track: UnifiedTrack;
  queueContext?: UnifiedTrack[];
  subtitleMeta?: string;
  playOptions?: PlayOptions;
  showSourceBadge?: boolean;
}

export function TrackCard({
  track,
  queueContext,
  subtitleMeta,
  playOptions,
  showSourceBadge = false,
}: TrackCardProps) {
  const { currentTrack, isPlaying, playTrack, togglePlay, addToQueue } = usePlayer();
  const { isLiked, toggleLike, openAddToPlaylist } = useLibrary();

  const isActive = currentTrack ? getTrackKey(currentTrack) === getTrackKey(track) : false;
  const liked = isLiked(track);

  const handlePlayClick = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isActive) {
      togglePlay();
    } else {
      playTrack(track, queueContext, playOptions);
    }
  };

  return (
    <div
      onClick={handlePlayClick}
      className={`group relative rounded-2xl p-3 glass-card transition-all duration-200 cursor-pointer flex flex-col ${
        isActive ? "ring-1 ring-emerald-400/50 bg-white/[0.08]" : ""
      }`}
    >
      <div className="smusix-keep-dark relative aspect-square w-full rounded-xl overflow-hidden bg-zinc-900 mb-3">
        <Artwork
          src={track.thumbnailUrl}
          alt={track.title}
          source={track.source}
          className="w-full h-full transition-transform duration-300 group-hover:scale-105"
          iconClassName="w-10 h-10"
        />

        {/* Source / Live badge */}
        <div className="absolute top-2 left-2 flex items-center gap-1">
          {track.isLive ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600/90 text-white text-[10px] font-bold uppercase tracking-wider shadow">
              <Radio className="w-2.5 h-2.5 animate-pulse" />
              Live
            </span>
          ) : track.source === "youtube" ? (
            <span className="px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-sm text-rose-300 text-[10px] font-semibold">
              {showSourceBadge ? "YouTube" : "YT"}
            </span>
          ) : track.source === "spotify" ? (
            <span className="px-1.5 py-0.5 rounded-md bg-[#1DB954]/90 text-zinc-950 text-[10px] font-bold">
              Spotify
            </span>
          ) : showSourceBadge && track.source === "audius" && !track.needsResolve && track.catalogSource !== "itunes" ? (
            <span className="px-1.5 py-0.5 rounded-md bg-purple-600/85 text-white text-[10px] font-semibold">
              Audius
            </span>
          ) : showSourceBadge && track.source === "upload" ? (
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/90 text-zinc-950 text-[10px] font-bold">
              My Cloud
            </span>
          ) : null}
        </div>

        {/* Duration pill */}
        {!track.isLive && track.durationSec > 0 && (
          <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[10px] font-medium text-zinc-200">
            {formatTime(track.durationSec)}
          </span>
        )}

        {/* Play/Pause button */}
        <button
          type="button"
          onClick={handlePlayClick}
          aria-label={isActive && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className={`absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 cursor-pointer ${
            isActive
              ? "bg-emerald-400 text-zinc-950 opacity-100 scale-100"
              : "bg-emerald-400 text-zinc-950 opacity-100 sm:opacity-0 sm:translate-y-1.5 sm:group-hover:opacity-100 sm:group-hover:translate-y-0"
          }`}
        >
          {isActive && isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>
      </div>

      <div className="min-w-0 flex-1">
        <h3 className={`text-sm font-semibold truncate ${isActive ? "text-emerald-300" : "text-zinc-100"}`}>
          {track.title}
        </h3>
        <p className="text-xs text-zinc-400 truncate mt-0.5">
          {track.isLive ? track.artist : <ArtistLinks artist={track.artist} />}
        </p>
        {(subtitleMeta || track.playCount || track.viewCount || track.bitrate) && (
          <p className="text-[11px] text-zinc-500 truncate mt-1">
            {subtitleMeta ||
              (track.viewCount
                ? `${formatCompactNumber(track.viewCount)} views`
                : track.playCount
                  ? `${formatCompactNumber(track.playCount)} plays`
                  : track.bitrate
                    ? `${track.bitrate} kbps${track.codec ? ` · ${track.codec}` : ""}`
                    : "")}
          </p>
        )}
      </div>

      {/* Quick actions */}
      <div
        className="flex items-center justify-between pt-2.5 mt-2 border-t border-white/[0.06]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => toggleLike(track)}
          aria-label={liked ? "Unlike track" : "Like track"}
          className={`p-1.5 rounded-lg transition cursor-pointer ${
            liked
              ? "text-rose-400 hover:bg-rose-500/10"
              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]"
          }`}
        >
          <Heart className={`w-4 h-4 ${liked ? "fill-current" : ""}`} />
        </button>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => addToQueue(track)}
            title="Add to queue"
            aria-label="Add to queue"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition cursor-pointer"
          >
            <ListMusic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => openAddToPlaylist(track)}
            title="Add to playlist"
            aria-label="Add to playlist"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition cursor-pointer"
          >
            <ListPlus className="w-4 h-4" />
          </button>
          <TrackContextMenu track={track} playOptions={playOptions} />
        </div>
      </div>
    </div>
  );
}
