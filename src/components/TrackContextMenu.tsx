"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronRight,
  Disc3,
  Download,
  ListEnd,
  ListPlus,
  Loader2,
  MoreVertical,
  PlaySquare,
  Radio,
  Share2,
  Trash2,
  User2,
  X,
} from "lucide-react";
import { usePlayer } from "@/contexts/PlayerContext";
import { useLibrary } from "@/contexts/LibraryContext";
import { getAlbumHref, getArtistHref, splitArtistCredits } from "@/lib/artists";
import {
  canDownloadTrackOffline,
  isTrackDownloadedOffline,
  removeTrackOffline,
  saveTrackOffline,
} from "@/lib/offline-downloads";
import type { PlayOptions, UnifiedTrack } from "@/types/music";

interface TrackContextMenuProps {
  track: UnifiedTrack;
  playOptions?: PlayOptions;
  buttonClassName?: string;
  iconClassName?: string;
  onBeforeNavigate?: () => void;
}

export function TrackContextMenu({
  track,
  playOptions,
  buttonClassName = "p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition cursor-pointer",
  iconClassName = "w-4 h-4",
  onBeforeNavigate,
}: TrackContextMenuProps) {
  const router = useRouter();
  const { playNext, addToQueue, startSongRadio } = usePlayer();
  const { openAddToPlaylist, showToast } = useLibrary();

  const [open, setOpen] = useState(false);
  const [showArtistsPicker, setShowArtistsPicker] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [anchorRect, setAnchorRect] = useState<{ top: number; right: number; bottom: number } | null>(
    null
  );

  const artists = splitArtistCredits(track.artist);
  const canOffline = canDownloadTrackOffline(track);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      setDownloaded(isTrackDownloadedOffline(track.id));
    }, 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, track.id]);

  const handleOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setAnchorRect({ top: rect.top, right: rect.right, bottom: rect.bottom });
    setShowArtistsPicker(false);
    setOpen(true);
  };

  const close = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setOpen(false);
    setShowArtistsPicker(false);
  };

  const handleGoArtist = (artistName: string) => {
    close();
    onBeforeNavigate?.();
    router.push(getArtistHref(artistName));
  };

  const handleGoAlbum = () => {
    close();
    onBeforeNavigate?.();
    if (track.albumId) {
      router.push(getAlbumHref(track.albumId));
    } else {
      const q = encodeURIComponent(track.album || `${track.title} ${track.artist}`);
      router.push(`/?q=${q}`);
    }
  };

  const handleDownloadToggle = async () => {
    if (downloading) return;
    if (downloaded) {
      await removeTrackOffline(track.id);
      setDownloaded(false);
      showToast("Removed offline copy");
      close();
      return;
    }

    if (!canOffline) {
      showToast(
        track.source === "youtube"
          ? "YouTube embeds cannot be downloaded offline."
          : "Live radio streams cannot be saved offline.",
        "info"
      );
      close();
      return;
    }

    setDownloading(true);
    try {
      let url = track.streamUrl;
      if (track.needsResolve) {
        const params = new URLSearchParams({
          title: track.title,
          artist: track.artist,
          duration: String(Math.round(track.durationSec || 0)),
        });
        const r = await fetch(`/api/tracks/resolve?${params.toString()}`);
        const d = (await r.json()) as { resolved?: boolean; track?: UnifiedTrack };
        if (!r.ok || !d.resolved || !d.track || d.track.source === "youtube") {
          showToast("Only direct audio streams can be downloaded offline.", "info");
          return;
        }
        url = d.track.streamUrl;
      } else if (track.source === "upload" && track.storagePath) {
        const r = await fetch("/api/cloud/signed-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths: [track.storagePath], expiresIn: 3600 }),
        });
        const d = (await r.json()) as { urls?: Record<string, string> };
        url = d.urls?.[track.storagePath] || "";
      }

      const res = await saveTrackOffline(track, url);
      if (res.ok) {
        setDownloaded(true);
        showToast(`Saved "${track.title}" offline`, "success");
      } else {
        showToast(res.error || "Offline download failed", "error");
      }
    } finally {
      setDownloading(false);
      close();
    }
  };

  const handleShare = async () => {
    const shareUrl =
      typeof window !== "undefined"
        ? track.albumId
          ? `${window.location.origin}${getAlbumHref(track.albumId)}`
          : `${window.location.origin}/?q=${encodeURIComponent(`${track.title} ${track.artist}`)}`
        : "";
    const text = `${track.title} — ${track.artist} on S-Musix`;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: track.title, text, url: shareUrl });
      } else if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text} ${shareUrl}`);
        showToast("Track link copied to clipboard", "success");
      }
    } catch {
      // User canceled share sheet
    } finally {
      close();
    }
  };

  // Compute clamped desktop popover position
  const menuWidth = 240;
  const openUpward =
    typeof window !== "undefined" && anchorRect ? window.innerHeight - anchorRect.bottom < 330 : false;
  const desktopStyle: React.CSSProperties =
    typeof window !== "undefined" && anchorRect
      ? {
          position: "fixed",
          right: Math.max(12, window.innerWidth - anchorRect.right),
          width: `${menuWidth}px`,
          ...(openUpward
            ? { bottom: Math.max(12, window.innerHeight - anchorRect.top + 6) }
            : { top: Math.min(window.innerHeight - 340, anchorRect.bottom + 6) }),
        }
      : {};

  const menuContent = (
    <div className="space-y-0.5 text-sm">
      <div className="px-3 py-2 border-b border-white/[0.08] mb-1">
        <p className="text-xs font-bold text-white truncate">{track.title}</p>
        <p className="text-[11px] text-zinc-400 truncate">{track.artist}</p>
      </div>

      {showArtistsPicker ? (
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => setShowArtistsPicker(false)}
            className="w-full text-left px-3 py-2 rounded-xl text-xs text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            ← Back to options
          </button>
          {artists.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => handleGoArtist(name)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-zinc-100 hover:bg-white/10 transition cursor-pointer"
            >
              <User2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{name}</span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              playNext(track);
              close();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-zinc-200 hover:bg-white/10 transition cursor-pointer"
          >
            <PlaySquare className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>Play Next</span>
          </button>

          <button
            type="button"
            onClick={() => {
              addToQueue(track);
              close();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-zinc-200 hover:bg-white/10 transition cursor-pointer"
          >
            <ListEnd className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>Add to Queue</span>
          </button>

          {!track.isLive && (
            <button
              type="button"
              onClick={() => {
                void startSongRadio(track, { ...playOptions, playImmediately: true });
                close();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-emerald-300 hover:bg-emerald-500/15 transition cursor-pointer"
            >
              <Radio className="w-4 h-4 shrink-0" />
              <span>Start Song Radio</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              openAddToPlaylist(track);
              close();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-zinc-200 hover:bg-white/10 transition cursor-pointer"
          >
            <ListPlus className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>Add to Playlist</span>
          </button>

          <div className="my-1 border-t border-white/[0.08]" />

          {artists.length > 0 && !track.isLive && (
            <button
              type="button"
              onClick={() => {
                if (artists.length === 1) {
                  handleGoArtist(artists[0]);
                } else {
                  setShowArtistsPicker(true);
                }
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-zinc-200 hover:bg-white/10 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <User2 className="w-4 h-4 text-zinc-400 shrink-0" />
                <span className="truncate">
                  Go to Artist{artists.length > 1 ? ` (${artists.length})` : ""}
                </span>
              </span>
              {artists.length > 1 && <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />}
            </button>
          )}

          {!track.isLive && (track.albumId || track.album) && (
            <button
              type="button"
              onClick={handleGoAlbum}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-zinc-200 hover:bg-white/10 transition cursor-pointer"
            >
              <Disc3 className="w-4 h-4 text-zinc-400 shrink-0" />
              <span className="truncate">Go to Album</span>
            </button>
          )}

          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadToggle()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-zinc-200 hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
            ) : downloaded ? (
              <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <Download
                className={`w-4 h-4 shrink-0 ${canOffline ? "text-zinc-400" : "text-zinc-600"}`}
              />
            )}
            <span className="truncate">
              {downloading
                ? "Saving offline..."
                : downloaded
                  ? "Remove Offline Copy"
                  : canOffline
                    ? "Download Offline"
                    : "Offline Unavailable"}
            </span>
            {downloaded && <Check className="w-3.5 h-3.5 text-emerald-400 ml-auto shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-zinc-200 hover:bg-white/10 transition cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>Share Link</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-label={`More options for ${track.title}`}
        title="More options"
        className={buttonClassName}
      >
        <MoreVertical className={iconClassName} />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/50 sm:bg-transparent"
            onClick={close}
          >
            {/* Mobile bottom sheet */}
            <div
              className="sm:hidden fixed bottom-0 left-0 right-0 glass-panel rounded-t-3xl border-t border-white/15 p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl animate-sheet-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-center mb-2">
                <span className="w-10 h-1 rounded-full bg-white/20" />
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close menu"
                className="absolute top-3.5 right-3.5 p-1.5 rounded-full text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
              {menuContent}
            </div>

            {/* Desktop popover */}
            <div
              style={desktopStyle}
              className="hidden sm:block glass-panel rounded-2xl border border-white/15 p-1.5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {menuContent}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
