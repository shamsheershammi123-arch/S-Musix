"use client";

import React, { useEffect } from "react";
import { RotateCcw, SlidersHorizontal, Sparkles, Waves, X } from "lucide-react";
import { EQ_BANDS, EQ_PRESETS } from "@/lib/audio-dsp";
import { usePlayer } from "@/contexts/PlayerContext";
import type { EqPresetId } from "@/types/music";

const PRESET_ORDER: Array<Exclude<EqPresetId, "custom">> = [
  "flat",
  "deep-bass",
  "vocal-boost",
  "lofi-warmth",
  "acoustic",
  "electronic",
];

export function AudioFxModal() {
  const {
    isAudioFxOpen,
    closeAudioFx,
    dspActive,
    eqGains,
    eqPreset,
    playbackRate,
    preservePitch,
    reverbMix,
    visualizerEnabled,
    setEqBand,
    setEqPreset,
    resetAudioFx,
    setPlaybackRate,
    setPreservePitch,
    setReverbMix,
    toggleSlowedReverb,
    setVisualizerEnabled,
  } = usePlayer();

  useEffect(() => {
    if (!isAudioFxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAudioFx();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAudioFxOpen, closeAudioFx]);

  if (!isAudioFxOpen) return null;

  const isSlowedReverb =
    Math.abs(playbackRate - 0.85) < 0.01 && !preservePitch && reverbMix >= 0.3;

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onClick={closeAudioFx}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="audio-fx-title"
        className="glass-panel w-full max-w-lg max-h-[90vh] rounded-t-3xl sm:rounded-3xl border border-white/15 shadow-2xl overflow-y-auto p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 flex items-center justify-center">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 id="audio-fx-title" className="text-base sm:text-lg font-bold text-white leading-tight">
                Audio FX &amp; Equalizer
              </h2>
              <p className="text-[11px] text-zinc-400">
                6-Band Web Audio EQ, Speed/Pitch &amp; Reverb
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={resetAudioFx}
              title="Reset Audio FX"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-xs cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={closeAudioFx}
              aria-label="Close Audio FX"
              className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* DSP Status pill */}
        <div
          className={`rounded-2xl px-3.5 py-2.5 text-xs border ${
            dspActive
              ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-200"
              : "bg-white/[0.04] border-white/[0.08] text-zinc-300"
          }`}
        >
          {dspActive ? (
            <span>
              <strong className="text-emerald-300">DSP Active:</strong> EQ, Reverb &amp; live
              spectrum are processing your audio in real time.
            </span>
          ) : (
            <span>
              EQ / Reverb / Visualizer available on{" "}
              <strong className="text-white">Audius, My Cloud &amp; Offline</strong> tracks.
              Bypassed safely on Live Radio &amp; YouTube so audio stays loud and uninterrupted.
            </span>
          )}
        </div>

        {/* Presets */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              EQ Presets
            </span>
            {eqPreset === "custom" && (
              <span className="text-[10px] text-emerald-300 font-semibold uppercase">Custom</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setEqPreset(id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                  eqPreset === id
                    ? "bg-emerald-400 text-zinc-950 font-semibold"
                    : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                }`}
              >
                {EQ_PRESETS[id].label}
              </button>
            ))}
          </div>
        </div>

        {/* 6-Band EQ Faders */}
        <div className="glass-card rounded-2xl p-4">
          <div className="grid grid-cols-6 gap-2 items-end">
            {EQ_BANDS.map((band, idx) => {
              const gain = eqGains[idx] ?? 0;
              return (
                <div key={band.freq} className="flex flex-col items-center gap-2">
                  <span className="text-[10px] font-mono tabular-nums text-emerald-300">
                    {gain > 0 ? `+${gain.toFixed(0)}` : gain.toFixed(0)}dB
                  </span>
                  <div className="h-28 flex items-center justify-center">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={gain}
                      onChange={(e) => setEqBand(idx, Number(e.target.value))}
                      aria-label={`${band.label} equalizer band`}
                      className="smusix-range w-24 -rotate-90 origin-center"
                      style={{
                        background: "rgba(255,255,255,0.18)",
                        height: "4px",
                        borderRadius: "9999px",
                      }}
                    />
                  </div>
                  <span className="text-[10px] text-zinc-400 font-medium">{band.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Speed, Pitch & Slowed + Reverb */}
        <div className="glass-card rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
              <Waves className="w-4 h-4 text-indigo-300" />
              Speed, Pitch &amp; Reverb
            </span>
            <button
              type="button"
              onClick={toggleSlowedReverb}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                isSlowedReverb
                  ? "bg-indigo-400 text-zinc-950"
                  : "bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 hover:bg-indigo-500/30"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Slowed + Reverb
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-zinc-300">Playback Speed</span>
              <span className="font-mono text-emerald-300 tabular-nums">
                {playbackRate.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={playbackRate}
              onChange={(e) => setPlaybackRate(Number(e.target.value))}
              aria-label="Playback speed"
              className="smusix-range w-full"
              style={{
                background: `linear-gradient(to right, #34d399 ${((playbackRate - 0.5) / 1.5) * 100}%, rgba(255,255,255,0.16) ${((playbackRate - 0.5) / 1.5) * 100}%)`,
                height: "4px",
                borderRadius: "9999px",
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-zinc-200">Preserve Pitch</p>
              <p className="text-[11px] text-zinc-500">
                Turn off for classic slowed/nightcore pitch shift
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preservePitch}
              aria-label="Preserve Pitch"
              onClick={() => setPreservePitch(!preservePitch)}
              className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                preservePitch ? "bg-emerald-400" : "bg-zinc-700"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  preservePitch ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-zinc-300">Synthesized Reverb (Wet/Dry)</span>
              <span className="font-mono text-indigo-300 tabular-nums">
                {Math.round((reverbMix / 0.65) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.65}
              step={0.01}
              value={reverbMix}
              onChange={(e) => setReverbMix(Number(e.target.value))}
              aria-label="Reverb amount"
              className="smusix-range w-full"
              style={{
                background: `linear-gradient(to right, #818cf8 ${(reverbMix / 0.65) * 100}%, rgba(255,255,255,0.16) ${(reverbMix / 0.65) * 100}%)`,
                height: "4px",
                borderRadius: "9999px",
              }}
            />
          </div>
        </div>

        {/* Visualizer toggle */}
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-white">Live Canvas Visualizer</p>
            <p className="text-xs text-zinc-400">
              Turn off to reduce GPU/battery usage in Now Playing
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={visualizerEnabled}
            aria-label="Toggle Live Canvas Visualizer"
            onClick={() => setVisualizerEnabled(!visualizerEnabled)}
            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
              visualizerEnabled ? "bg-emerald-400" : "bg-zinc-700"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                visualizerEnabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
