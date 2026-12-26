export type AmbientLayerId = "rain" | "brown" | "fireplace" | "cafe";

interface LayerNodes {
  gain: GainNode;
  cleanup: () => void;
}

/**
 * Pure Web Audio API ambient sound synthesizer (zero external audio files).
 * Layers cleanly underneath HTML5 <audio> and YouTube playback.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private layers = new Map<AmbientLayerId, LayerNodes>();
  private volumes: Record<AmbientLayerId, number> = {
    rain: 0,
    brown: 0,
    fireplace: 0,
    cafe: 0,
  };
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 1;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, type: "pink" | "brown" | "crackle", seconds = 4): AudioBuffer {
    const length = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const output = buffer.getChannelData(0);

    if (type === "pink") {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
        b6 = white * 0.115926;
      }
    } else if (type === "brown") {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = output[i];
        output[i] *= 2.4;
      }
    } else {
      // Sparse sharp impulses + subtle embers for fireplace crackle
      let last = 0;
      for (let i = 0; i < length; i++) {
        const rand = Math.random();
        if (rand > 0.9992) {
          output[i] = (Math.random() * 2 - 1) * (0.4 + Math.random() * 0.6);
        } else if (rand > 0.996) {
          output[i] = (Math.random() * 2 - 1) * 0.14;
        } else {
          last = (last + 0.015 * (Math.random() * 2 - 1)) / 1.015;
          output[i] = last * 0.45;
        }
      }
    }
    return buffer;
  }

  private startLayer(id: AmbientLayerId) {
    if (this.layers.has(id)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const layerGain = ctx.createGain();
    layerGain.gain.value = 0;
    layerGain.connect(this.masterGain);

    const stoppers: Array<() => void> = [];

    if (id === "rain") {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, "pink", 4);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 260;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2800;

      // Subtle slow rainfall swell
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 350;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start();

      src.connect(hp);
      hp.connect(lp);
      lp.connect(layerGain);
      src.start();

      stoppers.push(() => {
        try { src.stop(); } catch { /* ignore */ }
        try { lfo.stop(); } catch { /* ignore */ }
        src.disconnect();
        lfo.disconnect();
        hp.disconnect();
        lp.disconnect();
      });
    } else if (id === "brown") {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, "brown", 5);
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 420;

      src.connect(lp);
      lp.connect(layerGain);
      src.start();

      stoppers.push(() => {
        try { src.stop(); } catch { /* ignore */ }
        src.disconnect();
        lp.disconnect();
      });
    } else if (id === "fireplace") {
      // Layer A: deep warm hearth rumble
      const rumble = ctx.createBufferSource();
      rumble.buffer = this.createNoiseBuffer(ctx, "brown", 4);
      rumble.loop = true;
      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = "lowpass";
      rumbleFilter.frequency.value = 220;
      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.55;
      rumble.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumbleGain.connect(layerGain);
      rumble.start();

      // Layer B: crisp crackling embers
      const crackle = ctx.createBufferSource();
      crackle.buffer = this.createNoiseBuffer(ctx, "crackle", 4);
      crackle.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2400;
      bp.Q.value = 0.9;
      const crackleGain = ctx.createGain();
      crackleGain.gain.value = 0.9;
      crackle.connect(bp);
      bp.connect(crackleGain);
      crackleGain.connect(layerGain);
      crackle.start();

      stoppers.push(() => {
        try { rumble.stop(); } catch { /* ignore */ }
        try { crackle.stop(); } catch { /* ignore */ }
        rumble.disconnect();
        crackle.disconnect();
        rumbleFilter.disconnect();
        bp.disconnect();
        rumbleGain.disconnect();
        crackleGain.disconnect();
      });
    } else {
      // Warm Cafe Drone: gentle detuned harmonic pad + soft filtered room murmur
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = "sine";
      osc2.type = "triangle";
      osc1.frequency.value = 110; // A2
      osc2.frequency.value = 164.81; // E3 (warm fifth)

      const padFilter = ctx.createBiquadFilter();
      padFilter.type = "lowpass";
      padFilter.frequency.value = 340;
      const padGain = ctx.createGain();
      padGain.gain.value = 0.14;

      osc1.connect(padFilter);
      osc2.connect(padFilter);
      padFilter.connect(padGain);
      padGain.connect(layerGain);
      osc1.start();
      osc2.start();

      // Soft murmur
      const murmur = ctx.createBufferSource();
      murmur.buffer = this.createNoiseBuffer(ctx, "pink", 5);
      murmur.loop = true;
      const mFilter = ctx.createBiquadFilter();
      mFilter.type = "bandpass";
      mFilter.frequency.value = 620;
      mFilter.Q.value = 0.7;
      const mGain = ctx.createGain();
      mGain.gain.value = 0.35;
      murmur.connect(mFilter);
      mFilter.connect(mGain);
      mGain.connect(layerGain);
      murmur.start();

      stoppers.push(() => {
        try { osc1.stop(); } catch { /* ignore */ }
        try { osc2.stop(); } catch { /* ignore */ }
        try { murmur.stop(); } catch { /* ignore */ }
        osc1.disconnect();
        osc2.disconnect();
        murmur.disconnect();
        padFilter.disconnect();
        mFilter.disconnect();
        padGain.disconnect();
        mGain.disconnect();
      });
    }

    this.layers.set(id, {
      gain: layerGain,
      cleanup: () => {
        stoppers.forEach((fn) => fn());
        layerGain.disconnect();
      },
    });
  }

  private stopLayer(id: AmbientLayerId) {
    const node = this.layers.get(id);
    if (!node) return;
    this.layers.delete(id);
    if (this.ctx) {
      node.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      window.setTimeout(() => node.cleanup(), 220);
    } else {
      node.cleanup();
    }
  }

  setVolume(id: AmbientLayerId, value: number) {
    const clamped = Math.max(0, Math.min(1, value));
    this.volumes[id] = clamped;

    if (clamped <= 0.001) {
      this.stopLayer(id);
      return;
    }

    this.startLayer(id);
    const node = this.layers.get(id);
    if (node && this.ctx) {
      // Scale smoothly to comfortable background level underneath music
      const scaled = clamped * 0.65;
      node.gain.gain.setTargetAtTime(scaled, this.ctx.currentTime, 0.08);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.06);
    }
  }

  stopAll() {
    (["rain", "brown", "fireplace", "cafe"] as AmbientLayerId[]).forEach((id) => {
      this.volumes[id] = 0;
      this.stopLayer(id);
    });
  }
}

let singleton: AmbientAudioEngine | null = null;
export function getAmbientAudioEngine(): AmbientAudioEngine {
  if (!singleton) {
    singleton = new AmbientAudioEngine();
  }
  return singleton;
}
