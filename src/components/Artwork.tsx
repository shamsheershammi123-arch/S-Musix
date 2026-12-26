"use client";

import React, { useState } from "react";
import { Disc3, Music2, Radio, TvMinimalPlay } from "lucide-react";
import type { TrackSource } from "@/types/music";

interface ArtworkProps {
  src: string | null | undefined;
  alt: string;
  source?: TrackSource;
  className?: string;
  iconClassName?: string;
}

const SOURCE_GRADIENTS: Record<TrackSource, string> = {
  audius: "from-purple-600/35 via-indigo-900/60 to-zinc-950",
  youtube: "from-rose-600/35 via-red-950/60 to-zinc-950",
  upload: "from-emerald-600/35 via-teal-950/60 to-zinc-950",
  radio: "from-cyan-600/35 via-sky-950/60 to-zinc-950",
  spotify: "from-[#1DB954]/35 via-emerald-950/60 to-zinc-950",
};

export function Artwork({
  src,
  alt,
  source = "audius",
  className = "w-full h-full",
  iconClassName = "w-7 h-7",
}: ArtworkProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showFallback = !src || failedSrc === src;

  if (showFallback) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br ${SOURCE_GRADIENTS[source]} text-zinc-300/80 ${className}`}
        aria-label={alt}
      >
        {source === "radio" ? (
          <Radio className={iconClassName} />
        ) : source === "youtube" ? (
          <TvMinimalPlay className={iconClassName} />
        ) : source === "upload" ? (
          <Disc3 className={iconClassName} />
        ) : (
          <Music2 className={iconClassName} />
        )}
      </div>
    );
  }

  return (
    // External artwork spans decentralized IPFS, Radio favicons, YT thumbnails, and signed URLs
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={`object-cover ${className}`}
    />
  );
}
