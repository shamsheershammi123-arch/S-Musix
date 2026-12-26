"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Disc3, Play, Radio, Shuffle, User2 } from "lucide-react";
import { Artwork } from "@/components/Artwork";
import { TrackRow } from "@/components/TrackRow";
import { CardGridSkeleton, TrackListSkeleton } from "@/components/Skeletons";
import { ErrorState } from "@/components/ErrorState";
import { usePlayer } from "@/contexts/PlayerContext";
import { getAlbumHref, getArtistHref } from "@/lib/artists";
import type { ArtistDetailResponse, PlayOptions } from "@/types/music";

const ARTIST_PLAY_OPTIONS: PlayOptions = {
  origin: "discover",
  forceAudioOnly: true,
};

export default function ArtistPage() {
  const params = useParams<{ name: string }>();
  const router = useRouter();
  const rawName = params?.name || "";
  const artistName = decodeURIComponent(rawName);

  const { playQueue, startSongRadio } = usePlayer();

  const [data, setData] = useState<ArtistDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadArtist = useCallback(async () => {
    if (!artistName) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/artist?name=${encodeURIComponent(artistName)}&country=IN`
      );
      const json = (await res.json()) as ArtistDetailResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to load artist details");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load artist");
    } finally {
      setLoading(false);
    }
  }, [artistName]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadArtist();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadArtist]);

  return (
    <div className="max-w-6xl mx-auto space-y-8">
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
          <div className="flex items-center gap-5">
            <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-white/[0.06] animate-pulse shrink-0" />
            <div className="space-y-3 flex-1">
              <div className="h-8 w-56 rounded-xl bg-white/[0.06] animate-pulse" />
              <div className="h-4 w-32 rounded-lg bg-white/[0.06] animate-pulse" />
            </div>
          </div>
          <TrackListSkeleton count={6} />
          <CardGridSkeleton count={4} />
        </div>
      ) : error ? (
        <ErrorState title="Couldn't load artist" message={error} onRetry={loadArtist} />
      ) : data ? (
        <>
          {/* Artist Hero */}
          <div className="glass-panel rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-6">
            <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full overflow-hidden bg-zinc-900 ring-2 ring-white/10 shadow-2xl shrink-0">
              {data.artist.artworkUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.artist.artworkUrl}
                  alt={data.artist.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-500">
                  <User2 className="w-12 h-12" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-[11px] uppercase tracking-widest text-emerald-400 font-semibold">
                Artist{data.artist.genre ? ` · ${data.artist.genre}` : ""}
              </p>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white truncate">
                {data.artist.name}
              </h1>
              {data.topSongs.length > 0 && (
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      playQueue(data.topSongs, 0, false, ARTIST_PLAY_OPTIONS)
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-semibold transition cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play Top Songs
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      playQueue(data.topSongs, 0, true, ARTIST_PLAY_OPTIONS)
                    }
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-sm font-medium transition cursor-pointer"
                  >
                    <Shuffle className="w-4 h-4" />
                    Shuffle
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void startSongRadio(data.topSongs[0], {
                        ...ARTIST_PLAY_OPTIONS,
                        playImmediately: true,
                      })
                    }
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-emerald-300 text-sm font-medium transition cursor-pointer"
                  >
                    <Radio className="w-4 h-4" />
                    Artist Radio
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Top Songs */}
          <section className="space-y-3">
            <h2 className="text-lg sm:text-xl font-bold text-white">Top Songs</h2>
            {data.topSongs.length === 0 ? (
              <div className="glass-card rounded-2xl p-8 text-center text-sm text-zinc-400">
                No tracks found for this artist.
              </div>
            ) : (
              <div className="glass-card rounded-2xl p-2 sm:p-3 grid grid-cols-1 xl:grid-cols-2 gap-x-4 gap-y-0.5">
                {data.topSongs.map((track, idx) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    index={idx}
                    queueContext={data.topSongs}
                    playOptions={ARTIST_PLAY_OPTIONS}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Albums */}
          {data.albums.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Disc3 className="w-5 h-5 text-indigo-400" />
                <h2 className="text-lg sm:text-xl font-bold text-white">Albums</h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {data.albums.map((album) => (
                  <Link
                    key={album.id}
                    href={getAlbumHref(album.id)}
                    className="group glass-card rounded-2xl p-3 flex flex-col gap-2.5 hover:ring-1 hover:ring-emerald-400/40 transition"
                  >
                    <div className="aspect-square rounded-xl overflow-hidden bg-zinc-900">
                      <Artwork
                        src={album.artworkUrl}
                        alt={album.title}
                        source="audius"
                        className="w-full h-full transition-transform duration-300 group-hover:scale-105"
                        iconClassName="w-8 h-8"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-100 truncate group-hover:text-emerald-300 transition">
                        {album.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {album.releaseYear || "Album"}
                        {album.trackCount ? ` · ${album.trackCount} tracks` : ""}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Similar Artists */}
          {data.similarArtists.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg sm:text-xl font-bold text-white">Similar Artists</h2>
              <div className="flex items-start gap-4 overflow-x-auto no-scrollbar pb-2">
                {data.similarArtists.map((sim) => (
                  <Link
                    key={sim.id}
                    href={getArtistHref(sim.name)}
                    className="group flex flex-col items-center gap-2 w-24 shrink-0 text-center"
                  >
                    <div className="w-20 h-20 rounded-full overflow-hidden bg-zinc-900 ring-1 ring-white/10 group-hover:ring-emerald-400/50 transition">
                      {sim.artworkUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={sim.artworkUrl}
                          alt={sim.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-500">
                          <User2 className="w-7 h-7" />
                        </div>
                      )}
                    </div>
                    <span className="text-xs font-medium text-zinc-200 group-hover:text-emerald-300 line-clamp-2 transition">
                      {sim.name}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
