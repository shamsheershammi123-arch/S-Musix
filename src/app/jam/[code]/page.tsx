"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  Copy,
  Crown,
  Heart,
  Loader2,
  LogOut,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  SkipBack,
  SkipForward,
  Users,
  Volume2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { Artwork } from "@/components/Artwork";
import {
  JAM_REACTIONS,
  buildQueueSyncPayload,
  buildReactionPayload,
  normalizeRoomCode,
  readJamNickname,
  type JamPlaybackSyncPayload,
  type JamPresenceMember,
  type JamQueueSyncPayload,
  type JamReactionPayload,
} from "@/lib/jam";
import { getOrCreateDeviceId } from "@/lib/device";
import { formatTime } from "@/lib/format";
import { getTrackKey, type UnifiedTrack } from "@/types/music";

interface FloatingEmoji {
  id: string;
  emoji: string;
  senderName: string;
  leftPct: number;
}

const AVATAR_COLORS = [
  "bg-emerald-500/25 text-emerald-300 border-emerald-400/40",
  "bg-indigo-500/25 text-indigo-300 border-indigo-400/40",
  "bg-rose-500/25 text-rose-300 border-rose-400/40",
  "bg-amber-500/25 text-amber-300 border-amber-400/40",
  "bg-cyan-500/25 text-cyan-300 border-cyan-400/40",
];

function JamRoomContent() {
  const params = useParams<{ code: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const roomCode = normalizeRoomCode(decodeURIComponent(params?.code || "SMX-000")) || "SMX-000";
  const wantsHost = searchParams.get("host") === "1";

  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();
  const { likedTracks, showToast } = useLibrary();
  const {
    currentTrack,
    isPlaying,
    currentTime,
    playTrack,
    playTrackAt,
    togglePlay,
    pause,
    seekTo,
    nextTrack,
    prevTrack,
  } = usePlayer();

  const memberIdRef = useRef<string>("pending");
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastRemoteStateRef = useRef<JamPlaybackSyncPayload | null>(null);
  const currentTrackRef = useRef<UnifiedTrack | null>(null);
  const isPlayingRef = useRef(false);
  const currentTimeRef = useRef(0);
  const isHostRef = useRef(wantsHost);
  const sharedQueueRef = useRef<UnifiedTrack[]>([]);

  const [nickname, setNickname] = useState("Guest");
  const [isHost, setIsHost] = useState(wantsHost);
  const [members, setMembers] = useState<JamPresenceMember[]>([]);
  const [connected, setConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sharedQueue, setSharedQueue] = useState<UnifiedTrack[]>([]);
  const [remotePreviewTrack, setRemotePreviewTrack] = useState<UnifiedTrack | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [reactions, setReactions] = useState<FloatingEmoji[]>([]);

  // Collaborative queue add panel
  const [addTab, setAddTab] = useState<"search" | "liked">("search");
  const [searchInput, setSearchInput] = useState("");
  const [searchResults, setSearchResults] = useState<UnifiedTrack[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
    isPlayingRef.current = isPlaying;
    currentTimeRef.current = currentTime;
  }, [currentTrack, isPlaying, currentTime]);

  useEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  useEffect(() => {
    sharedQueueRef.current = sharedQueue;
  }, [sharedQueue]);

  const spawnFloatingEmoji = useCallback((payload: JamReactionPayload) => {
    const leftPct = 15 + Math.floor(Math.random() * 70);
    const entry: FloatingEmoji = {
      id: payload.id,
      emoji: payload.emoji,
      senderName: payload.senderName,
      leftPct,
    };
    setReactions((prev) => [...prev.slice(-14), entry]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((item) => item.id !== entry.id));
    }, 2350);
  }, []);

  const broadcastPlayback = useCallback(
    (override?: { track?: UnifiedTrack | null; isPlaying?: boolean; positionSec?: number }) => {
      if (!channelRef.current) return;
      const payload: JamPlaybackSyncPayload = {
        track: override?.track !== undefined ? override.track : currentTrackRef.current,
        isPlaying:
          typeof override?.isPlaying === "boolean" ? override.isPlaying : isPlayingRef.current,
        positionSec:
          typeof override?.positionSec === "number"
            ? override.positionSec
            : currentTimeRef.current || 0,
        sentAt: Date.now(),
        hostMemberId: memberIdRef.current,
      };
      void channelRef.current.send({
        type: "broadcast",
        event: "playback_sync",
        payload,
      });
    },
    []
  );

  const applyRemoteSync = useCallback(
    async (payload: JamPlaybackSyncPayload, forceFromUserGesture = false) => {
      lastRemoteStateRef.current = payload;
      if (payload.hostMemberId === memberIdRef.current) return;
      if (!payload.track) return;

      setRemotePreviewTrack(payload.track);

      const latencySec = Math.max(0, Math.min(15, (Date.now() - payload.sentAt) / 1000));
      const targetPos = payload.isPlaying
        ? Math.max(0, payload.positionSec + latencySec)
        : Math.max(0, payload.positionSec);

      const active = currentTrackRef.current;
      const sameTrack = active ? getTrackKey(active) === getTrackKey(payload.track) : false;

      if (!sameTrack) {
        try {
          await playTrackAt(
            payload.track,
            targetPos,
            sharedQueueRef.current.length ? sharedQueueRef.current : undefined,
            { origin: "discover", forceAudioOnly: true }
          );
          if (!payload.isPlaying) {
            window.setTimeout(() => pause(), 250);
          }
          setAutoplayBlocked(false);
        } catch {
          if (!forceFromUserGesture) setAutoplayBlocked(true);
        }
        return;
      }

      const drift = Math.abs((currentTimeRef.current || 0) - targetPos);
      if (drift > 1.5 && !payload.track.isLive) {
        seekTo(targetPos);
      }

      if (payload.isPlaying && !isPlayingRef.current) {
        try {
          togglePlay();
          setAutoplayBlocked(false);
        } catch {
          if (!forceFromUserGesture) setAutoplayBlocked(true);
        }
      } else if (!payload.isPlaying && isPlayingRef.current) {
        pause();
      }
    },
    [playTrackAt, seekTo, pause, togglePlay]
  );

  // Join Supabase Realtime Jam channel (Broadcast + Presence) & cleanly unsubscribe on leave/unmount
  useEffect(() => {
    const devId = getOrCreateDeviceId();
    const myMemberId = `${devId}-${Math.random().toString(36).slice(2, 6)}`;
    memberIdRef.current = myMemberId;

    const fallbackName =
      (user?.user_metadata?.full_name as string | undefined) ||
      user?.email?.split("@")[0] ||
      "Guest";
    const resolvedName = readJamNickname(fallbackName);
    const initTimer = window.setTimeout(() => setNickname(resolvedName), 0);

    const channel = supabase.channel(`jam:${roomCode}`, {
      config: {
        presence: { key: myMemberId },
        broadcast: { self: false },
      },
    });
    channelRef.current = channel;

    const updatePresence = () => {
      const state = channel.presenceState<JamPresenceMember>();
      const list: JamPresenceMember[] = [];
      const seen = new Set<string>();
      for (const entries of Object.values(state)) {
        const item = entries[entries.length - 1];
        if (!item?.memberId || seen.has(item.memberId)) continue;
        seen.add(item.memberId);
        list.push(item);
      }
      list.sort((a, b) => Number(b.isHost) - Number(a.isHost) || a.joinedAt.localeCompare(b.joinedAt));
      setMembers(list);
    };

    channel
      .on("presence", { event: "sync" }, updatePresence)
      .on("broadcast", { event: "playback_sync" }, (msg) => {
        if (msg.payload) {
          void applyRemoteSync(msg.payload as JamPlaybackSyncPayload);
        }
      })
      .on("broadcast", { event: "queue_sync" }, (msg) => {
        const payload = msg.payload as JamQueueSyncPayload | undefined;
        if (payload?.queue && Array.isArray(payload.queue)) {
          setSharedQueue(payload.queue);
        }
      })
      .on("broadcast", { event: "reaction" }, (msg) => {
        const payload = msg.payload as JamReactionPayload | undefined;
        if (payload?.emoji) spawnFloatingEmoji(payload);
      })
      .on("broadcast", { event: "request_sync" }, () => {
        if (isHostRef.current) {
          broadcastPlayback();
          void channel.send({
            type: "broadcast",
            event: "queue_sync",
            payload: {
              queue: sharedQueueRef.current,
              updatedAt: Date.now(),
              byName: resolvedName,
            } satisfies JamQueueSyncPayload,
          });
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnected(true);
          const amHost = wantsHost;
          setIsHost(amHost);
          isHostRef.current = amHost;
          void channel.track({
            memberId: myMemberId,
            nickname: resolvedName,
            isHost: amHost,
            joinedAt: new Date().toISOString(),
          } satisfies JamPresenceMember);

          if (!amHost) {
            void channel.send({
              type: "broadcast",
              event: "request_sync",
              payload: { requesterId: myMemberId },
            });
          } else if (currentTrackRef.current) {
            broadcastPlayback();
          }
        }
      });

    return () => {
      window.clearTimeout(initTimer);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [supabase, roomCode, wantsHost, user, applyRemoteSync, spawnFloatingEmoji, broadcastPlayback]);

  // Host: broadcast playback changes & 8s heartbeat while playing
  useEffect(() => {
    if (!isHost || !connected || !currentTrack) return;
    broadcastPlayback();
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      broadcastPlayback();
    }, 8000);
    return () => window.clearInterval(interval);
  }, [isHost, connected, currentTrack, isPlaying, broadcastPlayback]);

  const handleLeave = () => {
    if (channelRef.current) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    router.push("/jam");
  };

  const handleCopyInvite = async () => {
    const inviteUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/jam/${encodeURIComponent(roomCode)}`
        : `/jam/${roomCode}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      showToast("Invite link copied!", "success");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Couldn't copy invite link.", "error");
    }
  };

  const handleResync = () => {
    if (lastRemoteStateRef.current) {
      void applyRemoteSync(lastRemoteStateRef.current, true);
      showToast("Synced with host playback");
    } else if (channelRef.current) {
      void channelRef.current.send({
        type: "broadcast",
        event: "request_sync",
        payload: { requesterId: memberIdRef.current },
      });
      showToast("Requested latest playback state...");
    }
  };

  const handleSendReaction = useCallback(
    (emoji: string) => {
      const payload = buildReactionPayload(emoji, nickname);
      spawnFloatingEmoji(payload);
      void channelRef.current?.send({
        type: "broadcast",
        event: "reaction",
        payload,
      });
    },
    [nickname, spawnFloatingEmoji]
  );

  const handleAddToJamQueue = useCallback(
    (track: UnifiedTrack) => {
      const next = sharedQueueRef.current.some((t) => getTrackKey(t) === getTrackKey(track))
        ? sharedQueueRef.current
        : [...sharedQueueRef.current, track];
      setSharedQueue(next);
      void channelRef.current?.send({
        type: "broadcast",
        event: "queue_sync",
        payload: buildQueueSyncPayload(next, nickname),
      });
      showToast(`Added "${track.title}" to Jam queue`, "success");
    },
    [nickname, showToast]
  );

  const handlePlayFromQueue = (track: UnifiedTrack) => {
    if (!isHost) {
      showToast("Only the Host controls room playback—add songs to queue!", "info");
      return;
    }
    void playTrack(track, sharedQueue, { origin: "discover", forceAudioOnly: true });
    broadcastPlayback({ track, isPlaying: true, positionSec: 0 });
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    setSearching(true);
    try {
      const res = await fetch(
        `/api/discover/search?q=${encodeURIComponent(q)}&source=audius`
      );
      if (res.ok) {
        const data = (await res.json()) as { tracks?: UnifiedTrack[] };
        setSearchResults(data.tracks || []);
      }
    } finally {
      setSearching(false);
    }
  };

  const displayTrack = currentTrack || remotePreviewTrack;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Room Header */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-wide font-mono">
                {roomCode}
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                  connected
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-amber-500/20 text-amber-300"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                {connected ? "Live" : "Connecting"}
              </span>
              {isHost && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-amber-500/20 text-amber-300 border border-amber-400/30">
                  <Crown className="w-2.5 h-2.5" />
                  Host
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {members.length || 1} {(members.length || 1) === 1 ? "listener" : "listeners"} in room
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-semibold transition cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied!" : "Copy Invite Link"}
          </button>
          {!isHost && (
            <button
              type="button"
              onClick={handleResync}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs font-medium transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Re-sync
            </button>
          )}
          <button
            type="button"
            onClick={handleLeave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-medium transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Leave
          </button>
        </div>
      </div>

      {/* Autoplay unlock banner for newly joined guests */}
      {autoplayBlocked && (
        <div className="glass-panel rounded-2xl p-4 border border-amber-400/35 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-zinc-100">
            <Volume2 className="w-5 h-5 text-amber-400 shrink-0" />
            <span>Browser blocked auto-play. Tap to join synchronized audio!</span>
          </div>
          <button
            type="button"
            onClick={handleResync}
            className="px-4 py-2 rounded-full bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer"
          >
            Tap to Join Audio Sync
          </button>
        </div>
      )}

      {/* Live Presence Bar */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(members.length > 0
          ? members
          : [{ memberId: "self", nickname, isHost, joinedAt: "" }]
        ).map((m, idx) => (
          <div
            key={m.memberId}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full glass-card shrink-0"
          >
            <span
              className={`w-6 h-6 rounded-full border flex items-center justify-center text-[10px] font-bold uppercase ${
                AVATAR_COLORS[idx % AVATAR_COLORS.length]
              }`}
            >
              {(m.nickname || "G").slice(0, 2)}
            </span>
            <span className="text-xs font-medium text-white max-w-[120px] truncate">
              {m.nickname}
            </span>
            {m.isHost && (
              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded-full">
                <Crown className="w-2.5 h-2.5" />
                Host
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Main Split: Room Stage & Reactions | Shared Queue & Search */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6">
        {/* Stage Card with Floating Emoji Reactions */}
        <div className="glass-panel rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-between gap-6 relative overflow-hidden min-h-[420px]">
          {/* Floating Emoji Reactions Overlay */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
            {reactions.map((r) => (
              <div
                key={r.id}
                className="absolute bottom-20 animate-float-reaction flex flex-col items-center gap-0.5"
                style={{ left: `${r.leftPct}%` }}
              >
                <span className="text-3xl sm:text-4xl drop-shadow-lg">{r.emoji}</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-black/60 text-white whitespace-nowrap">
                  {r.senderName}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-col items-center text-center gap-4 z-10 w-full">
            <div className="smusix-keep-dark w-48 h-48 sm:w-60 sm:h-60 rounded-3xl overflow-hidden bg-zinc-900 ring-1 ring-white/15 shadow-2xl">
              <Artwork
                src={displayTrack?.thumbnailUrl || null}
                alt={displayTrack?.title || "Jam Stage"}
                source={displayTrack?.source || "audius"}
                iconClassName="w-16 h-16"
              />
            </div>

            <div className="min-w-0 max-w-md">
              <h2 className="text-xl sm:text-2xl font-extrabold text-white truncate">
                {displayTrack ? displayTrack.title : "Waiting for a track..."}
              </h2>
              <p className="text-sm text-zinc-400 truncate mt-1">
                {displayTrack
                  ? displayTrack.artist
                  : isHost
                    ? "Add a track from the right panel or play any song."
                    : "Host will start the music shortly."}
              </p>
              {displayTrack && !displayTrack.isLive && (
                <p className="text-xs font-mono text-emerald-400 mt-1 tabular-nums">
                  {formatTime(currentTime)}
                  {displayTrack.durationSec > 0 ? ` / ${formatTime(displayTrack.durationSec)}` : ""}
                </p>
              )}
            </div>

            {/* Host Transport Controls */}
            {isHost ? (
              <div className="flex items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    prevTrack();
                    window.setTimeout(() => broadcastPlayback(), 200);
                  }}
                  aria-label="Previous track"
                  className="p-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white cursor-pointer"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentTrack && sharedQueue.length > 0) {
                      handlePlayFromQueue(sharedQueue[0]);
                      return;
                    }
                    const nextPlaying = !isPlaying;
                    togglePlay();
                    broadcastPlayback({ isPlaying: nextPlaying, positionSec: currentTime });
                  }}
                  aria-label={isPlaying ? "Pause room" : "Play room"}
                  className="w-14 h-14 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 flex items-center justify-center shadow-xl cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    nextTrack();
                    window.setTimeout(() => broadcastPlayback(), 200);
                  }}
                  aria-label="Next track"
                  className="p-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white cursor-pointer"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Playback synced to Host · Add tracks to the shared queue anytime
              </p>
            )}
          </div>

          {/* Emoji Reaction Bar */}
          <div className="flex items-center gap-2 z-10 flex-wrap justify-center">
            {JAM_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleSendReaction(emoji)}
                aria-label={`Send ${emoji} reaction`}
                className="w-11 h-11 rounded-full glass-card hover:scale-110 active:scale-95 text-xl flex items-center justify-center transition cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        {/* Shared Collaborative Queue & Track Picker */}
        <div className="glass-panel rounded-3xl p-4 sm:p-5 flex flex-col gap-4 max-h-[600px]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-300">
              Shared Queue ({sharedQueue.length})
            </h3>
          </div>

          {sharedQueue.length === 0 ? (
            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 text-center text-xs text-zinc-400">
              Queue is empty. Add songs below to share with everyone.
            </div>
          ) : (
            <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
              {sharedQueue.map((track, idx) => (
                <button
                  key={`${track.id}-${idx}`}
                  type="button"
                  onClick={() => handlePlayFromQueue(track)}
                  className="w-full text-left flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.07] transition cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                    <Artwork
                      src={track.thumbnailUrl}
                      alt={track.title}
                      source={track.source}
                      iconClassName="w-4 h-4"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white truncate">{track.title}</p>
                    <p className="text-[11px] text-zinc-400 truncate">{track.artist}</p>
                  </div>
                  {isHost && <Play className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                </button>
              ))}
            </div>
          )}

          {/* Add Tracks Tabs */}
          <div className="border-t border-white/[0.08] pt-3 space-y-3 flex-1 min-h-0 flex flex-col">
            <div className="grid grid-cols-2 p-1 rounded-xl bg-white/[0.05]">
              <button
                type="button"
                onClick={() => setAddTab("search")}
                className={`py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  addTab === "search" ? "bg-emerald-400 text-zinc-950 font-semibold" : "text-zinc-300"
                }`}
              >
                <Search className="w-3 h-3 inline mr-1" />
                Discover
              </button>
              <button
                type="button"
                onClick={() => setAddTab("liked")}
                className={`py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  addTab === "liked" ? "bg-emerald-400 text-zinc-950 font-semibold" : "text-zinc-300"
                }`}
              >
                <Heart className="w-3 h-3 inline mr-1" />
                Liked ({likedTracks.length})
              </button>
            </div>

            {addTab === "search" ? (
              <>
                <form onSubmit={(e) => void handleSearch(e)} className="flex gap-1.5">
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search Audius tracks..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-emerald-400/60"
                  />
                  <button
                    type="submit"
                    disabled={searching || !searchInput.trim()}
                    className="px-3 py-2 rounded-xl bg-emerald-400 text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Go"}
                  </button>
                </form>

                <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                  {searchResults.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.06] transition"
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                        <Artwork
                          src={track.thumbnailUrl}
                          alt={track.title}
                          source={track.source}
                          iconClassName="w-4 h-4"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white truncate">{track.title}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{track.artist}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddToJamQueue(track)}
                        aria-label={`Add ${track.title} to Jam queue`}
                        className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-400 hover:text-zinc-950 text-emerald-300 transition cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                {likedTracks.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-6">
                    Sign in and like songs to share them quickly here.
                  </p>
                ) : (
                  likedTracks.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.06] transition"
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                        <Artwork
                          src={track.thumbnailUrl}
                          alt={track.title}
                          source={track.source}
                          iconClassName="w-4 h-4"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-white truncate">{track.title}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{track.artist}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddToJamQueue(track)}
                        aria-label={`Add ${track.title} to Jam queue`}
                        className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-400 hover:text-zinc-950 text-emerald-300 transition cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function JamRoomPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
        </div>
      }
    >
      <JamRoomContent />
    </Suspense>
  );
}
