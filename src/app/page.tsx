"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlignLeft,
  Clock,
  Compass,
  Disc3,
  Flame,
  Globe2,
  History,
  Info,
  Loader2,
  Play,
  Radio,
  Search,
  Sparkles,
  User2,
  X,
  Zap,
} from "lucide-react";
import { TrackCard } from "@/components/TrackCard";
import { TrackRow } from "@/components/TrackRow";
import { Artwork } from "@/components/Artwork";
import { CardGridSkeleton, TrackListSkeleton } from "@/components/Skeletons";
import { ErrorState } from "@/components/ErrorState";
import {
  SearchAutocomplete,
  type AutocompleteSelection,
} from "@/components/SearchAutocomplete";
import { VoiceSearchButton } from "@/components/VoiceSearchButton";
import { MixDetailModal } from "@/components/MixDetailModal";
import { usePlayer } from "@/contexts/PlayerContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { formatTime } from "@/lib/format";
import { getAlbumHref, getArtistHref } from "@/lib/artists";
import {
  addRecentSearch,
  clearAllRecentSearches,
  readRecentSearches,
  removeRecentSearch,
} from "@/lib/recent-searches";
import { pushBrowsedLanguage } from "@/lib/recent-tracks";
import { cleanTrackSeed } from "@/lib/clean-seed";
import type {
  ArtistMix,
  DiscoverSearchResponse,
  LyricSearchHit,
  PlayOptions,
  SimilarResponse,
  UnifiedTrack,
} from "@/types/music";

const DISCOVER_PLAY_OPTIONS: PlayOptions = {
  origin: "discover",
  forceAudioOnly: true,
};

const GENRES = [
  "All",
  "Electronic",
  "Hip-Hop/Rap",
  "Pop",
  "Lo-Fi",
  "Acoustic",
  "R&B/Soul",
  "Rock",
];

const TIME_OPTIONS = [
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "allTime", label: "All Time" },
];

const RADIO_REGIONS = [
  { code: "", label: "IN + Global" },
  { code: "IN", label: "India" },
  { code: "US", label: "USA" },
  { code: "GB", label: "UK" },
  { code: "DE", label: "Germany" },
  { code: "JP", label: "Japan" },
];

const RADIO_TAGS = ["All", "pop", "rock", "lofi", "jazz", "bollywood", "hindi", "electronic"];

const REGIONAL_LANGUAGES = [
  "Telugu",
  "Bollywood",
  "Tamil",
  "Hindi",
  "Punjabi",
  "Malayalam",
  "Kannada",
  "Pop",
];

type DiscoverSourceFilter = "all" | "audius" | "spotify" | "youtube" | "cloud";

function isAbortError(err: unknown): boolean {
  return Boolean(
    err && typeof err === "object" && (err as { name?: unknown }).name === "AbortError"
  );
}

function renderHighlightedSnippet(snippet: string, query: string): React.ReactNode {
  const clean = query.trim();
  if (!snippet || !clean) return snippet;

  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const words = clean
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const patternStr = words.length > 1 ? `${escaped}|${words.join("|")}` : escaped;

  try {
    const regex = new RegExp(`(${patternStr})`, "gi");
    const parts = snippet.split(regex);
    return parts.map((part, idx) =>
      idx % 2 === 1 ? (
        <mark
          key={idx}
          className="bg-emerald-400/25 text-emerald-200 rounded px-0.5 font-medium"
        >
          {part}
        </mark>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      )
    );
  } catch {
    return snippet;
  }
}

export default function DiscoverPage() {
  const { playTrack, startSongRadio } = usePlayer();
  const { history, showToast } = useLibrary();

  const [section, setSection] = useState<"music" | "radio">("music");

  // Recent searches chips (synced with SearchAutocomplete)
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  // Personalized shelves state
  const [mixes, setMixes] = useState<ArtistMix[]>([]);
  const [mixesPersonalized, setMixesPersonalized] = useState(false);
  const [mixesLoading, setMixesLoading] = useState(true);
  const [activeMix, setActiveMix] = useState<ArtistMix | null>(null);

  const [moreLikeSongs, setMoreLikeSongs] = useState<UnifiedTrack[]>([]);
  const [moreLikeSeedTitle, setMoreLikeSeedTitle] = useState("");
  const [moreLikeLoading, setMoreLikeLoading] = useState(false);

  // Regional language feed state
  const [regionalLang, setRegionalLang] = useState("Telugu");
  const [regionalTracks, setRegionalTracks] = useState<UnifiedTrack[]>([]);
  const [regionalLoading, setRegionalLoading] = useState(true);
  const [regionalError, setRegionalError] = useState<string | null>(null);

  // Audius feeds state
  const [time, setTime] = useState("week");
  const [genre, setGenre] = useState("All");
  const [trending, setTrending] = useState<UnifiedTrack[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState<string | null>(null);

  const [underground, setUnderground] = useState<UnifiedTrack[]>([]);
  const [undergroundLoading, setUndergroundLoading] = useState(true);
  const [undergroundError, setUndergroundError] = useState<string | null>(null);

  // Unified multi-source & lyrics search state
  const [searchMode, setSearchMode] = useState<"all" | "lyrics">("all");
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<DiscoverSourceFilter>("all");
  const [discoverData, setDiscoverData] = useState<DiscoverSearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchReqIdRef = useRef(0);

  // Lyrics search state
  const [activeLyricsQuery, setActiveLyricsQuery] = useState("");
  const [lyricsHits, setLyricsHits] = useState<LyricSearchHit[]>([]);
  const [lyricsSearchLoading, setLyricsSearchLoading] = useState(false);
  const [lyricsSearchError, setLyricsSearchError] = useState<string | null>(null);
  const [resolvingHitId, setResolvingHitId] = useState<number | null>(null);
  const lyricsAbortRef = useRef<AbortController | null>(null);
  const lyricsReqIdRef = useRef(0);

  // Radio state
  const [radioCountry, setRadioCountry] = useState("");
  const [radioTag, setRadioTag] = useState("All");
  const [radioInput, setRadioInput] = useState("");
  const [radioQuery, setRadioQuery] = useState("");
  const [radioStations, setRadioStations] = useState<UnifiedTrack[]>([]);
  const [radioLoading, setRadioLoading] = useState(false);
  const [radioError, setRadioError] = useState<string | null>(null);

  // 400ms debounce for Radio search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRadioQuery(radioInput.trim());
    }, 400);
    return () => window.clearTimeout(timer);
  }, [radioInput]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      lyricsAbortRef.current?.abort();
    };
  }, []);

  const loadTrending = useCallback(async () => {
    setTrendingLoading(true);
    setTrendingError(null);
    try {
      const params = new URLSearchParams({ time, genre });
      const res = await fetch(`/api/audius/trending?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load trending tracks");
      setTrending(data.tracks || []);
    } catch (err) {
      setTrendingError(err instanceof Error ? err.message : "Failed to load trending tracks");
    } finally {
      setTrendingLoading(false);
    }
  }, [time, genre]);

  const loadUnderground = useCallback(async () => {
    setUndergroundLoading(true);
    setUndergroundError(null);
    try {
      const res = await fetch("/api/audius/underground");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load underground tracks");
      setUnderground(data.tracks || []);
    } catch (err) {
      setUndergroundError(
        err instanceof Error ? err.message : "Failed to load underground tracks"
      );
    } finally {
      setUndergroundLoading(false);
    }
  }, []);

  const runUnifiedSearch = useCallback(
    async (q: string, src: DiscoverSourceFilter = "all") => {
      const clean = q.trim();
      if (!clean) return;

      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const reqId = ++searchReqIdRef.current;

      setActiveQuery(clean);
      setSourceFilter(src);
      setSearchLoading(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams({ q: clean, source: src });
        const res = await fetch(`/api/discover/search?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as DiscoverSearchResponse & { error?: string };
        if (reqId !== searchReqIdRef.current) return;
        if (!res.ok) throw new Error(data.error || "Unified search failed");
        setDiscoverData(data);
      } catch (err) {
        if (isAbortError(err) || reqId !== searchReqIdRef.current) return;
        setSearchError(err instanceof Error ? err.message : "Unified search failed");
      } finally {
        if (reqId === searchReqIdRef.current) {
          setSearchLoading(false);
        }
      }
    },
    []
  );

  const handleAutocompleteSubmit = useCallback(
    (selection: AutocompleteSelection) => {
      void runUnifiedSearch(selection.query, sourceFilter);
    },
    [runUnifiedSearch, sourceFilter]
  );

  const clearUnifiedSearch = () => {
    searchAbortRef.current?.abort();
    searchReqIdRef.current += 1;
    lyricsAbortRef.current?.abort();
    lyricsReqIdRef.current += 1;
    setSearchInput("");
    setActiveQuery("");
    setDiscoverData(null);
    setSearchError(null);
    setSearchLoading(false);
    setSourceFilter("all");
    setActiveLyricsQuery("");
    setLyricsHits([]);
    setLyricsSearchError(null);
    setLyricsSearchLoading(false);
  };

  const runLyricsSearch = useCallback(async (phrase: string) => {
    const clean = phrase.trim();
    if (clean.length < 2) {
      showToast("Enter at least 2 characters of lyrics to search.", "info");
      return;
    }

    lyricsAbortRef.current?.abort();
    const controller = new AbortController();
    lyricsAbortRef.current = controller;
    const reqId = ++lyricsReqIdRef.current;

    setActiveQuery("");
    setDiscoverData(null);
    setActiveLyricsQuery(clean);
    setLyricsSearchLoading(true);
    setLyricsSearchError(null);

    try {
      const res = await fetch(`/api/lyrics/search?q=${encodeURIComponent(clean)}`, {
        signal: controller.signal,
      });
      const data = (await res.json()) as { results?: LyricSearchHit[]; error?: string };
      if (reqId !== lyricsReqIdRef.current) return;
      if (!res.ok) throw new Error(data.error || "Lyrics search failed");
      setLyricsHits(data.results || []);
    } catch (err) {
      if (isAbortError(err) || reqId !== lyricsReqIdRef.current) return;
      setLyricsSearchError(err instanceof Error ? err.message : "Lyrics search failed");
    } finally {
      if (reqId === lyricsReqIdRef.current) {
        setLyricsSearchLoading(false);
      }
    }
  }, [showToast]);

  const handlePlayLyricHit = useCallback(
    async (hit: LyricSearchHit) => {
      if (resolvingHitId !== null) return;
      setResolvingHitId(hit.id);
      try {
        const params = new URLSearchParams({
          title: hit.trackName,
          artist: hit.artistName,
        });
        if (hit.duration > 0) params.set("duration", String(hit.duration));

        const res = await fetch(`/api/tracks/resolve?${params.toString()}`);
        const data = (await res.json()) as {
          resolved?: boolean;
          track?: UnifiedTrack;
          error?: string;
        };
        if (!res.ok || !data.resolved || !data.track) {
          throw new Error(data.error || "No playable audio stream matched this lyric hit.");
        }
        playTrack(data.track, undefined, DISCOVER_PLAY_OPTIONS);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Couldn't play this song right now.",
          "error"
        );
      } finally {
        setResolvingHitId(null);
      }
    },
    [playTrack, resolvingHitId, showToast]
  );

  const toggleSearchMode = (next: "all" | "lyrics") => {
    setSearchMode(next);
    if (next === "lyrics") {
      setActiveQuery("");
      setDiscoverData(null);
      if (searchInput.trim().length >= 2) {
        void runLyricsSearch(searchInput.trim());
      }
    } else {
      setActiveLyricsQuery("");
      setLyricsHits([]);
      setLyricsSearchError(null);
      if (searchInput.trim()) {
        void runUnifiedSearch(searchInput.trim(), sourceFilter);
      }
    }
  };

  const loadRadio = useCallback(async () => {
    setRadioLoading(true);
    setRadioError(null);
    try {
      const params = new URLSearchParams();
      if (radioCountry) params.set("country", radioCountry);
      if (radioTag && radioTag !== "All") params.set("tag", radioTag);
      if (radioQuery) params.set("q", radioQuery);
      const res = await fetch(`/api/radio?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load radio stations");
      setRadioStations(data.tracks || []);
    } catch (err) {
      setRadioError(err instanceof Error ? err.message : "Failed to load radio stations");
    } finally {
      setRadioLoading(false);
    }
  }, [radioCountry, radioTag, radioQuery]);

  const loadMixes = useCallback(async () => {
    setMixesLoading(true);
    try {
      const res = await fetch("/api/mixes?country=IN");
      if (!res.ok) return;
      const data = (await res.json()) as { personalized?: boolean; mixes?: ArtistMix[] };
      setMixes(data.mixes || []);
      setMixesPersonalized(Boolean(data.personalized));
    } catch {
      // non-fatal shelf
    } finally {
      setMixesLoading(false);
    }
  }, []);

  const loadRegional = useCallback(async () => {
    setRegionalLoading(true);
    setRegionalError(null);
    try {
      const res = await fetch(
        `/api/regional?lang=${encodeURIComponent(regionalLang)}&country=IN`
      );
      const data = (await res.json()) as { tracks?: UnifiedTrack[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to load regional hits");
      setRegionalTracks(data.tracks || []);
    } catch (err) {
      setRegionalError(err instanceof Error ? err.message : "Failed to load regional hits");
    } finally {
      setRegionalLoading(false);
    }
  }, [regionalLang]);

  // Sync recent search chips + handle incoming ?q= deep links (e.g. from Share Link or Go to Album fallback)
  useEffect(() => {
    const sync = () => setRecentSearches(readRecentSearches());
    const id = window.setTimeout(() => {
      sync();
      const params = new URLSearchParams(window.location.search);
      const initialQ = params.get("q")?.trim();
      if (initialQ) {
        setSearchInput(initialQ);
        addRecentSearch(initialQ);
        void runUnifiedSearch(initialQ, "all");
      }
    }, 0);
    window.addEventListener("smusix:recent-searches", sync);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("smusix:recent-searches", sync);
    };
  }, [runUnifiedSearch]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadMixes();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadMixes]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadRegional();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadRegional]);

  // "More like [Recent Song]" shelf powered by /api/similar (zero YouTube quota)
  const latestNonLiveHistory = useMemo(
    () => history.find((item) => !item.track.isLive)?.track || null,
    [history]
  );

  useEffect(() => {
    if (!latestNonLiveHistory) return;
    let cancelled = false;
    const id = window.setTimeout(async () => {
      setMoreLikeLoading(true);
      setMoreLikeSeedTitle(latestNonLiveHistory.title);
      try {
        const params = new URLSearchParams({
          track: latestNonLiveHistory.title,
          artist: latestNonLiveHistory.artist,
          query: `${latestNonLiveHistory.title} ${latestNonLiveHistory.artist}`.trim(),
          country: "IN",
        });
        const res = await fetch(`/api/similar?${params.toString()}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as SimilarResponse;
        const mapped: UnifiedTrack[] = (data.similarSongs || []).slice(0, 10).map((s) =>
          s.track
            ? s.track
            : {
                id: `itunes:${s.id.replace(/[^a-zA-Z0-9_-]/g, "")}`,
                source: "audius",
                externalId: `itunes-${s.id.replace(/[^a-zA-Z0-9_-]/g, "")}`,
                title: s.title,
                artist: s.artist,
                album: s.album || "",
                thumbnailUrl: s.artworkUrl || null,
                durationSec: s.durationSec || 0,
                streamUrl: "",
                isLive: false,
                needsResolve: true,
                catalogSource: "itunes",
              }
        );
        if (!cancelled) setMoreLikeSongs(mapped);
      } catch {
        // non-fatal shelf
      } finally {
        if (!cancelled) setMoreLikeLoading(false);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [latestNonLiveHistory]);

  // Listen Again / Top Picks derived from listening_history blended with trending
  const listenAgainTracks = useMemo(() => {
    const counts = new Map<string, { track: UnifiedTrack; count: number }>();
    for (const item of history) {
      const key = item.track.id;
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { track: item.track, count: 1 });
    }
    const sorted = Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .map((x) => x.track)
      .slice(0, 8);
    if (sorted.length >= 6) return sorted;
    const seen = new Set(sorted.map((t) => t.id));
    for (const tr of trending) {
      if (sorted.length >= 10) break;
      if (!seen.has(tr.id)) {
        seen.add(tr.id);
        sorted.push(tr);
      }
    }
    return sorted;
  }, [history, trending]);

  // Quick Picks (compact Song Radio launchers)
  const quickPickTracks = useMemo(() => {
    const pool = [...trending.slice(0, 4), ...regionalTracks.slice(0, 4)];
    const seen = new Set<string>();
    return pool
      .filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      })
      .slice(0, 6);
  }, [trending, regionalTracks]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadTrending();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadTrending]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadUnderground();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadUnderground]);

  useEffect(() => {
    if (section !== "radio") return;
    const id = window.setTimeout(() => {
      void loadRadio();
    }, 0);
    return () => window.clearTimeout(id);
  }, [section, loadRadio]);

  const counts = discoverData?.counts;
  const resultTracks = discoverData?.tracks || [];

  const filterTabs: Array<{ id: DiscoverSourceFilter; label: string; count?: number }> = [
    { id: "all", label: "All", count: counts?.all },
    { id: "audius", label: "Audius (Ad-Free)", count: counts?.audius },
    { id: "spotify", label: "Spotify", count: counts?.spotify },
    { id: "youtube", label: "YouTube", count: counts?.youtube },
    { id: "cloud", label: "My Cloud", count: counts?.cloud },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-7">
      {/* Header + Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-semibold uppercase tracking-widest mb-1.5">
            <Compass className="w-3.5 h-3.5" />
            Audio-First · Unified Search
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Discover Music
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Search Audius, Spotify, YouTube Audio &amp; My Cloud — plus live internet radio.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-2xl glass-card self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSection("music")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
              section === "music"
                ? "bg-emerald-400 text-zinc-950 font-semibold shadow"
                : "text-zinc-300 hover:text-white"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Music
          </button>
          <button
            type="button"
            onClick={() => setSection("radio")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
              section === "radio"
                ? "bg-rose-500 text-white font-semibold shadow"
                : "text-zinc-300 hover:text-white"
            }`}
          >
            <Radio className="w-4 h-4" />
            Live Radio
          </button>
        </div>
      </div>

      {section === "music" ? (
        <>
          {/* Search bar + By Lyrics toggle chip */}
          <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
            {searchMode === "all" ? (
              <div className="flex-1 min-w-0">
                <SearchAutocomplete
                  value={searchInput}
                  onChange={setSearchInput}
                  onSubmitQuery={handleAutocompleteSubmit}
                  onClear={clearUnifiedSearch}
                  onSwitchToLyrics={() => toggleSearchMode("lyrics")}
                  country="IN"
                  accent="emerald"
                  placeholder="Search any song or artist across Audius, Spotify, YouTube & Cloud..."
                />
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runLyricsSearch(searchInput);
                }}
                className="flex gap-2 flex-1 min-w-0 max-w-2xl"
              >
                <div className="relative flex-1 min-w-0">
                  <AlignLeft className="w-4 h-4 text-emerald-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Type a lyric phrase you remember..."
                    className="w-full pl-11 pr-20 py-3 rounded-2xl glass-card text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-emerald-400/60"
                  />
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                    <VoiceSearchButton
                      onTranscript={(text) => {
                        setSearchInput(text);
                        void runLyricsSearch(text);
                      }}
                    />
                    {searchInput && (
                      <button
                        type="button"
                        onClick={clearUnifiedSearch}
                        aria-label="Clear lyrics search"
                        className="p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={!searchInput.trim()}
                  className="px-4 sm:px-5 py-3 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-semibold transition disabled:opacity-50 cursor-pointer shrink-0"
                >
                  Find
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => toggleSearchMode(searchMode === "lyrics" ? "all" : "lyrics")}
              aria-pressed={searchMode === "lyrics"}
              className={`inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl text-xs font-semibold transition cursor-pointer shrink-0 self-start ${
                searchMode === "lyrics"
                  ? "bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/50"
                  : "glass-card text-zinc-300 hover:text-white hover:bg-white/[0.08]"
              }`}
            >
              <AlignLeft className="w-3.5 h-3.5" />
              By Lyrics
            </button>
          </div>

          {/* Persistent Recent Search Chips */}
          {recentSearches.length > 0 && !activeQuery && !activeLyricsQuery && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mt-3 pb-1">
              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 shrink-0 mr-1">
                <History className="w-3 h-3" />
                Recent:
              </span>
              {recentSearches.slice(0, 8).map((term) => {
                const displayTerm = cleanTrackSeed(term, 36) || term;
                return (
                  <div
                    key={term}
                    className="inline-flex items-center rounded-full bg-white/[0.05] border border-white/[0.08] text-xs text-zinc-300 shrink-0 max-w-[220px] overflow-hidden"
                  >
                    <button
                      type="button"
                      title={term}
                      onClick={() => {
                        setSearchInput(term);
                        if (searchMode === "lyrics") {
                          void runLyricsSearch(term);
                        } else {
                          void runUnifiedSearch(term, sourceFilter);
                        }
                      }}
                      className="pl-3 pr-1.5 py-1 hover:bg-white/10 hover:text-white transition cursor-pointer truncate max-w-[190px]"
                    >
                      {displayTerm}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecentSearches(removeRecentSearch(term))}
                      aria-label={`Remove ${term} from recent searches`}
                      className="pr-2 pl-0.5 py-1 text-zinc-500 hover:text-rose-400 transition cursor-pointer shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => setRecentSearches(clearAllRecentSearches())}
                className="text-[11px] text-zinc-500 hover:text-rose-400 px-2 shrink-0 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          {searchMode === "lyrics" && activeLyricsQuery ? (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    Songs containing &ldquo;{activeLyricsQuery}&rdquo;
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Powered by LRCLIB · Click any match to stream in Audio Mode
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearUnifiedSearch}
                  className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Back to Trending
                </button>
              </div>

              {lyricsSearchLoading ? (
                <TrackListSkeleton count={6} />
              ) : lyricsSearchError ? (
                <ErrorState
                  title="Lyrics search failed"
                  message={lyricsSearchError}
                  onRetry={() => void runLyricsSearch(activeLyricsQuery)}
                />
              ) : lyricsHits.length === 0 ? (
                <div className="glass-card rounded-2xl p-10 text-center text-zinc-400 text-sm">
                  No lyrics matched &ldquo;{activeLyricsQuery}&rdquo;. Try a shorter or more exact phrase.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {lyricsHits.map((hit) => {
                    const isResolving = resolvingHitId === hit.id;
                    return (
                      <button
                        key={hit.id}
                        type="button"
                        disabled={resolvingHitId !== null}
                        onClick={() => void handlePlayLyricHit(hit)}
                        className="text-left glass-card rounded-2xl p-4 hover:ring-1 hover:ring-emerald-400/40 transition flex flex-col gap-2 cursor-pointer disabled:opacity-70"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              {hit.trackName}
                            </p>
                            <p className="text-xs text-zinc-400 truncate mt-0.5">
                              {hit.artistName}
                              {hit.albumName ? ` · ${hit.albumName}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {hit.duration > 0 && (
                              <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                                {formatTime(hit.duration)}
                              </span>
                            )}
                            <span className="w-8 h-8 rounded-full bg-emerald-400 text-zinc-950 flex items-center justify-center">
                              {isResolving ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </span>
                          </div>
                        </div>
                        {hit.snippet && (
                          <p className="text-xs text-zinc-300/90 italic leading-relaxed line-clamp-2 bg-white/[0.03] rounded-xl px-3 py-2 border border-white/[0.05]">
                            &ldquo;{renderHighlightedSnippet(hit.snippet, activeLyricsQuery)}&rdquo;
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ) : activeQuery ? (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-white">
                  Results for &ldquo;{activeQuery}&rdquo;
                </h2>
                <button
                  type="button"
                  onClick={clearUnifiedSearch}
                  className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Back to Trending
                </button>
              </div>

              {/* Source filter pills */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {filterTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => void runUnifiedSearch(activeQuery, tab.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                      sourceFilter === tab.id
                        ? tab.id === "spotify"
                          ? "bg-[#1DB954] text-zinc-950 font-semibold"
                          : tab.id === "youtube"
                            ? "bg-rose-500 text-white font-semibold"
                            : "bg-emerald-400 text-zinc-950 font-semibold"
                        : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                    }`}
                  >
                    {tab.label}
                    {typeof tab.count === "number" ? ` (${tab.count})` : ""}
                  </button>
                ))}
              </div>

              {/* Optional subtle notice if Spotify API keys aren't configured */}
              {discoverData && !discoverData.spotifyConfigured && (
                <div className="inline-flex items-center gap-2 text-[11px] text-zinc-400 bg-white/[0.04] border border-white/[0.08] rounded-xl px-3 py-1.5">
                  <Info className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                  Connect <code className="text-zinc-200">SPOTIFY_CLIENT_ID</code> &amp;{" "}
                  <code className="text-zinc-200">SPOTIFY_CLIENT_SECRET</code> in{" "}
                  <code className="text-zinc-200">.env.local</code> to include Spotify results.
                </div>
              )}

              {discoverData?.warnings?.length ? (
                <div className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2">
                  {discoverData.warnings.join(" ")}
                </div>
              ) : null}

              {searchLoading ? (
                <CardGridSkeleton count={10} />
              ) : searchError ? (
                <ErrorState
                  message={searchError}
                  onRetry={() => void runUnifiedSearch(activeQuery, sourceFilter)}
                />
              ) : resultTracks.length === 0 ? (
                <div className="glass-card rounded-2xl p-10 text-center text-zinc-400 text-sm">
                  {sourceFilter === "spotify" && discoverData && !discoverData.spotifyConfigured
                    ? "Spotify API credentials are not set in .env.local yet."
                    : sourceFilter === "cloud" && discoverData && !discoverData.cloudAuthenticated
                      ? "Sign in to search your personal My Cloud tracks."
                      : `No tracks matched "${activeQuery}" in this source filter.`}
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Structured Artists & Albums from zero-quota catalog */}
                  {discoverData?.artists && discoverData.artists.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                        Artists
                      </h3>
                      <div className="flex items-start gap-4 overflow-x-auto no-scrollbar pb-1">
                        {discoverData.artists.map((artist) => (
                          <Link
                            key={artist.id}
                            href={getArtistHref(artist.name)}
                            className="group flex flex-col items-center gap-2 w-22 shrink-0 text-center"
                          >
                            <div className="w-18 h-18 rounded-full overflow-hidden bg-zinc-900 ring-1 ring-white/10 group-hover:ring-emerald-400/50 transition">
                              {artist.artworkUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={artist.artworkUrl}
                                  alt={artist.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-zinc-500">
                                  <User2 className="w-6 h-6" />
                                </div>
                              )}
                            </div>
                            <span className="text-xs font-medium text-zinc-200 group-hover:text-emerald-300 line-clamp-2 transition">
                              {artist.name}
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {discoverData?.albums && discoverData.albums.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1.5">
                        <Disc3 className="w-4 h-4 text-indigo-400" />
                        Albums
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
                        {discoverData.albums.map((album) => (
                          <Link
                            key={album.id}
                            href={getAlbumHref(album.id)}
                            className="group glass-card rounded-2xl p-2.5 hover:ring-1 hover:ring-emerald-400/40 transition"
                          >
                            <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-2">
                              <Artwork
                                src={album.artworkUrl}
                                alt={album.title}
                                source="audius"
                                iconClassName="w-7 h-7"
                              />
                            </div>
                            <p className="text-xs font-semibold text-zinc-100 truncate group-hover:text-emerald-300 transition">
                              {album.title}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {album.artist}
                              {album.releaseYear ? ` · ${album.releaseYear}` : ""}
                            </p>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                      Songs
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                      {resultTracks.map((track) => (
                        <TrackCard
                          key={track.id}
                          track={track}
                          queueContext={resultTracks}
                          playOptions={DISCOVER_PLAY_OPTIONS}
                          showSourceBadge
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          ) : (
            <>
              {/* Mixed for You (Auto-Generated Artist Mixes) */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-emerald-400" />
                    <h2 className="text-lg sm:text-xl font-bold text-white">
                      Mixed for You
                    </h2>
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    {mixesPersonalized ? "Based on your listening" : "Popular mixes"}
                  </span>
                </div>
                {mixesLoading ? (
                  <CardGridSkeleton count={5} />
                ) : mixes.length === 0 ? (
                  <div className="glass-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-400">
                    <span>Couldn&apos;t load artist mixes right now.</span>
                    <button
                      type="button"
                      onClick={() => void loadMixes()}
                      className="px-4 py-1.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-semibold transition cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1">
                    {mixes.map((mix) => (
                      <button
                        key={mix.id}
                        type="button"
                        onClick={() => setActiveMix(mix)}
                        className="group text-left glass-card rounded-2xl p-3 w-44 sm:w-48 shrink-0 flex flex-col gap-2.5 hover:ring-1 hover:ring-emerald-400/40 transition cursor-pointer"
                      >
                        <div className="smusix-keep-dark relative aspect-square rounded-xl overflow-hidden bg-zinc-900">
                          <Artwork
                            src={mix.artworkUrl}
                            alt={mix.title}
                            source="audius"
                            className="w-full h-full transition-transform duration-300 group-hover:scale-105"
                            iconClassName="w-9 h-9"
                          />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 backdrop-blur-sm text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                            Mix
                          </span>
                          <span className="w-9 h-9 rounded-full bg-emerald-400 text-zinc-950 flex items-center justify-center absolute bottom-2 right-2 shadow-lg opacity-90 group-hover:opacity-100 group-hover:scale-105 transition">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-white truncate">{mix.title}</p>
                          <p className="text-xs text-zinc-400 line-clamp-2 mt-0.5 leading-snug">
                            {mix.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Listen Again / Top Picks */}
              {listenAgainTracks.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Clock className="w-5 h-5 text-cyan-400" />
                    <h2 className="text-lg sm:text-xl font-bold text-white">
                      {history.length > 0 ? "Listen Again" : "Top Picks"}
                    </h2>
                  </div>
                  <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1">
                    {listenAgainTracks.map((track) => (
                      <div key={`listen-${track.id}`} className="w-40 sm:w-44 shrink-0">
                        <TrackCard
                          track={track}
                          queueContext={listenAgainTracks}
                          playOptions={DISCOVER_PLAY_OPTIONS}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Quick Picks (plays + seeds Song Radio!) */}
              {quickPickTracks.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Zap className="w-5 h-5 text-amber-400" />
                      <h2 className="text-lg sm:text-xl font-bold text-white">Quick Picks</h2>
                    </div>
                    <span className="text-[11px] text-zinc-500">
                      Starts Song Radio automatically
                    </span>
                  </div>
                  <div className="glass-card rounded-2xl p-2 sm:p-3 grid grid-cols-1 xl:grid-cols-2 gap-x-4 gap-y-0.5">
                    {quickPickTracks.map((track) => (
                      <TrackRow
                        key={`quick-${track.id}`}
                        track={track}
                        playOptions={DISCOVER_PLAY_OPTIONS}
                        onPlayOverride={(tr) =>
                          void startSongRadio(tr, {
                            ...DISCOVER_PLAY_OPTIONS,
                            playImmediately: true,
                          })
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* More like [Recent Song] */}
              {(moreLikeLoading || moreLikeSongs.length > 0) && moreLikeSeedTitle && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-fuchsia-400" />
                    <h2 className="text-lg sm:text-xl font-bold text-white truncate">
                      More like &ldquo;{moreLikeSeedTitle}&rdquo;
                    </h2>
                  </div>
                  {moreLikeLoading ? (
                    <CardGridSkeleton count={5} />
                  ) : (
                    <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1">
                      {moreLikeSongs.map((track) => (
                        <div key={`more-${track.id}`} className="w-40 sm:w-44 shrink-0">
                          <TrackCard
                            track={track}
                            queueContext={moreLikeSongs}
                            playOptions={DISCOVER_PLAY_OPTIONS}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Regional Language & Genre Feeds (0 YouTube search quota) */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Globe2 className="w-5 h-5 text-emerald-400" />
                    <h2 className="text-lg sm:text-xl font-bold text-white">
                      Regional &amp; Language Hits
                    </h2>
                  </div>
                  <span className="text-[11px] text-zinc-500">Zero YouTube browse quota</span>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {REGIONAL_LANGUAGES.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => {
                        setRegionalLang(lang);
                        pushBrowsedLanguage(lang);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                        regionalLang === lang
                          ? "bg-emerald-400 text-zinc-950 font-semibold"
                          : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>

                {regionalLoading ? (
                  <CardGridSkeleton count={5} />
                ) : regionalError ? (
                  <ErrorState message={regionalError} onRetry={loadRegional} />
                ) : regionalTracks.length === 0 ? (
                  <div className="glass-card rounded-2xl p-8 text-center text-sm text-zinc-400">
                    No {regionalLang} tracks found right now.
                  </div>
                ) : (
                  <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1">
                    {regionalTracks.slice(0, 14).map((track) => (
                      <div key={`reg-${track.id}`} className="w-40 sm:w-44 shrink-0">
                        <TrackCard
                          track={track}
                          queueContext={regionalTracks}
                          playOptions={DISCOVER_PLAY_OPTIONS}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Trending filters */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Flame className="w-5 h-5 text-emerald-400" />
                    <h2 className="text-lg sm:text-xl font-bold text-white">Trending Tracks</h2>
                  </div>

                  <div className="inline-flex p-1 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                    {TIME_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTime(opt.value)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                          time === opt.value
                            ? "bg-white/15 text-white"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Genre pills */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {GENRES.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGenre(g)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                        genre === g
                          ? "bg-emerald-400 text-zinc-950 font-semibold"
                          : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              {/* Trending Grid */}
              {trendingLoading ? (
                <CardGridSkeleton count={10} />
              ) : trendingError ? (
                <ErrorState message={trendingError} onRetry={loadTrending} />
              ) : trending.length === 0 ? (
                <div className="glass-card rounded-2xl p-10 text-center text-sm text-zinc-400">
                  No trending tracks found for this filter.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                  {trending.map((track) => (
                    <TrackCard
                      key={track.id}
                      track={track}
                      queueContext={trending}
                      playOptions={DISCOVER_PLAY_OPTIONS}
                    />
                  ))}
                </div>
              )}

              {/* Underground Trending */}
              <section className="space-y-4 pt-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-indigo-400" />
                  <h2 className="text-lg sm:text-xl font-bold text-white">
                    Underground Trending
                  </h2>
                </div>

                {undergroundLoading ? (
                  <TrackListSkeleton count={6} />
                ) : undergroundError ? (
                  <ErrorState message={undergroundError} onRetry={loadUnderground} />
                ) : underground.length === 0 ? (
                  <div className="glass-card rounded-2xl p-8 text-center text-sm text-zinc-400">
                    No underground tracks available right now.
                  </div>
                ) : (
                  <div className="glass-card rounded-2xl p-2 sm:p-3 grid grid-cols-1 xl:grid-cols-2 gap-x-4 gap-y-0.5">
                    {underground.map((track, idx) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        index={idx}
                        queueContext={underground}
                        subtitle={`${track.artist}${track.genre ? ` · ${track.genre}` : ""}`}
                        playOptions={DISCOVER_PLAY_OPTIONS}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </>
      ) : (
        /* Live Radio Section */
        <section className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={radioInput}
                onChange={(e) => setRadioInput(e.target.value)}
                placeholder="Search radio stations (e.g. Mirchi, Lo-Fi, BBC)..."
                className="w-full pl-11 pr-10 py-2.5 rounded-2xl glass-card text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-rose-400/60"
              />
              {radioInput && (
                <button
                  type="button"
                  onClick={() => setRadioInput("")}
                  aria-label="Clear radio search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {RADIO_REGIONS.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => setRadioCountry(r.code)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                    radioCountry === r.code
                      ? "bg-rose-500 text-white font-semibold"
                      : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {RADIO_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setRadioTag(tag)}
                className={`px-3 py-1 rounded-full text-xs capitalize whitespace-nowrap shrink-0 transition cursor-pointer ${
                  radioTag === tag
                    ? "bg-white text-zinc-950 font-semibold"
                    : "bg-white/[0.04] border border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tag === "All" ? "All Genres" : tag}
              </button>
            ))}
          </div>

          {radioLoading ? (
            <CardGridSkeleton count={10} />
          ) : radioError ? (
            <ErrorState
              title="Couldn't load radio stations"
              message={radioError}
              onRetry={loadRadio}
            />
          ) : radioStations.length === 0 ? (
            <div className="glass-card rounded-2xl p-10 text-center text-sm text-zinc-400">
              No live stations matched your filter. Try switching region or genre.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
              {radioStations.map((station) => (
                <TrackCard
                  key={station.id}
                  track={station}
                  queueContext={radioStations}
                  playOptions={DISCOVER_PLAY_OPTIONS}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <MixDetailModal mix={activeMix} onClose={() => setActiveMix(null)} />
    </div>
  );
}
