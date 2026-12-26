"use client";

import React, { Suspense, useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Clock,
  Disc3,
  Heart,
  Library as LibraryIcon,
  ListMusic,
  Loader2,
  LogOut,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary, type LibraryPlaylistTrackItem } from "@/contexts/LibraryContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { Artwork } from "@/components/Artwork";
import { TrackRow } from "@/components/TrackRow";
import { TrackListSkeleton } from "@/components/Skeletons";
import { SpotifyEmbedSection } from "@/components/SpotifyEmbedSection";
import type { Playlist } from "@/types/music";

type LibraryTab = "liked" | "playlists" | "spotify" | "history";

const VALID_TABS = new Set<LibraryTab>(["liked", "playlists", "spotify", "history"]);

function LibraryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTabParam = searchParams.get("tab") as LibraryTab | null;
  const tab: LibraryTab =
    rawTabParam && VALID_TABS.has(rawTabParam) ? rawTabParam : "liked";

  const { user, loading: authLoading, openAuthModal, signOut } = useAuth();
  const {
    likedTracks,
    playlists,
    history,
    loadingLibrary,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    fetchPlaylistTracks,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    clearHistory,
  } = useLibrary();
  const { playQueue } = usePlayer();

  // Playlist creation
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [newPlaylistDesc, setNewPlaylistDesc] = useState("");
  const [creating, setCreating] = useState(false);

  // Selected playlist detail view
  const [activePlaylist, setActivePlaylist] = useState<Playlist | null>(null);
  const [playlistItems, setPlaylistItems] = useState<LibraryPlaylistTrackItem[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  // Inline rename state
  const [editingPlaylist, setEditingPlaylist] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");

  const switchTab = (next: LibraryTab) => {
    if (next !== "playlists") {
      setActivePlaylist(null);
    }
    const url = next === "liked" ? "/library" : `/library?tab=${next}`;
    router.replace(url, { scroll: false });
  };

  const openPlaylist = useCallback(
    async (pl: Playlist) => {
      setActivePlaylist(pl);
      setEditName(pl.name);
      setEditDesc(pl.description || "");
      setEditingPlaylist(false);
      setLoadingTracks(true);
      try {
        const items = await fetchPlaylistTracks(pl.id);
        setPlaylistItems(items);
      } finally {
        setLoadingTracks(false);
      }
    },
    [fetchPlaylistTracks]
  );

  // Derive latest playlist object from synced list without cascading effect state
  const currentPlaylist = activePlaylist
    ? playlists.find((p) => p.id === activePlaylist.id) ?? null
    : null;

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    setCreating(true);
    const res = await createPlaylist(newPlaylistName, newPlaylistDesc);
    setCreating(false);
    if (res.playlist) {
      setNewPlaylistName("");
      setNewPlaylistDesc("");
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPlaylist || !editName.trim()) return;
    const res = await updatePlaylist(currentPlaylist.id, editName, editDesc);
    if (!res.error) {
      setEditingPlaylist(false);
    }
  };

  const handleDeletePlaylist = async (pl: Playlist) => {
    if (!window.confirm(`Delete playlist "${pl.name}"?`)) return;
    const res = await deletePlaylist(pl.id);
    if (!res.error && currentPlaylist?.id === pl.id) {
      setActivePlaylist(null);
      setPlaylistItems([]);
    }
  };

  const handleRemoveItem = async (item: LibraryPlaylistTrackItem) => {
    if (!currentPlaylist) return;
    const prev = playlistItems;
    setPlaylistItems((list) => list.filter((x) => x.rowId !== item.rowId));
    const res = await removeTrackFromPlaylist(item.rowId, currentPlaylist.id);
    if (res.error) setPlaylistItems(prev);
  };

  const handleMoveItem = async (index: number, delta: -1 | 1) => {
    if (!currentPlaylist) return;
    const target = index + delta;
    if (target < 0 || target >= playlistItems.length) return;
    const next = [...playlistItems];
    [next[index], next[target]] = [next[target], next[index]];
    setPlaylistItems(next);
    await reorderPlaylistTracks(
      currentPlaylist.id,
      next.map((item) => item.rowId)
    );
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-semibold uppercase tracking-widest mb-1.5">
            <LibraryIcon className="w-3.5 h-3.5" />
            Synced Across Devices
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Your Library
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Liked songs, cross-source playlists, Spotify embeds, and listening history in one place.
          </p>
        </div>

        {user && (
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-xs font-medium transition cursor-pointer self-start sm:self-auto"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        )}
      </div>

      {authLoading ? (
        <TrackListSkeleton count={5} />
      ) : !user ? (
        <div className="glass-panel rounded-3xl p-8 sm:p-12 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-300 mx-auto mb-4">
            <LibraryIcon className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">
            Sync your music across phone &amp; laptop
          </h2>
          <p className="text-sm text-zinc-400 mb-6 leading-relaxed">
            Sign in to save Liked Songs from Audius, YouTube, Live Radio, and My Cloud, build
            custom playlists, embed your Spotify playlists, and keep your listening history synced.
          </p>
          <button
            type="button"
            onClick={() => openAuthModal("Sign in to unlock your synced Library.")}
            className="px-6 py-2.5 rounded-full bg-white text-zinc-950 text-sm font-semibold hover:bg-zinc-200 transition cursor-pointer"
          >
            Sign In / Create Account
          </button>
        </div>
      ) : (
        <>
          {/* Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => switchTab("liked")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                tab === "liked"
                  ? "bg-emerald-400 text-zinc-950 font-semibold"
                  : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
              }`}
            >
              <Heart className={`w-4 h-4 ${tab === "liked" ? "fill-current" : ""}`} />
              Liked Songs ({likedTracks.length})
            </button>
            <button
              type="button"
              onClick={() => switchTab("playlists")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                tab === "playlists"
                  ? "bg-emerald-400 text-zinc-950 font-semibold"
                  : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
              }`}
            >
              <ListMusic className="w-4 h-4" />
              Playlists ({playlists.length})
            </button>
            <button
              type="button"
              onClick={() => switchTab("spotify")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                tab === "spotify"
                  ? "bg-[#1DB954] text-zinc-950 font-semibold"
                  : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
              }`}
            >
              <Disc3 className="w-4 h-4" />
              Spotify Playlists
            </button>
            <button
              type="button"
              onClick={() => switchTab("history")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                tab === "history"
                  ? "bg-emerald-400 text-zinc-950 font-semibold"
                  : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
              }`}
            >
              <Clock className="w-4 h-4" />
              Recently Played ({history.length})
            </button>
          </div>

          {tab === "spotify" ? (
            <SpotifyEmbedSection />
          ) : loadingLibrary ? (
            <TrackListSkeleton count={6} />
          ) : tab === "liked" ? (
            likedTracks.length === 0 ? (
              <div className="glass-card rounded-2xl p-10 text-center text-sm text-zinc-400">
                <Heart className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                No liked songs yet. Tap the heart icon on any track to save it here.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => playQueue(likedTracks, 0, false)}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-emerald-400 text-zinc-950 text-sm font-semibold hover:bg-emerald-300 transition cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play All
                  </button>
                  <button
                    type="button"
                    onClick={() => playQueue(likedTracks, 0, true)}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-white/[0.08] text-zinc-100 text-sm font-medium hover:bg-white/[0.14] transition cursor-pointer"
                  >
                    <Shuffle className="w-4 h-4" />
                    Shuffle
                  </button>
                </div>

                <div className="glass-card rounded-2xl p-2 sm:p-3 space-y-0.5">
                  {likedTracks.map((track, idx) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      index={idx}
                      queueContext={likedTracks}
                      subtitle={`${track.artist} · ${track.source.toUpperCase()}`}
                    />
                  ))}
                </div>
              </div>
            )
          ) : tab === "playlists" ? (
            currentPlaylist ? (
              <div className="space-y-5">
                <button
                  type="button"
                  onClick={() => setActivePlaylist(null)}
                  className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white transition cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  All Playlists
                </button>

                <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  {editingPlaylist ? (
                    <form onSubmit={handleRenameSubmit} className="flex-1 space-y-2.5">
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white/[0.08] border border-white/15 text-base font-bold text-white focus:outline-none focus:border-emerald-400/60"
                      />
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Optional description"
                        className="w-full px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-zinc-300 focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="px-4 py-1.5 rounded-xl bg-emerald-400 text-zinc-950 text-xs font-semibold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPlaylist(false)}
                          className="px-4 py-1.5 rounded-xl bg-white/10 text-zinc-200 text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div>
                      <h2 className="text-xl sm:text-2xl font-bold text-white">
                        {currentPlaylist.name}
                      </h2>
                      {currentPlaylist.description && (
                        <p className="text-sm text-zinc-400 mt-1">
                          {currentPlaylist.description}
                        </p>
                      )}
                      <p className="text-xs text-zinc-500 mt-1">
                        {playlistItems.length}{" "}
                        {playlistItems.length === 1 ? "track" : "tracks"}
                      </p>
                    </div>
                  )}

                  {!editingPlaylist && (
                    <div className="flex flex-wrap items-center gap-2">
                      {playlistItems.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              playQueue(
                                playlistItems.map((i) => i.track),
                                0,
                                false
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-400 text-zinc-950 text-xs font-semibold cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Play
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              playQueue(
                                playlistItems.map((i) => i.track),
                                0,
                                true
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.08] text-zinc-100 text-xs font-medium cursor-pointer"
                          >
                            <Shuffle className="w-3.5 h-3.5" />
                            Shuffle
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingPlaylist(true)}
                        aria-label="Rename playlist"
                        className="p-2 rounded-full bg-white/[0.06] text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePlaylist(currentPlaylist)}
                        aria-label="Delete playlist"
                        className="p-2 rounded-full bg-white/[0.06] text-zinc-300 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {loadingTracks ? (
                  <TrackListSkeleton count={5} />
                ) : playlistItems.length === 0 ? (
                  <div className="glass-card rounded-2xl p-10 text-center text-sm text-zinc-400">
                    This playlist is empty. Use the &ldquo;Add to playlist&rdquo; button on any
                    track from Discover, New Releases, or My Cloud.
                  </div>
                ) : (
                  <div className="glass-card rounded-2xl p-2 sm:p-3 space-y-0.5">
                    {playlistItems.map((item, idx) => (
                      <TrackRow
                        key={item.rowId}
                        track={item.track}
                        index={idx}
                        queueContext={playlistItems.map((i) => i.track)}
                        subtitle={`${item.track.artist} · ${item.track.source.toUpperCase()}`}
                        hideQueueButton
                        trailing={
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveItem(idx, -1)}
                              aria-label="Move up"
                              className="p-1.5 rounded text-zinc-500 hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === playlistItems.length - 1}
                              onClick={() => handleMoveItem(idx, 1)}
                              aria-label="Move down"
                              className="p-1.5 rounded text-zinc-500 hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item)}
                              aria-label="Remove from playlist"
                              className="p-1.5 rounded text-zinc-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {/* Create playlist form */}
                <form
                  onSubmit={handleCreatePlaylist}
                  className="glass-card rounded-2xl p-4 flex flex-col sm:flex-row gap-3"
                >
                  <input
                    type="text"
                    required
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="New playlist name..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/60"
                  />
                  <input
                    type="text"
                    value={newPlaylistDesc}
                    onChange={(e) => setNewPlaylistDesc(e.target.value)}
                    placeholder="Description (optional)"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/60"
                  />
                  <button
                    type="submit"
                    disabled={creating || !newPlaylistName.trim()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-semibold disabled:opacity-50 transition cursor-pointer shrink-0"
                  >
                    {creating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    Create
                  </button>
                </form>

                {playlists.length === 0 ? (
                  <div className="glass-card rounded-2xl p-10 text-center text-sm text-zinc-400">
                    No playlists yet. Create one above to mix Audius, YouTube, Radio, and Cloud
                    tracks together!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {playlists.map((pl) => (
                      <div
                        key={pl.id}
                        onClick={() => openPlaylist(pl)}
                        className="glass-card rounded-2xl p-4 flex items-center gap-4 cursor-pointer transition hover:ring-1 hover:ring-emerald-400/40"
                      >
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                          <Artwork
                            src={pl.cover_url}
                            alt={pl.name}
                            source="upload"
                            iconClassName="w-7 h-7"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-bold text-white truncate">{pl.name}</h3>
                          <p className="text-xs text-zinc-400 truncate mt-0.5">
                            {pl.description || `${pl.trackCount || 0} tracks`}
                          </p>
                          <p className="text-[11px] text-zinc-500 mt-1">
                            {pl.trackCount || 0}{" "}
                            {pl.trackCount === 1 ? "track" : "tracks"}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          ) : history.length === 0 ? (
            <div className="glass-card rounded-2xl p-10 text-center text-sm text-zinc-400">
              <Clock className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
              Tracks you play will automatically appear here.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    playQueue(
                      history.map((h) => h.track),
                      0,
                      false
                    )
                  }
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-emerald-400 text-zinc-950 text-sm font-semibold hover:bg-emerald-300 transition cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Play Recent
                </button>
                <button
                  type="button"
                  onClick={clearHistory}
                  className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-rose-400 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear History
                </button>
              </div>

              <div className="glass-card rounded-2xl p-2 sm:p-3 space-y-0.5">
                {history.map((item, idx) => (
                  <TrackRow
                    key={item.rowId}
                    track={item.track}
                    index={idx}
                    queueContext={history.map((h) => h.track)}
                    subtitle={`${item.track.artist} · ${item.track.source.toUpperCase()}`}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto py-8">
          <TrackListSkeleton count={6} />
        </div>
      }
    >
      <LibraryContent />
    </Suspense>
  );
}
