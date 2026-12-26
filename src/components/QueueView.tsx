"use client";

import React from "react";
import { ArrowDown, ArrowUp, Infinity as InfinityIcon, ListMusic, Loader2, Play, Square, Trash2, X } from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { usePlayer } from "@/contexts/PlayerContext";
import { formatTime } from "@/lib/format";

export function QueueView() {
  const {
    queue,
    queueIndex,
    isPlaying,
    autoplay,
    radioLoading,
    stopAfterCurrent,
    toggleAutoplay,
    toggleStopAfterCurrent,
    playTrack,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
  } = usePlayer();

  if (queue.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-zinc-500">
        <ListMusic className="w-10 h-10 mb-3 opacity-40" />
        <p className="text-sm font-medium text-zinc-300">Your queue is empty</p>
        <p className="text-xs text-zinc-500 mt-1">
          Start playing a track or click &ldquo;Add to queue&rdquo;.
        </p>
      </div>
    );
  }

  return (
    <div className="py-3 px-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Up Next ({queue.length})
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleAutoplay}
            aria-pressed={autoplay}
            title="Automatically queue similar tracks when queue ends"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
              autoplay
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                : "bg-white/[0.06] text-zinc-400 hover:text-zinc-100"
            }`}
          >
            {radioLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <InfinityIcon className="w-3 h-3" />
            )}
            Autoplay
          </button>
          <button
            type="button"
            onClick={toggleStopAfterCurrent}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
              stopAfterCurrent
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/35"
                : "bg-white/[0.06] text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <Square className="w-2.5 h-2.5 fill-current" />
            {stopAfterCurrent ? "Stopping" : "Stop after"}
          </button>
          {queue.length > 1 && (
            <button
              type="button"
              onClick={clearQueue}
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-rose-400 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1">
        {queue.map((track, idx) => {
          const isCurrent = idx === queueIndex;
          return (
            <div
              key={`${track.id}-${idx}`}
              onClick={() => playTrack(track, queue)}
              className={`group flex items-center gap-2.5 px-2 py-2 rounded-xl transition cursor-pointer ${
                isCurrent
                  ? "bg-white/[0.1] ring-1 ring-emerald-400/40"
                  : "hover:bg-white/[0.05]"
              }`}
            >
              <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                <Artwork
                  src={track.thumbnailUrl}
                  alt={track.title}
                  source={track.source}
                  iconClassName="w-4 h-4"
                />
                {!isCurrent && (
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                    <Play className="w-3.5 h-3.5 text-white fill-current ml-0.5" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p
                  className={`text-sm font-medium truncate ${
                    isCurrent ? "text-emerald-300" : "text-zinc-100"
                  }`}
                >
                  {track.title}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {track.artist}
                  {track.isLive
                    ? " · LIVE"
                    : track.durationSec > 0
                      ? ` · ${formatTime(track.durationSec)}`
                      : ""}
                </p>
              </div>

              {isCurrent && isPlaying && (
                <div className="flex items-end gap-[2px] h-3 shrink-0 mr-1">
                  <span className="w-[2.5px] h-full bg-emerald-400 rounded-full origin-bottom eq-bar-1" />
                  <span className="w-[2.5px] h-full bg-emerald-400 rounded-full origin-bottom eq-bar-2" />
                  <span className="w-[2.5px] h-full bg-emerald-400 rounded-full origin-bottom eq-bar-3" />
                </div>
              )}

              <div
                className="flex items-center gap-0.5 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveQueueItem(idx, idx - 1)}
                  aria-label="Move up"
                  className="p-1 rounded text-zinc-500 hover:text-zinc-100 disabled:opacity-25 cursor-pointer disabled:cursor-default"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === queue.length - 1}
                  onClick={() => moveQueueItem(idx, idx + 1)}
                  aria-label="Move down"
                  className="p-1 rounded text-zinc-500 hover:text-zinc-100 disabled:opacity-25 cursor-pointer disabled:cursor-default"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeFromQueue(idx)}
                  aria-label="Remove from queue"
                  className="p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
