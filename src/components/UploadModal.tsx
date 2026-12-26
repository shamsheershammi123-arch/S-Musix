"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { CloudUpload, Disc3, Loader2, Upload, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import {
  extractAudioMetadata,
  getAudioFileExt,
  validateAudioFile,
} from "@/lib/audio-metadata";
import { formatFileSize, formatTime } from "@/lib/format";

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
}

export function UploadModal({ open, onClose, onUploaded }: UploadModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();
  const { showToast } = useLibrary();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [album, setAlbum] = useState("");
  const [durationSec, setDurationSec] = useState(0);
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverMime, setCoverMime] = useState<string | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);

  const resetState = useCallback(() => {
    setFile(null);
    setTitle("");
    setArtist("");
    setAlbum("");
    setDurationSec(0);
    setCoverBlob(null);
    setCoverMime(null);
    setCoverPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setError(null);
    setParsing(false);
    setUploading(false);
  }, []);

  const handleClose = useCallback(() => {
    resetState();
    onClose();
  }, [resetState, onClose]);

  const handleFile = async (selected: File) => {
    const validationError = validateAudioFile(selected);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setFile(selected);
    setParsing(true);
    try {
      const meta = await extractAudioMetadata(selected);
      setTitle(meta.title);
      setArtist(meta.artist);
      setAlbum(meta.album);
      setDurationSec(meta.durationSec);
      setCoverBlob(meta.coverBlob);
      setCoverMime(meta.coverMime);
      setCoverPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return meta.coverPreviewUrl;
      });
    } finally {
      setParsing(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !file) return;
    if (!title.trim()) {
      setError("Track title is required.");
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const uuid = crypto.randomUUID();
      const ext = getAudioFileExt(file);
      const storagePath = `${user.id}/${uuid}.${ext}`;

      const { error: audioUploadErr } = await supabase.storage
        .from("user-tracks")
        .upload(storagePath, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type || `audio/${ext === "mp3" ? "mpeg" : ext}`,
        });

      if (audioUploadErr) {
        throw audioUploadErr;
      }

      // Upload extracted embedded cover art privately if available
      let coverDbValue: string | null = null;
      if (coverBlob && coverMime) {
        const coverExt =
          coverMime === "image/png" ? "png" : coverMime === "image/webp" ? "webp" : "jpg";
        const coverPath = `${user.id}/covers/${uuid}.${coverExt}`;
        const { error: coverErr } = await supabase.storage
          .from("user-tracks")
          .upload(coverPath, coverBlob, {
            cacheControl: "3600",
            upsert: false,
            contentType: coverMime,
          });
        if (!coverErr) {
          coverDbValue = `cover:${coverPath}`;
        }
      }

      const { error: insertErr } = await supabase.from("uploaded_tracks").insert({
        user_id: user.id,
        title: title.trim(),
        artist: artist.trim() || "Unknown Artist",
        album: album.trim(),
        duration_sec: Math.max(0, Math.round(durationSec)),
        storage_path: storagePath,
        cover_url: coverDbValue,
        file_size_bytes: file.size,
      });

      if (insertErr) {
        // Clean up uploaded audio file on DB error
        await supabase.storage.from("user-tracks").remove([storagePath]);
        throw insertErr;
      }

      showToast(`Uploaded "${title.trim()}" to My Cloud`, "success");
      onUploaded();
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={() => !uploading && handleClose()}
    >
      <div
        className="relative w-full max-w-lg glass-panel rounded-3xl p-6 shadow-2xl border border-white/15 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <CloudUpload className="w-5 h-5 text-emerald-400" />
            <h3 className="text-lg font-bold text-white">Upload to My Cloud</h3>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={handleClose}
            aria-label="Close upload dialog"
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
            {error}
          </div>
        )}

        {!file ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) handleFile(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition ${
              dragging
                ? "border-emerald-400 bg-emerald-500/10"
                : "border-white/15 bg-white/[0.03] hover:border-white/30"
            }`}
          >
            <Upload className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
            <p className="text-sm font-semibold text-zinc-100">
              Drop an audio file here or tap to browse
            </p>
            <p className="text-xs text-zinc-400 mt-1.5">
              Supports .mp3, .wav, .m4a, .flac, .ogg · Up to 50 MB
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,.m4a,.flac,.ogg,audio/*"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) handleFile(picked);
              }}
            />
          </div>
        ) : (
          <form onSubmit={handleUpload} className="space-y-4">
            <div className="flex items-center gap-4 p-3 rounded-2xl bg-white/[0.04]">
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center">
                {coverPreviewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={coverPreviewUrl}
                    alt="Cover preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Disc3 className="w-8 h-8 text-emerald-400/70" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-zinc-100 truncate">{file.name}</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {formatFileSize(file.size)}
                  {durationSec > 0 ? ` · ${formatTime(durationSec)}` : ""}
                  {parsing ? " · Reading tags..." : ""}
                </p>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={resetState}
                  className="text-xs text-emerald-400 hover:underline mt-1 cursor-pointer"
                >
                  Choose another file
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Track Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400/60"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Artist</label>
                <input
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400/60"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Album (optional)</label>
                <input
                  type="text"
                  value={album}
                  onChange={(e) => setAlbum(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-emerald-400/60"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={uploading}
                onClick={handleClose}
                className="px-4 py-2 rounded-xl text-sm text-zinc-300 hover:bg-white/10 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading || parsing}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold disabled:opacity-60 transition cursor-pointer"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <CloudUpload className="w-4 h-4" />
                    Upload Track
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
