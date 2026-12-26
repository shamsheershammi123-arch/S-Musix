export type TrackSource = "audius" | "youtube" | "upload" | "radio" | "spotify";

export type PlaybackOrigin = "discover" | "releases" | "cloud" | "library" | "other";

export interface PlayOptions {
  origin?: PlaybackOrigin;
  forceAudioOnly?: boolean;
}

export interface UnifiedTrack {
  id: string;
  source: TrackSource;
  externalId: string;
  title: string;
  artist: string;
  album: string;
  thumbnailUrl: string | null;
  durationSec: number;
  streamUrl: string;
  isLive: boolean;
  // Optional source-specific metadata
  genre?: string;
  storagePath?: string;
  coverPath?: string | null;
  fileSizeBytes?: number;
  country?: string;
  countryCode?: string;
  tags?: string;
  bitrate?: number;
  codec?: string;
  playCount?: number;
  favoriteCount?: number;
  viewCount?: number;
  createdAt?: string;
  channelId?: string;
  // Optional catalog metadata for zero-quota browsing & lazy playback resolution
  albumId?: string;
  artistId?: string;
  needsResolve?: boolean;
  catalogSource?: "itunes";
}

export function getTrackKey(track: Pick<UnifiedTrack, "source" | "externalId">): string {
  return `${track.source}:${track.externalId}`;
}

export interface Playlist {
  id: string;
  user_id: string;
  name: string;
  description: string;
  cover_url: string | null;
  created_at: string;
  trackCount?: number;
}

export interface PlaylistTrackRow {
  id: string;
  playlist_id: string;
  user_id: string;
  source: TrackSource;
  external_id: string;
  title: string;
  artist: string;
  thumbnail_url: string | null;
  duration_sec: number;
  stream_url: string;
  position: number;
  added_at: string;
}

export interface LikedTrackRow {
  id: string;
  user_id: string;
  source: TrackSource;
  external_id: string;
  title: string;
  artist: string;
  thumbnail_url: string | null;
  duration_sec: number;
  stream_url: string;
  created_at: string;
}

export interface HistoryTrackRow {
  id: string;
  user_id: string;
  source: TrackSource;
  external_id: string;
  title: string;
  artist: string;
  thumbnail_url: string | null;
  duration_sec: number;
  stream_url: string;
  played_at: string;
}

export interface UploadedTrackRow {
  id: string;
  user_id: string;
  title: string;
  artist: string;
  album: string;
  duration_sec: number;
  storage_path: string;
  cover_url: string | null;
  file_size_bytes: number;
  created_at: string;
}

export type RepeatMode = "off" | "all" | "one";
export type SleepTimerOption = 0 | 15 | 30 | 60;
export type CrossfadeOption = 0 | 2 | 4 | 6 | 8;
export type EqPresetId =
  | "flat"
  | "deep-bass"
  | "vocal-boost"
  | "lofi-warmth"
  | "acoustic"
  | "electronic"
  | "custom";
export type PlaybackMode = "audio" | "video";
export type BackgroundPlaybackPref = "unset" | "allowed" | "denied";

export interface TrackBookmarkRow {
  id: string;
  user_id: string;
  source: TrackSource;
  external_id: string;
  timestamp_sec: number;
  label: string;
  created_at: string;
}

export interface SyncedLyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsResult {
  found: boolean;
  instrumental: boolean;
  trackName?: string;
  artistName?: string;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  parsedLines: SyncedLyricLine[];
}

export interface SuggestArtist {
  id: string;
  name: string;
  genre?: string;
  artworkUrl: string | null;
  source: "itunes" | "audius";
}

export interface SuggestSong {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl: string | null;
  durationSec: number;
  source: "itunes" | "audius" | "history" | "cache";
  track?: UnifiedTrack;
}

export interface AlbumSummary {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  artworkUrl: string | null;
  releaseYear?: number;
  trackCount?: number;
  genre?: string;
}

export interface SuggestResponse {
  queries: string[];
  artists: SuggestArtist[];
  songs: SuggestSong[];
  albums?: AlbumSummary[];
  trending?: string[];
}

export interface SimilarArtist {
  id: string;
  name: string;
  genre?: string;
  artworkUrl: string | null;
  source: "itunes" | "spotify" | "audius";
}

export interface SimilarSong {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl: string | null;
  durationSec: number;
  source: "itunes" | "audius" | "spotify";
  track?: UnifiedTrack;
}

export interface SimilarResponse {
  matchedArtist?: string;
  matchedGenre?: string;
  similarArtists: SimilarArtist[];
  similarSongs: SimilarSong[];
  relatedQueries: string[];
}

export interface DiscoverSearchResponse {
  query: string;
  source: "all" | "audius" | "spotify" | "youtube" | "cloud";
  tracks: UnifiedTrack[];
  artists?: SimilarArtist[];
  albums?: AlbumSummary[];
  counts: {
    all: number;
    audius: number;
    spotify: number;
    youtube: number;
    cloud: number;
  };
  spotifyConfigured: boolean;
  youtubeConfigured: boolean;
  cloudAuthenticated: boolean;
  warnings?: string[];
}

export interface FocusSessionRow {
  id: string;
  user_id: string;
  duration_minutes: number;
  completed_at: string;
}

export interface HandoffState {
  deviceId: string;
  deviceName: string;
  track: UnifiedTrack;
  positionSec: number;
  isPlaying: boolean;
  queue: UnifiedTrack[];
  updatedAt: string;
}

export interface LyricSearchHit {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration: number;
  snippet: string;
  matchedLine: string;
}

export interface ArtistMix {
  id: string;
  title: string;
  subtitle: string;
  seedArtist: string;
  artworkUrl: string | null;
  accentSeed: string;
  tracks: UnifiedTrack[];
}

export interface ArtistDetailResponse {
  artist: {
    id?: string;
    name: string;
    genre?: string;
    artworkUrl: string | null;
  };
  topSongs: UnifiedTrack[];
  albums: AlbumSummary[];
  similarArtists: SimilarArtist[];
}

export interface AlbumDetailResponse {
  album: AlbumSummary;
  tracks: UnifiedTrack[];
}

export interface ActiveDevicePresence {
  deviceId: string;
  deviceName: string;
  trackId?: string;
  trackTitle?: string;
  trackArtist?: string;
  isPlaying: boolean;
  positionSec: number;
  updatedAt: string;
}

export interface LyricsTransformResponse {
  mode: "romanized" | "english";
  engine: "gemini" | "transliterate" | "mymemory" | "original";
  lines: string[];
  rateLimited?: boolean;
  notice?: string;
}

export function dbRowToUnifiedTrack(
  row: {
    id: string;
    source: TrackSource;
    external_id: string;
    title: string;
    artist: string;
    thumbnail_url: string | null;
    duration_sec: number;
    stream_url: string;
  },
  extra?: Partial<UnifiedTrack>
): UnifiedTrack {
  const isUpload = row.source === "upload";
  const needsResolve =
    !isUpload && row.source !== "radio" && row.source !== "youtube" && !row.stream_url;
  return {
    id: `${row.source}:${row.external_id}`,
    source: row.source,
    externalId: row.external_id,
    title: row.title,
    artist: row.artist || "Unknown Artist",
    album: row.source === "radio" ? "Live Radio" : "",
    thumbnailUrl: row.thumbnail_url,
    durationSec: row.duration_sec || 0,
    streamUrl: isUpload ? "" : row.stream_url,
    storagePath: isUpload ? row.stream_url : undefined,
    isLive: row.source === "radio",
    needsResolve: needsResolve || undefined,
    catalogSource: needsResolve ? "itunes" : undefined,
    ...extra,
  };
}
