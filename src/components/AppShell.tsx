"use client";

import React from "react";
import Link from "next/link";
import { AudioLines, BarChart3, LogIn, Settings, Timer, UserCircle2, Users } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { MobileNav } from "@/components/MobileNav";
import { PlayerBar } from "@/components/PlayerBar";
import { NowPlayingSheet } from "@/components/NowPlayingSheet";
import { SidePanel } from "@/components/SidePanel";
import { YouTubeDock } from "@/components/YouTubeDock";
import { AuthModal } from "@/components/AuthModal";
import { AddToPlaylistModal } from "@/components/AddToPlaylistModal";
import { BackgroundPermissionModal } from "@/components/BackgroundPermissionModal";
import { PlaybackSettingsModal } from "@/components/PlaybackSettingsModal";
import { AudioFxModal } from "@/components/AudioFxModal";
import { DeskDrivingMode } from "@/components/DeskDrivingMode";
import { HandoffBanner } from "@/components/HandoffBanner";
import { InstallPromptButton } from "@/components/InstallPromptButton";
import { ThemeToggleButton } from "@/components/ThemeToggleButton";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { usePlayer } from "@/contexts/PlayerContext";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { currentTrack, accentRgb, openSettings } = usePlayer();
  const { user, openAuthModal } = useAuth();
  const { toast } = useLibrary();

  const hasTrack = Boolean(currentTrack);

  return (
    <div
      className="relative min-h-screen w-full overflow-x-clip bg-[#09090b] text-zinc-100"
      style={{
        backgroundImage: `radial-gradient(ellipse 65% 45% at 22% 0%, rgba(${accentRgb}, 0.16), transparent 65%), radial-gradient(ellipse 45% 40% at 88% 12%, rgba(99, 102, 241, 0.08), transparent 60%)`,
      }}
    >
      <ServiceWorkerRegister />

      <div className="flex min-h-screen w-full">
        <Sidebar />

        <div className="flex-1 min-w-0 flex flex-col">
          {/* Mobile top header */}
          <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[#09090b]/80 backdrop-blur-xl border-b border-white/[0.06]">
            <Link href="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400 via-cyan-400 to-indigo-500 flex items-center justify-center">
                <AudioLines className="w-4 h-4 text-zinc-950" />
              </div>
              <span className="text-base font-bold tracking-tight">S-Musix</span>
            </Link>
            <div className="flex items-center gap-1">
              <InstallPromptButton compact />
              <ThemeToggleButton className="w-7 h-7 sm:w-8 sm:h-8" />
              <Link
                href="/insights"
                aria-label="S-Musix Wrapped"
                title="S-Musix Wrapped"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-emerald-300 flex items-center justify-center transition"
              >
                <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </Link>
              <Link
                href="/jam"
                aria-label="Live Jam"
                title="Live Jam"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-indigo-300 flex items-center justify-center transition"
              >
                <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </Link>
              <Link
                href="/focus"
                aria-label="Focus Mode"
                title="Focus Mode"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-cyan-300 flex items-center justify-center transition"
              >
                <Timer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </Link>
              <button
                type="button"
                onClick={openSettings}
                aria-label="Playback Settings"
                title="Playback Settings"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              {user ? (
                <Link
                  href="/library"
                  aria-label="Account and Library"
                  className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center"
                >
                  <UserCircle2 className="w-5 h-5" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-zinc-950 text-xs font-semibold cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign In
                </button>
              )}
            </div>
          </header>

          <main
            className={`flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-5 lg:pt-7 ${
              hasTrack
                ? "pb-[calc(154px+var(--safe-bottom))] lg:pb-[108px]"
                : "pb-[calc(88px+var(--safe-bottom))] lg:pb-12"
            }`}
          >
            <HandoffBanner />
            {children}
          </main>
        </div>

        <SidePanel />
      </div>

      {/* Persistent audio UI layers */}
      <PlayerBar />
      <MobileNav />
      <YouTubeDock />
      <NowPlayingSheet />

      {/* Global Modals */}
      <AuthModal />
      <AddToPlaylistModal />
      <BackgroundPermissionModal />
      <PlaybackSettingsModal />
      <AudioFxModal />
      <DeskDrivingMode />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`smusix-keep-dark fixed left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-full text-xs font-medium shadow-2xl border backdrop-blur-xl animate-fade-in whitespace-nowrap max-w-[90vw] truncate ${
            toast.tone === "error"
              ? "bg-rose-950/90 border-rose-500/40 text-rose-200"
              : toast.tone === "success"
                ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-200"
                : "bg-zinc-900/95 border-white/15 text-zinc-100"
          }`}
          style={{
            bottom: hasTrack
              ? "calc(168px + var(--safe-bottom))"
              : "calc(82px + var(--safe-bottom))",
          }}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
