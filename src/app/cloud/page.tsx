"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CloudUpload,
  Loader2,
  Lock,
  Pencil,
  Play,
  Shuffle,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { TrackRow } from "@/components/TrackRow";
import { TrackListSkeleton } from "@/components/Skeletons";
import { ErrorState } from "@/components/ErrorState";
import { UploadModal } from "@/components/UploadModal";
import { formatFileSize } from "@/lib/format";
import type { UnifiedTrack, UploadedTrackRow } from "@/types/music";

export default function CloudPage() {
  const supabase = useMemo(() => createClient(), []);
  const { user, loading: authLoading, openAuthModal } = useAuth();
  const { showToast } = useLibrary();
  const { playQueue } = usePlayer();

  const [tracks, setTracks] = useState<UnifiedTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Edit modal state
  const [editingTrack, setEditingTrack] = useState<UnifiedTrack | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editArtist, setEditArtist] = useState("");
  const [editAlbum, setEditAlbum] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadUploads = useCallback(async () => {
    if (!user) {
      setTracks([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchErr } = await supabase
        .from("uploaded_tracks")
        .select("*")
        .order("created_at", { ascending: false });

      if (fetchErr) throw fetchErr;
      const rows = (data || []) as UploadedTrackRow[];

      const coverPaths = rows
        .map((r) => (r.cover_url?.startsWith("cover:") ? r.cover_url.slice(6) : null))
        .filter((p): p is string => Boolean(p));

      let signedCovers: Record<string, string> = {};
      if (coverPaths.length > 0) {
        const res = await fetch("/api/cloud/signed-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths: coverPaths, expiresIn: 3600 }),
        });
        if (res.ok) {
          const json = (await res.json()) as { urls?: Record<string, string> };
          signedCovers = json.urls || {};
        }
      }

      const mapped: UnifiedTrack[] = rows.map((row) => {
        const coverPath = row.cover_url?.startsWith("cover:")
          ? row.cover_url.slice(6)
          : null;
        return {
          id: `upload:${row.id}`,
          source: "upload",
          externalId: row.id,
          title: row.title,
          artist: row.artist || "Unknown Artist",
          album: row.album || "My Cloud",
          thumbnailUrl:
            coverPath && signedCovers[coverPath]
              ? signedCovers[coverPath]
              : row.cover_url && !row.cover_url.startsWith("cover:")
                ? row.cover_url
                : null,
          durationSec: row.duration_sec || 0,
          streamUrl: "",
          storagePath: row.storage_path,
          coverPath,
          fileSizeBytes: row.file_size_bytes,
          createdAt: row.created_at,
          isLive: false,
        };
      });

      setTracks(mapped);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load your cloud tracks");
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadUploads();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadUploads]);

  const openEdit = (track: UnifiedTrack) => {
    setEditingTrack(track);
    setEditTitle(track.title);
    setEditArtist(track.artist);
    setEditAlbum(track.album === "My Cloud" ? "" : track.album);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrack || !user || !editTitle.trim()) return;
    setSavingEdit(true);
    try {
      const { error: updateErr } = await supabase
        .from("uploaded_tracks")
        .update({
          title: editTitle.trim(),
          artist: editArtist.trim() || "Unknown Artist",
          album: editAlbum.trim(),
        })
        .eq("id", editingTrack.externalId)
        .eq("user_id", user.id);

      if (updateErr) throw updateErr;
      setTracks((prev) =>
        prev.map((t) =>
          t.externalId === editingTrack.externalId
            ? {
                ...t,
                title: editTitle.trim(),
                artist: editArtist.trim() || "Unknown Artist",
                album: editAlbum.trim() || "My Cloud",
              }
            : t
        )
      );
      showToast("Track details updated", "success");
      setEditingTrack(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Update failed", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (track: UnifiedTrack) => {
    if (!user) return;
    const confirmed = window.confirm(`Delete "${track.title}" permanently from My Cloud?`);
    if (!confirmed) return;

    setDeletingId(track.externalId);
    try {
      const pathsToDelete: string[] = [];
      if (track.storagePath) pathsToDelete.push(track.storagePath);
      if (track.coverPath) pathsToDelete.push(track.coverPath);

      if (pathsToDelete.length > 0) {
        await supabase.storage.from("user-tracks").remove(pathsToDelete);
      }

      const { error: delErr } = await supabase
        .from("uploaded_tracks")
        .delete()
        .eq("id", track.externalId)
        .eq("user_id", user.id);

      if (delErr) throw delErr;
      setTracks((prev) => prev.filter((t) => t.externalId !== track.externalId));
      showToast(`Deleted "${track.title}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Delete failed", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const totalBytes = tracks.reduce((sum, t) => sum + (t.fileSizeBytes || 0), 0);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-semibold uppercase tracking-widest mb-1.5">
            <Lock className="w-3.5 h-3.5" />
            Private Encrypted Storage
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            My Cloud
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Upload your personal MP3, WAV, M4A, FLAC, or OGG files (up to 50 MB each).
          </p>
        </div>

        {user && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-semibold transition cursor-pointer self-start sm:self-auto"
          >
            <Upload className="w-4 h-4" />
            Upload Audio
          </button>
        )}
      </div>

      {authLoading ? (
        <TrackListSkeleton count={5} />
      ) : !user ? (
        <div className="glass-panel rounded-3xl p-8 sm:p-12 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 mx-auto mb-4">
            <CloudUpload className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">
            Your Private Cloud Music Vault
          </h2>
          <p className="text-sm text-zinc-400 mb-6 leading-relaxed">
            Sign in to upload personal audio files with automatic ID3 tag reading and stream
            them securely on your phone and laptop using short-lived signed URLs.
          </p>
          <button
            type="button"
            onClick={() => openAuthModal("Sign in to upload and stream your personal audio files.")}
            className="px-6 py-2.5 rounded-full bg-white text-zinc-950 text-sm font-semibold hover:bg-zinc-200 transition cursor-pointer"
          >
            Sign In to My Cloud
          </button>
        </div>
      ) : loading ? (
        <TrackListSkeleton count={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadUploads} />
      ) : tracks.length === 0 ? (
        <div
          onClick={() => setUploadOpen(true)}
          className="glass-card rounded-3xl p-12 text-center border-2 border-dashed border-white/10 hover:border-emerald-400/40 transition cursor-pointer max-w-xl mx-auto"
        >
          <CloudUpload className="w-12 h-12 text-emerald-400/80 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-white">No tracks uploaded yet</h3>
          <p className="text-sm text-zinc-400 mt-1 mb-5">
            Drop an MP3, WAV, M4A, FLAC, or OGG file to start building your private cloud library.
          </p>
          <span className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-white text-zinc-950 text-sm font-semibold">
            <Upload className="w-4 h-4" />
            Choose Audio File
          </span>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 glass-card rounded-2xl p-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => playQueue(tracks, 0, false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-400 text-zinc-950 text-sm font-semibold hover:bg-emerald-300 transition cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Play All
              </button>
              <button
                type="button"
                onClick={() => playQueue(tracks, 0, true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.08] text-zinc-100 text-sm font-medium hover:bg-white/[0.14] transition cursor-pointer"
              >
                <Shuffle className="w-4 h-4" />
                Shuffle
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              {tracks.length} {tracks.length === 1 ? "track" : "tracks"} · {formatFileSize(totalBytes)} stored
            </p>
          </div>

          <div className="glass-card rounded-2xl p-2 sm:p-3 space-y-0.5">
            {tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                queueContext={tracks}
                subtitle={`${track.artist}${track.album && track.album !== "My Cloud" ? ` · ${track.album}` : ""}${track.fileSizeBytes ? ` · ${formatFileSize(track.fileSizeBytes)}` : ""}`}
                trailing={
                  <>
                    <button
                      type="button"
                      onClick={() => openEdit(track)}
                      title="Edit track details"
                      aria-label="Edit track"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === track.externalId}
                      onClick={() => handleDelete(track)}
                      title="Delete track"
                      aria-label="Delete track"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                    >
                      {deletingId === track.externalId ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </>
                }
              />
            ))}
          </div>
        </>
      )}

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={loadUploads}
      />

      {/* Edit metadata modal */}
      {editingTrack && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => !savingEdit && setEditingTrack(null)}
        >
          <div
            className="w-full max-w-md glass-panel rounded-3xl p-6 border border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Edit Track Details</h3>
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400/60"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Artist</label>
                <input
                  type="text"
                  value={editArtist}
                  onChange={(e) => setEditArtist(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400/60"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Album</label>
                <input
                  type="text"
                  value={editAlbum}
                  onChange={(e) => setEditAlbum(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400/60"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTrack(null)}
                  className="px-4 py-2 rounded-xl text-sm text-zinc-300 hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-400 text-zinc-950 text-sm font-semibold hover:bg-emerald-300 disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
