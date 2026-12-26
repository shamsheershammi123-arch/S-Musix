"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Cast,
  Laptop,
  MonitorSmartphone,
  Smartphone,
  Speaker,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { formatTime } from "@/lib/format";

interface DeviceSwitcherButtonProps {
  buttonClassName?: string;
  iconClassName?: string;
}

export function DeviceSwitcherButton({
  buttonClassName = "p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer",
  iconClassName = "w-4 h-4",
}: DeviceSwitcherButtonProps) {
  const { user, openAuthModal } = useAuth();
  const {
    activeDevices,
    currentDeviceId,
    audioOutputSupported,
    remotePlaybackSupported,
    currentOutputLabel,
    transferFromDevice,
    selectAudioOutput,
    promptRemotePlayback,
  } = usePlayer();

  const [open, setOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const otherActiveCount = activeDevices.filter((d) => d.deviceId !== currentDeviceId).length;

  const handleOutputClick = async () => {
    const res = await selectAudioOutput();
    setStatusMessage(res.message);
  };

  const handleCastClick = async () => {
    const res = await promptRemotePlayback();
    setStatusMessage(res.message);
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setStatusMessage(null);
          setOpen(true);
        }}
        title="Connect / Switch Device"
        aria-label="Connect or switch device"
        className={`relative ${buttonClassName}`}
      >
        <MonitorSmartphone className={iconClassName} />
        {otherActiveCount > 0 && (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#09090b]" />
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setOpen(false)}
          >
            <div
              className="glass-panel w-full max-w-sm rounded-t-3xl sm:rounded-3xl border border-white/15 shadow-2xl p-5 space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 flex items-center justify-center">
                    <MonitorSmartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">Devices &amp; Output</h2>
                    <p className="text-[11px] text-zinc-400">
                      Handoff sessions, speakers &amp; Cast
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close devices dialog"
                  className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Active S-Musix Devices */}
              <div className="space-y-2">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500">
                  Active S-Musix Sessions
                </p>

                {!user ? (
                  <div className="glass-card rounded-2xl p-3.5 space-y-2.5">
                    <p className="text-xs text-zinc-300">
                      Sign in to sync and transfer playback seamlessly between your phone and laptop.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        openAuthModal("Sign in to enable cross-device handoff.");
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-white text-zinc-950 text-xs font-semibold cursor-pointer"
                    >
                      Sign In
                    </button>
                  </div>
                ) : activeDevices.length === 0 ? (
                  <div className="glass-card rounded-2xl p-3.5 text-xs text-zinc-400">
                    Connecting to Realtime device presence...
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {activeDevices.map((dev) => {
                      const isSelf = dev.deviceId === currentDeviceId;
                      const isMobile = /iPhone|iPad|Android/i.test(dev.deviceName);
                      return (
                        <button
                          key={dev.deviceId}
                          type="button"
                          onClick={() => {
                            void transferFromDevice(dev);
                            if (!isSelf) setOpen(false);
                          }}
                          className={`w-full text-left flex items-center gap-3 p-3 rounded-2xl transition cursor-pointer ${
                            isSelf
                              ? "bg-emerald-500/15 border border-emerald-400/30"
                              : "glass-card hover:bg-white/10"
                          }`}
                        >
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              isSelf
                                ? "bg-emerald-400/20 text-emerald-300"
                                : "bg-white/[0.08] text-zinc-300"
                            }`}
                          >
                            {isMobile ? (
                              <Smartphone className="w-4 h-4" />
                            ) : (
                              <Laptop className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
                              {dev.deviceName}
                              {isSelf ? " (This device)" : ""}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {dev.trackTitle
                                ? `${dev.isPlaying ? "Playing" : "Paused"}: ${dev.trackTitle}${
                                    dev.positionSec > 0 ? ` · ${formatTime(dev.positionSec)}` : ""
                                  }`
                                : "Idle"}
                            </p>
                          </div>
                          {!isSelf && (
                            <span className="text-[10px] font-semibold uppercase text-emerald-300 shrink-0">
                              Resume
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Audio Output & Cast */}
              <div className="space-y-2">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500">
                  Speakers &amp; Cast
                </p>

                <button
                  type="button"
                  onClick={() => void handleOutputClick()}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl glass-card hover:bg-white/10 transition text-left cursor-pointer"
                >
                  <Speaker className="w-4 h-4 text-indigo-300 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white">
                      Select Audio Output
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {currentOutputLabel
                        ? currentOutputLabel
                        : audioOutputSupported
                          ? "Switch speakers or headphones"
                          : "Not supported in this browser"}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCastClick()}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl glass-card hover:bg-white/10 transition text-left cursor-pointer"
                >
                  <Cast className="w-4 h-4 text-cyan-300 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white">
                      Cast / Remote Playback
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {remotePlaybackSupported
                        ? "Send audio to compatible TV or speaker"
                        : "Not supported on this browser or source"}
                    </p>
                  </div>
                </button>

                {statusMessage && (
                  <p className="text-[11px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-400/20 rounded-xl px-3 py-2">
                    {statusMessage}
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
