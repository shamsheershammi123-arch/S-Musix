"use client";

import React, { useEffect, useRef } from "react";
import { Activity, Eye, EyeOff } from "lucide-react";
import { usePlayer } from "@/contexts/PlayerContext";

export function AudioVisualizer() {
  const {
    currentTrack,
    isPlaying,
    dspActive,
    visualizerEnabled,
    accentRgb,
    setVisualizerEnabled,
    getFrequencyData,
  } = usePlayer();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visualizerEnabled) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const BAR_COUNT = 32;
    const freqBuf = new Uint8Array(new ArrayBuffer(64));
    let rafId = 0;
    let phase = 0;

    const draw = () => {
      if (document.hidden) {
        rafId = 0;
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const width = rect.width;
      const height = rect.height;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const gap = 3;
      const barWidth = Math.max(2, (width - gap * (BAR_COUNT - 1)) / BAR_COUNT);
      const hasLiveData = isPlaying && dspActive && getFrequencyData(freqBuf);

      const grad = ctx.createLinearGradient(0, height, 0, 0);
      grad.addColorStop(0, `rgba(${accentRgb}, 0.55)`);
      grad.addColorStop(0.55, "rgba(52, 211, 153, 0.85)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0.92)");
      ctx.fillStyle = grad;

      phase += isPlaying ? 0.065 : 0.01;

      for (let i = 0; i < BAR_COUNT; i++) {
        let norm = 0.08;
        if (hasLiveData) {
          const bin = Math.min(freqBuf.length - 1, Math.floor((i / BAR_COUNT) * (freqBuf.length * 0.72)));
          norm = Math.max(0.08, freqBuf[bin] / 255);
        } else if (isPlaying) {
          // Subtle ambient wave fallback for YouTube & non-CORS Live Radio
          const wave1 = Math.sin(phase + i * 0.38) * 0.25 + 0.35;
          const wave2 = Math.cos(phase * 1.4 - i * 0.22) * 0.16;
          norm = Math.max(0.1, Math.min(0.82, wave1 + wave2));
        }

        const barH = Math.max(3, norm * (height - 4));
        const x = i * (barWidth + gap);
        const y = height - barH;
        const r = Math.min(barWidth / 2, 3);

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, [r, r, 1, 1]);
        ctx.fill();
      }

      ctx.restore();
      if (isPlaying) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();

    const onVisibility = () => {
      if (!document.hidden && isPlaying && !rafId) {
        rafId = window.requestAnimationFrame(draw);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isPlaying, dspActive, visualizerEnabled, accentRgb, getFrequencyData]);

  if (!currentTrack) return null;

  return (
    <div className="w-full max-w-md mb-4">
      <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
        <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
          <Activity className="w-3 h-3 text-emerald-400" />
          {!visualizerEnabled
            ? "Visualizer Off"
            : dspActive
              ? "Live Spectrum"
              : "Ambient Visualizer (YouTube / Radio)"}
        </span>
        <button
          type="button"
          onClick={() => setVisualizerEnabled(!visualizerEnabled)}
          aria-label={visualizerEnabled ? "Hide visualizer to save battery" : "Show visualizer"}
          className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-white transition cursor-pointer"
        >
          {visualizerEnabled ? (
            <>
              <EyeOff className="w-3 h-3" />
              Hide
            </>
          ) : (
            <>
              <Eye className="w-3 h-3" />
              Show
            </>
          )}
        </button>
      </div>

      {visualizerEnabled && (
        <div className="h-12 w-full rounded-xl bg-white/[0.03] border border-white/[0.06] px-2 py-1.5 overflow-hidden">
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>
      )}
    </div>
  );
}
