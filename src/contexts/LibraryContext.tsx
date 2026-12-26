"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  dbRowToUnifiedTrack,
  getTrackKey,
  type HistoryTrackRow,
  type LikedTrackRow,
  type Playlist,
  type PlaylistTrackRow,
  type UnifiedTrack,
} from "@/types/music";

export interface LibraryHistoryItem {
  rowId: string;
  playedAt: string;
  track: UnifiedTrack;
}

export interface LibraryPlaylistTrackItem {
  rowId: string;
  position: number;
  addedAt: string;
  track: UnifiedTrack;
}

interface LibraryContextValue {
  likedTracks: UnifiedTrack[];
  likedKeys: Set<string>;
  playlists: Playlist[];
  history: LibraryHistoryItem[];
  loadingLibrary: boolean;
  isLiked: (track: Pick<UnifiedTrack, "source" | "externalId">) => boolean;
  toggleLike: (track: UnifiedTrack) => Promise<void>;
  refreshLibrary: () => Promise<void>;
  createPlaylist: (name: string, description?: string) => Promise<{ playlist: Playlist | null; error: string | null }>;
  updatePlaylist: (id: string, name: string, description?: string) => Promise<{ error: string | null }>;
  deletePlaylist: (id: string) => Promise<{ error: string | null }>;
  fetchPlaylistTracks: (playlistId: string) => Promise<LibraryPlaylistTrackItem[]>;
  addTrackToPlaylist: (playlistId: string, track: UnifiedTrack) => Promise<{ error: string | null }>;
  removeTrackFromPlaylist: (rowId: string, playlistId: string) => Promise<{ error: string | null }>;
  reorderPlaylistTracks: (playlistId: string, orderedRowIds: string[]) => Promise<{ error: string | null }>;
  logTrackPlay: (track: UnifiedTrack) => Promise<void>;
  clearHistory: () => Promise<void>;
  toast: { id: number; message: string; tone: "info" | "success" | "error" } | null;
  showToast: (message: string, tone?: "info" | "success" | "error") => void;
  playlistPickerTrack: UnifiedTrack | null;
  openAddToPlaylist: (track: UnifiedTrack) => void;
  closeAddToPlaylist: () => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

function trackStreamForDb(track: UnifiedTrack): string {
  if (track.source === "upload") {
    return track.storagePath || "";
  }
  return track.streamUrl || "";
}

function trackThumbForDb(track: UnifiedTrack): string | null {
  if (track.source === "upload" && track.coverPath) {
    return `cover:${track.coverPath}`;
  }
  return track.thumbnailUrl || null;
}

function deduplicateHistory(rows: HistoryTrackRow[]): LibraryHistoryItem[] {
  const seen = new Set<string>();
  const items: LibraryHistoryItem[] = [];
  for (const row of rows) {
    const key = `${row.source}:${row.external_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      rowId: row.id,
      playedAt: row.played_at,
      track: dbRowToUnifiedTrack(row, {
        coverPath:
          row.source === "upload" && row.thumbnail_url?.startsWith("cover:")
            ? row.thumbnail_url.slice(6)
            : null,
        thumbnailUrl:
          row.thumbnail_url?.startsWith("cover:") ? null : row.thumbnail_url,
      }),
    });
  }
  return items;
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const { user, openAuthModal } = useAuth();

  const [likedTracks, setLikedTracks] = useState<UnifiedTrack[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [history, setHistory] = useState<LibraryHistoryItem[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<UnifiedTrack | null>(null);
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    tone: "info" | "success" | "error";
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: "info" | "success" | "error" = "info") => {
      const id = Date.now();
      setToast({ id, message, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 3200);
    },
    []
  );

  const likedKeys = useMemo(() => new Set(likedTracks.map(getTrackKey)), [likedTracks]);

  const resolveCoverPaths = useCallback(async (tracks: UnifiedTrack[]): Promise<UnifiedTrack[]> => {
    const paths = Array.from(
      new Set(
        tracks
          .map((t) => t.coverPath)
          .filter((p): p is string => Boolean(p && !p.startsWith("http")))
      )
    );
    if (paths.length === 0) return tracks;

    try {
      const res = await fetch("/api/cloud/signed-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paths, expiresIn: 3600 }),
      });
      if (!res.ok) return tracks;
      const json = (await res.json()) as { urls?: Record<string, string> };
      const urls = json.urls || {};
      return tracks.map((t) =>
        t.coverPath && urls[t.coverPath] ? { ...t, thumbnailUrl: urls[t.coverPath] } : t
      );
    } catch {
      return tracks;
    }
  }, []);

  const refreshLibrary = useCallback(async () => {
    if (!user) {
      setLikedTracks([]);
      setPlaylists([]);
      setHistory([]);
      return;
    }
    setLoadingLibrary(true);
    try {
      const [likedRes, playlistRes, countsRes, historyRes] = await Promise.all([
        supabase
          .from("liked_tracks")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("playlists")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("playlist_tracks").select("playlist_id"),
        supabase
          .from("listening_history")
          .select("*")
          .order("played_at", { ascending: false })
          .limit(100),
      ]);

      if (likedRes.data) {
        const mapped = (likedRes.data as LikedTrackRow[]).map((row) =>
          dbRowToUnifiedTrack(row, {
            coverPath:
              row.source === "upload" && row.thumbnail_url?.startsWith("cover:")
                ? row.thumbnail_url.slice(6)
                : null,
            thumbnailUrl: row.thumbnail_url?.startsWith("cover:") ? null : row.thumbnail_url,
          })
        );
        const resolved = await resolveCoverPaths(mapped);
        setLikedTracks(resolved);
      }

      if (playlistRes.data) {
        const countMap = new Map<string, number>();
        if (countsRes.data) {
          for (const row of countsRes.data as Array<{ playlist_id: string }>) {
            countMap.set(row.playlist_id, (countMap.get(row.playlist_id) || 0) + 1);
          }
        }
        setPlaylists(
          (playlistRes.data as Playlist[]).map((p) => ({
            ...p,
            trackCount: countMap.get(p.id) || 0,
          }))
        );
      }

      if (historyRes.data) {
        const deduped = deduplicateHistory(historyRes.data as HistoryTrackRow[]);
        const resolvedTracks = await resolveCoverPaths(deduped.map((d) => d.track));
        setHistory(
          deduped.map((d, idx) => ({
            ...d,
            track: resolvedTracks[idx],
          }))
        );
      }
    } finally {
      setLoadingLibrary(false);
    }
  }, [supabase, user, resolveCoverPaths]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void refreshLibrary();
    }, 0);
    return () => window.clearTimeout(id);
  }, [refreshLibrary]);

  const isLiked = useCallback(
    (track: Pick<UnifiedTrack, "source" | "externalId">) => likedKeys.has(getTrackKey(track)),
    [likedKeys]
  );

  const toggleLike = useCallback(
    async (track: UnifiedTrack) => {
      if (!user) {
        openAuthModal("Sign in to save Liked Songs synced across your phone and laptop.");
        return;
      }

      const key = getTrackKey(track);
      const currentlyLiked = likedKeys.has(key);
      const prevLiked = likedTracks;

      if (currentlyLiked) {
        setLikedTracks((prev) => prev.filter((t) => getTrackKey(t) !== key));
        const { error } = await supabase
          .from("liked_tracks")
          .delete()
          .eq("user_id", user.id)
          .eq("source", track.source)
          .eq("external_id", track.externalId);
        if (error) {
          setLikedTracks(prevLiked);
          showToast("Couldn't remove like. Please try again.", "error");
        } else {
          showToast("Removed from Liked Songs");
        }
      } else {
        setLikedTracks((prev) => [track, ...prev]);
        const { error } = await supabase.from("liked_tracks").upsert(
          {
            user_id: user.id,
            source: track.source,
            external_id: track.externalId,
            title: track.title,
            artist: track.artist,
            thumbnail_url: trackThumbForDb(track),
            duration_sec: Math.round(track.durationSec || 0),
            stream_url: trackStreamForDb(track),
          },
          { onConflict: "user_id,source,external_id" }
        );
        if (error) {
          setLikedTracks(prevLiked);
          showToast("Couldn't save like. Please try again.", "error");
        } else {
          showToast("Added to Liked Songs", "success");
        }
      }
    },
    [user, likedKeys, likedTracks, supabase, openAuthModal, showToast]
  );

  const createPlaylist = useCallback(
    async (name: string, description = "") => {
      if (!user) {
        openAuthModal("Sign in to create custom playlists synced across devices.");
        return { playlist: null, error: "Sign in required" };
      }
      const trimmed = name.trim();
      if (!trimmed) return { playlist: null, error: "Playlist name is required." };

      const { data, error } = await supabase
        .from("playlists")
        .insert({
          user_id: user.id,
          name: trimmed,
          description: description.trim(),
        })
        .select("*")
        .single();

      if (error || !data) {
        return { playlist: null, error: error?.message || "Failed to create playlist" };
      }
      const created: Playlist = { ...(data as Playlist), trackCount: 0 };
      setPlaylists((prev) => [created, ...prev]);
      showToast(`Created "${created.name}"`, "success");
      return { playlist: created, error: null };
    },
    [user, supabase, openAuthModal, showToast]
  );

  const updatePlaylist = useCallback(
    async (id: string, name: string, description = "") => {
      if (!user) return { error: "Sign in required" };
      const trimmed = name.trim();
      if (!trimmed) return { error: "Playlist name cannot be empty." };
      const { error } = await supabase
        .from("playlists")
        .update({ name: trimmed, description: description.trim() })
        .eq("id", id)
        .eq("user_id", user.id);

      if (error) return { error: error.message };
      setPlaylists((prev) =>
        prev.map((p) => (p.id === id ? { ...p, name: trimmed, description: description.trim() } : p))
      );
      showToast("Playlist updated", "success");
      return { error: null };
    },
    [user, supabase, showToast]
  );

  const deletePlaylist = useCallback(
    async (id: string) => {
      if (!user) return { error: "Sign in required" };
      const { error } = await supabase
        .from("playlists")
        .delete()
        .eq("id", id)
        .eq("user_id", user.id);
      if (error) return { error: error.message };
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      showToast("Playlist deleted");
      return { error: null };
    },
    [user, supabase, showToast]
  );

  const fetchPlaylistTracks = useCallback(
    async (playlistId: string): Promise<LibraryPlaylistTrackItem[]> => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("playlist_tracks")
        .select("*")
        .eq("playlist_id", playlistId)
        .order("position", { ascending: true });

      if (error || !data) return [];
      const rows = data as PlaylistTrackRow[];
      const mappedTracks = rows.map((row) =>
        dbRowToUnifiedTrack(row, {
          coverPath:
            row.source === "upload" && row.thumbnail_url?.startsWith("cover:")
              ? row.thumbnail_url.slice(6)
              : null,
          thumbnailUrl: row.thumbnail_url?.startsWith("cover:") ? null : row.thumbnail_url,
        })
      );
      const resolved = await resolveCoverPaths(mappedTracks);
      return rows.map((row, idx) => ({
        rowId: row.id,
        position: row.position,
        addedAt: row.added_at,
        track: resolved[idx],
      }));
    },
    [user, supabase, resolveCoverPaths]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, track: UnifiedTrack) => {
      if (!user) {
        openAuthModal("Sign in to add tracks to playlists.");
        return { error: "Sign in required" };
      }

      const { data: maxRow } = await supabase
        .from("playlist_tracks")
        .select("position")
        .eq("playlist_id", playlistId)
        .order("position", { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextPos = typeof maxRow?.position === "number" ? maxRow.position + 1 : 0;

      const { error } = await supabase.from("playlist_tracks").insert({
        playlist_id: playlistId,
        user_id: user.id,
        source: track.source,
        external_id: track.externalId,
        title: track.title,
        artist: track.artist,
        thumbnail_url: trackThumbForDb(track),
        duration_sec: Math.round(track.durationSec || 0),
        stream_url: trackStreamForDb(track),
        position: nextPos,
      });

      if (error) {
        showToast("Couldn't add track to playlist.", "error");
        return { error: error.message };
      }

      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId
            ? { ...p, trackCount: (p.trackCount || 0) + 1, cover_url: p.cover_url || track.thumbnailUrl }
            : p
        )
      );
      const target = playlists.find((p) => p.id === playlistId);
      showToast(`Added to ${target?.name || "playlist"}`, "success");
      return { error: null };
    },
    [user, supabase, playlists, openAuthModal, showToast]
  );

  const removeTrackFromPlaylist = useCallback(
    async (rowId: string, playlistId: string) => {
      if (!user) return { error: "Sign in required" };
      const { error } = await supabase
        .from("playlist_tracks")
        .delete()
        .eq("id", rowId)
        .eq("user_id", user.id);

      if (error) return { error: error.message };
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, trackCount: Math.max(0, (p.trackCount || 1) - 1) } : p
        )
      );
      showToast("Removed from playlist");
      return { error: null };
    },
    [user, supabase, showToast]
  );

  const reorderPlaylistTracks = useCallback(
    async (playlistId: string, orderedRowIds: string[]) => {
      if (!user) return { error: "Sign in required" };
      const results = await Promise.all(
        orderedRowIds.map((rowId, idx) =>
          supabase
            .from("playlist_tracks")
            .update({ position: idx })
            .eq("id", rowId)
            .eq("playlist_id", playlistId)
            .eq("user_id", user.id)
        )
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) return { error: failed.error.message };
      return { error: null };
    },
    [user, supabase]
  );

  const logTrackPlay = useCallback(
    async (track: UnifiedTrack) => {
      if (!user) return;
      const nowIso = new Date().toISOString();
      const key = getTrackKey(track);

      // Update local deduplicated list immediately
      setHistory((prev) => {
        const filtered = prev.filter((item) => getTrackKey(item.track) !== key);
        return [{ rowId: `local-${Date.now()}`, playedAt: nowIso, track }, ...filtered].slice(0, 60);
      });

      await supabase.from("listening_history").insert({
        user_id: user.id,
        source: track.source,
        external_id: track.externalId,
        title: track.title,
        artist: track.artist,
        thumbnail_url: trackThumbForDb(track),
        duration_sec: Math.round(track.durationSec || 0),
        stream_url: trackStreamForDb(track),
        played_at: nowIso,
      });
    },
    [user, supabase]
  );

  const clearHistory = useCallback(async () => {
    if (!user) return;
    const prev = history;
    setHistory([]);
    const { error } = await supabase
      .from("listening_history")
      .delete()
      .eq("user_id", user.id);
    if (error) {
      setHistory(prev);
      showToast("Couldn't clear history", "error");
    } else {
      showToast("Listening history cleared");
    }
  }, [user, history, supabase, showToast]);

  const openAddToPlaylist = useCallback(
    (track: UnifiedTrack) => {
      if (!user) {
        openAuthModal("Sign in to add tracks to custom playlists.");
        return;
      }
      setPlaylistPickerTrack(track);
    },
    [user, openAuthModal]
  );

  const closeAddToPlaylist = useCallback(() => {
    setPlaylistPickerTrack(null);
  }, []);

  const value = useMemo<LibraryContextValue>(
    () => ({
      likedTracks,
      likedKeys,
      playlists,
      history,
      loadingLibrary,
      isLiked,
      toggleLike,
      refreshLibrary,
      createPlaylist,
      updatePlaylist,
      deletePlaylist,
      fetchPlaylistTracks,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTracks,
      logTrackPlay,
      clearHistory,
      toast,
      showToast,
      playlistPickerTrack,
      openAddToPlaylist,
      closeAddToPlaylist,
    }),
    [
      likedTracks,
      likedKeys,
      playlists,
      history,
      loadingLibrary,
      isLiked,
      toggleLike,
      refreshLibrary,
      createPlaylist,
      updatePlaylist,
      deletePlaylist,
      fetchPlaylistTracks,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTracks,
      logTrackPlay,
      clearHistory,
      toast,
      showToast,
      playlistPickerTrack,
      openAddToPlaylist,
      closeAddToPlaylist,
    ]
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error("useLibrary must be used inside LibraryProvider");
  return ctx;
}
