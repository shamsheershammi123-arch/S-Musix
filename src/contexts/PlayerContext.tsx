"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { extractDominantColor, fallbackAccentFromSeed } from "@/lib/color-extract";
import {
  AudioDspEngine,
  EQ_PRESETS,
  applyPlaybackRate,
  type EqGains,
} from "@/lib/audio-dsp";
import { getDeviceName, getOrCreateDeviceId } from "@/lib/device";
import { getOfflineAudioUrl } from "@/lib/offline-downloads";
import { pushRecentTrack } from "@/lib/recent-tracks";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibrary } from "@/contexts/LibraryContext";
import {
  getTrackKey,
  type ActiveDevicePresence,
  type BackgroundPlaybackPref,
  type CrossfadeOption,
  type EqPresetId,
  type HandoffState,
  type LyricsResult,
  type PlaybackMode,
  type PlaybackOrigin,
  type PlayOptions,
  type RepeatMode,
  type SimilarResponse,
  type SleepTimerOption,
  type UnifiedTrack,
} from "@/types/music";

interface ExtendedMediaDevices extends MediaDevices {
  selectAudioOutput?: (options?: { deviceId?: string }) => Promise<{
    deviceId: string;
    label?: string;
  }>;
}

export interface YouTubeController {
  loadVideo: (videoId: string, startSeconds?: number) => void;
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (percent: number) => void;
  setMuted: (muted: boolean) => void;
}

interface PlayerContextValue {
  currentTrack: UnifiedTrack | null;
  queue: UnifiedTrack[];
  queueIndex: number;
  isPlaying: boolean;
  isLoading: boolean;
  playbackError: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  autoplay: boolean;
  radioLoading: boolean;
  showRemainingTime: boolean;
  playbackMode: PlaybackMode;
  activeAudioEngine: "html5" | "youtube";
  matchedAudiusActive: boolean;
  trackOrigin: PlaybackOrigin;
  forceAudioOnly: boolean;
  resolvedYouTubeId: string | null;
  backgroundPlayback: BackgroundPlaybackPref;
  keepScreenAwake: boolean;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  mediaSessionSupported: boolean;
  audioOutputSupported: boolean;
  remotePlaybackSupported: boolean;
  currentOutputLabel: string | null;
  isBgPermissionModalOpen: boolean;
  isSettingsOpen: boolean;
  sleepTimerMinutes: SleepTimerOption;
  sleepTimerRemainingSec: number | null;
  sleepFading: boolean;
  stopAfterCurrent: boolean;
  handoffOffer: HandoffState | null;
  activeDevices: ActiveDevicePresence[];
  currentDeviceId: string;
  // Pro Audio & Visual state
  dspActive: boolean;
  eqGains: EqGains;
  eqPreset: EqPresetId;
  playbackRate: number;
  preservePitch: boolean;
  reverbMix: number;
  crossfadeSec: CrossfadeOption;
  visualizerEnabled: boolean;
  loopA: number | null;
  loopB: number | null;
  isAudioFxOpen: boolean;
  isDeskModeOpen: boolean;
  isNowPlayingOpen: boolean;
  nowPlayingTab: "lyrics" | "queue";
  sidePanelTab: "queue" | "lyrics" | null;
  accentRgb: string;
  lyrics: LyricsResult | null;
  lyricsLoading: boolean;
  playTrack: (
    track: UnifiedTrack,
    newQueue?: UnifiedTrack[],
    options?: PlayOptions
  ) => Promise<void>;
  playTrackAt: (
    track: UnifiedTrack,
    startSeconds: number,
    newQueue?: UnifiedTrack[],
    options?: PlayOptions
  ) => Promise<void>;
  playQueue: (
    tracks: UnifiedTrack[],
    startIndex?: number,
    shuffleStart?: boolean,
    options?: PlayOptions
  ) => Promise<void>;
  openTrackInVideoMode: () => void;
  togglePlay: () => void;
  pause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleAutoplay: () => void;
  toggleShowRemainingTime: () => void;
  startSongRadio: (
    seedTrack: UnifiedTrack,
    options?: PlayOptions & { playImmediately?: boolean }
  ) => Promise<void>;
  setPlaybackMode: (mode: PlaybackMode) => void;
  setBackgroundPlayback: (pref: BackgroundPlaybackPref) => void;
  setKeepScreenAwake: (enabled: boolean) => void;
  closeBgPermissionModal: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  setSleepTimer: (mins: SleepTimerOption) => void;
  toggleStopAfterCurrent: () => void;
  fadeOutAndPause: (durationMs?: number) => void;
  resumeHandoff: () => Promise<void>;
  dismissHandoff: () => void;
  transferFromDevice: (device: ActiveDevicePresence) => Promise<void>;
  selectAudioOutput: () => Promise<{ ok: boolean; message: string }>;
  promptRemotePlayback: () => Promise<{ ok: boolean; message: string }>;
  setEqBand: (index: number, gainDb: number) => void;
  setEqPreset: (preset: Exclude<EqPresetId, "custom">) => void;
  resetAudioFx: () => void;
  setPlaybackRate: (rate: number) => void;
  setPreservePitch: (preserve: boolean) => void;
  setReverbMix: (mix: number) => void;
  toggleSlowedReverb: () => void;
  setCrossfadeSec: (sec: CrossfadeOption) => void;
  setVisualizerEnabled: (enabled: boolean) => void;
  cycleABLoop: () => void;
  clearABLoop: () => void;
  openAudioFx: () => void;
  closeAudioFx: () => void;
  openDeskMode: () => void;
  closeDeskMode: () => void;
  getFrequencyData: (target: Uint8Array<ArrayBuffer>) => boolean;
  addToQueue: (track: UnifiedTrack) => void;
  playNext: (track: UnifiedTrack) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  openNowPlaying: (tab?: "lyrics" | "queue") => void;
  closeNowPlaying: () => void;
  setNowPlayingTab: (tab: "lyrics" | "queue") => void;
  toggleSidePanel: (tab: "queue" | "lyrics") => void;
  closeSidePanel: () => void;
  // Internal bridge for YouTubeDock
  registerYouTubeController: (ctrl: YouTubeController | null) => void;
  reportYouTubeState: (state: {
    playing?: boolean;
    loading?: boolean;
    ended?: boolean;
    currentTime?: number;
    duration?: number;
    error?: string | null;
  }) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const VOLUME_STORAGE_KEY = "s-musix:volume";
const PLAYBACK_MODE_STORAGE_KEY = "s-musix:playbackMode";
const BG_PLAYBACK_STORAGE_KEY = "s-musix:backgroundPlayback";
const WAKE_LOCK_STORAGE_KEY = "s-musix:keepScreenAwake";
const AUTOPLAY_STORAGE_KEY = "s-musix:autoplay";
const SHOW_REMAINING_STORAGE_KEY = "s-musix:showRemainingTime";
const AUDIO_FX_STORAGE_KEY = "s-musix:audioFx";

interface StoredAudioFx {
  eqGains?: EqGains;
  eqPreset?: EqPresetId;
  playbackRate?: number;
  preservePitch?: boolean;
  reverbMix?: number;
  crossfadeSec?: CrossfadeOption;
  visualizerEnabled?: boolean;
}

interface MatchedAudiusInfo {
  youtubeId: string;
  streamUrl: string;
  durationSec: number;
  title: string;
  artist: string;
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { user } = useAuth();
  const { logTrackPlay, showToast } = useLibrary();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dspARef = useRef<HTMLAudioElement | null>(null);
  const dspBRef = useRef<HTMLAudioElement | null>(null);
  const rawAudioRef = useRef<HTMLAudioElement | null>(null);
  const dspEngineRef = useRef<AudioDspEngine | null>(null);
  const activeDeckRef = useRef<"A" | "B" | "raw">("raw");
  const crossfadeInProgressRef = useRef(false);
  const crossfadeTimerRef = useRef<number | null>(null);
  const corsFallbackKeyRef = useRef<string | null>(null);
  const ytControllerRef = useRef<YouTubeController | null>(null);
  const pendingYouTubeRef = useRef<{ videoId: string; startSeconds?: number } | null>(null);
  const signedUrlCacheRef = useRef<Map<string, { url: string; expiresAt: number }>>(new Map());
  const matchedAudiusRef = useRef<MatchedAudiusInfo | null>(null);
  const startSeqRef = useRef(0);
  const prefsLoadedRef = useRef(false);
  const autoPausedByBgRef = useRef(false);
  const lastPosStateUpdateRef = useRef(0);
  const wakeLockSentinelRef = useRef<WakeLockSentinel | null>(null);
  const deviceIdRef = useRef("server");
  const deviceNameRef = useRef("Web Player");
  const dismissedHandoffKeyRef = useRef<string | null>(null);
  const handoffChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const presenceChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const offlineBlobUrlRef = useRef<string | null>(null);
  const autoplayFetchingRef = useRef(false);
  const customFadeIntervalRef = useRef<number | null>(null);
  const isFadingRef = useRef(false);
  const stopAfterCurrentRef = useRef(false);
  const startPlaybackRef = useRef<(track: UnifiedTrack, startSeconds?: number) => Promise<void>>(
    async () => {}
  );

  const nextTrackRef = useRef<() => void>(() => {});
  const prevTrackRef = useRef<() => void>(() => {});
  const togglePlayRef = useRef<() => void>(() => {});
  const seekToRef = useRef<(s: number) => void>(() => {});
  const pauseRef = useRef<() => void>(() => {});

  const [currentTrack, setCurrentTrack] = useState<UnifiedTrack | null>(null);
  const [queue, setQueue] = useState<UnifiedTrack[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [autoplay, setAutoplay] = useState(true);
  const [radioLoading, setRadioLoading] = useState(false);
  const [showRemainingTime, setShowRemainingTime] = useState(false);
  const [playbackMode, setPlaybackModeState] = useState<PlaybackMode>("audio");
  const [activeAudioEngine, setActiveAudioEngine] = useState<"html5" | "youtube">("html5");
  const [matchedAudiusActive, setMatchedAudiusActive] = useState(false);
  const [trackOrigin, setTrackOrigin] = useState<PlaybackOrigin>("other");
  const [forceAudioOnly, setForceAudioOnly] = useState(false);
  const [resolvedYouTubeId, setResolvedYouTubeId] = useState<string | null>(null);
  const [backgroundPlayback, setBackgroundPlaybackState] =
    useState<BackgroundPlaybackPref>("unset");
  const [keepScreenAwake, setKeepScreenAwakeState] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSupported, setWakeLockSupported] = useState(false);
  const [mediaSessionSupported, setMediaSessionSupported] = useState(false);
  const [audioOutputSupported, setAudioOutputSupported] = useState(false);
  const [remotePlaybackSupported, setRemotePlaybackSupported] = useState(false);
  const [currentOutputLabel, setCurrentOutputLabel] = useState<string | null>(null);
  const [isBgPermissionModalOpen, setIsBgPermissionModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<SleepTimerOption>(0);
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);
  const [sleepFading, setSleepFading] = useState(false);
  const [stopAfterCurrent, setStopAfterCurrent] = useState(false);
  const [handoffOffer, setHandoffOffer] = useState<HandoffState | null>(null);
  const [activeDevices, setActiveDevices] = useState<ActiveDevicePresence[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState("server");
  const [dspActive, setDspActive] = useState(false);
  const [eqGains, setEqGains] = useState<EqGains>([0, 0, 0, 0, 0, 0]);
  const [eqPreset, setEqPresetState] = useState<EqPresetId>("flat");
  const [playbackRate, setPlaybackRateState] = useState(1.0);
  const [preservePitch, setPreservePitchState] = useState(true);
  const [reverbMix, setReverbMixState] = useState(0);
  const [crossfadeSec, setCrossfadeSecState] = useState<CrossfadeOption>(0);
  const [visualizerEnabled, setVisualizerEnabledState] = useState(true);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [isAudioFxOpen, setIsAudioFxOpen] = useState(false);
  const [isDeskModeOpen, setIsDeskModeOpen] = useState(false);
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [nowPlayingTab, setNowPlayingTab] = useState<"lyrics" | "queue">("lyrics");
  const [sidePanelTab, setSidePanelTab] = useState<"queue" | "lyrics" | null>(null);
  const [accentRgb, setAccentRgb] = useState("16, 185, 129");
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);

  const currentTrackRef = useRef<UnifiedTrack | null>(null);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const isPlayingRef = useRef(false);
  const queueRef = useRef<UnifiedTrack[]>([]);
  const queueIndexRef = useRef(-1);
  const repeatRef = useRef<RepeatMode>("off");
  const shuffleRef = useRef(false);
  const autoplayRef = useRef(true);
  const volumeRef = useRef(0.85);
  const isMutedRef = useRef(false);
  const playbackModeRef = useRef<PlaybackMode>("audio");
  const activeEngineRef = useRef<"html5" | "youtube">("html5");
  const forceAudioOnlyRef = useRef(false);
  const trackOriginRef = useRef<PlaybackOrigin>("other");
  const resolvedYouTubeIdRef = useRef<string | null>(null);
  const backgroundPlaybackRef = useRef<BackgroundPlaybackPref>("unset");
  const keepScreenAwakeRef = useRef(false);
  const dspActiveRef = useRef(false);
  const eqGainsRef = useRef<EqGains>([0, 0, 0, 0, 0, 0]);
  const playbackRateRef = useRef(1.0);
  const preservePitchRef = useRef(true);
  const reverbMixRef = useRef(0);
  const crossfadeSecRef = useRef<CrossfadeOption>(0);
  const loopARef = useRef<number | null>(null);
  const loopBRef = useRef<number | null>(null);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
    currentTimeRef.current = currentTime;
    durationRef.current = duration;
    isPlayingRef.current = isPlaying;
    queueRef.current = queue;
    queueIndexRef.current = queueIndex;
    repeatRef.current = repeat;
    shuffleRef.current = shuffle;
    autoplayRef.current = autoplay;
    volumeRef.current = volume;
    isMutedRef.current = isMuted;
    playbackModeRef.current = playbackMode;
    activeEngineRef.current = activeAudioEngine;
    forceAudioOnlyRef.current = forceAudioOnly;
    trackOriginRef.current = trackOrigin;
    resolvedYouTubeIdRef.current = resolvedYouTubeId;
    backgroundPlaybackRef.current = backgroundPlayback;
    keepScreenAwakeRef.current = keepScreenAwake;
    stopAfterCurrentRef.current = stopAfterCurrent;
    dspActiveRef.current = dspActive;
    eqGainsRef.current = eqGains;
    playbackRateRef.current = playbackRate;
    preservePitchRef.current = preservePitch;
    reverbMixRef.current = reverbMix;
    crossfadeSecRef.current = crossfadeSec;
    loopARef.current = loopA;
    loopBRef.current = loopB;
  }, [
    currentTrack,
    currentTime,
    duration,
    isPlaying,
    queue,
    queueIndex,
    repeat,
    shuffle,
    autoplay,
    volume,
    isMuted,
    playbackMode,
    activeAudioEngine,
    forceAudioOnly,
    trackOrigin,
    resolvedYouTubeId,
    backgroundPlayback,
    keepScreenAwake,
    stopAfterCurrent,
    dspActive,
    eqGains,
    playbackRate,
    preservePitch,
    reverbMix,
    crossfadeSec,
    loopA,
    loopB,
  ]);

  const applyOutputVolume = useCallback((linearVol: number) => {
    const clamped = Math.max(0, Math.min(1, linearVol));
    if (dspActiveRef.current && dspEngineRef.current?.isInitialized()) {
      dspEngineRef.current.setMasterVolume(clamped);
    }
    if (rawAudioRef.current) {
      rawAudioRef.current.volume = clamped;
    }
    ytControllerRef.current?.setVolume(Math.round(clamped * 100));
  }, []);

  const cancelCustomFade = useCallback(() => {
    if (customFadeIntervalRef.current) {
      window.clearInterval(customFadeIntervalRef.current);
      customFadeIntervalRef.current = null;
    }
    if (isFadingRef.current) {
      isFadingRef.current = false;
      setSleepFading(false);
      applyOutputVolume(isMutedRef.current ? 0 : volumeRef.current);
    }
  }, [applyOutputVolume]);

  const updateMediaPositionState = useCallback((position: number, dur: number, force = false) => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (typeof navigator.mediaSession.setPositionState !== "function") return;
    if (activeEngineRef.current === "youtube") return;
    if (!currentTrackRef.current || currentTrackRef.current.isLive) return;
    if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(position)) return;

    const now = Date.now();
    if (!force && now - lastPosStateUpdateRef.current < 500) return;
    lastPosStateUpdateRef.current = now;

    const clampedPos = Math.max(0, Math.min(position, dur));
    try {
      navigator.mediaSession.setPositionState({
        duration: dur,
        playbackRate: 1,
        position: clampedPos,
      });
    } catch {
      // Ignore browsers with partial setPositionState support
    }
  }, []);

  // Restore saved preferences & detect device capabilities after mount (hydration safe)
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const devId = getOrCreateDeviceId();
        deviceIdRef.current = devId;
        setCurrentDeviceId(devId);
        deviceNameRef.current = getDeviceName();
        setMediaSessionSupported("mediaSession" in navigator);
        setWakeLockSupported(
          "wakeLock" in navigator && typeof navigator.wakeLock?.request === "function"
        );
        const extDevices = navigator.mediaDevices as ExtendedMediaDevices | undefined;
        const testAudio = audioRef.current;
        setAudioOutputSupported(
          Boolean(
            (extDevices && typeof extDevices.selectAudioOutput === "function") ||
              (testAudio && typeof testAudio.setSinkId === "function")
          )
        );
        setRemotePlaybackSupported(
          Boolean(testAudio?.remote && typeof testAudio.remote.prompt === "function")
        );

        const savedVol = window.localStorage.getItem(VOLUME_STORAGE_KEY);
        if (savedVol !== null) {
          const parsed = Number(savedVol);
          if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
            setVolumeState(parsed);
            if (audioRef.current) audioRef.current.volume = parsed;
          }
        }
        const savedMode = window.localStorage.getItem(PLAYBACK_MODE_STORAGE_KEY);
        if (savedMode === "audio" || savedMode === "video") {
          setPlaybackModeState(savedMode);
        }
        const savedBg = window.localStorage.getItem(BG_PLAYBACK_STORAGE_KEY);
        if (savedBg === "allowed" || savedBg === "denied" || savedBg === "unset") {
          setBackgroundPlaybackState(savedBg);
          backgroundPlaybackRef.current = savedBg;
        }
        const savedWake = window.localStorage.getItem(WAKE_LOCK_STORAGE_KEY);
        if (savedWake === "true" || savedWake === "false") {
          const val = savedWake === "true";
          setKeepScreenAwakeState(val);
          keepScreenAwakeRef.current = val;
        }
        const savedAutoplay = window.localStorage.getItem(AUTOPLAY_STORAGE_KEY);
        if (savedAutoplay === "true" || savedAutoplay === "false") {
          const val = savedAutoplay === "true";
          setAutoplay(val);
          autoplayRef.current = val;
        }
        const savedRemaining = window.localStorage.getItem(SHOW_REMAINING_STORAGE_KEY);
        if (savedRemaining === "true" || savedRemaining === "false") {
          setShowRemainingTime(savedRemaining === "true");
        }
        const savedFxRaw = window.localStorage.getItem(AUDIO_FX_STORAGE_KEY);
        if (savedFxRaw) {
          const fx = JSON.parse(savedFxRaw) as StoredAudioFx;
          if (Array.isArray(fx.eqGains) && fx.eqGains.length === 6) {
            const g = fx.eqGains.map((v) => Math.max(-12, Math.min(12, Number(v) || 0))) as EqGains;
            setEqGains(g);
            eqGainsRef.current = g;
          }
          if (fx.eqPreset) setEqPresetState(fx.eqPreset);
          if (typeof fx.playbackRate === "number" && Number.isFinite(fx.playbackRate)) {
            const r = Math.max(0.5, Math.min(2.0, fx.playbackRate));
            setPlaybackRateState(r);
            playbackRateRef.current = r;
          }
          if (typeof fx.preservePitch === "boolean") {
            setPreservePitchState(fx.preservePitch);
            preservePitchRef.current = fx.preservePitch;
          }
          if (typeof fx.reverbMix === "number" && Number.isFinite(fx.reverbMix)) {
            const rm = Math.max(0, Math.min(0.65, fx.reverbMix));
            setReverbMixState(rm);
            reverbMixRef.current = rm;
          }
          if (
            fx.crossfadeSec === 0 ||
            fx.crossfadeSec === 2 ||
            fx.crossfadeSec === 4 ||
            fx.crossfadeSec === 6 ||
            fx.crossfadeSec === 8
          ) {
            setCrossfadeSecState(fx.crossfadeSec);
            crossfadeSecRef.current = fx.crossfadeSec;
          }
          if (typeof fx.visualizerEnabled === "boolean") {
            setVisualizerEnabledState(fx.visualizerEnabled);
          }
        }
      } catch {
        // ignore storage errors
      } finally {
        prefsLoadedRef.current = true;
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  // Hydrate preferences from Supabase user_metadata when signed in (if local is unset)
  useEffect(() => {
    if (!user) return;
    const id = window.setTimeout(() => {
      const meta = user.user_metadata as
        | { background_playback?: string; keep_screen_awake?: boolean }
        | undefined;
      if (
        backgroundPlaybackRef.current === "unset" &&
        (meta?.background_playback === "allowed" || meta?.background_playback === "denied")
      ) {
        setBackgroundPlaybackState(meta.background_playback);
        backgroundPlaybackRef.current = meta.background_playback;
        try {
          window.localStorage.setItem(BG_PLAYBACK_STORAGE_KEY, meta.background_playback);
        } catch {
          // ignore
        }
      }
      if (typeof meta?.keep_screen_awake === "boolean") {
        setKeepScreenAwakeState(meta.keep_screen_awake);
        keepScreenAwakeRef.current = meta.keep_screen_awake;
        try {
          window.localStorage.setItem(WAKE_LOCK_STORAGE_KEY, String(meta.keep_screen_awake));
        } catch {
          // ignore
        }
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [user]);

  const setBackgroundPlayback = useCallback(
    (pref: BackgroundPlaybackPref) => {
      setBackgroundPlaybackState(pref);
      backgroundPlaybackRef.current = pref;
      autoPausedByBgRef.current = false;
      try {
        window.localStorage.setItem(BG_PLAYBACK_STORAGE_KEY, pref);
      } catch {
        // ignore
      }
      if (user) {
        void supabase.auth
          .updateUser({ data: { background_playback: pref } })
          .catch(() => {});
      }
      showToast(
        pref === "allowed"
          ? "Background playback enabled"
          : "Playback will pause when minimized",
        pref === "allowed" ? "success" : "info"
      );
    },
    [user, supabase, showToast]
  );

  const setKeepScreenAwake = useCallback(
    (enabled: boolean) => {
      setKeepScreenAwakeState(enabled);
      keepScreenAwakeRef.current = enabled;
      try {
        window.localStorage.setItem(WAKE_LOCK_STORAGE_KEY, String(enabled));
      } catch {
        // ignore
      }
      if (user) {
        void supabase.auth
          .updateUser({ data: { keep_screen_awake: enabled } })
          .catch(() => {});
      }
    },
    [user, supabase]
  );

  const closeBgPermissionModal = useCallback(() => setIsBgPermissionModalOpen(false), []);
  const openSettings = useCallback(() => setIsSettingsOpen(true), []);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  // Create dual CORS-safe DSP decks + dedicated raw <audio> element (Live Radio NEVER touches AudioContext!)
  useEffect(() => {
    const dspA = new Audio();
    dspA.crossOrigin = "anonymous";
    dspA.preload = "metadata";
    dspA.volume = 1;

    const dspB = new Audio();
    dspB.crossOrigin = "anonymous";
    dspB.preload = "metadata";
    dspB.volume = 1;

    const raw = new Audio();
    raw.preload = "metadata";
    raw.volume = volumeRef.current;

    dspARef.current = dspA;
    dspBRef.current = dspB;
    rawAudioRef.current = raw;
    audioRef.current = raw;

    const dspEngine = new AudioDspEngine();
    dspEngineRef.current = dspEngine;

    const pauseAllExcept = (keep: HTMLAudioElement | null) => {
      for (const el of [dspA, dspB, raw]) {
        if (el !== keep) {
          el.pause();
        }
      }
    };

    const triggerDspCrossfadeIfReady = (
      sourceDeck: "A" | "B",
      pos: number,
      dur: number
    ) => {
      const cf = crossfadeSecRef.current;
      if (cf <= 0 || crossfadeInProgressRef.current) return;
      if (!dspActiveRef.current || activeDeckRef.current !== sourceDeck) return;
      if (stopAfterCurrentRef.current || repeatRef.current === "one") return;
      if (!currentTrackRef.current || currentTrackRef.current.isLive) return;
      if (!Number.isFinite(dur) || dur <= cf + 3) return;
      if (dur - pos > cf) return;

      const q = queueRef.current;
      const idx = queueIndexRef.current;
      if (q.length < 2) return;

      let nextIdx = -1;
      if (shuffleRef.current) {
        let tries = 0;
        let cand = idx;
        while (cand === idx && tries < 10) {
          cand = Math.floor(Math.random() * q.length);
          tries++;
        }
        if (cand !== idx) nextIdx = cand;
      } else if (idx + 1 < q.length) {
        nextIdx = idx + 1;
      } else if (repeatRef.current === "all") {
        nextIdx = 0;
      }
      if (nextIdx < 0) return;

      const upcoming = q[nextIdx];
      // Crossfade only directly playable CORS-safe HTML5 audio tracks
      if (
        !upcoming ||
        upcoming.isLive ||
        upcoming.source === "radio" ||
        upcoming.source === "youtube" ||
        upcoming.source === "spotify" ||
        upcoming.source === "upload" ||
        upcoming.needsResolve ||
        !upcoming.streamUrl
      ) {
        return;
      }

      const incomingDeck: "A" | "B" = sourceDeck === "A" ? "B" : "A";
      const incomingEl = incomingDeck === "A" ? dspA : dspB;
      const outgoingEl = sourceDeck === "A" ? dspA : dspB;

      crossfadeInProgressRef.current = true;
      incomingEl.src = upcoming.streamUrl;
      incomingEl.muted = isMutedRef.current;
      incomingEl.volume = 1;
      applyPlaybackRate(incomingEl, playbackRateRef.current, preservePitchRef.current);

      dspEngine.setDeckGainsImmediate(
        sourceDeck === "A" ? 1 : 0,
        sourceDeck === "B" ? 1 : 0
      );

      incomingEl
        .play()
        .then(() => {
          dspEngine.rampCrossfade(incomingDeck, cf);
          activeDeckRef.current = incomingDeck;
          audioRef.current = incomingEl;
          setCurrentTrack(upcoming);
          setQueueIndex(nextIdx);
          setCurrentTime(0);
          setDuration(upcoming.durationSec || 0);
          setLoopA(null);
          setLoopB(null);
          loopARef.current = null;
          loopBRef.current = null;
          logTrackPlay(upcoming).catch(() => {});

          if (crossfadeTimerRef.current) window.clearTimeout(crossfadeTimerRef.current);
          crossfadeTimerRef.current = window.setTimeout(() => {
            outgoingEl.pause();
            outgoingEl.removeAttribute("src");
            outgoingEl.load();
            crossfadeInProgressRef.current = false;
            crossfadeTimerRef.current = null;
          }, cf * 1000 + 200);
        })
        .catch(() => {
          crossfadeInProgressRef.current = false;
        });
    };

    const bindDeck = (deckId: "A" | "B" | "raw", el: HTMLAudioElement) => {
      const isActive = () => activeEngineRef.current === "html5" && activeDeckRef.current === deckId;

      const onPlay = () => {
        if (!isActive()) return;
        setIsPlaying(true);
        setIsLoading(false);
        setPlaybackError(null);
        const dur = Number.isFinite(el.duration) ? el.duration : durationRef.current;
        updateMediaPositionState(el.currentTime || 0, dur, true);
      };
      const onPause = () => {
        if (!isActive()) return;
        setIsPlaying(false);
        const dur = Number.isFinite(el.duration) ? el.duration : durationRef.current;
        updateMediaPositionState(el.currentTime || 0, dur, true);
      };
      const onWaiting = () => {
        if (isActive()) setIsLoading(true);
      };
      const onCanPlay = () => {
        if (isActive()) setIsLoading(false);
      };
      const onTimeUpdate = () => {
        if (!isActive()) return;
        const pos = el.currentTime || 0;
        const dur = Number.isFinite(el.duration) ? el.duration : durationRef.current;

        // A–B Section Loop enforcement
        const a = loopARef.current;
        const b = loopBRef.current;
        if (a !== null && b !== null && pos >= b && !currentTrackRef.current?.isLive) {
          el.currentTime = a;
          setCurrentTime(a);
          updateMediaPositionState(a, dur, true);
          return;
        }

        setCurrentTime(pos);
        updateMediaPositionState(pos, dur, false);

        if (deckId === "A" || deckId === "B") {
          triggerDspCrossfadeIfReady(deckId, pos, dur);
        }
      };
      const onLoadedMetadata = () => {
        if (!isActive()) return;
        const dur = Number.isFinite(el.duration)
          ? el.duration
          : currentTrackRef.current?.durationSec || 0;
        setDuration(dur);
        updateMediaPositionState(el.currentTime || 0, dur, true);
      };
      const onEnded = () => {
        if (!isActive()) return;
        if (stopAfterCurrentRef.current) {
          stopAfterCurrentRef.current = false;
          setStopAfterCurrent(false);
          setIsPlaying(false);
          showToast("Stopped after current song");
          return;
        }
        if (repeatRef.current === "one") {
          el.currentTime = 0;
          el.play().catch(() => {});
        } else {
          nextTrackRef.current();
        }
      };
      const onError = () => {
        if (!isActive() || !currentTrackRef.current || !el.src) return;

        // CORS SAFETY FALLBACK: if a DSP deck fails to decode/fetch a stream due to CORS,
        // automatically switch to rawAudioRef (never attached to AudioContext) once per track!
        if (
          (deckId === "A" || deckId === "B") &&
          corsFallbackKeyRef.current !== currentTrackRef.current.id &&
          el.src &&
          !el.src.startsWith("blob:")
        ) {
          const fallbackSrc = el.src;
          corsFallbackKeyRef.current = currentTrackRef.current.id;
          pauseAllExcept(raw);
          activeDeckRef.current = "raw";
          audioRef.current = raw;
          setDspActive(false);
          dspActiveRef.current = false;
          raw.src = fallbackSrc;
          raw.volume = isMutedRef.current ? 0 : volumeRef.current;
          raw.muted = isMutedRef.current;
          applyPlaybackRate(raw, playbackRateRef.current, preservePitchRef.current);
          raw.play()
            .then(() => {
              showToast("Direct playback mode (EQ bypassed for compatibility)");
            })
            .catch(() => {
              setIsLoading(false);
              setIsPlaying(false);
              setPlaybackError("Unable to play this audio stream.");
            });
          return;
        }

        setIsLoading(false);
        setIsPlaying(false);
        setPlaybackError(
          currentTrackRef.current.isLive
            ? "This radio stream is offline or blocked by your browser."
            : "Unable to play this audio stream. Try retrying or skipping to the next track."
        );
      };

      el.addEventListener("play", onPlay);
      el.addEventListener("pause", onPause);
      el.addEventListener("waiting", onWaiting);
      el.addEventListener("canplay", onCanPlay);
      el.addEventListener("timeupdate", onTimeUpdate);
      el.addEventListener("loadedmetadata", onLoadedMetadata);
      el.addEventListener("ended", onEnded);
      el.addEventListener("error", onError);

      return () => {
        el.pause();
        el.src = "";
        el.removeEventListener("play", onPlay);
        el.removeEventListener("pause", onPause);
        el.removeEventListener("waiting", onWaiting);
        el.removeEventListener("canplay", onCanPlay);
        el.removeEventListener("timeupdate", onTimeUpdate);
        el.removeEventListener("loadedmetadata", onLoadedMetadata);
        el.removeEventListener("ended", onEnded);
        el.removeEventListener("error", onError);
      };
    };

    const cleanupA = bindDeck("A", dspA);
    const cleanupB = bindDeck("B", dspB);
    const cleanupRaw = bindDeck("raw", raw);

    return () => {
      if (crossfadeTimerRef.current) window.clearTimeout(crossfadeTimerRef.current);
      cleanupA();
      cleanupB();
      cleanupRaw();
      dspEngine.dispose();
    };
  }, [updateMediaPositionState, showToast, logTrackPlay]);

  const stopAllHtml5Decks = useCallback(() => {
    if (crossfadeTimerRef.current) {
      window.clearTimeout(crossfadeTimerRef.current);
      crossfadeTimerRef.current = null;
    }
    crossfadeInProgressRef.current = false;
    for (const el of [dspARef.current, dspBRef.current, rawAudioRef.current]) {
      if (el) {
        el.pause();
        el.removeAttribute("src");
        el.load();
      }
    }
  }, []);

  const playHtml5Stream = useCallback(
    async (
      streamUrl: string,
      opts: { corsSafe: boolean; startSeconds?: number; isLive?: boolean }
    ) => {
      ytControllerRef.current?.pause();
      pendingYouTubeRef.current = null;
      setActiveAudioEngine("html5");
      activeEngineRef.current = "html5";

      if (crossfadeTimerRef.current) {
        window.clearTimeout(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }
      crossfadeInProgressRef.current = false;

      const dspA = dspARef.current;
      const dspB = dspBRef.current;
      const raw = rawAudioRef.current;
      const dspEngine = dspEngineRef.current;

      const useDsp =
        opts.corsSafe &&
        !opts.isLive &&
        Boolean(dspA && dspB && dspEngine?.ensureInitialized(dspA, dspB));

      let target: HTMLAudioElement | null = null;

      if (useDsp && dspA && dspB && dspEngine) {
        raw?.pause();
        const nextDeck: "A" | "B" = activeDeckRef.current === "A" ? "B" : "A";
        const idleDeck = nextDeck === "A" ? dspB : dspA;
        idleDeck.pause();
        target = nextDeck === "A" ? dspA : dspB;
        activeDeckRef.current = nextDeck;
        audioRef.current = target;
        setDspActive(true);
        dspActiveRef.current = true;

        dspEngine.resume();
        dspEngine.setEqGains(eqGainsRef.current);
        dspEngine.setReverbMix(reverbMixRef.current);
        dspEngine.setMasterVolume(isMutedRef.current ? 0 : volumeRef.current);
        dspEngine.setDeckGainsImmediate(nextDeck === "A" ? 1 : 0, nextDeck === "B" ? 1 : 0);
        target.volume = 1;
        target.muted = isMutedRef.current;
      } else if (raw) {
        dspA?.pause();
        dspB?.pause();
        target = raw;
        activeDeckRef.current = "raw";
        audioRef.current = raw;
        setDspActive(false);
        dspActiveRef.current = false;
        raw.volume = isMutedRef.current ? 0 : volumeRef.current;
        raw.muted = isMutedRef.current;
      }

      if (!target) return;

      target.src = streamUrl;
      applyPlaybackRate(target, opts.isLive ? 1 : playbackRateRef.current, preservePitchRef.current);

      const startSec = opts.startSeconds || 0;
      if (startSec > 0 && !opts.isLive) {
        const applySeek = () => {
          try {
            target!.currentTime = startSec;
          } catch {
            // ignore
          }
          target!.removeEventListener("loadedmetadata", applySeek);
        };
        target.addEventListener("loadedmetadata", applySeek);
      }

      await target.play();
    },
    []
  );

  const loadYouTubeAt = useCallback(
    (videoId: string, startSeconds?: number) => {
      setActiveAudioEngine("youtube");
      activeEngineRef.current = "youtube";
      setMatchedAudiusActive(false);
      setDspActive(false);
      dspActiveRef.current = false;

      stopAllHtml5Decks();

      if (ytControllerRef.current) {
        pendingYouTubeRef.current = null;
        ytControllerRef.current.setVolume(
          Math.round((isMutedRef.current ? 0 : volumeRef.current) * 100)
        );
        ytControllerRef.current.loadVideo(videoId, startSeconds);
      } else {
        pendingYouTubeRef.current = { videoId, startSeconds };
      }
    },
    [stopAllHtml5Decks]
  );

  const lookupAudiusMatch = useCallback(async (track: UnifiedTrack): Promise<MatchedAudiusInfo | null> => {
    try {
      const params = new URLSearchParams({
        youtubeId: track.externalId,
        title: track.title,
        artist: track.artist,
        duration: String(Math.round(track.durationSec || 0)),
      });
      const res = await fetch(`/api/audius/match?${params.toString()}`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        matched?: boolean;
        track?: {
          title: string;
          artist: string;
          streamUrl: string;
          durationSec: number;
        };
      };
      if (data.matched && data.track?.streamUrl) {
        return {
          youtubeId: track.externalId,
          streamUrl: data.track.streamUrl,
          durationSec: data.track.durationSec || track.durationSec || 0,
          title: data.track.title,
          artist: data.track.artist,
        };
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  // Resolve fresh signed URL for private Supabase Storage uploads
  const resolveUploadSignedUrl = useCallback(async (track: UnifiedTrack): Promise<string> => {
    const path = track.storagePath || "";
    if (!path) {
      if (track.streamUrl) return track.streamUrl;
      throw new Error("Missing cloud storage path for track.");
    }
    const cached = signedUrlCacheRef.current.get(path);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return cached.url;
    }

    const res = await fetch("/api/cloud/signed-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths: [path], expiresIn: 3600 }),
    });
    if (!res.ok) {
      throw new Error("Please sign in to play tracks from My Cloud.");
    }
    const json = (await res.json()) as { urls?: Record<string, string> };
    const signedUrl = json.urls?.[path];
    if (!signedUrl) {
      throw new Error("Could not generate playback URL for this cloud track.");
    }
    signedUrlCacheRef.current.set(path, {
      url: signedUrl,
      expiresAt: Date.now() + 50 * 60_000,
    });
    return signedUrl;
  }, []);

  const startPlayback = useCallback(
    async (rawTrack: UnifiedTrack, startSeconds = 0) => {
      cancelCustomFade();
      const seq = ++startSeqRef.current;

      // Release any prior offline Blob URL before switching tracks
      if (offlineBlobUrlRef.current) {
        URL.revokeObjectURL(offlineBlobUrlRef.current);
        offlineBlobUrlRef.current = null;
      }

      matchedAudiusRef.current = null;
      setMatchedAudiusActive(false);
      setResolvedYouTubeId(null);
      resolvedYouTubeIdRef.current = null;
      setPlaybackError(null);
      setCurrentTime(Math.max(0, startSeconds));
      setDuration(rawTrack.durationSec || 0);
      setIsLoading(true);
      setCurrentTrack(rawTrack);

      // First-time background playback permission prompt (does NOT block starting playback)
      if (prefsLoadedRef.current && backgroundPlaybackRef.current === "unset") {
        setIsBgPermissionModalOpen(true);
      }
      autoPausedByBgRef.current = false;

      // Reset A–B loop whenever changing tracks
      setLoopA(null);
      setLoopB(null);
      loopARef.current = null;
      loopBRef.current = null;
      corsFallbackKeyRef.current = null;

      // Dynamic ambient color immediately seeded, then refined from cover art
      setAccentRgb(fallbackAccentFromSeed(rawTrack.title + rawTrack.artist));
      extractDominantColor(rawTrack.thumbnailUrl, rawTrack.title + rawTrack.artist).then((rgb) => {
        if (currentTrackRef.current?.id === rawTrack.id) {
          setAccentRgb(rgb);
        }
      });

      // 0. Check offline Cache API store first for direct HTML5 tracks (blob: URLs are always CORS-safe)
      if (rawTrack.source !== "youtube" && !rawTrack.isLive) {
        const offlineUrl = await getOfflineAudioUrl(rawTrack.id);
        if (seq !== startSeqRef.current) {
          if (offlineUrl) URL.revokeObjectURL(offlineUrl);
          return;
        }
        if (offlineUrl) {
          offlineBlobUrlRef.current = offlineUrl;
          if (!rawTrack.needsResolve) logTrackPlay(rawTrack).catch(() => {});
          try {
            await playHtml5Stream(offlineUrl, {
              corsSafe: true,
              startSeconds,
              isLive: false,
            });
            return;
          } catch {
            URL.revokeObjectURL(offlineUrl);
            offlineBlobUrlRef.current = null;
          }
        }
      }

      // 1. Lazy zero-quota catalog resolution (iTunes Album / Artist / Mix / Regional / Radio queue items)
      let track = rawTrack;
      if (track.needsResolve) {
        try {
          const params = new URLSearchParams({
            title: track.title,
            artist: track.artist,
            duration: String(Math.round(track.durationSec || 0)),
          });
          const res = await fetch(`/api/tracks/resolve?${params.toString()}`);
          if (seq !== startSeqRef.current) return;
          const data = (await res.json()) as {
            resolved?: boolean;
            track?: UnifiedTrack;
            error?: string;
          };
          if (!res.ok || !data.resolved || !data.track) {
            throw new Error(data.error || `No playable stream found for "${track.title}".`);
          }

          const merged: UnifiedTrack = {
            ...data.track,
            album: data.track.album || track.album,
            thumbnailUrl: data.track.thumbnailUrl || track.thumbnailUrl,
            durationSec: data.track.durationSec || track.durationSec,
            albumId: track.albumId || data.track.albumId,
            artistId: track.artistId || data.track.artistId,
            needsResolve: false,
          };
          track = merged;
          setCurrentTrack(merged);
          setQueue((prev) =>
            prev.map((item) => (getTrackKey(item) === getTrackKey(rawTrack) ? merged : item))
          );
        } catch (err) {
          if (seq !== startSeqRef.current) return;
          setIsLoading(false);
          setIsPlaying(false);
          setPlaybackError(
            err instanceof Error ? err.message : "Could not resolve track stream."
          );
          return;
        }
      }

      // Log resolved track to Supabase history + local guest/live recent tracks
      pushRecentTrack(track);
      logTrackPlay(track).catch(() => {});

      // Resolve Spotify search results via /api/tracks/resolve (cache -> Audius -> YouTube audio fallback)
      if (track.source === "spotify") {
        try {
          const params = new URLSearchParams({
            title: track.title,
            artist: track.artist,
            duration: String(Math.round(track.durationSec || 0)),
          });
          const res = await fetch(`/api/tracks/resolve?${params.toString()}`);
          if (seq !== startSeqRef.current) return;
          const data = (await res.json()) as { resolved?: boolean; track?: UnifiedTrack; error?: string };
          if (!res.ok || !data.resolved || !data.track) {
            throw new Error(data.error || "No playable stream found for this Spotify track.");
          }

          if (data.track.source === "audius" && data.track.streamUrl) {
            matchedAudiusRef.current = {
              youtubeId: "",
              streamUrl: data.track.streamUrl,
              durationSec: data.track.durationSec || track.durationSec || 0,
              title: data.track.title,
              artist: data.track.artist,
            };
            setMatchedAudiusActive(true);
            await playHtml5Stream(data.track.streamUrl, {
              corsSafe: true,
              startSeconds,
              isLive: false,
            });
            return;
          }

          if (data.track.source === "youtube") {
            setResolvedYouTubeId(data.track.externalId);
            resolvedYouTubeIdRef.current = data.track.externalId;
            loadYouTubeAt(data.track.externalId, 0);
            return;
          }
          throw new Error("Resolved source is not directly playable.");
        } catch (err) {
          if (seq !== startSeqRef.current) return;
          setIsLoading(false);
          setIsPlaying(false);
          setPlaybackError(
            err instanceof Error ? err.message : "Could not resolve Spotify track stream."
          );
          return;
        }
      }

      if (track.source === "youtube") {
        // In Audio mode (or strict forceAudioOnly from Discover), first check track_match_cache / Audius
        if (forceAudioOnlyRef.current || playbackModeRef.current === "audio") {
          const match = await lookupAudiusMatch(track);
          if (seq !== startSeqRef.current) return;
          if (match) {
            matchedAudiusRef.current = match;
            setMatchedAudiusActive(true);
            try {
              await playHtml5Stream(match.streamUrl, {
                corsSafe: true,
                startSeconds,
                isLive: false,
              });
              return;
            } catch {
              // Fall back seamlessly to compliant YouTube IFrame player if Audius stream fails
              matchedAudiusRef.current = null;
              setMatchedAudiusActive(false);
            }
          }
        }

        // Play through YouTube IFrame API (compliant 200x200 dock in Audio/Discover mode, 16:9 widescreen in Releases Video mode)
        setResolvedYouTubeId(track.externalId);
        resolvedYouTubeIdRef.current = track.externalId;
        loadYouTubeAt(track.externalId, startSeconds > 0 ? startSeconds : 0);
        return;
      }

      try {
        let streamUrl = track.streamUrl;
        if (track.source === "upload") {
          streamUrl = await resolveUploadSignedUrl(track);
          if (seq !== startSeqRef.current) return;
        }
        if (!streamUrl) {
          throw new Error("No playable stream URL found for this track.");
        }

        // CRITICAL CORS SAFETY: Live Radio NEVER attaches to AudioContext!
        const corsSafe =
          !track.isLive &&
          track.source !== "radio" &&
          (track.source === "upload" || track.source === "audius" || streamUrl.startsWith("blob:"));

        await playHtml5Stream(streamUrl, {
          corsSafe,
          startSeconds,
          isLive: track.isLive,
        });
      } catch (err) {
        if (seq !== startSeqRef.current) return;
        setIsLoading(false);
        setIsPlaying(false);
        setPlaybackError(
          err instanceof Error ? err.message : "Playback failed. Click retry to try again."
        );
      }
    },
    [cancelCustomFade, logTrackPlay, lookupAudiusMatch, loadYouTubeAt, resolveUploadSignedUrl, playHtml5Stream]
  );

  useEffect(() => {
    startPlaybackRef.current = startPlayback;
  }, [startPlayback]);

  // Seamless mid-song Audio <-> Video mode toggle (NEVER drops timestamp!)
  const setPlaybackMode = useCallback(
    (mode: PlaybackMode) => {
      if (mode === "video" && forceAudioOnlyRef.current) return;
      if (mode === playbackModeRef.current) return;
      setPlaybackModeState(mode);
      playbackModeRef.current = mode;
      try {
        window.localStorage.setItem(PLAYBACK_MODE_STORAGE_KEY, mode);
      } catch {
        // ignore storage errors
      }

      const track = currentTrackRef.current;
      if (!track || (track.source !== "youtube" && !resolvedYouTubeIdRef.current)) return;
      const ytVideoId = track.source === "youtube" ? track.externalId : resolvedYouTubeIdRef.current!;

      // Case A: Currently on matched Audius HTML5 <audio> and switching to Video → hand off at exact timestamp
      if (mode === "video" && activeEngineRef.current === "html5" && audioRef.current) {
        const resumeSec = Math.max(0, audioRef.current.currentTime || currentTimeRef.current || 0);
        setIsLoading(true);
        setResolvedYouTubeId(ytVideoId);
        loadYouTubeAt(ytVideoId, resumeSec);
        return;
      }

      // Case B: Currently on YouTube IFrame and switching to Audio with cached Audius match → hand off cleanly
      if (
        mode === "audio" &&
        activeEngineRef.current === "youtube" &&
        matchedAudiusRef.current &&
        matchedAudiusRef.current.youtubeId === ytVideoId &&
        audioRef.current
      ) {
        const resumeSec = Math.max(0, currentTimeRef.current || 0);
        const match = matchedAudiusRef.current;
        ytControllerRef.current?.pause();
        setActiveAudioEngine("html5");
        activeEngineRef.current = "html5";
        setMatchedAudiusActive(true);
        const audio = audioRef.current;
        audio.src = match.streamUrl;
        audio.volume = volumeRef.current;
        audio.muted = isMutedRef.current;
        const seekOnReady = () => {
          try {
            audio.currentTime = resumeSec;
          } catch {
            // ignore
          }
          audio.removeEventListener("loadedmetadata", seekOnReady);
        };
        audio.addEventListener("loadedmetadata", seekOnReady);
        audio.play().catch(() => {
          setMatchedAudiusActive(false);
          loadYouTubeAt(ytVideoId, resumeSec);
        });
      }
      // Case C: Already playing on YouTube IFrame with no Audius match → YouTubeDock simply resizes CSS in place!
    },
    [loadYouTubeAt]
  );

  const openTrackInVideoMode = useCallback(() => {
    setForceAudioOnly(false);
    forceAudioOnlyRef.current = false;
    setTrackOrigin("releases");
    trackOriginRef.current = "releases";
    setPlaybackModeState("video");
    playbackModeRef.current = "video";
    try {
      window.localStorage.setItem(PLAYBACK_MODE_STORAGE_KEY, "video");
    } catch {
      // ignore
    }
    const track = currentTrackRef.current;
    if (track && (track.source === "youtube" || resolvedYouTubeIdRef.current)) {
      const ytId = track.source === "youtube" ? track.externalId : resolvedYouTubeIdRef.current!;
      if (activeEngineRef.current === "html5" && audioRef.current) {
        const resumeSec = Math.max(0, audioRef.current.currentTime || currentTimeRef.current || 0);
        loadYouTubeAt(ytId, resumeSec);
      }
    }
    setIsNowPlayingOpen(false);
    router.push("/releases");
  }, [loadYouTubeAt, router]);

  const playTrackAt = useCallback(
    async (
      track: UnifiedTrack,
      startSeconds: number,
      newQueue?: UnifiedTrack[],
      options?: PlayOptions
    ) => {
      const nextOrigin: PlaybackOrigin = options?.origin ?? "other";
      const nextForceAudio = Boolean(options?.forceAudioOnly);
      setTrackOrigin(nextOrigin);
      trackOriginRef.current = nextOrigin;
      setForceAudioOnly(nextForceAudio);
      forceAudioOnlyRef.current = nextForceAudio;

      if (newQueue && newQueue.length > 0) {
        const idx = newQueue.findIndex((t) => getTrackKey(t) === getTrackKey(track));
        setQueue(newQueue);
        setQueueIndex(idx >= 0 ? idx : 0);
      } else {
        const existingIdx = queueRef.current.findIndex(
          (t) => getTrackKey(t) === getTrackKey(track)
        );
        if (existingIdx >= 0) {
          setQueueIndex(existingIdx);
        } else {
          const nextQueue = [...queueRef.current];
          const insertAt = Math.max(0, queueIndexRef.current + 1);
          nextQueue.splice(insertAt, 0, track);
          setQueue(nextQueue);
          setQueueIndex(insertAt);
        }
      }
      await startPlayback(track, Math.max(0, startSeconds));
    },
    [startPlayback]
  );

  const playTrack = useCallback(
    async (track: UnifiedTrack, newQueue?: UnifiedTrack[], options?: PlayOptions) => {
      await playTrackAt(track, 0, newQueue, options);
    },
    [playTrackAt]
  );

  const playQueue = useCallback(
    async (
      tracks: UnifiedTrack[],
      startIndex = 0,
      shuffleStart = false,
      options?: PlayOptions
    ) => {
      if (tracks.length === 0) return;
      const nextOrigin: PlaybackOrigin = options?.origin ?? "other";
      const nextForceAudio = Boolean(options?.forceAudioOnly);
      setTrackOrigin(nextOrigin);
      trackOriginRef.current = nextOrigin;
      setForceAudioOnly(nextForceAudio);
      forceAudioOnlyRef.current = nextForceAudio;

      const ordered = [...tracks];
      let idx = Math.max(0, Math.min(startIndex, ordered.length - 1));
      if (shuffleStart) {
        for (let i = ordered.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
        }
        idx = 0;
        setShuffle(true);
      }
      setQueue(ordered);
      setQueueIndex(idx);
      await startPlayback(ordered[idx]);
    },
    [startPlayback]
  );

  const pause = useCallback(() => {
    if (activeEngineRef.current === "youtube") {
      ytControllerRef.current?.pause();
    } else {
      audioRef.current?.pause();
    }
    setIsPlaying(false);
  }, []);

  const togglePlay = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    if (activeEngineRef.current === "youtube") {
      if (isPlaying) {
        ytControllerRef.current?.pause();
        setIsPlaying(false);
      } else {
        ytControllerRef.current?.play();
        setIsPlaying(true);
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
    } else if (playbackError) {
      startPlayback(track);
    } else {
      audio.play().catch(() => {
        startPlayback(track);
      });
    }
  }, [isPlaying, playbackError, startPlayback]);

  const fetchSimilarRadioTracks = useCallback(
    async (seedTrack: UnifiedTrack, existingKeys: Set<string>): Promise<UnifiedTrack[]> => {
      const params = new URLSearchParams({
        track: seedTrack.title,
        artist: seedTrack.artist,
        query: `${seedTrack.title} ${seedTrack.artist}`.trim(),
        country: "IN",
      });
      const res = await fetch(`/api/similar?${params.toString()}`);
      if (!res.ok) return [];
      const data = (await res.json()) as SimilarResponse;
      const mapped: UnifiedTrack[] = [];

      for (const s of data.similarSongs || []) {
        const candidate: UnifiedTrack = s.track
          ? s.track
          : {
              id: `itunes:${s.id.replace(/[^a-zA-Z0-9_-]/g, "")}`,
              source: "audius",
              externalId: `itunes-${s.id.replace(/[^a-zA-Z0-9_-]/g, "")}`,
              title: s.title,
              artist: s.artist,
              album: s.album || "",
              thumbnailUrl: s.artworkUrl || null,
              durationSec: s.durationSec || 0,
              streamUrl: "",
              isLive: false,
              needsResolve: true,
              catalogSource: "itunes",
            };

        const key = getTrackKey(candidate);
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        mapped.push(candidate);
        if (mapped.length >= 10) break;
      }
      return mapped;
    },
    []
  );

  const startSongRadio = useCallback(
    async (
      seedTrack: UnifiedTrack,
      options?: PlayOptions & { playImmediately?: boolean }
    ) => {
      const nextOrigin: PlaybackOrigin = options?.origin ?? trackOriginRef.current ?? "discover";
      const nextForceAudio =
        typeof options?.forceAudioOnly === "boolean"
          ? options.forceAudioOnly
          : forceAudioOnlyRef.current;
      setTrackOrigin(nextOrigin);
      trackOriginRef.current = nextOrigin;
      setForceAudioOnly(nextForceAudio);
      forceAudioOnlyRef.current = nextForceAudio;

      const playImmediately = options?.playImmediately !== false;
      setRadioLoading(true);
      try {
        if (playImmediately) {
          setQueue([seedTrack]);
          setQueueIndex(0);
          void startPlayback(seedTrack);
        }

        const existingKeys = new Set<string>([getTrackKey(seedTrack)]);
        if (!playImmediately) {
          for (const qItem of queueRef.current) existingKeys.add(getTrackKey(qItem));
        }

        const related = await fetchSimilarRadioTracks(seedTrack, existingKeys);
        if (related.length === 0) {
          showToast("Couldn't find related tracks for Song Radio right now.", "info");
          return;
        }

        if (playImmediately) {
          setQueue((prev) => {
            const head = prev.length > 0 ? prev : [seedTrack];
            const seen = new Set(head.map(getTrackKey));
            const extra = related.filter((t) => !seen.has(getTrackKey(t)));
            return [...head, ...extra];
          });
        } else {
          setQueue((prev) => [...prev, ...related]);
        }
        showToast(`Song Radio: added ${related.length} similar tracks`, "success");
      } catch {
        showToast("Failed to load Song Radio tracks.", "error");
      } finally {
        setRadioLoading(false);
      }
    },
    [fetchSimilarRadioTracks, startPlayback, showToast]
  );

  const nextTrack = useCallback(() => {
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return;

    if (shuffleRef.current && q.length > 1) {
      let randIdx = idx;
      while (randIdx === idx) {
        randIdx = Math.floor(Math.random() * q.length);
      }
      setQueueIndex(randIdx);
      startPlayback(q[randIdx]);
      return;
    }

    const nextIdx = idx + 1;
    if (nextIdx < q.length) {
      setQueueIndex(nextIdx);
      startPlayback(q[nextIdx]);
    } else if (repeatRef.current === "all") {
      setQueueIndex(0);
      startPlayback(q[0]);
    } else if (
      autoplayRef.current &&
      currentTrackRef.current &&
      !currentTrackRef.current.isLive &&
      !autoplayFetchingRef.current
    ) {
      const seed = currentTrackRef.current;
      autoplayFetchingRef.current = true;
      setRadioLoading(true);
      const existingKeys = new Set(q.map(getTrackKey));
      fetchSimilarRadioTracks(seed, existingKeys)
        .then((related) => {
          if (related.length === 0) {
            setIsPlaying(false);
            return;
          }
          const appendIndex = queueRef.current.length;
          setQueue((prev) => [...prev, ...related]);
          setQueueIndex(appendIndex);
          showToast(`Autoplay: queued ${related.length} similar tracks`);
          void startPlayback(related[0]);
        })
        .catch(() => {
          setIsPlaying(false);
        })
        .finally(() => {
          autoplayFetchingRef.current = false;
          setRadioLoading(false);
        });
    } else {
      setIsPlaying(false);
    }
  }, [startPlayback, fetchSimilarRadioTracks, showToast]);

  const prevTrack = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return;
    if (currentTime > 3 && !track.isLive) {
      seekToRef.current(0);
      return;
    }
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return;
    const prevIdx = idx - 1 >= 0 ? idx - 1 : repeatRef.current === "all" ? q.length - 1 : 0;
    setQueueIndex(prevIdx);
    startPlayback(q[prevIdx]);
  }, [currentTime, startPlayback]);

  const seekTo = useCallback(
    (seconds: number) => {
      const track = currentTrackRef.current;
      if (!track || track.isLive) return;
      const dur = duration || track.durationSec || seconds;
      const clamped = Math.max(0, Math.min(seconds, dur));
      setCurrentTime(clamped);
      if (activeEngineRef.current === "youtube") {
        ytControllerRef.current?.seekTo(clamped);
      } else if (audioRef.current) {
        audioRef.current.currentTime = clamped;
        updateMediaPositionState(clamped, durationRef.current || track.durationSec || 0, true);
      }
    },
    [duration, updateMediaPositionState]
  );

  useEffect(() => {
    nextTrackRef.current = nextTrack;
    prevTrackRef.current = prevTrack;
    togglePlayRef.current = togglePlay;
    seekToRef.current = seekTo;
    pauseRef.current = pause;
  }, [nextTrack, prevTrack, togglePlay, seekTo, pause]);

  const setVolume = useCallback((vol: number) => {
    cancelCustomFade();
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    setIsMuted(clamped === 0);
    if (dspEngineRef.current?.isInitialized()) {
      dspEngineRef.current.setMasterVolume(clamped);
    }
    if (rawAudioRef.current) {
      rawAudioRef.current.volume = clamped;
      rawAudioRef.current.muted = clamped === 0;
    }
    if (dspARef.current) dspARef.current.muted = clamped === 0;
    if (dspBRef.current) dspBRef.current.muted = clamped === 0;
    ytControllerRef.current?.setVolume(Math.round(clamped * 100));
    ytControllerRef.current?.setMuted(clamped === 0);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // ignore
    }
  }, [cancelCustomFade]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    setIsMuted(nextMuted);
    for (const el of [dspARef.current, dspBRef.current, rawAudioRef.current]) {
      if (el) el.muted = nextMuted;
    }
    if (dspEngineRef.current?.isInitialized()) {
      dspEngineRef.current.setMasterVolume(nextMuted ? 0 : volumeRef.current);
    }
    ytControllerRef.current?.setMuted(nextMuted);
  }, []);

  const persistAudioFx = useCallback((patch: StoredAudioFx) => {
    try {
      const existing = window.localStorage.getItem(AUDIO_FX_STORAGE_KEY);
      const parsed = existing ? (JSON.parse(existing) as StoredAudioFx) : {};
      window.localStorage.setItem(AUDIO_FX_STORAGE_KEY, JSON.stringify({ ...parsed, ...patch }));
    } catch {
      // ignore
    }
  }, []);

  const setEqBand = useCallback(
    (index: number, gainDb: number) => {
      const clamped = Math.max(-12, Math.min(12, gainDb));
      setEqGains((prev) => {
        const next = [...prev] as EqGains;
        next[index] = clamped;
        eqGainsRef.current = next;
        dspEngineRef.current?.setEqGains(next);
        persistAudioFx({ eqGains: next, eqPreset: "custom" });
        return next;
      });
      setEqPresetState("custom");
    },
    [persistAudioFx]
  );

  const setEqPreset = useCallback(
    (preset: Exclude<EqPresetId, "custom">) => {
      const gains = [...EQ_PRESETS[preset].gains] as EqGains;
      setEqGains(gains);
      eqGainsRef.current = gains;
      setEqPresetState(preset);
      dspEngineRef.current?.setEqGains(gains);
      persistAudioFx({ eqGains: gains, eqPreset: preset });
    },
    [persistAudioFx]
  );

  const setPlaybackRate = useCallback(
    (rate: number) => {
      const clamped = Math.max(0.5, Math.min(2.0, rate));
      setPlaybackRateState(clamped);
      playbackRateRef.current = clamped;
      for (const el of [dspARef.current, dspBRef.current, rawAudioRef.current]) {
        if (el && !currentTrackRef.current?.isLive) {
          applyPlaybackRate(el, clamped, preservePitchRef.current);
        }
      }
      persistAudioFx({ playbackRate: clamped });
    },
    [persistAudioFx]
  );

  const setPreservePitch = useCallback(
    (preserve: boolean) => {
      setPreservePitchState(preserve);
      preservePitchRef.current = preserve;
      for (const el of [dspARef.current, dspBRef.current, rawAudioRef.current]) {
        if (el && !currentTrackRef.current?.isLive) {
          applyPlaybackRate(el, playbackRateRef.current, preserve);
        }
      }
      persistAudioFx({ preservePitch: preserve });
    },
    [persistAudioFx]
  );

  const setReverbMix = useCallback(
    (mix: number) => {
      const clamped = Math.max(0, Math.min(0.65, mix));
      setReverbMixState(clamped);
      reverbMixRef.current = clamped;
      dspEngineRef.current?.setReverbMix(clamped);
      persistAudioFx({ reverbMix: clamped });
    },
    [persistAudioFx]
  );

  const toggleSlowedReverb = useCallback(() => {
    const active =
      Math.abs(playbackRateRef.current - 0.85) < 0.01 &&
      !preservePitchRef.current &&
      reverbMixRef.current >= 0.3;

    if (active) {
      setPlaybackRate(1.0);
      setPreservePitch(true);
      setReverbMix(0);
      showToast("Slowed + Reverb turned off");
    } else {
      setPlaybackRate(0.85);
      setPreservePitch(false);
      setReverbMix(0.35);
      showToast("Slowed + Reverb enabled (0.85×, pitched + reverb)", "success");
    }
  }, [setPlaybackRate, setPreservePitch, setReverbMix, showToast]);

  const setCrossfadeSec = useCallback(
    (sec: CrossfadeOption) => {
      setCrossfadeSecState(sec);
      crossfadeSecRef.current = sec;
      persistAudioFx({ crossfadeSec: sec });
      showToast(sec === 0 ? "Crossfade turned off" : `Crossfade set to ${sec}s`, "success");
    },
    [persistAudioFx, showToast]
  );

  const setVisualizerEnabled = useCallback(
    (enabled: boolean) => {
      setVisualizerEnabledState(enabled);
      persistAudioFx({ visualizerEnabled: enabled });
    },
    [persistAudioFx]
  );

  const resetAudioFx = useCallback(() => {
    setEqPreset("flat");
    setPlaybackRate(1.0);
    setPreservePitch(true);
    setReverbMix(0);
    showToast("Audio FX reset to Flat");
  }, [setEqPreset, setPlaybackRate, setPreservePitch, setReverbMix, showToast]);

  const cycleABLoop = useCallback(() => {
    if (!currentTrackRef.current || currentTrackRef.current.isLive) return;
    const pos = Math.max(0, Math.round(currentTimeRef.current * 10) / 10);
    const a = loopARef.current;
    const b = loopBRef.current;

    if (a === null) {
      setLoopA(pos);
      loopARef.current = pos;
      showToast(`Loop point A set at ${Math.floor(pos / 60)}:${String(Math.floor(pos % 60)).padStart(2, "0")}`);
    } else if (b === null) {
      let start = a;
      let end = pos;
      if (Math.abs(end - start) < 0.5) {
        end = Math.min(durationRef.current || start + 5, start + 5);
      } else if (end < start) {
        [start, end] = [end, start];
      }
      setLoopA(start);
      setLoopB(end);
      loopARef.current = start;
      loopBRef.current = end;
      showToast("A–B section loop active");
    } else {
      setLoopA(null);
      setLoopB(null);
      loopARef.current = null;
      loopBRef.current = null;
      showToast("A–B loop cleared");
    }
  }, [showToast]);

  const clearABLoop = useCallback(() => {
    setLoopA(null);
    setLoopB(null);
    loopARef.current = null;
    loopBRef.current = null;
  }, []);

  const openAudioFx = useCallback(() => setIsAudioFxOpen(true), []);
  const closeAudioFx = useCallback(() => setIsAudioFxOpen(false), []);
  const openDeskMode = useCallback(() => setIsDeskModeOpen(true), []);
  const closeDeskMode = useCallback(() => setIsDeskModeOpen(false), []);

  const getFrequencyData = useCallback((target: Uint8Array<ArrayBuffer>): boolean => {
    if (!dspActiveRef.current || !dspEngineRef.current) return false;
    return dspEngineRef.current.getFrequencyData(target);
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((prev) => !prev), []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === "off" ? "all" : prev === "all" ? "one" : "off"));
  }, []);

  const toggleAutoplay = useCallback(() => {
    setAutoplay((prev) => {
      const next = !prev;
      autoplayRef.current = next;
      try {
        window.localStorage.setItem(AUTOPLAY_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      showToast(next ? "Infinite Autoplay enabled" : "Infinite Autoplay turned off");
      return next;
    });
  }, [showToast]);

  const toggleShowRemainingTime = useCallback(() => {
    setShowRemainingTime((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SHOW_REMAINING_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const setSleepTimer = useCallback(
    (mins: SleepTimerOption) => {
      setSleepTimerMinutes(mins);
      if (mins === 0) {
        setSleepTimerEndsAt(null);
        setSleepTimerRemainingSec(null);
        isFadingRef.current = false;
        setSleepFading(false);
        applyOutputVolume(isMutedRef.current ? 0 : volumeRef.current);
        showToast("Sleep timer turned off");
      } else {
        setSleepTimerEndsAt(Date.now() + mins * 60_000);
        setSleepTimerRemainingSec(mins * 60);
        showToast(`Sleep timer set for ${mins} min (with 30s fade)`, "success");
      }
    },
    [showToast, applyOutputVolume]
  );

  // Smart Sleep Timer with smooth 30-second fade-out & automatic original volume restore
  useEffect(() => {
    if (!sleepTimerEndsAt) return;
    const FADE_WINDOW_SEC = 30;
    const interval = window.setInterval(() => {
      const exactRemaining = (sleepTimerEndsAt - Date.now()) / 1000;
      const remaining = Math.ceil(exactRemaining);

      if (exactRemaining <= 0) {
        window.clearInterval(interval);
        setSleepTimerEndsAt(null);
        setSleepTimerRemainingSec(null);
        setSleepTimerMinutes(0);
        isFadingRef.current = false;
        setSleepFading(false);
        pauseRef.current();
        // Restore user's original volume immediately so the next play starts cleanly
        applyOutputVolume(isMutedRef.current ? 0 : volumeRef.current);
        showToast("Sleep timer finished — playback paused");
      } else {
        setSleepTimerRemainingSec(remaining);
        if (exactRemaining <= FADE_WINDOW_SEC && !isMutedRef.current) {
          if (!isFadingRef.current) {
            isFadingRef.current = true;
            setSleepFading(true);
          }
          const ratio = Math.max(0, exactRemaining / FADE_WINDOW_SEC);
          applyOutputVolume(volumeRef.current * ratio);
        }
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [sleepTimerEndsAt, applyOutputVolume, showToast]);

  const fadeOutAndPause = useCallback(
    (durationMs = 8000) => {
      if (!isPlayingRef.current) return;
      cancelCustomFade();
      const startVol = isMutedRef.current ? 0 : volumeRef.current;
      const startTime = Date.now();
      isFadingRef.current = true;
      setSleepFading(true);

      customFadeIntervalRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startTime;
        const ratio = Math.max(0, 1 - elapsed / durationMs);
        applyOutputVolume(startVol * ratio);
        if (ratio <= 0) {
          if (customFadeIntervalRef.current) {
            window.clearInterval(customFadeIntervalRef.current);
            customFadeIntervalRef.current = null;
          }
          isFadingRef.current = false;
          setSleepFading(false);
          pauseRef.current();
          applyOutputVolume(isMutedRef.current ? 0 : volumeRef.current);
        }
      }, 150);
    },
    [cancelCustomFade, applyOutputVolume]
  );

  const toggleStopAfterCurrent = useCallback(() => {
    setStopAfterCurrent((prev) => {
      const next = !prev;
      stopAfterCurrentRef.current = next;
      showToast(next ? "Will stop after current song" : "Stop after current song canceled");
      return next;
    });
  }, [showToast]);

  // Cross-Device Handoff ("Continue Listening") sync & Realtime channel
  const pushPlaybackState = useCallback(
    async (playingOverride?: boolean) => {
      if (!user || !currentTrackRef.current) return;
      const track = currentTrackRef.current;
      const positionSec = Math.max(0, Math.round(currentTimeRef.current * 10) / 10);
      const isNowPlaying =
        typeof playingOverride === "boolean" ? playingOverride : isPlayingRef.current;
      const nowIso = new Date().toISOString();
      const compactQueue = queueRef.current.slice(0, 50);

      const payload = {
        user_id: user.id,
        device_id: deviceIdRef.current,
        device_name: deviceNameRef.current,
        track,
        position_sec: positionSec,
        is_playing: isNowPlaying,
        queue: compactQueue,
        updated_at: nowIso,
      };

      void supabase
        .from("user_playback_state")
        .upsert(payload, { onConflict: "user_id" })
        .then(() => {});

      void handoffChannelRef.current?.send({
        type: "broadcast",
        event: "sync",
        payload,
      });
    },
    [user, supabase]
  );

  const considerRemoteState = useCallback(
    (raw: {
      device_id?: string;
      device_name?: string;
      track?: UnifiedTrack | null;
      position_sec?: number;
      is_playing?: boolean;
      queue?: UnifiedTrack[];
      updated_at?: string;
    }) => {
      if (!raw?.device_id || !raw.track || !raw.updated_at) return;
      if (raw.device_id === deviceIdRef.current) return;
      const ageMs = Date.now() - new Date(raw.updated_at).getTime();
      if (ageMs > 24 * 60 * 60 * 1000) return;
      const key = `${raw.device_id}:${raw.track.id}:${raw.updated_at}`;
      if (dismissedHandoffKeyRef.current === key) return;
      setHandoffOffer({
        deviceId: raw.device_id,
        deviceName: raw.device_name || "Another Device",
        track: raw.track,
        positionSec: Math.max(0, Number(raw.position_sec || 0)),
        isPlaying: Boolean(raw.is_playing),
        queue: Array.isArray(raw.queue) ? raw.queue : [raw.track],
        updatedAt: raw.updated_at,
      });
    },
    []
  );

  // Subscribe to per-user Realtime handoff + Presence channels + initial fetch
  useEffect(() => {
    if (!user) {
      const clearId = window.setTimeout(() => {
        setHandoffOffer(null);
        setActiveDevices([]);
      }, 0);
      return () => window.clearTimeout(clearId);
    }

    const fetchRemote = async () => {
      const { data } = await supabase
        .from("user_playback_state")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (data) considerRemoteState(data);
    };

    const fetchTimer = window.setTimeout(() => {
      void fetchRemote();
    }, 0);

    const channel = supabase
      .channel(`handoff:${user.id}`)
      .on("broadcast", { event: "sync" }, (msg) => {
        if (msg.payload) considerRemoteState(msg.payload);
      })
      .subscribe();
    handoffChannelRef.current = channel;

    const presenceChannel = supabase.channel(`presence:devices:${user.id}`, {
      config: { presence: { key: deviceIdRef.current || "device" } },
    });

    const syncPresenceList = () => {
      const state = presenceChannel.presenceState<ActiveDevicePresence>();
      const list: ActiveDevicePresence[] = [];
      const seen = new Set<string>();
      for (const entries of Object.values(state)) {
        const latest = entries[entries.length - 1];
        if (!latest?.deviceId || seen.has(latest.deviceId)) continue;
        seen.add(latest.deviceId);
        list.push(latest);
      }
      setActiveDevices(list);
    };

    presenceChannel
      .on("presence", { event: "sync" }, syncPresenceList)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void presenceChannel.track({
            deviceId: deviceIdRef.current,
            deviceName: deviceNameRef.current,
            trackId: currentTrackRef.current?.id,
            trackTitle: currentTrackRef.current?.title,
            trackArtist: currentTrackRef.current?.artist,
            isPlaying: isPlayingRef.current,
            positionSec: Math.round(currentTimeRef.current || 0),
            updatedAt: new Date().toISOString(),
          } satisfies ActiveDevicePresence);
        }
      });
    presenceChannelRef.current = presenceChannel;

    const onVisible = () => {
      if (!document.hidden) void fetchRemote();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearTimeout(fetchTimer);
      document.removeEventListener("visibilitychange", onVisible);
      handoffChannelRef.current = null;
      presenceChannelRef.current = null;
      void supabase.removeChannel(channel);
      void supabase.removeChannel(presenceChannel);
    };
  }, [user, supabase, considerRemoteState]);

  // Keep presence metadata fresh whenever track / playing changes
  useEffect(() => {
    if (!user || !presenceChannelRef.current) return;
    void presenceChannelRef.current.track({
      deviceId: deviceIdRef.current,
      deviceName: deviceNameRef.current,
      trackId: currentTrack?.id,
      trackTitle: currentTrack?.title,
      trackArtist: currentTrack?.artist,
      isPlaying,
      positionSec: Math.round(currentTimeRef.current || 0),
      updatedAt: new Date().toISOString(),
    } satisfies ActiveDevicePresence);
  }, [user, currentTrack, isPlaying]);

  const transferFromDevice = useCallback(
    async (device: ActiveDevicePresence) => {
      if (!user) return;
      if (device.deviceId === deviceIdRef.current) {
        showToast("Already playing on this device");
        return;
      }
      const { data } = await supabase
        .from("user_playback_state")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (data?.track) {
        const remoteTrack = data.track as UnifiedTrack;
        const remoteQueue =
          Array.isArray(data.queue) && data.queue.length > 0
            ? (data.queue as UnifiedTrack[])
            : [remoteTrack];
        const idx = remoteQueue.findIndex((t) => getTrackKey(t) === getTrackKey(remoteTrack));
        setQueue(remoteQueue);
        setQueueIndex(idx >= 0 ? idx : 0);
        await startPlaybackRef.current(remoteTrack, Math.max(0, Number(data.position_sec || 0)));
        showToast(`Transferred playback from ${device.deviceName}`, "success");
      } else {
        showToast(`No active track state saved by ${device.deviceName}`, "info");
      }
    },
    [user, supabase, showToast]
  );

  const selectAudioOutput = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const audio = audioRef.current;
    const mediaDevices =
      typeof navigator !== "undefined"
        ? (navigator.mediaDevices as ExtendedMediaDevices | undefined)
        : undefined;

    if (!audio || !mediaDevices?.selectAudioOutput || typeof audio.setSinkId !== "function") {
      return {
        ok: false,
        message: "Output device switching is not supported in this browser.",
      };
    }

    try {
      const selected = await mediaDevices.selectAudioOutput();
      await audio.setSinkId(selected.deviceId);
      const label = selected.label || "Selected Speaker";
      setCurrentOutputLabel(label);
      showToast(`Output switched to ${label}`, "success");
      return { ok: true, message: `Switched to ${label}` };
    } catch (err) {
      if (err && typeof err === "object" && (err as { name?: string }).name === "NotAllowedError") {
        return { ok: false, message: "Audio output selection was canceled." };
      }
      return { ok: false, message: "Couldn't switch audio output device." };
    }
  }, [showToast]);

  const promptRemotePlayback = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const audio = audioRef.current;
    if (!audio?.remote || typeof audio.remote.prompt !== "function") {
      return {
        ok: false,
        message: "Casting / Remote Playback is not supported on this browser or source.",
      };
    }
    try {
      await audio.remote.prompt();
      return { ok: true, message: "Cast dialog opened." };
    } catch (err) {
      if (err && typeof err === "object" && (err as { name?: string }).name === "NotFoundError") {
        return { ok: false, message: "No Cast-compatible devices found nearby." };
      }
      return { ok: false, message: "Remote playback unavailable for this stream." };
    }
  }, []);

  // Sync playback state every 10s while playing + immediately on pause / track change
  useEffect(() => {
    if (!user || !currentTrack) return;
    const syncTimer = window.setTimeout(() => {
      void pushPlaybackState(isPlaying);
    }, 250);

    if (!isPlaying) {
      return () => window.clearTimeout(syncTimer);
    }

    const interval = window.setInterval(() => {
      void pushPlaybackState(true);
    }, 10_000);

    return () => {
      window.clearTimeout(syncTimer);
      window.clearInterval(interval);
    };
  }, [user, currentTrack, isPlaying, pushPlaybackState]);

  const resumeHandoff = useCallback(async () => {
    if (!handoffOffer) return;
    const offer = handoffOffer;
    dismissedHandoffKeyRef.current = `${offer.deviceId}:${offer.track.id}:${offer.updatedAt}`;
    setHandoffOffer(null);
    const nextQueue = offer.queue.length > 0 ? offer.queue : [offer.track];
    const idx = nextQueue.findIndex((t) => getTrackKey(t) === getTrackKey(offer.track));
    setQueue(nextQueue);
    setQueueIndex(idx >= 0 ? idx : 0);
    await startPlaybackRef.current(offer.track, offer.positionSec);
  }, [handoffOffer]);

  const dismissHandoff = useCallback(() => {
    if (handoffOffer) {
      dismissedHandoffKeyRef.current = `${handoffOffer.deviceId}:${handoffOffer.track.id}:${handoffOffer.updatedAt}`;
    }
    setHandoffOffer(null);
  }, [handoffOffer]);

  const addToQueue = useCallback(
    (track: UnifiedTrack) => {
      setQueue((prev) => [...prev, track]);
      if (queueIndexRef.current === -1) {
        setQueueIndex(0);
      }
      showToast(`Added "${track.title}" to queue`);
    },
    [showToast]
  );

  const playNext = useCallback(
    (track: UnifiedTrack) => {
      setQueue((prev) => {
        if (prev.length === 0) return [track];
        const copy = [...prev];
        const insertAt = Math.min(copy.length, Math.max(0, queueIndexRef.current + 1));
        copy.splice(insertAt, 0, track);
        return copy;
      });
      showToast(`"${track.title}" will play next`);
    },
    [showToast]
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const copy = [...prev];
      copy.splice(index, 1);
      return copy;
    });
    setQueueIndex((prevIdx) => {
      if (index < prevIdx) return prevIdx - 1;
      if (index === prevIdx) return Math.min(prevIdx, Math.max(-1, queueRef.current.length - 2));
      return prevIdx;
    });
  }, []);

  const moveQueueItem = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const copy = [...prev];
      const [item] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, item);
      setQueueIndex((currIdx) => {
        if (currIdx === fromIndex) return toIndex;
        if (fromIndex < currIdx && toIndex >= currIdx) return currIdx - 1;
        if (fromIndex > currIdx && toIndex <= currIdx) return currIdx + 1;
        return currIdx;
      });
      return copy;
    });
  }, []);

  const clearQueue = useCallback(() => {
    const active = currentTrackRef.current;
    if (active) {
      setQueue([active]);
      setQueueIndex(0);
    } else {
      setQueue([]);
      setQueueIndex(-1);
    }
    showToast("Queue cleared");
  }, [showToast]);

  const openNowPlaying = useCallback((tab?: "lyrics" | "queue") => {
    if (tab) setNowPlayingTab(tab);
    setIsNowPlayingOpen(true);
  }, []);

  const closeNowPlaying = useCallback(() => setIsNowPlayingOpen(false), []);

  const toggleSidePanel = useCallback((tab: "queue" | "lyrics") => {
    setSidePanelTab((prev) => (prev === tab ? null : tab));
  }, []);

  const closeSidePanel = useCallback(() => setSidePanelTab(null), []);

  // YouTube bridge
  const registerYouTubeController = useCallback((ctrl: YouTubeController | null) => {
    ytControllerRef.current = ctrl;
    if (ctrl && pendingYouTubeRef.current) {
      const pending = pendingYouTubeRef.current;
      pendingYouTubeRef.current = null;
      ctrl.setVolume(Math.round((isMutedRef.current ? 0 : volumeRef.current) * 100));
      ctrl.loadVideo(pending.videoId, pending.startSeconds);
    }
  }, []);

  const reportYouTubeState = useCallback(
    (state: {
      playing?: boolean;
      loading?: boolean;
      ended?: boolean;
      currentTime?: number;
      duration?: number;
      error?: string | null;
    }) => {
      if (activeEngineRef.current !== "youtube") return;
      if (typeof state.playing === "boolean") setIsPlaying(state.playing);
      if (typeof state.loading === "boolean") setIsLoading(state.loading);
      if (typeof state.currentTime === "number") {
        const a = loopARef.current;
        const b = loopBRef.current;
        if (a !== null && b !== null && state.currentTime >= b && !currentTrackRef.current?.isLive) {
          ytControllerRef.current?.seekTo(a);
          setCurrentTime(a);
        } else {
          setCurrentTime(state.currentTime);
        }
      }
      if (typeof state.duration === "number" && state.duration > 0) setDuration(state.duration);
      if (state.error !== undefined) setPlaybackError(state.error);
      if (state.ended) {
        if (stopAfterCurrentRef.current) {
          stopAfterCurrentRef.current = false;
          setStopAfterCurrent(false);
          setIsPlaying(false);
          showToast("Stopped after current song");
          return;
        }
        if (repeatRef.current === "one") {
          ytControllerRef.current?.seekTo(0);
          ytControllerRef.current?.play();
        } else {
          nextTrackRef.current();
        }
      }
    },
    [showToast]
  );

  // Sync Lyrics lookup via LRCLIB proxy whenever current track changes
  useEffect(() => {
    let cancelled = false;
    const resetTimer = window.setTimeout(() => {
      if (!currentTrack || currentTrack.isLive) {
        setLyrics(null);
        setLyricsLoading(false);
        return;
      }

      setLyricsLoading(true);
      setLyrics(null);

      const params = new URLSearchParams({
        track: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || "",
        duration: String(Math.round(currentTrack.durationSec || 0)),
      });

      fetch(`/api/lyrics?${params.toString()}`)
        .then((res) => res.json())
        .then((data: LyricsResult) => {
          if (!cancelled) {
            setLyrics(data);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setLyrics({
              found: false,
              instrumental: false,
              syncedLyrics: null,
              plainLyrics: null,
              parsedLines: [],
            });
          }
        })
        .finally(() => {
          if (!cancelled) setLyricsLoading(false);
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(resetTimer);
    };
  }, [currentTrack]);

  // Background playback enforcement when user selects "denied" (visibilitychange + pagehide)
  useEffect(() => {
    const pauseIfDenied = () => {
      if (backgroundPlaybackRef.current === "denied" && isPlayingRef.current) {
        autoPausedByBgRef.current = true;
        pauseRef.current();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        pauseIfDenied();
      } else if (autoPausedByBgRef.current) {
        autoPausedByBgRef.current = false;
        showToast("Playback paused in background — Enable background play in Settings.");
      }
    };

    const onPageHide = () => {
      pauseIfDenied();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [showToast]);

  // Screen Wake Lock API lifecycle (acquires when playing + visible + enabled; releases automatically otherwise)
  useEffect(() => {
    let cancelled = false;

    const releaseLock = async () => {
      const sentinel = wakeLockSentinelRef.current;
      wakeLockSentinelRef.current = null;
      if (sentinel && !sentinel.released) {
        try {
          await sentinel.release();
        } catch {
          // Ignore release failures
        }
      }
      if (!cancelled) setWakeLockActive(false);
    };

    const acquireLock = async () => {
      if (!keepScreenAwakeRef.current || !isPlayingRef.current || document.hidden) return;
      if (!("wakeLock" in navigator) || typeof navigator.wakeLock?.request !== "function") return;
      if (wakeLockSentinelRef.current && !wakeLockSentinelRef.current.released) return;

      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release().catch(() => {});
          return;
        }
        wakeLockSentinelRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener("release", () => {
          if (wakeLockSentinelRef.current === sentinel) {
            wakeLockSentinelRef.current = null;
          }
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        // Browsers reject Wake Lock under low battery or missing visibility — fail silently
        if (!cancelled) setWakeLockActive(false);
      }
    };

    const syncId = window.setTimeout(() => {
      if (keepScreenAwake && isPlaying && !document.hidden) {
        void acquireLock();
      } else {
        void releaseLock();
      }
    }, 0);

    const onVisibility = () => {
      if (document.hidden) {
        void releaseLock();
      } else if (keepScreenAwakeRef.current && isPlayingRef.current) {
        void acquireLock();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(syncId);
      document.removeEventListener("visibilitychange", onVisibility);
      void releaseLock();
    };
  }, [keepScreenAwake, isPlaying]);

  // Browser Media Session API (keeps Android notification shade & lock-screen controls active)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    if (!currentTrack) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = "none";
      } catch {
        // ignore
      }
      return;
    }

    const artwork: MediaImage[] = [];
    if (currentTrack.thumbnailUrl) {
      artwork.push({ src: currentTrack.thumbnailUrl, sizes: "512x512" });
    }
    artwork.push(
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }
    );

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || "S-Musix",
        artwork,
      });
    } catch {
      // Ignore browsers with partial MediaMetadata support
    }

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Action unsupported on this platform
      }
    };

    // Idempotent transport handlers so duplicate lock-screen/headset events never invert state
    safeSetHandler("play", () => {
      if (!isPlayingRef.current) togglePlayRef.current();
    });
    safeSetHandler("pause", () => {
      pauseRef.current();
    });
    safeSetHandler("previoustrack", () => prevTrackRef.current());
    safeSetHandler("nexttrack", () => nextTrackRef.current());
    safeSetHandler("stop", () => {
      pauseRef.current();
      seekToRef.current(0);
    });
    safeSetHandler("seekto", (details) => {
      if (typeof details.seekTime === "number") seekToRef.current(details.seekTime);
    });
    safeSetHandler("seekbackward", (details) => {
      const offset = details.seekOffset || 10;
      seekToRef.current(Math.max(0, (audioRef.current?.currentTime || 0) - offset));
    });
    safeSetHandler("seekforward", (details) => {
      const offset = details.seekOffset || 10;
      seekToRef.current((audioRef.current?.currentTime || 0) + offset);
    });
  }, [currentTrack, activeAudioEngine]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = !currentTrack
        ? "none"
        : isPlaying
          ? "playing"
          : "paused";
    } catch {
      // ignore
    }
  }, [isPlaying, currentTrack]);

  // Desktop keyboard shortcuts (disabled inside form inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
          return;
        }
      }
      if (!currentTrackRef.current) return;

      switch (e.code) {
        case "Space":
          e.preventDefault();
          togglePlayRef.current();
          break;
        case "ArrowRight":
          e.preventDefault();
          seekToRef.current((currentTimeRef.current || 0) + 5);
          break;
        case "ArrowLeft":
          e.preventDefault();
          seekToRef.current(Math.max(0, (currentTimeRef.current || 0) - 5));
          break;
        case "KeyM":
          toggleMute();
          break;
        case "KeyN":
          nextTrackRef.current();
          break;
        case "KeyP":
          prevTrackRef.current();
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleMute]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      currentTrack,
      queue,
      queueIndex,
      isPlaying,
      isLoading,
      playbackError,
      currentTime,
      duration,
      volume,
      isMuted,
      shuffle,
      repeat,
      autoplay,
      radioLoading,
      showRemainingTime,
      playbackMode,
      activeAudioEngine,
      matchedAudiusActive,
      trackOrigin,
      forceAudioOnly,
      resolvedYouTubeId,
      backgroundPlayback,
      keepScreenAwake,
      wakeLockActive,
      wakeLockSupported,
      mediaSessionSupported,
      audioOutputSupported,
      remotePlaybackSupported,
      currentOutputLabel,
      isBgPermissionModalOpen,
      isSettingsOpen,
      sleepTimerMinutes,
      sleepTimerRemainingSec,
      sleepFading,
      stopAfterCurrent,
      handoffOffer,
      activeDevices,
      currentDeviceId,
      dspActive,
      eqGains,
      eqPreset,
      playbackRate,
      preservePitch,
      reverbMix,
      crossfadeSec,
      visualizerEnabled,
      loopA,
      loopB,
      isAudioFxOpen,
      isDeskModeOpen,
      isNowPlayingOpen,
      nowPlayingTab,
      sidePanelTab,
      accentRgb,
      lyrics,
      lyricsLoading,
      playTrack,
      playTrackAt,
      playQueue,
      openTrackInVideoMode,
      togglePlay,
      pause,
      nextTrack,
      prevTrack,
      seekTo,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      toggleAutoplay,
      toggleShowRemainingTime,
      startSongRadio,
      setPlaybackMode,
      setBackgroundPlayback,
      setKeepScreenAwake,
      closeBgPermissionModal,
      openSettings,
      closeSettings,
      setSleepTimer,
      toggleStopAfterCurrent,
      fadeOutAndPause,
      resumeHandoff,
      dismissHandoff,
      transferFromDevice,
      selectAudioOutput,
      promptRemotePlayback,
      setEqBand,
      setEqPreset,
      resetAudioFx,
      setPlaybackRate,
      setPreservePitch,
      setReverbMix,
      toggleSlowedReverb,
      setCrossfadeSec,
      setVisualizerEnabled,
      cycleABLoop,
      clearABLoop,
      openAudioFx,
      closeAudioFx,
      openDeskMode,
      closeDeskMode,
      getFrequencyData,
      addToQueue,
      playNext,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      openNowPlaying,
      closeNowPlaying,
      setNowPlayingTab,
      toggleSidePanel,
      closeSidePanel,
      registerYouTubeController,
      reportYouTubeState,
    }),
    [
      currentTrack,
      queue,
      queueIndex,
      isPlaying,
      isLoading,
      playbackError,
      currentTime,
      duration,
      volume,
      isMuted,
      shuffle,
      repeat,
      autoplay,
      radioLoading,
      showRemainingTime,
      playbackMode,
      activeAudioEngine,
      matchedAudiusActive,
      trackOrigin,
      forceAudioOnly,
      resolvedYouTubeId,
      backgroundPlayback,
      keepScreenAwake,
      wakeLockActive,
      wakeLockSupported,
      mediaSessionSupported,
      audioOutputSupported,
      remotePlaybackSupported,
      currentOutputLabel,
      isBgPermissionModalOpen,
      isSettingsOpen,
      sleepTimerMinutes,
      sleepTimerRemainingSec,
      sleepFading,
      stopAfterCurrent,
      handoffOffer,
      activeDevices,
      currentDeviceId,
      dspActive,
      eqGains,
      eqPreset,
      playbackRate,
      preservePitch,
      reverbMix,
      crossfadeSec,
      visualizerEnabled,
      loopA,
      loopB,
      isAudioFxOpen,
      isDeskModeOpen,
      isNowPlayingOpen,
      nowPlayingTab,
      sidePanelTab,
      accentRgb,
      lyrics,
      lyricsLoading,
      playTrack,
      playTrackAt,
      playQueue,
      openTrackInVideoMode,
      togglePlay,
      pause,
      nextTrack,
      prevTrack,
      seekTo,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      toggleAutoplay,
      toggleShowRemainingTime,
      startSongRadio,
      setPlaybackMode,
      setBackgroundPlayback,
      setKeepScreenAwake,
      closeBgPermissionModal,
      openSettings,
      closeSettings,
      setSleepTimer,
      toggleStopAfterCurrent,
      fadeOutAndPause,
      resumeHandoff,
      dismissHandoff,
      transferFromDevice,
      selectAudioOutput,
      promptRemotePlayback,
      setEqBand,
      setEqPreset,
      resetAudioFx,
      setPlaybackRate,
      setPreservePitch,
      setReverbMix,
      toggleSlowedReverb,
      setCrossfadeSec,
      setVisualizerEnabled,
      cycleABLoop,
      clearABLoop,
      openAudioFx,
      closeAudioFx,
      openDeskMode,
      closeDeskMode,
      getFrequencyData,
      addToQueue,
      playNext,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      openNowPlaying,
      closeNowPlaying,
      setNowPlayingTab,
      toggleSidePanel,
      closeSidePanel,
      registerYouTubeController,
      reportYouTubeState,
    ]
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside PlayerProvider");
  return ctx;
}
