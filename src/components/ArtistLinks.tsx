"use client";

import React from "react";
import Link from "next/link";
import { getArtistHref, splitArtistCredits } from "@/lib/artists";

interface ArtistLinksProps {
  artist: string;
  className?: string;
  linkClassName?: string;
  onNavigate?: () => void;
}

export function ArtistLinks({
  artist,
  className = "",
  linkClassName = "hover:text-emerald-300 hover:underline underline-offset-2 transition",
  onNavigate,
}: ArtistLinksProps) {
  const names = splitArtistCredits(artist);

  if (names.length === 0) {
    return <span className={className}>{artist}</span>;
  }

  return (
    <span className={className}>
      {names.map((name, idx) => (
        <React.Fragment key={`${name}-${idx}`}>
          {idx > 0 && <span className="opacity-60">, </span>}
          <Link
            href={getArtistHref(name)}
            onClick={(e) => {
              e.stopPropagation();
              onNavigate?.();
            }}
            className={linkClassName}
          >
            {name}
          </Link>
        </React.Fragment>
      ))}
    </span>
  );
}
