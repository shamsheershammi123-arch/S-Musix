"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlignLeft, Globe, Languages, Loader2, Music4, Radio, Sparkles } from "lucide-react";
import { usePlayer } from "@/contexts/PlayerContext";
import { formatTime } from "@/lib/format";
import type { LyricsTransformResponse } from "@/types/music";

type LyricsDisplayMode = "original" | "romanized" | "english";

function isAbortError(err: unknown): boolean {
  return Boolean(
    err && typeof err === "object" && (err as { name?: unknown }).name === "AbortError"
  );
}

const MODE_LABELS: Record<LyricsDisplayMode, string> = {
  original: "Original",
  romanized: "Romanized",
  english: "English",
};

const ENGINE_BADGES: Record<LyricsTransformResponse["engine"], { label: string; className: string }> = {
  gemini: {
    label: "Gemini AI",
    className: "bg-emerald-400/20 text-emerald-300 border-emerald-400/30",
  },
  transliterate: {
    label: "Free transliteration",
    className: "bg-indigo-400/20 text-indigo-300 border-indigo-400/30",
  },
  mymemory: {
    label: "MyMemory",
    className: "bg-sky-400/20 text-sky-300 border-sky-400/30",
  },
  original: {
    label: "Original",
    className: "bg-white/[0.08] text-zinc-300 border-white/10",
  },
};

export function LyricsView() {
  const { currentTrack, currentTime, lyrics, lyricsLoading, seekTo } = usePlayer();
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [modeSelection, setModeSelection] = useState<{
    trackId: string;
    mode: LyricsDisplayMode;
  }>({ trackId: "", mode: "original" });
  const [transformCache, setTransformCache] = useState<
    Record<string, LyricsTransformResponse>
  >({});
  const [transformLoadingKey, setTransformLoadingKey] = useState<string | null>(null);
  const [transformError, setTransformError] = useState<string | null>(null);

  const trackId = currentTrack?.id || "";
  const activeMode: LyricsDisplayMode =
    modeSelection.trackId === trackId ? modeSelection.mode : "original";
  const cacheKey = `${trackId}:${activeMode}`;
  const activeTransform =
    activeMode !== "original" ? transformCache[cacheKey] || null : null;
  const isTransforming = activeMode !== "original" && transformLoadingKey === cacheKey;

  const plainLines = useMemo(() => {
    if (!lyrics?.plainLyrics) return [];
    return lyrics.plainLyrics.split(/\r?\n/);
  }, [lyrics]);

  const sourceLines = useMemo(() => {
    if (lyrics?.parsedLines?.length) {
      return lyrics.parsedLines.map((l) => l.text);
    }
    return plainLines;
  }, [lyrics, plainLines]);

  const activeIndex = useMemo(() => {
    if (!lyrics?.parsedLines?.length) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.parsedLines.length; i++) {
      if (lyrics.parsedLines[i].timeSec <= currentTime + 0.25) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (activeIndex >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeIndex]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSelectMode = async (nextMode: LyricsDisplayMode) => {
    if (!trackId) return;
    setTransformError(null);
    setModeSelection({ trackId, mode: nextMode });

    if (nextMode === "original" || sourceLines.length === 0) return;

    const targetKey = `${trackId}:${nextMode}`;
    if (transformCache[targetKey]) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setTransformLoadingKey(targetKey);

    try {
      const res = await fetch("/api/lyrics/transform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trackKey: trackId,
          mode: nextMode,
          lines: sourceLines,
        }),
        signal: controller.signal,
      });
      const data = (await res.json()) as LyricsTransformResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to transform lyrics");

      setTransformCache((prev) => ({ ...prev, [targetKey]: data }));
    } catch (err) {
      if (isAbortError(err)) return;
      setTransformError(err instanceof Error ? err.message : "Could not transform lyrics");
    } finally {
      setTransformLoadingKey((prev) => (prev === targetKey ? null : prev));
    }
  };

  if (!currentTrack) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-zinc-500">
        <AlignLeft className="w-10 h-10 mb-3 opacity-40" />
        <p className="text-sm">Play any track to view time-synced lyrics.</p>
      </div>
    );
  }

  if (currentTrack.isLive) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-zinc-400">
        <Radio className="w-10 h-10 mb-3 text-rose-400 opacity-80" />
        <p className="text-sm font-medium text-zinc-200">Live Radio Broadcast</p>
        <p className="text-xs text-zinc-500 mt-1">
          Lyrics are not available for live internet radio streams.
        </p>
      </div>
    );
  }

  if (lyricsLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-zinc-400">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
        <p className="text-sm">Fetching lyrics from LRCLIB...</p>
      </div>
    );
  }

  if (!lyrics || !lyrics.found) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-zinc-400">
        <Music4 className="w-10 h-10 mb-3 opacity-40" />
        <p className="text-sm font-medium text-zinc-200">No lyrics available for this track.</p>
        <p className="text-xs text-zinc-500 mt-1">
          Tried matching &ldquo;{currentTrack.title}&rdquo; by {currentTrack.artist}.
        </p>
      </div>
    );
  }

  if (lyrics.instrumental && !lyrics.parsedLines.length && !lyrics.plainLyrics) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-zinc-400">
        <Music4 className="w-10 h-10 mb-3 text-emerald-400/70" />
        <p className="text-sm font-medium text-zinc-200">Instrumental Track</p>
        <p className="text-xs text-zinc-500 mt-1">Sit back and enjoy the music.</p>
      </div>
    );
  }

  const badge = activeTransform ? ENGINE_BADGES[activeTransform.engine] : null;

  const modeSwitcher = (
    <div className="sticky top-0 z-10 -mx-2 px-2 py-2 bg-[#09090b]/85 backdrop-blur-md space-y-2 mb-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          className="inline-flex p-0.5 rounded-xl bg-white/[0.06] border border-white/[0.08]"
          role="tablist"
          aria-label="Lyrics language mode"
        >
          {(["original", "romanized", "english"] as LyricsDisplayMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={activeMode === mode}
              onClick={() => void handleSelectMode(mode)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                activeMode === mode
                  ? "bg-emerald-400 text-zinc-950 font-semibold"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              {mode === "romanized" && <Languages className="w-3 h-3" />}
              {mode === "english" && <Globe className="w-3 h-3" />}
              {MODE_LABELS[mode]}
            </button>
          ))}
        </div>

        {isTransforming ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
            <Loader2 className="w-3 h-3 animate-spin text-emerald-400" />
            {activeMode === "romanized" ? "Transliterating..." : "Translating..."}
          </span>
        ) : badge ? (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${badge.className}`}
          >
            {activeTransform?.engine === "gemini" && <Sparkles className="w-2.5 h-2.5" />}
            {activeTransform?.rateLimited ? "Rate limited — showing original" : badge.label}
          </span>
        ) : null}
      </div>

      {transformError && (
        <p className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1">
          {transformError}
        </p>
      )}
      {!transformError && activeTransform?.notice && (
        <p
          className={`text-[10px] leading-snug ${
            activeTransform.rateLimited ? "text-amber-300/90" : "text-zinc-500"
          }`}
        >
          {activeTransform.notice}
        </p>
      )}
    </div>
  );

  if (lyrics.parsedLines.length > 0) {
    return (
      <div className="space-y-1.5 py-4 px-2">
        {modeSwitcher}
        <p className="text-[11px] uppercase tracking-widest text-emerald-400/80 font-semibold mb-3 px-2">
          Synced Lyrics · Tap any line to seek
        </p>
        {lyrics.parsedLines.map((line, i) => {
          const isActive = i === activeIndex;
          const isPast = i < activeIndex;
          const subText = activeTransform?.lines?.[i];
          const showSubText =
            Boolean(subText) && subText!.trim() !== "" && subText!.trim() !== line.text.trim();

          return (
            <button
              key={`${line.timeSec}-${i}`}
              ref={isActive ? activeLineRef : null}
              type="button"
              onClick={() => seekTo(line.timeSec)}
              className={`w-full text-left px-3 py-2 rounded-xl transition-all duration-200 cursor-pointer flex items-baseline gap-3 ${
                isActive
                  ? "text-white font-bold text-lg sm:text-xl bg-white/[0.08] scale-[1.01]"
                  : isPast
                    ? "text-zinc-500 hover:text-zinc-300 text-base hover:bg-white/[0.04]"
                    : "text-zinc-300/85 hover:text-white text-base hover:bg-white/[0.04]"
              }`}
            >
              <span className="text-[10px] font-mono text-zinc-600 tabular-nums shrink-0 w-9">
                {formatTime(line.timeSec)}
              </span>
              <span className="flex flex-col min-w-0 leading-snug">
                <span>{line.text}</span>
                {showSubText && (
                  <span
                    className={`text-xs sm:text-sm font-normal mt-0.5 ${
                      isActive
                        ? "text-emerald-300/95"
                        : isPast
                          ? "text-zinc-600"
                          : "text-zinc-400"
                    }`}
                  >
                    {subText}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="py-4 px-3">
      {modeSwitcher}
      <p className="text-[11px] uppercase tracking-widest text-zinc-500 font-semibold mb-4">
        Plain Lyrics
      </p>
      <div className="space-y-1.5 font-sans text-sm sm:text-base text-zinc-200 leading-relaxed">
        {plainLines.map((line, i) => {
          const subText = activeTransform?.lines?.[i];
          const showSubText =
            Boolean(subText) && subText!.trim() !== "" && subText!.trim() !== line.trim();
          if (!line.trim()) {
            return <div key={`gap-${i}`} className="h-3" />;
          }
          return (
            <div key={`plain-${i}`}>
              <p>{line}</p>
              {showSubText && (
                <p className="text-xs sm:text-sm text-emerald-300/85 mt-0.5">{subText}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
