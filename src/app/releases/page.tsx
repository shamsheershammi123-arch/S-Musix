"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Flame,
  KeyRound,
  Loader2,
  Music2,
  Play,
  RefreshCw,
  Shuffle,
  Sparkles,
  TvMinimalPlay,
  User2,
  X,
} from "lucide-react";
import { TrackCard } from "@/components/TrackCard";
import { CardGridSkeleton } from "@/components/Skeletons";
import { ErrorState } from "@/components/ErrorState";
import { PlaybackModeToggle } from "@/components/PlaybackModeToggle";
import {
  SearchAutocomplete,
  type AutocompleteSelection,
} from "@/components/SearchAutocomplete";
import { usePlayer } from "@/contexts/PlayerContext";
import { useLibrary } from "@/contexts/LibraryContext";
import {
  readBrowsedLanguages,
  readLearnedChannels,
  readRecentTracks,
} from "@/lib/recent-tracks";
import { readRecentSearches } from "@/lib/recent-searches";
import { buildTasteProfile, type TasteBadge } from "@/lib/taste-profile";
import type { PlayOptions, SimilarResponse, SimilarSong, UnifiedTrack } from "@/types/music";

const RELEASES_PLAY_OPTIONS: PlayOptions = {
  origin: "releases",
  forceAudioOnly: false,
};

const REGIONS = [
  { code: "IN", label: "India" },
  { code: "US", label: "US" },
  { code: "GB", label: "UK" },
  { code: "KR", label: "Korea" },
  { code: "JP", label: "Japan" },
  { code: "GLOBAL", label: "Global" },
];

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  return (err as { name?: unknown }).name === "AbortError";
}

export default function NewReleasesPage() {
  const {
    currentTrack,
    activeAudioEngine,
    playbackMode,
    forceAudioOnly,
    isNowPlayingOpen,
    openNowPlaying,
    playTrack,
  } = usePlayer();
  const { showToast } = useLibrary();

  const [region, setRegion] = useState("IN");
  const [feedMode, setFeedMode] = useState<"for_you" | "charts">("for_you");
  const [activeFilterTag, setActiveFilterTag] = useState<string | null>(null);
  const [tasteBadges, setTasteBadges] = useState<TasteBadge[]>([]);
  const [feedSubtitle, setFeedSubtitle] = useState(
    "Personalized full music videos from your listening taste"
  );
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [tracks, setTracks] = useState<UnifiedTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [searchResults, setSearchResults] = useState<UnifiedTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Similar Songs & Artists state
  const [similarData, setSimilarData] = useState<SimilarResponse | null>(null);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [resolvingSongId, setResolvingSongId] = useState<string | null>(null);

  // Dynamic "Recommended For You" state (zero YouTube quota, no-store)
  const [recommendedTracks, setRecommendedTracks] = useState<UnifiedTrack[]>([]);
  const [recommendedSubtitle, setRecommendedSubtitle] = useState(
    "Updated from your recent listens & searches"
  );
  const [recommendedLoading, setRecommendedLoading] = useState(true);
  const [recommendedError, setRecommendedError] = useState<string | null>(null);
  const recRefreshNonceRef = useRef(0);
  const shownRecIdsRef = useRef<string[]>([]);
  const videoFeedRefreshNonceRef = useRef(0);
  const shownVideoIdsRef = useRef<string[]>([]);
  const lastTasteSigRef = useRef<string>("");
  const feedModeRef = useRef<"for_you" | "charts">("for_you");
  const filterTagRef = useRef<string | null>(null);

  const chartsAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const similarAbortRef = useRef<AbortController | null>(null);
  const recAbortRef = useRef<AbortController | null>(null);
  const chartsReqIdRef = useRef(0);
  const searchReqIdRef = useRef(0);
  const similarReqIdRef = useRef(0);
  const recReqIdRef = useRef(0);

  const countryCode = region === "GLOBAL" ? "IN" : region;

  useEffect(() => {
    feedModeRef.current = feedMode;
  }, [feedMode]);

  useEffect(() => {
    filterTagRef.current = activeFilterTag;
  }, [activeFilterTag]);

  const showReleasesVideoStage =
    !forceAudioOnly &&
    playbackMode === "video" &&
    currentTrack?.source === "youtube" &&
    activeAudioEngine === "youtube" &&
    !isNowPlayingOpen;

  const currentTrackRef = useRef<UnifiedTrack | null>(null);
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  const loadVideosFeed = useCallback(
    async (opts?: {
      reg?: string;
      mode?: "for_you" | "charts";
      filterTag?: string | null;
      nonce?: number;
      excludeExtra?: string[];
    }) => {
      chartsAbortRef.current?.abort();
      const controller = new AbortController();
      chartsAbortRef.current = controller;
      const reqId = ++chartsReqIdRef.current;

      const targetRegion = opts?.reg ?? region;
      const targetMode = opts?.mode ?? feedModeRef.current;
      const targetFilter = opts?.filterTag !== undefined ? opts.filterTag : filterTagRef.current;
      const targetNonce = opts?.nonce ?? videoFeedRefreshNonceRef.current;

      setLoading(true);
      setError(null);
      try {
        const localTracks = readRecentTracks();
        const activeTrack = currentTrackRef.current;
        const combinedTracks =
          activeTrack && !activeTrack.isLive
            ? [
                {
                  id: activeTrack.id,
                  source: activeTrack.source,
                  externalId: activeTrack.externalId,
                  title: activeTrack.title,
                  artist: activeTrack.artist,
                  channelId: activeTrack.channelId,
                  playedAt: new Date().toISOString(),
                },
                ...localTracks.filter((t) => t.id !== activeTrack.id),
              ]
            : localTracks;

        const searches = readRecentSearches();
        const topChannels = readLearnedChannels();
        const browsedLanguages = readBrowsedLanguages();

        const clientProfile = buildTasteProfile({
          recentTracks: combinedTracks,
          recentSearches: searches,
          topChannels,
          browsedLanguages,
          region: targetRegion,
        });
        lastTasteSigRef.current = clientProfile.signature;

        const excludeVideoIds = Array.from(
          new Set([
            ...shownRecIdsRef.current,
            ...(opts?.excludeExtra || []),
          ])
        );

        const res = await fetch("/api/releases/videos-feed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          signal: controller.signal,
          body: JSON.stringify({
            region: targetRegion,
            mode: targetMode,
            recentTracks: combinedTracks.slice(0, 20),
            recentSearches: searches.slice(0, 10),
            topChannels: topChannels.slice(0, 12),
            browsedLanguages: browsedLanguages.slice(0, 6),
            filterTag: targetMode === "for_you" ? targetFilter : null,
            excludeVideoIds,
            refreshNonce: targetNonce,
          }),
        });

        const data = (await res.json()) as {
          configured?: boolean;
          tracks?: UnifiedTrack[];
          tasteBadges?: TasteBadge[];
          subtitle?: string;
          error?: string;
        };

        if (reqId !== chartsReqIdRef.current) return;
        if (data.configured === false) {
          setConfigured(false);
          setTracks([]);
          return;
        }
        setConfigured(true);
        if (!res.ok) throw new Error(data.error || "Failed to load video feed");

        const nextTracks = data.tracks || [];
        shownVideoIdsRef.current = nextTracks.map((t) => t.externalId || t.id);
        setTracks(nextTracks);
        if (targetMode === "for_you") {
          setTasteBadges(data.tasteBadges || clientProfile.badges);
        }
        if (data.subtitle) {
          setFeedSubtitle(data.subtitle);
        }
      } catch (err) {
        if (isAbortError(err) || reqId !== chartsReqIdRef.current) return;
        setError(err instanceof Error ? err.message : "Failed to load video feed");
      } finally {
        if (reqId === chartsReqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [region]
  );

  // Initial load & region switch
  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadVideosFeed({ reg: region, mode: feedModeRef.current, filterTag: filterTagRef.current });
    }, 0);
    return () => {
      window.clearTimeout(id);
      chartsAbortRef.current?.abort();
    };
  }, [region, loadVideosFeed]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      similarAbortRef.current?.abort();
      recAbortRef.current?.abort();
    };
  }, []);

  const loadRecommendations = useCallback(
    async (opts?: { nonce?: number; extraExclude?: string[]; extraSearch?: string }) => {
      recAbortRef.current?.abort();
      const controller = new AbortController();
      recAbortRef.current = controller;
      const reqId = ++recReqIdRef.current;

      setRecommendedLoading(true);
      setRecommendedError(null);
      try {
        const localTracks = readRecentTracks();
        const combinedTracks = currentTrack && !currentTrack.isLive
          ? [
              {
                id: currentTrack.id,
                title: currentTrack.title,
                artist: currentTrack.artist,
                source: currentTrack.source,
                externalId: currentTrack.externalId,
                playedAt: new Date().toISOString(),
              },
              ...localTracks.filter((t) => t.id !== currentTrack.id),
            ]
          : localTracks;

        const searches = readRecentSearches();
        if (opts?.extraSearch?.trim()) {
          const clean = opts.extraSearch.trim();
          const deduped = [clean, ...searches.filter((s) => s.toLowerCase() !== clean.toLowerCase())];
          searches.splice(0, searches.length, ...deduped.slice(0, 10));
        }

        const excludeIds = Array.from(
          new Set([...(opts?.extraExclude || []), ...(currentTrack ? [currentTrack.id] : [])])
        );

        const res = await fetch("/api/releases/recommended", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          signal: controller.signal,
          body: JSON.stringify({
            recentTracks: combinedTracks.slice(0, 15),
            recentSearches: searches.slice(0, 10),
            region,
            excludeIds,
            refreshNonce: opts?.nonce ?? recRefreshNonceRef.current,
          }),
        });

        if (!res.ok) {
          if (reqId === recReqIdRef.current) {
            setRecommendedError("Couldn't load recommendations right now.");
          }
          return;
        }
        const data = (await res.json()) as {
          tracks?: UnifiedTrack[];
          subtitle?: string;
        };
        if (reqId !== recReqIdRef.current) return;

        const nextTracks = data.tracks || [];
        shownRecIdsRef.current = nextTracks.map((t) => t.id);
        setRecommendedTracks(nextTracks);
        if (data.subtitle) setRecommendedSubtitle(data.subtitle);
      } catch (err) {
        if (!isAbortError(err) && reqId === recReqIdRef.current) {
          setRecommendedError("Couldn't reach recommendations feed. Tap Retry.");
        }
      } finally {
        if (reqId === recReqIdRef.current) {
          setRecommendedLoading(false);
        }
      }
    },
    [currentTrack, region]
  );

  // Auto-refresh recommendations on page visit, region change, or whenever a new track starts playing
  const currentTrackId = currentTrack?.id;
  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadRecommendations();
      // If user starts playing a song of a different artist/language while in For You mode, refresh bottom video grid
      if (feedModeRef.current === "for_you" && currentTrack && !currentTrack.isLive) {
        const nextProfile = buildTasteProfile({
          recentTracks: [
            {
              id: currentTrack.id,
              source: currentTrack.source,
              externalId: currentTrack.externalId,
              title: currentTrack.title,
              artist: currentTrack.artist,
              channelId: currentTrack.channelId,
            },
            ...readRecentTracks().filter((t) => t.id !== currentTrack.id),
          ],
          recentSearches: readRecentSearches(),
          topChannels: readLearnedChannels(),
          browsedLanguages: readBrowsedLanguages(),
          region,
        });
        if (lastTasteSigRef.current && nextProfile.signature !== lastTasteSigRef.current) {
          const nextNonce = videoFeedRefreshNonceRef.current + 1;
          videoFeedRefreshNonceRef.current = nextNonce;
          void loadVideosFeed({
            mode: "for_you",
            nonce: nextNonce,
            excludeExtra: shownVideoIdsRef.current,
          });
        }
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [region, currentTrackId, currentTrack, loadRecommendations, loadVideosFeed]);

  // Also react if user updates recent searches (e.g. from Discover or Voice Search)
  useEffect(() => {
    const onRecent = () => {
      const next = recRefreshNonceRef.current + 1;
      recRefreshNonceRef.current = next;
      void loadRecommendations({ nonce: next });
    };
    window.addEventListener("smusix:recent-searches", onRecent);
    return () => window.removeEventListener("smusix:recent-searches", onRecent);
  }, [loadRecommendations]);

  const handleRefreshRecommendations = () => {
    const nextNonce = recRefreshNonceRef.current + 1;
    recRefreshNonceRef.current = nextNonce;
    void loadRecommendations({
      nonce: nextNonce,
      extraExclude: shownRecIdsRef.current,
    });
  };

  const handleFeedModeChange = (nextMode: "for_you" | "charts") => {
    if (nextMode === feedMode) return;
    setFeedMode(nextMode);
    feedModeRef.current = nextMode;
    if (nextMode === "charts") {
      setActiveFilterTag(null);
      filterTagRef.current = null;
    }
    const nextNonce = videoFeedRefreshNonceRef.current + 1;
    videoFeedRefreshNonceRef.current = nextNonce;
    void loadVideosFeed({
      mode: nextMode,
      filterTag: nextMode === "for_you" ? filterTagRef.current : null,
      nonce: nextNonce,
    });
  };

  const handleToggleTasteBadge = (badge: TasteBadge) => {
    const nextTag =
      activeFilterTag && activeFilterTag.toLowerCase() === badge.value.toLowerCase()
        ? null
        : badge.value;
    setActiveFilterTag(nextTag);
    filterTagRef.current = nextTag;
    const nextNonce = videoFeedRefreshNonceRef.current + 1;
    videoFeedRefreshNonceRef.current = nextNonce;
    void loadVideosFeed({
      mode: "for_you",
      filterTag: nextTag,
      nonce: nextNonce,
      excludeExtra: [],
    });
  };

  const handleShuffleVideos = () => {
    const nextNonce = videoFeedRefreshNonceRef.current + 1;
    videoFeedRefreshNonceRef.current = nextNonce;
    void loadVideosFeed({
      mode: feedMode,
      filterTag: activeFilterTag,
      nonce: nextNonce,
      excludeExtra: shownVideoIdsRef.current,
    });
  };

  const loadSimilar = useCallback(
    async (selection: AutocompleteSelection) => {
      similarAbortRef.current?.abort();
      const controller = new AbortController();
      similarAbortRef.current = controller;
      const reqId = ++similarReqIdRef.current;

      setSimilarLoading(true);
      try {
        const params = new URLSearchParams({
          query: selection.query,
          country: countryCode,
        });
        if (selection.artist) params.set("artist", selection.artist);
        if (selection.track) params.set("track", selection.track);

        const res = await fetch(`/api/similar?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as SimilarResponse;
        if (reqId === similarReqIdRef.current) {
          setSimilarData(data);
        }
      } catch (err) {
        if (!isAbortError(err) && reqId === similarReqIdRef.current) {
          setSimilarData(null);
        }
      } finally {
        if (reqId === similarReqIdRef.current) {
          setSimilarLoading(false);
        }
      }
    },
    [countryCode]
  );

  const runSearch = useCallback(
    async (selection: AutocompleteSelection) => {
      const q = selection.query.trim();
      if (!q) return;

      // Cancel any superseded search cleanly without triggering error banners
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const reqId = ++searchReqIdRef.current;

      setActiveQuery(q);
      setSearchInput(q);
      setSearching(true);
      setSearchError(null);

      // Fetch Similar Songs & Artists + refresh Recommended For You IN PARALLEL with YouTube results
      void loadSimilar(selection);
      const nextNonce = recRefreshNonceRef.current + 1;
      recRefreshNonceRef.current = nextNonce;
      void loadRecommendations({
        nonce: nextNonce,
        extraSearch: q,
        extraExclude: shownRecIdsRef.current,
      });

      try {
        const params = new URLSearchParams({ q, mode: playbackMode });
        const res = await fetch(`/api/youtube/search?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (reqId !== searchReqIdRef.current) return;
        if (data.configured === false) {
          setConfigured(false);
          return;
        }
        if (!res.ok) throw new Error(data.error || "YouTube search failed");
        setSearchResults(data.tracks || []);
      } catch (err) {
        if (isAbortError(err) || reqId !== searchReqIdRef.current) return;
        setSearchError(err instanceof Error ? err.message : "YouTube search failed");
      } finally {
        if (reqId === searchReqIdRef.current) {
          setSearching(false);
        }
      }
    },
    [playbackMode, loadSimilar, loadRecommendations]
  );

  const clearSearch = () => {
    const hadSearch = Boolean(activeQuery);
    searchAbortRef.current?.abort();
    similarAbortRef.current?.abort();
    searchReqIdRef.current += 1;
    similarReqIdRef.current += 1;
    setSearchInput("");
    setActiveQuery("");
    setSearchResults([]);
    setSearchError(null);
    setSearching(false);
    setSimilarData(null);
    setSimilarLoading(false);
    if (hadSearch) {
      const nextNonce = videoFeedRefreshNonceRef.current + 1;
      videoFeedRefreshNonceRef.current = nextNonce;
      void loadVideosFeed({
        mode: feedModeRef.current,
        filterTag: filterTagRef.current,
        nonce: nextNonce,
        excludeExtra: shownVideoIdsRef.current,
      });
    }
  };

  const handleSimilarSongClick = async (song: SimilarSong) => {
    if (song.track) {
      await playTrack(song.track, undefined, RELEASES_PLAY_OPTIONS);
      return;
    }

    setResolvingSongId(song.id);
    try {
      const params = new URLSearchParams({
        title: song.title,
        artist: song.artist,
        duration: String(Math.round(song.durationSec || 0)),
      });
      const res = await fetch(`/api/tracks/resolve?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { resolved?: boolean; track?: UnifiedTrack };
        if (data.resolved && data.track) {
          await playTrack(data.track, undefined, RELEASES_PLAY_OPTIONS);
          return;
        }
      }
      // Graceful fallback: run targeted search for that song
      await runSearch({
        query: `${song.title} ${song.artist}`.trim(),
        artist: song.artist,
        track: song.title,
      });
    } catch {
      showToast("Searching YouTube for this song...");
      await runSearch({
        query: `${song.title} ${song.artist}`.trim(),
        artist: song.artist,
        track: song.title,
      });
    } finally {
      setResolvingSongId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-rose-400 text-xs font-semibold uppercase tracking-widest mb-1.5">
            <Flame className="w-3.5 h-3.5" />
            Auto-Updated · Video Enabled
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            New Releases
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Mainstream charts, Similar Songs &amp; Artists, and seamless Audio / Video playback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
          <PlaybackModeToggle respectAudioOnlyTrack={false} />
        </div>
      </div>

      {/* Dynamic Recommended For You (Zero YouTube Search Quota) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
              <h2 className="text-lg sm:text-xl font-bold text-white">
                Recommended For You
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5 truncate max-w-xl">
              {recommendedSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefreshRecommendations}
            disabled={recommendedLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 transition cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${recommendedLoading ? "animate-spin text-emerald-400" : ""}`}
            />
            Refresh
          </button>
        </div>

        {recommendedLoading && recommendedTracks.length === 0 ? (
          <CardGridSkeleton count={5} />
        ) : recommendedTracks.length === 0 ? (
          <div className="glass-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-400">
            <span>{recommendedError || "No recommendations available right now."}</span>
            <button
              type="button"
              onClick={handleRefreshRecommendations}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-xs font-semibold transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1">
            {recommendedTracks.map((track) => (
              <div key={`rec-${track.id}`} className="w-40 sm:w-44 shrink-0">
                <TrackCard
                  track={track}
                  queueContext={recommendedTracks}
                  playOptions={RELEASES_PLAY_OPTIONS}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Region switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {REGIONS.map((r) => (
          <button
            key={r.code}
            type="button"
            onClick={() => {
              setRegion(r.code);
              clearSearch();
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
              region === r.code
                ? "bg-rose-500 text-white font-semibold"
                : "bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Widescreen 16:9 stage shown in Video mode when a YouTube track is active from New Releases */}
      {showReleasesVideoStage && currentTrack && (
        <div className="glass-panel rounded-3xl p-4 sm:p-5 border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-widest text-rose-400 font-semibold">
                Now Watching · Video Mode
              </p>
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                {currentTrack.title}
              </h2>
              <p className="text-xs text-zinc-400 truncate">{currentTrack.artist}</p>
            </div>
            <button
              type="button"
              onClick={() => openNowPlaying()}
              className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-medium text-zinc-100 shrink-0 transition cursor-pointer"
            >
              Lyrics &amp; Queue
            </button>
          </div>
          <div
            id="smusix-releases-video-stage"
            className="w-full max-w-[768px] lg:min-w-[480px] aspect-video mx-auto rounded-2xl bg-black/60 ring-1 ring-white/10"
            aria-label="YouTube widescreen video stage"
          />
        </div>
      )}

      {/* Graceful setup card when YOUTUBE_API_KEY is missing */}
      {configured === false ? (
        <div className="glass-panel rounded-3xl p-7 sm:p-10 max-w-2xl border border-white/10">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/25 flex items-center justify-center text-rose-400 mb-5">
            <KeyRound className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">
            Connect YouTube Data API v3 to enable New Releases
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed mb-5">
            Add your server-side API key to <code className="text-emerald-300">.env.local</code>{" "}
            and restart the server to unlock charts and search.
          </p>
          <div className="inline-flex items-center gap-2 text-xs text-zinc-400 bg-white/[0.04] px-3.5 py-2 rounded-xl border border-white/[0.07]">
            <TvMinimalPlay className="w-4 h-4 text-rose-400" />
            The key stays strictly server-side and charts are cached for 30 minutes.
          </div>
        </div>
      ) : (
        <>
          {/* Live Zero-Quota Autocomplete Search Bar */}
          <SearchAutocomplete
            value={searchInput}
            onChange={setSearchInput}
            onSubmitQuery={(sel) => void runSearch(sel)}
            onClear={clearSearch}
            country={countryCode}
            accent="rose"
            placeholder={
              playbackMode === "audio"
                ? "Search songs or artists (instant suggestions, 0 quota while typing)..."
                : "Search music videos or artists..."
            }
          />

          {activeQuery ? (
            <div className="space-y-8">
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-white">
                    YouTube results for &ldquo;{activeQuery}&rdquo;
                  </h2>
                  <button
                    type="button"
                    onClick={clearSearch}
                    className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Back to {feedMode === "for_you" ? "For You" : "Charts"}
                  </button>
                </div>
                {searching ? (
                  <CardGridSkeleton count={10} />
                ) : searchError ? (
                  <ErrorState
                    message={searchError}
                    onRetry={() => void runSearch({ query: activeQuery })}
                  />
                ) : searchResults.length === 0 ? (
                  <div className="glass-card rounded-2xl p-10 text-center text-sm text-zinc-400">
                    No music videos matched &ldquo;{activeQuery}&rdquo;.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                    {searchResults.map((track) => (
                      <TrackCard
                        key={track.id}
                        track={track}
                        queueContext={searchResults}
                        playOptions={RELEASES_PLAY_OPTIONS}
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* Similar Songs & Artists Panel */}
              {(similarLoading ||
                (similarData &&
                  (similarData.similarArtists.length > 0 ||
                    similarData.similarSongs.length > 0 ||
                    similarData.relatedQueries.length > 0))) && (
                <section className="glass-panel rounded-3xl p-5 sm:p-6 border border-white/10 space-y-6">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-emerald-400" />
                      <div>
                        <h3 className="text-base sm:text-lg font-bold text-white">
                          Similar to your search
                        </h3>
                        {similarData?.matchedGenre && (
                          <p className="text-xs text-zinc-400">
                            Based on {similarData.matchedArtist || activeQuery} ·{" "}
                            {similarData.matchedGenre}
                          </p>
                        )}
                      </div>
                    </div>
                    {similarLoading && (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    )}
                  </div>

                  {/* Related 1-tap Search Chips */}
                  {similarData?.relatedQueries?.length ? (
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                      {similarData.relatedQueries.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => void runSearch({ query: chip })}
                          className="px-3.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.15] border border-white/[0.08] text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0 transition cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {/* Similar Artists (horizontal scrollable circular avatars) */}
                  {similarData?.similarArtists?.length ? (
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        Similar Artists
                      </h4>
                      <div className="flex items-start gap-4 overflow-x-auto no-scrollbar pb-1">
                        {similarData.similarArtists.map((artist) => (
                          <button
                            key={artist.id}
                            type="button"
                            onClick={() =>
                              void runSearch({ query: artist.name, artist: artist.name })
                            }
                            className="group flex flex-col items-center gap-2 w-20 shrink-0 cursor-pointer"
                          >
                            <div className="w-16 h-16 rounded-full overflow-hidden bg-white/[0.08] ring-2 ring-white/10 group-hover:ring-rose-400/70 transition flex items-center justify-center">
                              {artist.artworkUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={artist.artworkUrl}
                                  alt={artist.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <User2 className="w-7 h-7 text-zinc-400" />
                              )}
                            </div>
                            <span className="text-xs font-medium text-zinc-200 group-hover:text-white text-center line-clamp-2 leading-tight">
                              {artist.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Similar Songs */}
                  {similarData?.similarSongs?.length ? (
                    <div className="space-y-3">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        Similar Songs
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {similarData.similarSongs.map((song) => (
                          <button
                            key={song.id}
                            type="button"
                            disabled={resolvingSongId === song.id}
                            onClick={() => void handleSimilarSongClick(song)}
                            className="group flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] text-left transition cursor-pointer min-w-0"
                          >
                            <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center">
                              {song.artworkUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={song.artworkUrl}
                                  alt={song.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Music2 className="w-5 h-5 text-zinc-500" />
                              )}
                              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                                {resolvingSongId === song.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                                ) : (
                                  <Play className="w-4 h-4 fill-white text-white ml-0.5" />
                                )}
                              </div>
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-zinc-100 truncate">
                                {song.title}
                              </p>
                              <p className="text-xs text-zinc-400 truncate mt-0.5">
                                {song.artist}
                              </p>
                            </div>
                            <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400 shrink-0">
                              {song.source === "itunes" ? "Play" : song.source}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </section>
              )}
            </div>
          ) : (
            <section className="space-y-4">
              {/* Compact Feed Switcher, Taste Badges & Shuffle Header */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.07] p-1 rounded-full">
                    <button
                      type="button"
                      onClick={() => handleFeedModeChange("for_you")}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                        feedMode === "for_you"
                          ? "bg-rose-500 text-white shadow-sm"
                          : "text-zinc-300 hover:text-white hover:bg-white/[0.06]"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      For You
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFeedModeChange("charts")}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                        feedMode === "charts"
                          ? "bg-rose-500 text-white shadow-sm"
                          : "text-zinc-300 hover:text-white hover:bg-white/[0.06]"
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      Trending Charts
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleShuffleVideos}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 transition cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    <Shuffle
                      className={`w-3.5 h-3.5 ${loading ? "animate-pulse text-rose-400" : "text-rose-400"}`}
                    />
                    Shuffle / New Picks
                  </button>
                </div>

                {/* Detected Taste Badges (For You mode) */}
                {feedMode === "for_you" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium text-zinc-400">
                      {activeFilterTag ? "Filtering by:" : "Based on:"}
                    </span>
                    {tasteBadges.length > 0 ? (
                      tasteBadges.map((badge) => {
                        const isActive =
                          activeFilterTag?.toLowerCase() === badge.value.toLowerCase();
                        return (
                          <button
                            key={`${badge.type}:${badge.value}`}
                            type="button"
                            onClick={() => handleToggleTasteBadge(badge)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                              isActive
                                ? "bg-rose-500 text-white border-rose-400"
                                : "bg-white/[0.05] text-zinc-300 border-white/[0.08] hover:bg-white/[0.12] hover:text-white"
                            }`}
                          >
                            {badge.label}
                            {isActive && <X className="w-3 h-3" />}
                          </button>
                        );
                      })
                    ) : (
                      <span className="text-[11px] text-zinc-500">{feedSubtitle}</span>
                    )}
                    {activeFilterTag && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFilterTag(null);
                          filterTagRef.current = null;
                          const nextNonce = videoFeedRefreshNonceRef.current + 1;
                          videoFeedRefreshNonceRef.current = nextNonce;
                          void loadVideosFeed({ mode: "for_you", filterTag: null, nonce: nextNonce });
                        }}
                        className="text-[11px] text-zinc-400 hover:text-white underline underline-offset-2 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-400">{feedSubtitle}</p>
                )}
              </div>

              {loading ? (
                <CardGridSkeleton count={10} />
              ) : error ? (
                <ErrorState
                  message={error}
                  onRetry={() => void loadVideosFeed({ reg: region, mode: feedMode, filterTag: activeFilterTag })}
                />
              ) : tracks.length === 0 ? (
                <div className="glass-card rounded-2xl p-10 text-center space-y-3 text-sm text-zinc-400">
                  <p>
                    {feedMode === "for_you"
                      ? "No taste-matched videos returned right now."
                      : "No trending music videos returned for this region right now."}
                  </p>
                  <button
                    type="button"
                    onClick={handleShuffleVideos}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold transition cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                  {tracks.map((track) => (
                    <TrackCard
                      key={track.id}
                      track={track}
                      queueContext={tracks}
                      playOptions={RELEASES_PLAY_OPTIONS}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
