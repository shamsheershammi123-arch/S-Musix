"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Radio, Sparkles, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  generateRoomCode,
  normalizeRoomCode,
  readJamNickname,
  saveJamNickname,
} from "@/lib/jam";

export default function JamLobbyPage() {
  const router = useRouter();
  const { user } = useAuth();

  const [nickname, setNickname] = useState("");
  const [joinInput, setJoinInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      const defaultName =
        (user?.user_metadata?.full_name as string | undefined) ||
        user?.email?.split("@")[0] ||
        "Listener";
      setNickname(readJamNickname(defaultName));
    }, 0);
    return () => window.clearTimeout(id);
  }, [user]);

  const persistName = () => {
    const clean = nickname.trim() || "Guest";
    saveJamNickname(clean);
    return clean;
  };

  const handleCreate = () => {
    persistName();
    const code = generateRoomCode();
    router.push(`/jam/${encodeURIComponent(code)}?host=1`);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeRoomCode(joinInput);
    if (!code || code.length < 3) {
      setError("Enter a valid room code (e.g. SMX-482) or paste an invite link.");
      return;
    }
    setError(null);
    persistName();
    router.push(`/jam/${encodeURIComponent(code)}`);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 py-4">
      <div>
        <div className="inline-flex items-center gap-1.5 text-indigo-400 text-xs font-semibold uppercase tracking-widest mb-1.5">
          <Users className="w-3.5 h-3.5" />
          Supabase Realtime · Listen Together
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
          Live Jam Rooms
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Start a synchronized listening party with friends—shared queue, live presence, and
          real-time reactions with zero database setup.
        </p>
      </div>

      {/* Nickname card */}
      <div className="glass-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3">
        <label htmlFor="jam-nickname" className="text-xs font-semibold uppercase tracking-wider text-zinc-400 shrink-0">
          Your display name
        </label>
        <input
          id="jam-nickname"
          type="text"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={28}
          placeholder="Enter a nickname..."
          className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-400/60"
        />
      </div>

      {/* Create / Join Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="glass-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-6 border border-emerald-400/20">
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 text-emerald-400 flex items-center justify-center">
              <Radio className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-white">Host a Jam Room</h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Generate a shareable room code like <strong className="text-white">SMX-482</strong>.
              Friends hear every play, pause, skip, and seek synced to you in real time.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreate}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-semibold transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Create Jam Room
          </button>
        </div>

        <form
          onSubmit={handleJoin}
          className="glass-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-6 border border-indigo-400/20"
        >
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-400/25 text-indigo-400 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-white">Join a Room</h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Paste a friend&apos;s room code or full invite URL to jump into their live stream.
            </p>
            <input
              type="text"
              value={joinInput}
              onChange={(e) => {
                setJoinInput(e.target.value);
                setError(null);
              }}
              placeholder="SMX-482 or invite link..."
              className="w-full px-4 py-3 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-400/60"
            />
            {error && <p className="text-xs text-rose-400">{error}</p>}
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold transition cursor-pointer"
          >
            Join Jam Room
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
