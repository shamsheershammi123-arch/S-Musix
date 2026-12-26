import type { EqPresetId } from "@/types/music";

export const EQ_BANDS = [
  { freq: 60, label: "60Hz", type: "lowshelf" as BiquadFilterType },
  { freq: 170, label: "170Hz", type: "peaking" as BiquadFilterType },
  { freq: 350, label: "350Hz", type: "peaking" as BiquadFilterType },
  { freq: 1000, label: "1kHz", type: "peaking" as BiquadFilterType },
  { freq: 3500, label: "3.5kHz", type: "peaking" as BiquadFilterType },
  { freq: 10000, label: "10kHz", type: "highshelf" as BiquadFilterType },
] as const;

export type EqGains = [number, number, number, number, number, number];

export const EQ_PRESETS: Record<Exclude<EqPresetId, "custom">, { label: string; gains: EqGains }> = {
  flat: { label: "Flat", gains: [0, 0, 0, 0, 0, 0] },
  "deep-bass": { label: "Deep Bass", gains: [6.5, 4.5, 1.5, -0.5, 0.5, 1.5] },
  "vocal-boost": { label: "Vocal Boost", gains: [-2, -1, 1.5, 4.5, 4, 1.5] },
  "lofi-warmth": { label: "Lo-Fi Warmth", gains: [3.5, 2.5, 1, -1, -3.5, -5.5] },
  acoustic: { label: "Acoustic", gains: [2.5, 1.5, 0.5, 2, 3.5, 3] },
  electronic: { label: "Electronic", gains: [5.5, 3, -1, 1, 3.5, 5] },
};

/**
 * Generates a procedural stereo decaying impulse response for Web Audio ConvolverNode
 * (zero external impulse audio files required).
 */
function createReverbImpulse(ctx: AudioContext, durationSec = 2.1, decay = 2.6): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      // Slight soft high-frequency damping feel using averaged white noise
      const noise = (Math.random() * 2 - 1) * 0.7 + (Math.random() * 2 - 1) * 0.3;
      channelData[i] = noise * env * 0.55;
    }
  }
  return buffer;
}

export class AudioDspEngine {
  private ctx: AudioContext | null = null;
  private deckGainA: GainNode | null = null;
  private deckGainB: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private attachedA: HTMLAudioElement | null = null;
  private attachedB: HTMLAudioElement | null = null;
  private currentGains: EqGains = [0, 0, 0, 0, 0, 0];
  private currentReverbMix = 0;
  private currentMasterVol = 0.85;

  public isInitialized(): boolean {
    return this.ctx !== null;
  }

  /**
   * Lazily initializes AudioContext and wires BOTH CORS-safe DSP decks (`crossOrigin="anonymous"`).
   * NEVER pass the raw Live Radio audio element into this method.
   */
  public ensureInitialized(deckA: HTMLAudioElement, deckB: HTMLAudioElement): boolean {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    }

    if (typeof window === "undefined") return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const sourceA = ctx.createMediaElementSource(deckA);
      const sourceB = ctx.createMediaElementSource(deckB);

      const deckGainA = ctx.createGain();
      const deckGainB = ctx.createGain();
      deckGainA.gain.value = 1;
      deckGainB.gain.value = 0;

      sourceA.connect(deckGainA);
      sourceB.connect(deckGainB);

      // 6-band EQ filter chain
      const filters = EQ_BANDS.map((band, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = band.freq;
        if (band.type === "peaking") filter.Q.value = 1.1;
        filter.gain.value = this.currentGains[idx] ?? 0;
        return filter;
      });

      deckGainA.connect(filters[0]);
      deckGainB.connect(filters[0]);
      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }

      const eqOut = filters[filters.length - 1];

      // Dry / Wet synthesized Convolver reverb stage
      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const convolver = ctx.createConvolver();
      convolver.buffer = createReverbImpulse(ctx, 2.1, 2.6);

      const clampedMix = Math.max(0, Math.min(0.65, this.currentReverbMix));
      dryGain.gain.value = 1 - clampedMix * 0.45;
      wetGain.gain.value = clampedMix;

      eqOut.connect(dryGain);
      eqOut.connect(convolver);
      convolver.connect(wetGain);

      // Shared AnalyserNode & Master Gain
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.82;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.currentMasterVol;

      dryGain.connect(analyser);
      wetGain.connect(analyser);
      analyser.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.deckGainA = deckGainA;
      this.deckGainB = deckGainB;
      this.eqFilters = filters;
      this.dryGain = dryGain;
      this.wetGain = wetGain;
      this.convolver = convolver;
      this.analyser = analyser;
      this.masterGain = masterGain;
      this.attachedA = deckA;
      this.attachedB = deckB;

      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      return true;
    } catch (err) {
      console.error("[AudioDspEngine] Initialization failed:", err);
      return false;
    }
  }

  public resume(): void {
    if (this.ctx?.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
  }

  public setEqGains(gains: EqGains): void {
    this.currentGains = gains;
    if (!this.ctx || this.eqFilters.length === 0) return;
    const now = this.ctx.currentTime;
    this.eqFilters.forEach((filter, idx) => {
      filter.gain.setTargetAtTime(gains[idx] ?? 0, now, 0.04);
    });
  }

  public setReverbMix(mix: number): void {
    const clamped = Math.max(0, Math.min(0.65, mix));
    this.currentReverbMix = clamped;
    if (!this.ctx || !this.dryGain || !this.wetGain) return;
    const now = this.ctx.currentTime;
    this.dryGain.gain.setTargetAtTime(1 - clamped * 0.45, now, 0.05);
    this.wetGain.gain.setTargetAtTime(clamped, now, 0.05);
  }

  public setMasterVolume(linearVol: number): void {
    const clamped = Math.max(0, Math.min(1, linearVol));
    this.currentMasterVol = clamped;
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.03);
  }

  public setDeckGainsImmediate(gainA: number, gainB: number): void {
    if (!this.ctx || !this.deckGainA || !this.deckGainB) return;
    const now = this.ctx.currentTime;
    this.deckGainA.gain.cancelScheduledValues(now);
    this.deckGainB.gain.cancelScheduledValues(now);
    this.deckGainA.gain.setValueAtTime(Math.max(0, Math.min(1, gainA)), now);
    this.deckGainB.gain.setValueAtTime(Math.max(0, Math.min(1, gainB)), now);
  }

  public rampCrossfade(incomingDeck: "A" | "B", durationSec: number): void {
    if (!this.ctx || !this.deckGainA || !this.deckGainB) return;
    const now = this.ctx.currentTime;
    const fadeIn = incomingDeck === "A" ? this.deckGainA : this.deckGainB;
    const fadeOut = incomingDeck === "A" ? this.deckGainB : this.deckGainA;

    fadeIn.gain.cancelScheduledValues(now);
    fadeOut.gain.cancelScheduledValues(now);
    fadeIn.gain.setValueAtTime(0, now);
    fadeIn.gain.linearRampToValueAtTime(1, now + durationSec);
    fadeOut.gain.setValueAtTime(fadeOut.gain.value, now);
    fadeOut.gain.linearRampToValueAtTime(0, now + durationSec);
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser || !this.ctx || this.ctx.state !== "running") return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  public dispose(): void {
    try {
      this.convolver?.disconnect();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.deckGainA = null;
    this.deckGainB = null;
    this.eqFilters = [];
    this.dryGain = null;
    this.wetGain = null;
    this.convolver = null;
    this.analyser = null;
    this.masterGain = null;
    this.attachedA = null;
    this.attachedB = null;
  }

  public matchesElements(a: HTMLAudioElement, b: HTMLAudioElement): boolean {
    return this.attachedA === a && this.attachedB === b;
  }
}

export function applyPlaybackRate(
  audio: HTMLAudioElement,
  rate: number,
  preservePitch: boolean
): void {
  const clamped = Math.max(0.5, Math.min(2.0, rate));
  audio.playbackRate = clamped;
  const extended = audio as HTMLAudioElement & {
    preservesPitch?: boolean;
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  try {
    extended.preservesPitch = preservePitch;
    extended.mozPreservesPitch = preservePitch;
    extended.webkitPreservesPitch = preservePitch;
  } catch {
    // ignore unsupported browsers
  }
}
