"use client";

import React from "react";
import { Headphones, PauseCircle, Radio } from "lucide-react";
import { usePlayer } from "@/contexts/PlayerContext";

export function BackgroundPermissionModal() {
  const { isBgPermissionModalOpen, setBackgroundPlayback, closeBgPermissionModal } = usePlayer();

  if (!isBgPermissionModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
      onClick={closeBgPermissionModal}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bg-perm-title"
        className="w-full max-w-md glass-panel rounded-3xl p-6 sm:p-7 shadow-2xl border border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-4">
          <Radio className="w-6 h-6" />
        </div>

        <h2 id="bg-perm-title" className="text-lg sm:text-xl font-bold text-white leading-snug">
          Allow S-Musix to run in the background?
        </h2>

        <p className="text-sm text-zinc-300 mt-2.5 leading-relaxed">
          Keep music playing when you switch apps, minimize the window, or lock your screen—with
          lock-screen and headset controls.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              setBackgroundPlayback("allowed");
              closeBgPermissionModal();
            }}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-semibold transition cursor-pointer"
          >
            <Headphones className="w-4 h-4" />
            Allow Background Playback
          </button>

          <button
            type="button"
            onClick={() => {
              setBackgroundPlayback("denied");
              closeBgPermissionModal();
            }}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 text-sm font-medium transition cursor-pointer"
          >
            <PauseCircle className="w-4 h-4 text-zinc-400" />
            Don&apos;t Allow (Pause When Minimized)
          </button>
        </div>

        <p className="text-[11px] text-zinc-500 text-center mt-4">
          You can change this anytime in Playback Settings.
        </p>
      </div>
    </div>
  );
}
