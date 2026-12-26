"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Disc3,
  ExternalLink,
  ListMusic,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { ErrorState } from "@/components/ErrorState";
import {
  buildSpotifyEmbedUrl,
  parseSpotifyUrl,
  type SpotifyEmbedRow,
} from "@/lib/spotify";

function SpotifyIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.502 17.306a.748.748 0 0 1-1.028.248c-2.816-1.72-6.36-2.109-10.535-1.155a.748.748 0 1 1-.334-1.458c4.568-1.044 8.487-.595 11.649 1.337a.748.748 0 0 1 .248 1.028zm1.468-3.266a.936.936 0 0 1-1.287.308c-3.223-1.981-8.136-2.555-11.948-1.398a.936.936 0 1 1-.543-1.792c4.354-1.321 9.766-.681 13.47 1.595a.936.936 0 0 1 .308 1.287zm.126-3.402c-3.864-2.295-10.239-2.507-13.927-1.387a1.123 1.123 0 1 1-.651-2.15c4.234-1.285 11.275-1.037 15.724 1.605a1.123 1.123 0 1 1-1.146 1.932z" />
    </svg>
  );
}

export function SpotifyEmbedSection() {
  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();
  const { showToast } = useLibrary();
  const { pause } = usePlayer();

  const [embeds, setEmbeds] = useState<SpotifyEmbedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Add modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const parsedPreview = useMemo(() => parseSpotifyUrl(urlInput), [urlInput]);

  const loadEmbeds = useCallback(async () => {
    if (!user) {
      setEmbeds([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchErr } = await supabase
        .from("spotify_embeds")
        .select("*")
        .order("created_at", { ascending: false });

      if (fetchErr) throw fetchErr;
      const rows = (data || []) as SpotifyEmbedRow[];
      setEmbeds(rows);
      setActiveId((prev) =>
        prev && rows.some((r) => r.id === prev) ? prev : rows[0]?.id ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load saved Spotify playlists");
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadEmbeds();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadEmbeds]);

  // Auto-pause S-Musix HTML5/YouTube playback when clicking inside the Spotify iframe
  useEffect(() => {
    const onWindowBlur = () => {
      window.setTimeout(() => {
        if (iframeRef.current && document.activeElement === iframeRef.current) {
          pause();
        }
      }, 0);
    };
    window.addEventListener("blur", onWindowBlur);
    return () => window.removeEventListener("blur", onWindowBlur);
  }, [pause]);

  const activeEmbed = embeds.find((e) => e.id === activeId) ?? null;

  const handleSelectEmbed = (embed: SpotifyEmbedRow) => {
    // Pause S-Musix HTML5/YouTube player whenever opening/switching a Spotify embed
    pause();
    setActiveId(embed.id);
  };

  const handleOpenModal = () => {
    setUrlInput("");
    setTitleInput("");
    setFormError(null);
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    if (saving) return;
    setModalOpen(false);
    setFormError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);

    const parsed = parseSpotifyUrl(urlInput);
    if (!parsed) {
      setFormError(
        "Please paste a valid Spotify playlist or album link (e.g. https://open.spotify.com/playlist/... or spotify:playlist:...)."
      );
      return;
    }

    const title = titleInput.trim();
    if (!title) {
      setFormError("Please enter a custom label for this playlist or album.");
      return;
    }

    setSaving(true);
    try {
      const { data, error: insertErr } = await supabase
        .from("spotify_embeds")
        .insert({
          user_id: user.id,
          title,
          spotify_id: parsed.spotifyId,
          spotify_type: parsed.spotifyType,
          original_url: urlInput.trim(),
        })
        .select("*")
        .single();

      if (insertErr) {
        if (insertErr.code === "23505") {
          setFormError("This Spotify playlist or album is already saved in your library.");
        } else {
          setFormError(insertErr.message);
        }
        return;
      }

      const created = data as SpotifyEmbedRow;
      setEmbeds((prev) => [created, ...prev]);
      pause();
      setActiveId(created.id);
      setModalOpen(false);
      showToast(`Saved "${created.title}" to Spotify Playlists`, "success");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (embed: SpotifyEmbedRow) => {
    if (!user) return;
    if (!window.confirm(`Remove "${embed.title}" from your saved Spotify playlists?`)) return;

    setDeletingId(embed.id);
    try {
      const { error: delErr } = await supabase
        .from("spotify_embeds")
        .delete()
        .eq("id", embed.id)
        .eq("user_id", user.id);

      if (delErr) {
        showToast("Couldn't remove Spotify playlist. Please try again.", "error");
        return;
      }

      setEmbeds((prev) => {
        const next = prev.filter((item) => item.id !== embed.id);
        if (activeId === embed.id) {
          setActiveId(next[0]?.id ?? null);
        }
        return next;
      });
      showToast(`Removed "${embed.title}"`);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <SpotifyIcon className="w-5 h-5 text-[#1DB954]" />
            Spotify Playlists
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Save any public Spotify playlist or album using official dark embeds — no API key needed.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-zinc-950 text-sm font-semibold transition cursor-pointer self-start sm:self-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Spotify Playlist
        </button>
      </div>

      {loading ? (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-20 rounded-2xl glass-card" />
            ))}
          </div>
          <div className="h-[380px] rounded-3xl glass-card" />
        </div>
      ) : error ? (
        <ErrorState
          title="Couldn't load Spotify playlists"
          message={error}
          onRetry={() => void loadEmbeds()}
        />
      ) : embeds.length === 0 ? (
        <div
          onClick={handleOpenModal}
          className="glass-card rounded-3xl p-10 sm:p-12 text-center border-2 border-dashed border-white/10 hover:border-[#1DB954]/50 transition cursor-pointer max-w-xl mx-auto"
        >
          <div className="w-14 h-14 rounded-2xl bg-[#1DB954]/15 border border-[#1DB954]/30 text-[#1DB954] flex items-center justify-center mx-auto mb-4">
            <SpotifyIcon className="w-7 h-7" />
          </div>
          <h3 className="text-base font-semibold text-white">No Spotify playlists saved yet</h3>
          <p className="text-sm text-zinc-400 mt-1.5 mb-5">
            Paste any <code className="text-xs px-1.5 py-0.5 rounded bg-white/10">open.spotify.com/playlist/...</code> or album link to embed it directly inside S-Musix.
          </p>
          <span className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#1DB954] text-zinc-950 text-sm font-semibold">
            <Plus className="w-4 h-4" />
            Add Spotify Playlist
          </span>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Saved Spotify playlist/album cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {embeds.map((embed) => {
              const isSelected = embed.id === activeEmbed?.id;
              return (
                <div
                  key={embed.id}
                  onClick={() => handleSelectEmbed(embed)}
                  className={`group flex items-center gap-3.5 p-3.5 rounded-2xl glass-card transition cursor-pointer min-w-0 ${
                    isSelected
                      ? "ring-1 ring-[#1DB954]/70 bg-white/[0.08]"
                      : "hover:ring-1 hover:ring-white/15"
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition ${
                      isSelected
                        ? "bg-[#1DB954] text-zinc-950"
                        : "bg-[#1DB954]/15 text-[#1DB954]"
                    }`}
                  >
                    {embed.spotify_type === "album" ? (
                      <Disc3 className="w-6 h-6" />
                    ) : (
                      <ListMusic className="w-6 h-6" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-sm font-semibold truncate ${
                        isSelected ? "text-[#1ed760]" : "text-zinc-100"
                      }`}
                    >
                      {embed.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5 truncate">
                      Spotify {embed.spotify_type}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={deletingId === embed.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(embed);
                    }}
                    title="Delete saved playlist"
                    aria-label={`Delete ${embed.title}`}
                    className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0 cursor-pointer"
                  >
                    {deletingId === embed.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Official Spotify Dark Embed Player */}
          {activeEmbed && (
            <div
              onClick={() => pause()}
              className="glass-panel rounded-3xl p-4 sm:p-5 border border-white/10 space-y-4 overflow-hidden"
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SpotifyIcon className="w-5 h-5 text-[#1DB954] shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-white truncate">
                      {activeEmbed.title}
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      S-Musix playback pauses automatically when you open or play this embed.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`https://open.spotify.com/${activeEmbed.spotify_type}/${encodeURIComponent(activeEmbed.spotify_id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-200 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in Spotify
                  </a>
                  <button
                    type="button"
                    disabled={deletingId === activeEmbed.id}
                    onClick={() => void handleDelete(activeEmbed)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-300 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>

              <div className="w-full rounded-2xl overflow-hidden bg-[#121212]">
                <iframe
                  key={activeEmbed.id}
                  ref={iframeRef}
                  src={buildSpotifyEmbedUrl(activeEmbed.spotify_type, activeEmbed.spotify_id)}
                  title={`${activeEmbed.title} — Spotify Player`}
                  width="100%"
                  height="380"
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  loading="lazy"
                  className="block w-full border-0 rounded-2xl min-h-[352px]"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add Spotify Playlist Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={handleCloseModal}
        >
          <div
            className="relative w-full max-w-md glass-panel rounded-3xl p-6 shadow-2xl border border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <SpotifyIcon className="w-5 h-5 text-[#1DB954]" />
                <h3 className="text-lg font-bold text-white">Add Spotify Playlist</h3>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleCloseModal}
                aria-label="Close modal"
                className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
              Paste any Spotify playlist or album link — supports{" "}
              <code className="text-zinc-300">open.spotify.com</code> links (including{" "}
              <code className="text-zinc-300">/intl-.../</code> or{" "}
              <code className="text-zinc-300">?si=...</code>) and{" "}
              <code className="text-zinc-300">spotify:playlist:...</code> URIs.
            </p>

            {formError && (
              <div className="mb-3 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Spotify Playlist or Album Link
                </label>
                <input
                  type="text"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://open.spotify.com/playlist/..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#1DB954]/70"
                />
                {urlInput.trim().length > 0 && (
                  <div className="mt-1.5 text-[11px] flex items-center gap-1.5">
                    {parsedPreview ? (
                      <span className="text-[#1ed760] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Detected Spotify {parsedPreview.spotifyType} ({parsedPreview.spotifyId})
                      </span>
                    ) : (
                      <span className="text-amber-300">
                        Paste a valid Spotify playlist or album URL / URI.
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Custom Label</label>
                <input
                  type="text"
                  required
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g. Late Night Drives, Gym Bangers..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#1DB954]/70"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-xl text-sm text-zinc-300 hover:bg-white/10 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !parsedPreview || !titleInput.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-zinc-950 text-sm font-semibold disabled:opacity-50 transition cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  Save Playlist
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
