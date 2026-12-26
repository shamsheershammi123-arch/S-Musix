"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  AudioLines,
  BarChart3,
  CloudUpload,
  Compass,
  Disc3,
  Flame,
  Library,
  LogIn,
  LogOut,
  Settings,
  Timer,
  UserCircle2,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { InstallPromptButton } from "@/components/InstallPromptButton";
import { ThemeToggleButton } from "@/components/ThemeToggleButton";

const NAV_ITEMS = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/releases", label: "New Releases", icon: Flame },
  { href: "/cloud", label: "My Cloud", icon: CloudUpload },
  { href: "/library", label: "Library", icon: Library },
];

function SidebarNavLinks() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isSpotifyActive = pathname === "/library" && searchParams.get("tab") === "spotify";

  return (
    <nav className="space-y-1.5 flex-1">
      {NAV_ITEMS.map((item) => {
        const active =
          item.href === "/"
            ? pathname === "/"
            : item.href === "/library"
              ? pathname.startsWith("/library") && !isSpotifyActive
              : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
              active
                ? "bg-white/[0.1] text-white shadow-inner ring-1 ring-white/[0.08]"
                : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]"
            }`}
          >
            <Icon className={`w-5 h-5 ${active ? "text-emerald-400" : ""}`} />
            {item.label}
          </Link>
        );
      })}

      <div className="pt-4 mt-4 border-t border-white/[0.06] space-y-1">
        <p className="px-3.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
          Quick Links
        </p>
        <Link
          href="/focus"
          className={`flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition ${
            pathname.startsWith("/focus")
              ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30"
              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]"
          }`}
        >
          <Timer className={`w-4 h-4 ${pathname.startsWith("/focus") ? "text-cyan-300" : "text-cyan-400/80"}`} />
          Focus Mode
        </Link>
        <Link
          href="/insights"
          className={`flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition ${
            pathname.startsWith("/insights")
              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]"
          }`}
        >
          <BarChart3 className={`w-4 h-4 ${pathname.startsWith("/insights") ? "text-emerald-300" : "text-emerald-400/80"}`} />
          S-Musix Wrapped
        </Link>
        <Link
          href="/jam"
          className={`flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition ${
            pathname.startsWith("/jam")
              ? "bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30"
              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]"
          }`}
        >
          <Users className={`w-4 h-4 ${pathname.startsWith("/jam") ? "text-indigo-300" : "text-indigo-400/80"}`} />
          Live Jam
        </Link>
        <Link
          href="/library?tab=spotify"
          className={`flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition ${
            isSpotifyActive
              ? "bg-[#1DB954]/15 text-[#1ed760] ring-1 ring-[#1DB954]/30"
              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]"
          }`}
        >
          <Disc3 className={`w-4 h-4 ${isSpotifyActive ? "text-[#1DB954]" : "text-[#1DB954]/80"}`} />
          Spotify Playlists
        </Link>
      </div>
    </nav>
  );
}

export function Sidebar() {
  const { user, loading, openAuthModal, signOut } = useAuth();
  const { openSettings } = usePlayer();

  return (
    <aside className="hidden lg:flex flex-col w-[248px] shrink-0 h-screen sticky top-0 border-r border-white/[0.08] bg-zinc-950/75 backdrop-blur-xl px-4 py-5 pb-[96px]">
      <Link href="/" className="flex items-center gap-2.5 px-2 mb-8">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 via-cyan-400 to-indigo-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <AudioLines className="w-5 h-5 text-zinc-950" />
        </div>
        <div>
          <span className="text-lg font-bold tracking-tight text-white">S-Musix</span>
          <span className="block text-[10px] uppercase tracking-[0.18em] text-zinc-500 -mt-1">
            Stream · Cloud · Live
          </span>
        </div>
      </Link>

      <Suspense
        fallback={
          <div className="flex-1 space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 rounded-xl bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        }
      >
        <SidebarNavLinks />
      </Suspense>

      <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-white/[0.07]">
        <ThemeToggleButton variant="row" />
        <button
          type="button"
          onClick={openSettings}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-zinc-300 hover:text-white text-sm font-medium transition cursor-pointer"
        >
          <Settings className="w-4 h-4 text-zinc-400" />
          Playback Settings
        </button>

        <InstallPromptButton />

        {loading ? (
          <div className="h-12 rounded-xl bg-white/[0.04] animate-pulse" />
        ) : user ? (
          <div className="glass-card rounded-xl p-2.5 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
              <UserCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-zinc-100 truncate">
                {user.user_metadata?.full_name || user.email?.split("@")[0]}
              </p>
              <p className="text-[10px] text-zinc-500 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/5 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openAuthModal()}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white text-zinc-950 text-sm font-semibold hover:bg-zinc-200 transition cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Sign In / Sync
          </button>
        )}
      </div>
    </aside>
  );
}
