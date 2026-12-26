export interface ExtractedAudioMetadata {
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  coverBlob: Blob | null;
  coverPreviewUrl: string | null;
  coverMime: string | null;
}

const ALLOWED_EXTENSIONS = new Set(["mp3", "wav", "m4a", "flac", "ogg"]);
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

export function validateAudioFile(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return "Unsupported format. Please upload .mp3, .wav, .m4a, .flac, or .ogg files.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "File exceeds the 50 MB per-file upload limit.";
  }
  if (file.size === 0) {
    return "Selected file is empty.";
  }
  return null;
}

export function getAudioFileExt(file: File): string {
  const ext = file.name.split(".").pop()?.toLowerCase() || "mp3";
  return ALLOWED_EXTENSIONS.has(ext) ? ext : "mp3";
}

function readDurationFromAudioElement(file: File): Promise<number> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";

    const cleanup = () => {
      audio.src = "";
      URL.revokeObjectURL(objectUrl);
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve(0);
    }, 5000);

    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      cleanup();
      resolve(dur);
    };

    audio.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(0);
    };

    audio.src = objectUrl;
  });
}

export async function extractAudioMetadata(file: File): Promise<ExtractedAudioMetadata> {
  const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
  let title = baseName || "Untitled Track";
  let artist = "Unknown Artist";
  let album = "";
  let durationSec = 0;
  let coverBlob: Blob | null = null;
  let coverPreviewUrl: string | null = null;
  let coverMime: string | null = null;

  try {
    const mm = await import("music-metadata");
    const parsed = await mm.parseBlob(file, { duration: true, skipCovers: false });
    if (parsed.common.title?.trim()) title = parsed.common.title.trim();
    if (parsed.common.artist?.trim()) artist = parsed.common.artist.trim();
    if (parsed.common.album?.trim()) album = parsed.common.album.trim();
    if (parsed.format.duration && Number.isFinite(parsed.format.duration)) {
      durationSec = Math.round(parsed.format.duration);
    }

    const picture = parsed.common.picture?.[0];
    if (picture && picture.data && picture.data.length > 0) {
      const mime =
        picture.format === "image/png" || picture.format === "image/webp"
          ? picture.format
          : "image/jpeg";
      const copy = new Uint8Array(picture.data.length);
      copy.set(picture.data);
      coverBlob = new Blob([copy], { type: mime });
      coverMime = mime;
      coverPreviewUrl = URL.createObjectURL(coverBlob);
    }
  } catch {
    // Gracefully fall back to filename + HTML5 audio duration
  }

  if (durationSec <= 0) {
    durationSec = await readDurationFromAudioElement(file);
  }

  return {
    title,
    artist,
    album,
    durationSec,
    coverBlob,
    coverPreviewUrl,
    coverMime,
  };
}
