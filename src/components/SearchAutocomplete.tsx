"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlignLeft, Clock, Disc3, Loader2, Music2, Search, Trash2, TrendingUp, User2, X } from "lucide-react";
import { VoiceSearchButton } from "@/components/VoiceSearchButton";
import { getAlbumHref, getArtistHref } from "@/lib/artists";
import {
  addRecentSearch,
  clearAllRecentSearches,
  readRecentSearches,
} from "@/lib/recent-searches";
import type { SuggestArtist, SuggestResponse, SuggestSong } from "@/types/music";

function isAbortError(err: unknown): boolean {
  return Boolean(
    err && typeof err === "object" && (err as { name?: unknown }).name === "AbortError"
  );
}

export interface AutocompleteSelection {
  query: string;
  artist?: string;
  track?: string;
  song?: SuggestSong;
}

interface SearchAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitQuery: (selection: AutocompleteSelection) => void;
  onClear?: () => void;
  onSwitchToLyrics?: () => void;
  placeholder?: string;
  country?: string;
  accent?: "emerald" | "rose";
  submitButtonLabel?: string;
}

interface FlatOption {
  kind: "recent" | "trending" | "query" | "artist" | "song";
  label: string;
  selection: AutocompleteSelection;
  artist?: SuggestArtist;
  song?: SuggestSong;
}

export function SearchAutocomplete({
  value,
  onChange,
  onSubmitQuery,
  onClear,
  onSwitchToLyrics,
  placeholder = "Search songs, artists, or moods...",
  country = "IN",
  accent = "emerald",
  submitButtonLabel = "Search",
}: SearchAutocompleteProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [trendingQueries, setTrendingQueries] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestResponse>({
    queries: [],
    artists: [],
    songs: [],
  });

  // Restore recent searches post-mount & stay synced with external chips
  useEffect(() => {
    const sync = () => setRecentSearches(readRecentSearches());
    const id = window.setTimeout(sync, 0);
    window.addEventListener("smusix:recent-searches", sync);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("smusix:recent-searches", sync);
    };
  }, []);

  const saveRecentSearch = useCallback((term: string) => {
    setRecentSearches(addRecentSearch(term));
  }, []);

  const clearRecentSearches = () => {
    setRecentSearches(clearAllRecentSearches());
  };

  // Close dropdown when clicking outside
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setHighlightIndex(-1);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  // Load empty-state trending suggestions when dropdown opens with empty query
  useEffect(() => {
    if (!open || value.trim().length >= 2 || trendingQueries.length > 0) return;
    const controller = new AbortController();
    fetch(`/api/suggest?mode=trending&country=${encodeURIComponent(country)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SuggestResponse | null) => {
        if (data?.trending?.length) {
          setTrendingQueries(data.trending);
        }
      })
      .catch((err) => {
        if (!isAbortError(err)) {
          // silent non-fatal failure
        }
      });
    return () => controller.abort();
  }, [open, value, country, trendingQueries.length]);

  // 350ms debounced zero-quota live suggestions (min 2 chars)
  useEffect(() => {
    const trimmed = value.trim();
    if (!open || trimmed.length < 2) {
      abortRef.current?.abort();
      const id = window.setTimeout(() => {
        setLoading(false);
        setHighlightIndex(-1);
        if (trimmed.length < 2) {
          setSuggestions({ queries: [], artists: [], songs: [] });
        }
      }, 0);
      return () => window.clearTimeout(id);
    }

    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const params = new URLSearchParams({ q: trimmed, country });
        const res = await fetch(`/api/suggest?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as SuggestResponse;
        setSuggestions(data);
        setHighlightIndex(-1);
      } catch (err) {
        if (!isAbortError(err)) {
          // Never flash error banners on autocomplete
        }
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [value, open, country]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const showingEmptyState = value.trim().length < 2;

  const flatOptions = useMemo<FlatOption[]>(() => {
    if (showingEmptyState) {
      const list: FlatOption[] = [];
      for (const r of recentSearches) {
        list.push({ kind: "recent", label: r, selection: { query: r } });
      }
      for (const t of trendingQueries) {
        list.push({ kind: "trending", label: t, selection: { query: t } });
      }
      return list;
    }

    const list: FlatOption[] = [];
    for (const q of suggestions.queries.slice(0, 4)) {
      list.push({ kind: "query", label: q, selection: { query: q } });
    }
    for (const a of suggestions.artists) {
      list.push({
        kind: "artist",
        label: a.name,
        selection: { query: a.name, artist: a.name },
        artist: a,
      });
    }
    for (const s of suggestions.songs) {
      list.push({
        kind: "song",
        label: `${s.title} ${s.artist}`.trim(),
        selection: {
          query: `${s.title} ${s.artist}`.trim(),
          artist: s.artist,
          track: s.title,
          song: s,
        },
        song: s,
      });
    }
    return list;
  }, [showingEmptyState, recentSearches, trendingQueries, suggestions]);

  const commitSelection = useCallback(
    (sel: AutocompleteSelection) => {
      const q = sel.query.trim();
      if (!q) return;
      saveRecentSearch(q);
      onChange(q);
      setOpen(false);
      setHighlightIndex(-1);
      inputRef.current?.blur();
      onSubmitQuery({ ...sel, query: q });
    },
    [onChange, onSubmitQuery, saveRecentSearch]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      setHighlightIndex(-1);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      setHighlightIndex((prev) =>
        flatOptions.length === 0 ? -1 : (prev + 1) % flatOptions.length
      );
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      setHighlightIndex((prev) =>
        flatOptions.length === 0 ? -1 : prev <= 0 ? flatOptions.length - 1 : prev - 1
      );
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (open && highlightIndex >= 0 && flatOptions[highlightIndex]) {
        commitSelection(flatOptions[highlightIndex].selection);
      } else if (value.trim()) {
        commitSelection({ query: value.trim() });
      }
    }
  };

  const focusRing =
    accent === "rose"
      ? "focus:ring-rose-400/60"
      : "focus:ring-emerald-400/60";
  const btnBg =
    accent === "rose"
      ? "bg-rose-500 hover:bg-rose-400 text-white"
      : "bg-emerald-400 hover:bg-emerald-300 text-zinc-950";

  const hasDropdownContent =
    loading ||
    flatOptions.length > 0 ||
    (!showingEmptyState && value.trim().length >= 2);

  // Track section start indices for keyboard highlight alignment
  const artistOffset = suggestions.queries.slice(0, 4).length;
  const songOffset = artistOffset + suggestions.artists.length;

  return (
    <div ref={containerRef} className="relative w-full max-w-2xl z-30">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) commitSelection({ query: value.trim() });
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={value}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              onChange(e.target.value);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            role="combobox"
            aria-controls={listboxId}
            aria-expanded={open && hasDropdownContent}
            aria-autocomplete="list"
            className={`w-full pl-11 pr-20 py-3 rounded-2xl glass-card text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-1 ${focusRing}`}
          />
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
            <VoiceSearchButton
              onTranscript={(text) => {
                commitSelection({ query: text });
              }}
            />
            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setSuggestions({ queries: [], artists: [], songs: [] });
                  setHighlightIndex(-1);
                  onClear?.();
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        <button
          type="submit"
          disabled={!value.trim()}
          className={`px-4 sm:px-5 py-3 rounded-2xl text-sm font-semibold transition disabled:opacity-50 cursor-pointer shrink-0 ${btnBg}`}
        >
          {submitButtonLabel}
        </button>
      </form>

      {/* Autocomplete dropdown */}
      {open && hasDropdownContent && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 mt-2 glass-panel rounded-2xl border border-white/15 shadow-2xl overflow-hidden z-40 max-h-[60vh] overflow-y-auto"
        >
          {showingEmptyState ? (
            <div className="p-3 space-y-3">
              {recentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between px-2 mb-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Recent Searches
                    </span>
                    <button
                      type="button"
                      onClick={clearRecentSearches}
                      className="text-[11px] text-zinc-500 hover:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear
                    </button>
                  </div>
                  <div className="space-y-0.5">
                    {recentSearches.map((term, idx) => (
                      <button
                        key={`recent-${term}`}
                        type="button"
                        onClick={() => commitSelection({ query: term })}
                        className={`w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm transition cursor-pointer ${
                          highlightIndex === idx
                            ? "bg-white/15 text-white"
                            : "text-zinc-200 hover:bg-white/[0.07]"
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <span className="truncate">{term}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {trendingQueries.length > 0 && (
                <div>
                  <p className="px-2 mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 inline-flex items-center gap-1">
                    <TrendingUp className="w-3 h-3 text-emerald-400" />
                    Trending Suggestions
                  </p>
                  <div className="flex flex-wrap gap-1.5 px-1.5">
                    {trendingQueries.map((term, idx) => {
                      const optIdx = recentSearches.length + idx;
                      return (
                        <button
                          key={`trend-${term}`}
                          type="button"
                          onClick={() => commitSelection({ query: term })}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                            highlightIndex === optIdx
                              ? "bg-emerald-400 text-zinc-950 font-semibold"
                              : "bg-white/[0.07] text-zinc-200 hover:bg-white/[0.14]"
                          }`}
                        >
                          {term}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-2 space-y-2">
              {loading && (
                <div className="flex items-center gap-2 px-3 py-2 text-xs text-zinc-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  Finding instant suggestions...
                </div>
              )}

              {/* Suggested Queries */}
              {suggestions.queries.length > 0 && (
                <div>
                  {suggestions.queries.slice(0, 4).map((q, idx) => (
                    <button
                      key={`q-${q}`}
                      type="button"
                      onClick={() => commitSelection({ query: q })}
                      className={`w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition cursor-pointer ${
                        highlightIndex === idx
                          ? "bg-white/15 text-white"
                          : "text-zinc-200 hover:bg-white/[0.07]"
                      }`}
                    >
                      <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="truncate">{q}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Artists */}
              {suggestions.artists.length > 0 && (
                <div className="pt-1 border-t border-white/[0.06]">
                  <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Artists
                  </p>
                  {suggestions.artists.map((artist, idx) => {
                    const optIdx = artistOffset + idx;
                    return (
                      <div
                        key={artist.id}
                        className={`flex items-center gap-2 pr-2 rounded-xl transition ${
                          highlightIndex === optIdx ? "bg-white/15" : "hover:bg-white/[0.07]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            commitSelection({ query: artist.name, artist: artist.name })
                          }
                          className="flex-1 min-w-0 text-left flex items-center gap-3 px-3 py-2 cursor-pointer text-zinc-200"
                        >
                          <div className="w-8 h-8 rounded-full bg-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                            {artist.artworkUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={artist.artworkUrl}
                                alt={artist.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User2 className="w-4 h-4 text-zinc-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate">{artist.name}</p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              Artist{artist.genre ? ` · ${artist.genre}` : ""}
                            </p>
                          </div>
                        </button>
                        <Link
                          href={getArtistHref(artist.name)}
                          onClick={() => setOpen(false)}
                          className="px-2 py-1 rounded-lg bg-white/[0.08] hover:bg-emerald-400 hover:text-zinc-950 text-[10px] font-semibold text-zinc-300 transition shrink-0"
                        >
                          View
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Albums */}
              {suggestions.albums && suggestions.albums.length > 0 && (
                <div className="pt-1 border-t border-white/[0.06]">
                  <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Albums
                  </p>
                  {suggestions.albums.map((album) => (
                    <Link
                      key={album.id}
                      href={getAlbumHref(album.id)}
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 px-3 py-2 rounded-xl text-zinc-200 hover:bg-white/[0.07] transition"
                    >
                      <div className="w-9 h-9 rounded-lg bg-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                        {album.artworkUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={album.artworkUrl}
                            alt={album.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-4 h-4 text-zinc-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{album.title}</p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          Album · {album.artist}
                          {album.releaseYear ? ` · ${album.releaseYear}` : ""}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}

              {/* Songs */}
              {suggestions.songs.length > 0 && (
                <div className="pt-1 border-t border-white/[0.06]">
                  <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Songs
                  </p>
                  {suggestions.songs.map((song, idx) => {
                    const optIdx = songOffset + idx;
                    return (
                      <button
                        key={song.id}
                        type="button"
                        onClick={() =>
                          commitSelection({
                            query: `${song.title} ${song.artist}`.trim(),
                            artist: song.artist,
                            track: song.title,
                            song,
                          })
                        }
                        className={`w-full text-left flex items-center gap-3 px-3 py-2 rounded-xl transition cursor-pointer ${
                          highlightIndex === optIdx
                            ? "bg-white/15 text-white"
                            : "text-zinc-200 hover:bg-white/[0.07]"
                        }`}
                      >
                        <div className="w-9 h-9 rounded-lg bg-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                          {song.artworkUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={song.artworkUrl}
                              alt={song.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Music2 className="w-4 h-4 text-zinc-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-zinc-100 truncate">
                            {song.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {song.artist}
                          </p>
                        </div>
                        <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-400 shrink-0">
                          {song.source === "itunes" ? "Match" : song.source}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {!loading && flatOptions.length === 0 && (
                <div className="px-3 py-4 text-center text-xs text-zinc-400">
                  Press Enter to search for &ldquo;{value.trim()}&rdquo;
                </div>
              )}

              {onSwitchToLyrics && (
                <div className="pt-1.5 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setHighlightIndex(-1);
                      onSwitchToLyrics();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <AlignLeft className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Search by lyrics for &ldquo;{value.trim()}&rdquo;
                      </span>
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-emerald-400/80 shrink-0">
                      LRCLIB
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
