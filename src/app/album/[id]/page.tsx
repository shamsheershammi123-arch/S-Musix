"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Check, ListPlus, Loader2, Play, Shuffle } from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { ArtistLinks } from "@/components/ArtistLinks";
import { TrackRow } from "@/components/TrackRow";
import { TrackListSkeleton } from "@/components/Skeletons";
import { ErrorState } from "@/components/ErrorState";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { createClient } from "@/lib/supabase/client";
import type { AlbumDetailResponse, PlayOptions } from "@/types/music";

const ALBUM_PLAY_OPTIONS: PlayOptions = {
  origin: "discover",
  forceAudioOnly: true,
};

export default function AlbumPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const albumId = params?.id || "";

  const supabase = useMemo(() => createClient(), []);
  const { user, openAuthModal } = useAuth();
  const { createPlaylist, refreshLibrary, showToast } = useLibrary();
  const { playQueue } = usePlayer();

  const [data, setData] = useState<AlbumDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const loadAlbum = useCallback(async () => {
    if (!albumId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/album/${encodeURIComponent(albumId)}`);
      const json = (await res.json()) as AlbumDetailResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to load album");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load album");
    } finally {
      setLoading(false);
    }
  }, [albumId]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadAlbum();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadAlbum]);

  const handleSaveAsPlaylist = async () => {
    if (!data || saving || saved || data.tracks.length === 0) return;
    if (!user) {
      openAuthModal("Sign in to save this album as a playlist in your Library.");
      return;
    }

    setSaving(true);
    try {
      const { playlist, error: createErr } = await createPlaylist(
        data.album.title,
        `Album by ${data.album.artist}${data.album.releaseYear ? ` (${data.album.releaseYear})` : ""}`
      );
      if (createErr || !playlist) {
        showToast(createErr || "Couldn't create playlist", "error");
        return;
      }

      const rows = data.tracks.map((track, idx) => ({
        playlist_id: playlist.id,
        user_id: user.id,
        source: track.source,
        external_id: track.externalId,
        title: track.title,
        artist: track.artist,
        thumbnail_url: track.thumbnailUrl || data.album.artworkUrl || null,
        duration_sec: Math.round(track.durationSec || 0),
        stream_url: track.streamUrl || "",
        position: idx,
      }));

      const { error: insertErr } = await supabase.from("playlist_tracks").insert(rows);
      if (insertErr) {
        showToast("Playlist created, but some tracks failed to save.", "error");
        return;
      }
      await refreshLibrary();
      setSaved(true);
      showToast(`Saved "${data.album.title}" to your Library`, "success");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-7">
      <button
        type="button"
        onClick={() => router.back()}
        className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white transition cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      {loading ? (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row gap-6">
            <div className="w-44 h-44 rounded-3xl bg-white/[0.06] animate-pulse shrink-0" />
            <div className="space-y-3 flex-1">
              <div className="h-8 w-64 rounded-xl bg-white/[0.06] animate-pulse" />
              <div className="h-4 w-40 rounded-lg bg-white/[0.06] animate-pulse" />
            </div>
          </div>
          <TrackListSkeleton count={8} />
        </div>
      ) : error ? (
        <ErrorState title="Couldn't load album" message={error} onRetry={loadAlbum} />
      ) : data ? (
        <>
          <div className="glass-panel rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end gap-6">
            <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-zinc-900 ring-1 ring-white/10 shadow-2xl shrink-0">
              <Artwork
                src={data.album.artworkUrl}
                alt={data.album.title}
                source="audius"
                iconClassName="w-12 h-12"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-[11px] uppercase tracking-widest text-emerald-400 font-semibold">
                Album{data.album.genre ? ` · ${data.album.genre}` : ""}
              </p>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                {data.album.title}
              </h1>
              <p className="text-sm text-zinc-300">
                <ArtistLinks artist={data.album.artist} />
                {data.album.releaseYear ? ` · ${data.album.releaseYear}` : ""}
                {` · ${data.tracks.length} ${data.tracks.length === 1 ? "track" : "tracks"}`}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-3">
                <button
                  type="button"
                  disabled={data.tracks.length === 0}
                  onClick={() => playQueue(data.tracks, 0, false, ALBUM_PLAY_OPTIONS)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-semibold transition disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Play Album
                </button>
                <button
                  type="button"
                  disabled={data.tracks.length === 0}
                  onClick={() => playQueue(data.tracks, 0, true, ALBUM_PLAY_OPTIONS)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-sm font-medium transition disabled:opacity-50 cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                  Shuffle
                </button>
                <button
                  type="button"
                  disabled={saving || saved || data.tracks.length === 0}
                  onClick={() => void handleSaveAsPlaylist()}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition cursor-pointer disabled:cursor-default ${
                    saved
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                      : "bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
                  }`}
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : saved ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <ListPlus className="w-4 h-4" />
                  )}
                  {saved ? "Saved to Library" : saving ? "Saving..." : "Save as Playlist"}
                </button>
              </div>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-2 sm:p-3 space-y-0.5">
            {data.tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                queueContext={data.tracks}
                playOptions={ALBUM_PLAY_OPTIONS}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
