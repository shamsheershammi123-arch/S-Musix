"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { getAmbientAudioEngine, type AmbientLayerId } from "@/lib/ambient-audio";

export type AmbientVolumes = Record<AmbientLayerId, number>;

interface AmbientContextValue {
  volumes: AmbientVolumes;
  masterMuted: boolean;
  activeCount: number;
  setLayerVolume: (id: AmbientLayerId, value: number) => void;
  toggleMasterMute: () => void;
  stopAll: () => void;
}

const AmbientContext = createContext<AmbientContextValue | null>(null);

const INITIAL_VOLUMES: AmbientVolumes = {
  rain: 0,
  brown: 0,
  fireplace: 0,
  cafe: 0,
};

export function AmbientProvider({ children }: { children: React.ReactNode }) {
  const [volumes, setVolumes] = useState<AmbientVolumes>(INITIAL_VOLUMES);
  const [masterMuted, setMasterMuted] = useState(false);

  const setLayerVolume = useCallback((id: AmbientLayerId, value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    getAmbientAudioEngine().setVolume(id, clamped);
    setVolumes((prev) => ({ ...prev, [id]: clamped }));
  }, []);

  const toggleMasterMute = useCallback(() => {
    setMasterMuted((prev) => {
      const next = !prev;
      getAmbientAudioEngine().setMuted(next);
      return next;
    });
  }, []);

  const stopAll = useCallback(() => {
    getAmbientAudioEngine().stopAll();
    setVolumes(INITIAL_VOLUMES);
  }, []);

  const activeCount = useMemo(
    () => Object.values(volumes).filter((v) => v > 0.001).length,
    [volumes]
  );

  const value = useMemo<AmbientContextValue>(
    () => ({
      volumes,
      masterMuted,
      activeCount,
      setLayerVolume,
      toggleMasterMute,
      stopAll,
    }),
    [volumes, masterMuted, activeCount, setLayerVolume, toggleMasterMute, stopAll]
  );

  return <AmbientContext.Provider value={value}>{children}</AmbientContext.Provider>;
}

export function useAmbient() {
  const ctx = useContext(AmbientContext);
  if (!ctx) throw new Error("useAmbient must be used inside AmbientProvider");
  return ctx;
}
