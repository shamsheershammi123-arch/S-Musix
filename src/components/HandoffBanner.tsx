"use client";

import React from "react";
import { ArrowRight, Play, Smartphone, X } from "lucide-react";
import { usePlayer } from "@/contexts/PlayerContext";
import { formatTime } from "@/lib/format";

export function HandoffBanner() {
  const { handoffOffer, resumeHandoff, dismissHandoff } = usePlayer();

  if (!handoffOffer) return null;

  return (
    <div className="mb-5 glass-panel rounded-2xl p-3 sm:px-4 sm:py-3 border border-emerald-400/25 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 animate-fade-in shadow-lg">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-emerald-400">
            Continue Listening
          </p>
          <p className="text-xs sm:text-sm text-zinc-100 truncate">
            Continue from <strong className="text-white">{handoffOffer.deviceName}</strong>:{" "}
            <strong className="text-white">{handoffOffer.track.title}</strong> at{" "}
            <span className="tabular-nums text-emerald-300 font-medium">
              {formatTime(handoffOffer.positionSec)}
            </span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0 ml-auto sm:ml-0">
        <button
          type="button"
          onClick={() => void resumeHandoff()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-semibold transition cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Resume
          <ArrowRight className="w-3 h-3 hidden sm:inline" />
        </button>
        <button
          type="button"
          onClick={dismissHandoff}
          aria-label="Dismiss handoff banner"
          className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
