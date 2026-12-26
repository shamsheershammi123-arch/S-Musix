"use client";

import React, { useState } from "react";
import {
  BatteryCharging,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  Info,
  Lock,
  Settings,
  Shuffle,
  Smartphone,
  Sun,
  X,
  XCircle,
} from "lucide-react";
import { usePlayer } from "@/contexts/PlayerContext";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { ThemeToggleButton } from "@/components/ThemeToggleButton";
import type { CrossfadeOption } from "@/types/music";

const CROSSFADE_OPTIONS: CrossfadeOption[] = [0, 2, 4, 6, 8];

export function PlaybackSettingsModal() {
  const {
    isSettingsOpen,
    closeSettings,
    backgroundPlayback,
    setBackgroundPlayback,
    keepScreenAwake,
    setKeepScreenAwake,
    wakeLockActive,
    wakeLockSupported,
    mediaSessionSupported,
    crossfadeSec,
    setCrossfadeSec,
  } = usePlayer();
  const { user } = useAuth();
  const { theme } = useTheme();

  const [tipOpen, setTipOpen] = useState(false);

  if (!isSettingsOpen) return null;

  const isBgAllowed = backgroundPlayback !== "denied";

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
      onClick={closeSettings}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="playback-settings-title"
        className="relative w-full max-w-lg glass-panel rounded-3xl p-6 shadow-2xl border border-white/15 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/[0.08] flex items-center justify-center text-emerald-400">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 id="playback-settings-title" className="text-lg font-bold text-white leading-tight">
                Playback Settings
              </h2>
              <p className="text-[11px] text-zinc-400">
                {user
                  ? "Synced to your account & this device"
                  : "Saved locally on this device"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeSettings}
            aria-label="Close playback settings"
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* 0. Appearance (Light / Dark Mode) */}
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4">
            <div className="min-w-0 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                <Sun className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Appearance</p>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  {theme === "dark"
                    ? "Dark Mode — Obsidian glass theme"
                    : "Light Mode — Clean studio light theme"}
                </p>
              </div>
            </div>

            <ThemeToggleButton variant="switch" />
          </div>

          {/* 1. Background Playback Toggle */}
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4">
            <div className="min-w-0 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                <Headphones className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Background Playback</p>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  {backgroundPlayback === "allowed"
                    ? "Allowed — keeps playing when minimized or locked."
                    : backgroundPlayback === "denied"
                      ? "Paused when minimized or tab is hidden."
                      : "Not chosen yet — toggle to set your preference."}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={backgroundPlayback === "allowed"}
              aria-label="Toggle Background Playback"
              onClick={() =>
                setBackgroundPlayback(backgroundPlayback === "allowed" ? "denied" : "allowed")
              }
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
                backgroundPlayback === "allowed"
                  ? "bg-emerald-400"
                  : isBgAllowed
                    ? "bg-zinc-600"
                    : "bg-zinc-700"
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  backgroundPlayback === "allowed" ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* 2. Keep Screen Awake (Screen Wake Lock API) */}
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4">
            <div className="min-w-0 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                <Sun className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Keep Screen Awake</p>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  {wakeLockSupported
                    ? "Prevents screen dimming while watching videos or reading synced lyrics. Releases when paused or minimized."
                    : "Not supported on this browser — safe to leave off."}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={keepScreenAwake}
              aria-label="Toggle Keep Screen Awake"
              disabled={!wakeLockSupported}
              onClick={() => setKeepScreenAwake(!keepScreenAwake)}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                !wakeLockSupported
                  ? "bg-zinc-800 opacity-50 cursor-not-allowed"
                  : keepScreenAwake
                    ? "bg-amber-400 cursor-pointer"
                    : "bg-zinc-700 cursor-pointer"
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  keepScreenAwake && wakeLockSupported ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* 2b. Smooth Dual-Deck Crossfade */}
          <div className="glass-card rounded-2xl p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                <Shuffle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">Crossfade</p>
                <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                  Smoothly blends ending Audius tracks into the next queued track.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {CROSSFADE_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setCrossfadeSec(sec)}
                  className={`py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    crossfadeSec === sec
                      ? "bg-emerald-400 text-zinc-950"
                      : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                  }`}
                >
                  {sec === 0 ? "Off" : `${sec}s`}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Live Device Support Indicators */}
          <div className="glass-card rounded-2xl p-4 space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" />
              Device Capabilities
            </p>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-300 inline-flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-zinc-400" />
                Media Session lock-screen controls
              </span>
              {mediaSessionSupported ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-medium">
                  <CheckCircle2 className="w-3 h-3" />
                  Supported
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-700/60 text-zinc-400 font-medium">
                  <XCircle className="w-3 h-3" />
                  Unavailable
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-300 inline-flex items-center gap-2">
                <Sun className="w-3.5 h-3.5 text-zinc-400" />
                Screen Wake Lock API
              </span>
              {wakeLockSupported ? (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium ${
                    wakeLockActive
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {wakeLockActive ? "Active now" : "Supported"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-700/60 text-zinc-400 font-medium">
                  <XCircle className="w-3 h-3" />
                  Not supported
                </span>
              )}
            </div>
          </div>

          {/* 4. Collapsible Android / Mobile Battery Tip + YouTube Policy Note */}
          <div className="glass-card rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setTipOpen((v) => !v)}
              aria-expanded={tipOpen}
              className="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-white/[0.03] transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <BatteryCharging className="w-4 h-4 text-cyan-400" />
                Android / Mobile Tip
              </span>
              {tipOpen ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </button>

            {tipOpen && (
              <div className="px-4 pb-4 pt-0 space-y-3 text-xs text-zinc-300 leading-relaxed border-t border-white/[0.06]">
                <p className="pt-3">
                  If Android stops audio a few minutes after locking the screen, open{" "}
                  <strong className="text-white">Settings → Apps → S-Musix (or Chrome) → Battery</strong>{" "}
                  and select <strong className="text-emerald-300">Unrestricted</strong> so the OS
                  won&apos;t put playback to sleep.
                </p>
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.07] text-zinc-400">
                  <Info className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-zinc-200">YouTube policy note:</strong> YouTube embeds
                    pause on screen lock due to YouTube platform policy.{" "}
                    <strong className="text-zinc-200">
                      Audius, Live Radio, My Cloud, and Downloads
                    </strong>{" "}
                    play continuously in the background with lock-screen controls.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
