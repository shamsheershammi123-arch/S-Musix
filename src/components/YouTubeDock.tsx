"use client";

import React, { useEffect, useRef, useState } from "react";
import { Clapperboard, ExternalLink, Headphones } from "lucide-react";
import { usePathname } from "next/navigation";
import { usePlayer } from "@/contexts/PlayerContext";

interface YTPlayerInstance {
  loadVideoById: (options: string | { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    config: {
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface SlotRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function YouTubeDock() {
  const pathname = usePathname();
  const {
    currentTrack,
    activeAudioEngine,
    playbackMode,
    forceAudioOnly,
    resolvedYouTubeId,
    accentRgb,
    isNowPlayingOpen,
    registerYouTubeController,
    reportYouTubeState,
    setPlaybackMode,
    openTrackInVideoMode,
  } = usePlayer();

  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const pollRef = useRef<number | null>(null);
  const [slotRect, setSlotRect] = useState<SlotRect | null>(null);

  const isYouTubeEngineActive =
    activeAudioEngine === "youtube" &&
    Boolean(currentTrack?.source === "youtube" || resolvedYouTubeId);
  // Strict Audio-Only mode on Discover: NEVER expand widescreen while forceAudioOnly is true
  const effectiveMode = forceAudioOnly ? "audio" : playbackMode;

  // Mount single YouTube IFrame Player API instance once when needed (never unmounted on mode switch!)
  useEffect(() => {
    if (!isYouTubeEngineActive) return;

    let cancelled = false;

    const initPlayer = () => {
      if (cancelled || !hostRef.current || playerRef.current || !window.YT?.Player) return;

      const mountEl = document.createElement("div");
      mountEl.className = "w-full h-full";
      hostRef.current.innerHTML = "";
      hostRef.current.appendChild(mountEl);

      playerRef.current = new window.YT.Player(mountEl, {
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1,
          controls: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            const instance = e.target;
            registerYouTubeController({
              loadVideo: (videoId, startSeconds) => {
                if (typeof startSeconds === "number" && startSeconds > 0) {
                  instance.loadVideoById({ videoId, startSeconds });
                } else {
                  instance.loadVideoById(videoId);
                }
              },
              play: () => instance.playVideo(),
              pause: () => instance.pauseVideo(),
              seekTo: (sec) => instance.seekTo(sec, true),
              setVolume: (pct) => instance.setVolume(pct),
              setMuted: (muted) => (muted ? instance.mute() : instance.unMute()),
            });
          },
          onStateChange: (e) => {
            if (cancelled) return;
            const state = e.data;
            // YT states: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
            if (state === 1) {
              reportYouTubeState({
                playing: true,
                loading: false,
                error: null,
                duration: e.target.getDuration?.() || 0,
              });
            } else if (state === 2) {
              reportYouTubeState({ playing: false, loading: false });
            } else if (state === 3) {
              reportYouTubeState({ loading: true });
            } else if (state === 0) {
              reportYouTubeState({ playing: false, loading: false, ended: true });
            }
          },
          onError: () => {
            if (cancelled) return;
            reportYouTubeState({
              playing: false,
              loading: false,
              error:
                "This YouTube video cannot be embedded here. Try another track or open on YouTube.",
            });
          },
        },
      });
    };

    if (window.YT?.Player) {
      initPlayer();
    } else {
      const existingScript = document.getElementById("smusix-yt-iframe-api");
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevCallback?.();
        initPlayer();
      };
      if (!existingScript) {
        const script = document.createElement("script");
        script.id = "smusix-yt-iframe-api";
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [isYouTubeEngineActive, registerYouTubeController, reportYouTubeState]);

  // Poll YouTube playback time smoothly while active
  useEffect(() => {
    if (!isYouTubeEngineActive) {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }

    pollRef.current = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const time = p.getCurrentTime?.() || 0;
        const dur = p.getDuration?.() || 0;
        reportYouTubeState({
          currentTime: time,
          duration: dur > 0 ? dur : undefined,
        });
      } catch {
        // ignore transient player read errors
      }
    }, 350);

    return () => {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [isYouTubeEngineActive, reportYouTubeState]);

  // Align the single mounted YouTube iframe smoothly with the active layout slot
  // (Now Playing sheet slot in either mode, or /releases stage in Video mode)
  useEffect(() => {
    if (!isYouTubeEngineActive) {
      const clearId = window.setTimeout(() => setSlotRect(null), 0);
      return () => window.clearTimeout(clearId);
    }

    const slotId = isNowPlayingOpen
      ? "smusix-np-yt-slot"
      : effectiveMode === "video" && pathname === "/releases"
        ? "smusix-releases-video-stage"
        : null;

    if (!slotId) {
      const clearId = window.setTimeout(() => setSlotRect(null), 0);
      return () => window.clearTimeout(clearId);
    }

    let rafId = 0;
    let observer: ResizeObserver | null = null;
    let scrollEl: HTMLElement | null = null;

    const measure = () => {
      const el = document.getElementById(slotId);
      if (!el) {
        setSlotRect(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width < 100 || rect.height < 100) {
        setSlotRect(null);
        return;
      }
      setSlotRect({
        top: Math.round(rect.top),
        left: Math.round(rect.left),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    };

    const attach = () => {
      measure();
      const el = document.getElementById(slotId);
      if (el && typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => measure());
        observer.observe(el);
        scrollEl = el.closest(".overflow-y-auto");
        scrollEl?.addEventListener("scroll", measure, { passive: true });
      }
    };

    // Wait one animation frame for modal/page DOM slot to settle
    rafId = window.requestAnimationFrame(() => {
      attach();
      window.setTimeout(measure, 280); // Sync cleanly after NowPlaying sheet-up animation
    });

    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      scrollEl?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [isYouTubeEngineActive, isNowPlayingOpen, effectiveMode, pathname]);

  // Determine compliant positioning and sizing (ALWAYS >= 200x200px in Audio/Discover mode, never hidden while active)
  const useSlot = Boolean(slotRect && isYouTubeEngineActive);
  const inlineStyle: React.CSSProperties = !isYouTubeEngineActive
    ? {}
    : useSlot && slotRect
      ? {
          top: slotRect.top,
          left: slotRect.left,
          width: slotRect.width,
          height: slotRect.height,
          boxShadow: `0 18px 48px rgba(0,0,0,0.6), 0 0 28px rgba(${accentRgb}, ${effectiveMode === "audio" ? "0.28" : "0.18"})`,
        }
      : effectiveMode === "audio"
        ? {
            width: 200,
            height: 200,
            boxShadow: `0 14px 40px rgba(0,0,0,0.65), 0 0 24px rgba(${accentRgb}, 0.3)`,
          }
        : {
            boxShadow: `0 18px 48px rgba(0,0,0,0.65), 0 0 24px rgba(${accentRgb}, 0.22)`,
          };

  const containerClass = !isYouTubeEngineActive
    ? "fixed bottom-0 right-0 w-px h-px opacity-0 pointer-events-none overflow-hidden -z-10"
    : useSlot
      ? `group fixed overflow-hidden rounded-2xl border border-white/15 bg-black transition-[width,height,border-radius] duration-300 ease-out ${
          isNowPlayingOpen ? "z-[75]" : "z-30"
        }`
      : effectiveMode === "audio"
        ? "group fixed z-50 right-3 lg:right-5 bottom-[calc(146px+var(--safe-bottom))] lg:bottom-[96px] rounded-2xl overflow-hidden border border-white/20 bg-black transition-all duration-300 ease-out"
        : "group fixed z-50 right-3 left-3 sm:left-auto sm:right-5 bottom-[calc(146px+var(--safe-bottom))] lg:bottom-[96px] sm:w-[480px] aspect-video rounded-2xl overflow-hidden border border-white/20 bg-black transition-all duration-300 ease-out";

  const ytWatchUrl = resolvedYouTubeId
    ? `https://www.youtube.com/watch?v=${resolvedYouTubeId}`
    : currentTrack?.streamUrl || "https://www.youtube.com";

  return (
    <div
      className={containerClass}
      style={inlineStyle}
      aria-hidden={!isYouTubeEngineActive}
    >
      {/* Subtle floating action pill on hover — sits over top-right so iframe stays strictly full size (>=200x200) */}
      {isYouTubeEngineActive && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
          {forceAudioOnly ? (
            <button
              type="button"
              onClick={openTrackInVideoMode}
              title="Open in Video Mode on New Releases"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-[10px] font-medium text-rose-300 hover:bg-black/90 cursor-pointer"
            >
              <Clapperboard className="w-3 h-3" />
              Video Mode
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPlaybackMode(effectiveMode === "audio" ? "video" : "audio")}
              title={effectiveMode === "audio" ? "Switch to widescreen Video" : "Switch to Audio dock"}
              aria-label={effectiveMode === "audio" ? "Switch to Video mode" : "Switch to Audio mode"}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-[10px] font-medium text-white hover:bg-black/90 cursor-pointer"
            >
              {effectiveMode === "audio" ? (
                <>
                  <Clapperboard className="w-3 h-3 text-rose-400" />
                  Video
                </>
              ) : (
                <>
                  <Headphones className="w-3 h-3 text-emerald-400" />
                  Audio
                </>
              )}
            </button>
          )}
          <a
            href={ytWatchUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open on YouTube"
            className="p-1.5 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-zinc-200 hover:text-white"
          >
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      {/* Always fills 100% of container (strictly >= 200x200px in Audio mode, 16:9 widescreen in Video mode) */}
      <div className="w-full h-full bg-black">
        <div ref={hostRef} className="w-full h-full" />
      </div>
    </div>
  );
}
