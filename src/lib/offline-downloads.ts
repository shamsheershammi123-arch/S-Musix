import type { UnifiedTrack } from "@/types/music";

const OFFLINE_CACHE_NAME = "s-musix-offline-audio-v1";
const OFFLINE_META_KEY = "s-musix:offlineTracks";

interface OfflineTrackMeta {
  trackId: string;
  cacheKey: string;
  title: string;
  artist: string;
  savedAt: string;
  sizeBytes?: number;
}

function readIndex(): Record<string, OfflineTrackMeta> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(OFFLINE_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, OfflineTrackMeta>) : {};
  } catch {
    return {};
  }
}

function writeIndex(index: Record<string, OfflineTrackMeta>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OFFLINE_META_KEY, JSON.stringify(index));
    window.dispatchEvent(new CustomEvent("smusix:offline-updated"));
  } catch {
    // ignore storage errors
  }
}

function getCacheRequestKey(trackId: string): string {
  return `/__offline_audio__/${encodeURIComponent(trackId)}`;
}

export function isOfflineCacheSupported(): boolean {
  return typeof window !== "undefined" && "caches" in window;
}

export function canDownloadTrackOffline(track: UnifiedTrack): boolean {
  if (!isOfflineCacheSupported()) return false;
  if (track.isLive || track.source === "radio" || track.source === "youtube") return false;
  return Boolean(track.streamUrl || track.storagePath || track.needsResolve);
}

export function isTrackDownloadedOffline(trackId: string): boolean {
  const index = readIndex();
  return Boolean(index[trackId]);
}

export function listOfflineTracks(): OfflineTrackMeta[] {
  return Object.values(readIndex());
}

/**
 * Saves an HTML5 audio stream into a dedicated Cache API bucket (keeping public/sw.js clean).
 */
export async function saveTrackOffline(
  track: UnifiedTrack,
  streamUrl: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isOfflineCacheSupported()) {
    return { ok: false, error: "Offline caching is not supported in this browser." };
  }
  if (!streamUrl) {
    return { ok: false, error: "No direct audio URL available to save offline." };
  }

  try {
    const res = await fetch(streamUrl);
    if (!res.ok) {
      return { ok: false, error: `Download failed (${res.status}).` };
    }

    const blob = await res.blob();
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const cacheKey = getCacheRequestKey(track.id);
    const storedRes = new Response(blob, {
      status: 200,
      headers: {
        "Content-Type": blob.type || "audio/mpeg",
        "Content-Length": String(blob.size),
      },
    });
    await cache.put(cacheKey, storedRes);

    const index = readIndex();
    index[track.id] = {
      trackId: track.id,
      cacheKey,
      title: track.title,
      artist: track.artist,
      savedAt: new Date().toISOString(),
      sizeBytes: blob.size,
    };
    writeIndex(index);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Stream could not be cached (CORS or network error).",
    };
  }
}

export async function removeTrackOffline(trackId: string): Promise<void> {
  if (!isOfflineCacheSupported()) return;
  const index = readIndex();
  const meta = index[trackId];
  const cacheKey = meta?.cacheKey || getCacheRequestKey(trackId);
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    await cache.delete(cacheKey);
  } catch {
    // ignore
  }
  delete index[trackId];
  writeIndex(index);
}

/**
 * Returns an object URL pointing to the cached offline audio blob, or null if not cached.
 */
export async function getOfflineAudioUrl(trackId: string): Promise<string | null> {
  if (!isOfflineCacheSupported()) return null;
  const index = readIndex();
  const meta = index[trackId];
  if (!meta) return null;

  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const match = await cache.match(meta.cacheKey);
    if (!match) return null;
    const blob = await match.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
