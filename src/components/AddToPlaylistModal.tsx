"use client";

import React, { useState } from "react";
import { ListPlus, Loader2, Plus, X } from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { useLibrary } from "@/contexts/LibraryContext";

export function AddToPlaylistModal() {
  const {
    playlistPickerTrack,
    closeAddToPlaylist,
    playlists,
    addTrackToPlaylist,
    createPlaylist,
  } = useLibrary();

  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!playlistPickerTrack) return null;

  const handleSelect = async (playlistId: string) => {
    setAddingId(playlistId);
    setError(null);
    const res = await addTrackToPlaylist(playlistId, playlistPickerTrack);
    setAddingId(null);
    if (res.error) {
      setError(res.error);
    } else {
      closeAddToPlaylist();
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    const created = await createPlaylist(newName.trim());
    if (created.error || !created.playlist) {
      setError(created.error || "Could not create playlist.");
      setCreating(false);
      return;
    }
    await addTrackToPlaylist(created.playlist.id, playlistPickerTrack);
    setNewName("");
    setCreating(false);
    closeAddToPlaylist();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={closeAddToPlaylist}
    >
      <div
        className="relative w-full max-w-md glass-panel rounded-3xl p-5 shadow-2xl border border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ListPlus className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-semibold text-white">Add to Playlist</h3>
          </div>
          <button
            type="button"
            onClick={closeAddToPlaylist}
            aria-label="Close modal"
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Track preview */}
        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] mb-4">
          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
            <Artwork
              src={playlistPickerTrack.thumbnailUrl}
              alt={playlistPickerTrack.title}
              source={playlistPickerTrack.source}
              iconClassName="w-4 h-4"
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-100 truncate">
              {playlistPickerTrack.title}
            </p>
            <p className="text-xs text-zinc-400 truncate">{playlistPickerTrack.artist}</p>
          </div>
        </div>

        {error && (
          <div className="mb-3 p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* Quick create new playlist */}
        <form onSubmit={handleCreateAndAdd} className="flex gap-2 mb-4">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name..."
            className="flex-1 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/60"
          />
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold disabled:opacity-50 transition cursor-pointer"
          >
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Create
          </button>
        </form>

        {/* Existing playlists */}
        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
          {playlists.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">
              No playlists yet. Create one above!
            </p>
          ) : (
            playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                disabled={addingId === pl.id}
                onClick={() => handleSelect(pl.id)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] transition text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-100 truncate">{pl.name}</p>
                  <p className="text-[11px] text-zinc-500">
                    {pl.trackCount || 0} {pl.trackCount === 1 ? "track" : "tracks"}
                  </p>
                </div>
                {addingId === pl.id ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
                ) : (
                  <Plus className="w-4 h-4 text-zinc-400 shrink-0" />
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
