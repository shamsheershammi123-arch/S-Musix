import { NextResponse, type NextRequest } from "next/server";
import { fetchWithTimeout } from "@/lib/api-clients";
import type { AlbumDetailResponse, UnifiedTrack } from "@/types/music";

const ALBUM_CACHE_TTL_MS = 30 * 60 * 1000;
const albumCache = new Map<string, { payload: AlbumDetailResponse; expiresAt: number }>();

interface ITunesLookupItem {
  wrapperType?: string;
  collectionId?: number;
  collectionName?: string;
  artistId?: number;
  artistName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackCount?: number;
  trackId?: number;
  trackName?: string;
  trackNumber?: number;
  trackTimeMillis?: number;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const cleanId = (id || "").trim();
  if (!/^\d+$/.test(cleanId)) {
    return NextResponse.json({ error: "Invalid album ID." }, { status: 400 });
  }

  const cached = albumCache.get(cleanId);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload);
  }

  try {
    const url = new URL("https://itunes.apple.com/lookup");
    url.searchParams.set("id", cleanId);
    url.searchParams.set("entity", "song");
    url.searchParams.set("limit", "50");

    const res = await fetchWithTimeout(url.toString(), { next: { revalidate: 1800 } }, 8000);
    if (!res.ok) {
      return NextResponse.json(
        { error: `Album lookup failed (${res.status}).` },
        { status: 502 }
      );
    }

    const json = (await res.json()) as { results?: ITunesLookupItem[] };
    const results = json.results || [];
    const collection = results.find((r) => r.wrapperType === "collection");
    if (!collection || !collection.collectionName) {
      return NextResponse.json({ error: "Album not found." }, { status: 404 });
    }

    const artworkUrl = collection.artworkUrl100?.replace("100x100bb", "600x600bb") || null;
    const releaseYear = collection.releaseDate
      ? Number(collection.releaseDate.slice(0, 4))
      : undefined;

    const trackItems = results
      .filter((r) => r.wrapperType === "track" && r.trackName)
      .sort((a, b) => (a.trackNumber || 0) - (b.trackNumber || 0));

    const tracks: UnifiedTrack[] = trackItems.map((item) => {
      const idStr = String(item.trackId || `${cleanId}-${item.trackNumber || 0}`);
      return {
        id: `itunes:${idStr}`,
        source: "audius",
        externalId: `itunes-${idStr}`,
        title: item.trackName!,
        artist: item.artistName || collection.artistName || "Unknown Artist",
        album: collection.collectionName!,
        thumbnailUrl: item.artworkUrl100?.replace("100x100bb", "500x500bb") || artworkUrl,
        durationSec: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 0,
        streamUrl: "",
        isLive: false,
        genre: item.primaryGenreName || collection.primaryGenreName,
        albumId: cleanId,
        artistId: item.artistId ? String(item.artistId) : collection.artistId ? String(collection.artistId) : undefined,
        needsResolve: true,
        catalogSource: "itunes",
      };
    });

    const payload: AlbumDetailResponse = {
      album: {
        id: cleanId,
        title: collection.collectionName,
        artist: collection.artistName || "Unknown Artist",
        artistId: collection.artistId ? String(collection.artistId) : undefined,
        artworkUrl,
        releaseYear: releaseYear && Number.isFinite(releaseYear) ? releaseYear : undefined,
        trackCount: collection.trackCount || tracks.length,
        genre: collection.primaryGenreName,
      },
      tracks,
    };

    albumCache.set(cleanId, { payload, expiresAt: Date.now() + ALBUM_CACHE_TTL_MS });
    if (albumCache.size > 200) {
      const oldest = albumCache.keys().next().value;
      if (oldest) albumCache.delete(oldest);
    }

    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load album";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
