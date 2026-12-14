import type { SoundscapePreset } from '../shared/types';

/**
 * Persistent Web Audio synthesizer with 3 genuinely distinct acoustic worlds:
 * 1. 'wind-kalimba': Airy canyon wind rush (bandpass pink noise) + woody plucked Kalimba notes (no drone).
 * 2. 'rain-harp': Crisp rainfall texture + live randomized pond water-droplet plinks + cascading Celtic Harp chords.
 * 3. 'celestial-hum': Zero wind/rain noise — pure warm detuned Tibetan singing-bowl choir with slow LFO bloom + long resonant bells.
 *
 * Every preset couples its timbre directly to live breathing altitude.
 */
export class WindAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Layer 1: Airy canyon wind (bandpass pink noise)
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Layer 2: Crisp evening rain (highpass white/pink rain texture)
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private dropletInterval: number | null = null;

  // Layer 3: Lush detuned singing-bowl / celestial choir pad
  private choirFilter: BiquadFilterNode | null = null;
  private choirGain: GainNode | null = null;

  private muted = false;
  private started = false;
  private active = false;
  private preset: SoundscapePreset = 'wind-kalimba';
  private chimeIndex = 0;
  private previewInterval: number | null = null;

  private readonly kalimbaScale = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];
  private readonly harpScale = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
  private readonly bowlScale = [261.63, 329.63, 392.0, 493.88, 523.25];

  setPreset(preset: SoundscapePreset): void {
    this.preset = preset;
    this.applyLayerMix();
  }

  getPreset(): SoundscapePreset {
    return this.preset;
  }

  private applyLayerMix(): void {
    if (!this.ctx || !this.windGain || !this.rainGain || !this.choirGain) return;
    const now = this.ctx.currentTime;

    if (this.preset === 'wind-kalimba') {
      // Crisp airy canyon wind ONLY (no rain, no heavy choir)
      this.windGain.gain.setTargetAtTime(0.36, now, 0.2);
      this.rainGain.gain.setTargetAtTime(0.0001, now, 0.2);
      this.choirGain.gain.setTargetAtTime(0.015, now, 0.2);
      this.stopDroplets();
    } else if (this.preset === 'rain-harp') {
      // Distinct crisp rain hiss + randomized pond water droplets!
      this.windGain.gain.setTargetAtTime(0.0001, now, 0.2);
      this.rainGain.gain.setTargetAtTime(0.24, now, 0.2);
      this.choirGain.gain.setTargetAtTime(0.0001, now, 0.2);
      if (this.active) this.startDroplets();
    } else {
      // Celestial Hum: ZERO wind/rain noise — pure warm resonant Tibetan bowl choir!
      this.windGain.gain.setTargetAtTime(0.0001, now, 0.2);
      this.rainGain.gain.setTargetAtTime(0.0001, now, 0.2);
      this.choirGain.gain.setTargetAtTime(0.20, now, 0.25);
      this.stopDroplets();
    }
  }

  private startDroplets(): void {
    if (this.dropletInterval !== null) return;
    this.dropletInterval = window.setInterval(() => {
      if (!this.ctx || !this.masterGain || this.muted || !this.active || this.preset !== 'rain-harp') return;
      if (Math.random() > 0.65) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const baseFreq = 950 + Math.random() * 1400;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      // Classic upward pitch-chirp of a falling raindrop hitting water!
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.065);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.045, now + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.09);
    }, 280);
  }

  private stopDroplets(): void {
    if (this.dropletInterval !== null) {
      window.clearInterval(this.dropletInterval);
      this.dropletInterval = null;
    }
  }

  start(): void {
    this.active = true;
    if (this.started) {
      if (this.ctx && this.masterGain) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
        this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.48, this.ctx.currentTime, 0.12);
      }
      this.applyLayerMix();
      return;
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0.0001 : 0.48;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. Pink noise buffer for warm canyon wind
    const bufLen = ctx.sampleRate * 3;
    const pinkBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const pinkData = pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufLen; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pinkData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.04;
      b6 = w * 0.115926;
    }

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = pinkBuf;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0001;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // 2. Crisp white-noise rain texture buffer
    const rainBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const rainData = rainBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      rainData[i] = (Math.random() * 2 - 1) * 0.12;
    }
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = rainBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 2400;
    rainFilter.Q.value = 0.5;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainSrc.start();
    this.rainFilter = rainFilter;
    this.rainGain = rainGain;

    // 3. Lush detuned Tibetan Singing Bowl / Celestial Choir (Cmaj9 warm shimmer)
    const choirGain = ctx.createGain();
    choirGain.gain.value = 0.0001;
    const choirFilter = ctx.createBiquadFilter();
    choirFilter.type = 'lowpass';
    choirFilter.frequency.value = 440;
    choirFilter.connect(choirGain);
    choirGain.connect(master);
    this.choirFilter = choirFilter;
    this.choirGain = choirGain;

    const choirVoices: Array<{ freq: number; type: OscillatorType; detune: number; amp: number }> = [
      { freq: 130.81, type: 'sine', detune: -4, amp: 0.35 },
      { freq: 130.81, type: 'triangle', detune: +5, amp: 0.18 },
      { freq: 196.0, type: 'sine', detune: +3, amp: 0.25 },
      { freq: 246.94, type: 'sine', detune: -3, amp: 0.16 },
      { freq: 293.66, type: 'sine', detune: +6, amp: 0.14 },
    ];
    for (const v of choirVoices) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = v.type;
      osc.frequency.value = v.freq;
      osc.detune.value = v.detune;
      g.gain.value = v.amp;
      osc.connect(g);
      g.connect(choirFilter);
      osc.start();
    }

    this.started = true;
    this.applyLayerMix();
  }

  updateFlight(altitudeNorm: number, liftVelocity: number, bank: number): void {
    if (!this.ctx || !this.windFilter || !this.rainFilter || !this.choirFilter) return;
    const now = this.ctx.currentTime;
    const clampedAlt = Math.max(0, Math.min(1, altitudeNorm));
    const bankLift = Math.abs(bank) * 110;

    if (this.preset === 'wind-kalimba') {
      const freq = 240 + clampedAlt * 520 + Math.max(0, liftVelocity) * 140 + bankLift;
      this.windFilter.frequency.setTargetAtTime(freq, now, 0.18);
    } else if (this.preset === 'rain-harp') {
      const rainFreq = 1600 + clampedAlt * 1800 + Math.max(0, liftVelocity) * 300;
      this.rainFilter.frequency.setTargetAtTime(rainFreq, now, 0.2);
    } else {
      const bowlCutoff = 220 + clampedAlt * 620 + Math.max(0, liftVelocity) * 160;
      this.choirFilter.frequency.setTargetAtTime(bowlCutoff, now, 0.22);
    }
  }

  playChime(lanternsLitCount = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (this.preset === 'wind-kalimba') {
      // Plucked woody Kalimba thumb-piano note (sharp percussive attack, short warm wood decay)
      const freq = this.kalimbaScale[this.chimeIndex % this.kalimbaScale.length];
      const osc = this.ctx.createOscillator();
      const click = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const clickEnv = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      click.type = 'triangle';
      click.frequency.setValueAtTime(freq * 3.0, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.32, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

      clickEnv.gain.setValueAtTime(0.0001, now);
      clickEnv.gain.linearRampToValueAtTime(0.14, now + 0.004);
      clickEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

      osc.connect(env);
      click.connect(clickEnv);
      env.connect(this.masterGain);
      clickEnv.connect(this.masterGain);

      osc.start(now);
      click.start(now);
      osc.stop(now + 1.0);
      click.stop(now + 0.08);
    } else if (this.preset === 'rain-harp') {
      // Cascading 3-note Celtic Harp arpeggio
      const count = Math.min(4, Math.max(2, lanternsLitCount + 1));
      for (let i = 0; i < count; i++) {
        const freq = this.harpScale[(this.chimeIndex + i) % this.harpScale.length];
        const t = now + i * 0.075;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.2, t + 0.015);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 1.65);
        osc.connect(env);
        env.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 1.7);
      }
    } else {
      // Deep Tibetan Singing Bowl bell (fundamental + inharmonic metallic overtone, 3.2s sustain)
      const freq = this.bowlScale[this.chimeIndex % this.bowlScale.length];
      for (const [mult, amp, dur] of [
        [1.0, 0.22, 3.2],
        [2.76, 0.07, 2.1],
      ]) {
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * mult, now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(amp, now + 0.04);
        env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(env);
        env.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + dur + 0.05);
      }
    }

    this.chimeIndex = (this.chimeIndex + 1) % 12;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.48, this.ctx.currentTime, 0.08);
    }
  }

  startPreview(preset: SoundscapePreset): void {
    this.stopPreviewLoop();
    this.muted = false;
    this.setPreset(preset);
    this.start();
    this.updateFlight(0.58, 0.25, 0);
    window.setTimeout(() => this.playChime(2), 180);
    this.previewInterval = window.setInterval(() => {
      this.playChime(1);
    }, 3400);
  }

  private stopPreviewLoop(): void {
    if (this.previewInterval !== null) {
      window.clearInterval(this.previewInterval);
      this.previewInterval = null;
    }
  }

  pause(): void {
    this.active = false;
    this.stopPreviewLoop();
    this.stopDroplets();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.06);
    window.setTimeout(() => {
      if (!this.active && this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    }, 240);
  }

  dispose(): void {
    this.active = false;
    this.stopPreviewLoop();
    this.stopDroplets();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.started = false;
  }
}
