"use client";

import React, { useEffect } from "react";
import { Play, Shuffle, X } from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { TrackRow } from "@/components/TrackRow";
import { usePlayer } from "@/contexts/PlayerContext";
import type { ArtistMix, PlayOptions } from "@/types/music";

const MIX_PLAY_OPTIONS: PlayOptions = {
  origin: "discover",
  forceAudioOnly: true,
};

interface MixDetailModalProps {
  mix: ArtistMix | null;
  onClose: () => void;
}

export function MixDetailModal({ mix, onClose }: MixDetailModalProps) {
  const { playQueue } = usePlayer();

  useEffect(() => {
    if (!mix) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mix, onClose]);

  if (!mix) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="glass-panel w-full max-w-2xl max-h-[88vh] rounded-t-3xl sm:rounded-3xl border border-white/15 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-4 p-5 border-b border-white/[0.08] shrink-0">
          <div className="w-20 h-20 rounded-2xl overflow-hidden bg-zinc-900 shrink-0 shadow-lg">
            <Artwork
              src={mix.artworkUrl}
              alt={mix.title}
              source="audius"
              iconClassName="w-8 h-8"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-widest text-emerald-400 font-semibold">
              Mixed For You
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-white truncate mt-0.5">
              {mix.title}
            </h2>
            <p className="text-xs text-zinc-400 line-clamp-2 mt-1">{mix.subtitle}</p>
            <div className="flex items-center gap-2 mt-3">
              <button
                type="button"
                onClick={() => {
                  playQueue(mix.tracks, 0, false, MIX_PLAY_OPTIONS);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-semibold transition cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Play Mix
              </button>
              <button
                type="button"
                onClick={() => {
                  playQueue(mix.tracks, 0, true, MIX_PLAY_OPTIONS);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs font-medium transition cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Shuffle
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mix"
            className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {mix.tracks.map((track, idx) => (
            <TrackRow
              key={`${mix.id}-${track.id}-${idx}`}
              track={track}
              index={idx}
              queueContext={mix.tracks}
              playOptions={MIX_PLAY_OPTIONS}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
