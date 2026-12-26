"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bookmark, BookmarkPlus, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { formatTime } from "@/lib/format";
import type { TrackBookmarkRow } from "@/types/music";

interface TrackBookmarksProps {
  onBookmarksChange?: (rows: TrackBookmarkRow[]) => void;
}

export function TrackBookmarks({ onBookmarksChange }: TrackBookmarksProps) {
  const supabase = useMemo(() => createClient(), []);
  const { user, openAuthModal } = useAuth();
  const { showToast } = useLibrary();
  const { currentTrack, currentTime, seekTo } = usePlayer();

  const [bookmarks, setBookmarks] = useState<TrackBookmarkRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [pendingTime, setPendingTime] = useState(0);
  const [saving, setSaving] = useState(false);

  const source = currentTrack?.source;
  const externalId = currentTrack?.externalId;
  const isLive = currentTrack?.isLive;

  const loadBookmarks = useCallback(async () => {
    if (!user || !source || !externalId || isLive) {
      setBookmarks([]);
      onBookmarksChange?.([]);
      return;
    }
    const { data } = await supabase
      .from("track_bookmarks")
      .select("*")
      .eq("user_id", user.id)
      .eq("source", source)
      .eq("external_id", externalId)
      .order("timestamp_sec", { ascending: true });

    const rows = (data || []) as TrackBookmarkRow[];
    setBookmarks(rows);
    onBookmarksChange?.(rows);
  }, [user, source, externalId, isLive, supabase, onBookmarksChange]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadBookmarks();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadBookmarks]);

  if (!currentTrack || currentTrack.isLive) return null;

  const startAdd = () => {
    if (!user) {
      openAuthModal("Sign in to save favorite timestamp bookmarks.");
      return;
    }
    setPendingTime(Math.max(0, Math.round(currentTime * 10) / 10));
    setLabel("");
    setAdding(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !source || !externalId || saving) return;
    const clean = label.trim() || `Moment at ${formatTime(pendingTime)}`;
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from("track_bookmarks")
        .insert({
          user_id: user.id,
          source,
          external_id: externalId,
          timestamp_sec: pendingTime,
          label: clean.slice(0, 80),
        })
        .select("*")
        .single();

      if (error || !data) {
        showToast("Couldn't save bookmark.", "error");
        return;
      }
      const next = [...bookmarks, data as TrackBookmarkRow].sort(
        (a, b) => a.timestamp_sec - b.timestamp_sec
      );
      setBookmarks(next);
      onBookmarksChange?.(next);
      setAdding(false);
      setLabel("");
      showToast(`Bookmarked at ${formatTime(pendingTime)}`, "success");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    const prev = bookmarks;
    const next = bookmarks.filter((b) => b.id !== id);
    setBookmarks(next);
    onBookmarksChange?.(next);
    const { error } = await supabase
      .from("track_bookmarks")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) {
      setBookmarks(prev);
      onBookmarksChange?.(prev);
      showToast("Couldn't delete bookmark.", "error");
    }
  };

  return (
    <div className="w-full max-w-md mb-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
          <Bookmark className="w-3 h-3 text-emerald-400" />
          Bookmarks {bookmarks.length > 0 ? `(${bookmarks.length})` : ""}
        </span>
        {!adding && (
          <button
            type="button"
            onClick={startAdd}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-200 transition cursor-pointer"
          >
            <BookmarkPlus className="w-3 h-3 text-emerald-400" />
            Mark {formatTime(currentTime)}
          </button>
        )}
      </div>

      {adding && (
        <form onSubmit={handleSave} className="flex items-center gap-1.5">
          <span className="text-[11px] font-mono text-emerald-300 shrink-0">
            {formatTime(pendingTime)}
          </span>
          <input
            type="text"
            autoFocus
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label (e.g. Drop, Guitar solo)..."
            maxLength={80}
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white/[0.08] border border-white/15 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/60"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-400 text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Save"}
          </button>
          <button
            type="button"
            onClick={() => setAdding(false)}
            aria-label="Cancel bookmark"
            className="p-1 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </form>
      )}

      {bookmarks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {bookmarks.map((bm) => (
            <div
              key={bm.id}
              className="inline-flex items-center rounded-full bg-white/[0.07] border border-white/[0.1] text-xs overflow-hidden"
            >
              <button
                type="button"
                onClick={() => seekTo(Number(bm.timestamp_sec))}
                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 hover:bg-emerald-500/20 text-zinc-100 transition cursor-pointer"
              >
                <span className="font-mono text-[10px] text-emerald-300 tabular-nums">
                  {formatTime(Number(bm.timestamp_sec))}
                </span>
                <span className="max-w-[140px] truncate">{bm.label}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(bm.id)}
                aria-label={`Delete bookmark ${bm.label}`}
                className="pr-2 pl-0.5 py-1 text-zinc-500 hover:text-rose-400 transition cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
