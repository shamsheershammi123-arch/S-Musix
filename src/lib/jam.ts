import type { UnifiedTrack } from "@/types/music";

export const JAM_NICKNAME_KEY = "s-musix:jamNickname";
export const JAM_REACTIONS = ["🔥", "❤️", "🎧", "✨", "👏"] as const;

export interface JamPresenceMember {
  memberId: string;
  nickname: string;
  isHost: boolean;
  joinedAt: string;
}

export interface JamPlaybackSyncPayload {
  track: UnifiedTrack | null;
  isPlaying: boolean;
  positionSec: number;
  sentAt: number;
  hostMemberId: string;
}

export interface JamQueueSyncPayload {
  queue: UnifiedTrack[];
  updatedAt: number;
  byName: string;
}

export interface JamReactionPayload {
  id: string;
  emoji: string;
  senderName: string;
  sentAt: number;
}

export function generateRoomCode(): string {
  const digits = Math.floor(100 + Math.random() * 900);
  return `SMX-${digits}`;
}

export function normalizeRoomCode(raw: string): string {
  const trimmed = (raw || "").trim();
  const match = trimmed.match(/\/jam\/([A-Za-z0-9-]+)/i);
  const candidate = match ? match[1] : trimmed;
  return candidate.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12);
}

export function readJamNickname(fallback = "Guest"): string {
  if (typeof window === "undefined") return fallback;
  try {
    const saved = window.localStorage.getItem(JAM_NICKNAME_KEY)?.trim();
    return saved || fallback;
  } catch {
    return fallback;
  }
}

export function saveJamNickname(name: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(JAM_NICKNAME_KEY, name.trim().slice(0, 28));
  } catch {
    // ignore storage errors
  }
}

export function buildReactionPayload(emoji: string, senderName: string): JamReactionPayload {
  const now = Date.now();
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 8);
  return {
    id: `${now}-${suffix}`,
    emoji,
    senderName,
    sentAt: now,
  };
}

export function buildQueueSyncPayload(
  queue: UnifiedTrack[],
  byName: string
): JamQueueSyncPayload {
  return {
    queue,
    updatedAt: Date.now(),
    byName,
  };
}
