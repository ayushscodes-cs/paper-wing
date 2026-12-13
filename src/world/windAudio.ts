import type { SoundscapePreset } from '../shared/types';

/**
 * Persistent Web Audio synthesizer for Paper Wing with 3 bio-adaptive presets:
 * - 'wind-kalimba': filtered pink-noise canyon wind + warm fifth drone + kalimba chimes
 * - 'rain-harp': soft high-register rain shimmer + warm low pad + harp arpeggio chimes
 * - 'celestial-hum': lush breathing harmonic chord drone + crystal bell chimes
 *
 * Every preset couples its filter cutoff directly to live chest breathing altitude.
 * Zero external audio files, zero copyright risks, zero audio node dropouts.
 */
export class WindAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padGain: GainNode | null = null;
  private padOscs: OscillatorNode[] = [];
  private muted = false;
  private started = false;
  private preset: SoundscapePreset = 'wind-kalimba';
  private chimeIndex = 0;

  private readonly chimeScales: Record<SoundscapePreset, number[]> = {
    'wind-kalimba': [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66], // D-major pentatonic
    'rain-harp': [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5], // C-major pentatonic
    'celestial-hum': [392.0, 440.0, 523.25, 587.33, 659.25, 783.99], // Warm open crystal bells
  };

  setPreset(preset: SoundscapePreset): void {
    this.preset = preset;
    this.applyPresetTuning();
  }

  getPreset(): SoundscapePreset {
    return this.preset;
  }

  private applyPresetTuning(): void {
    if (!this.ctx || !this.noiseFilter || !this.noiseGain || !this.padFilter || !this.padGain) return;
    const now = this.ctx.currentTime;

    if (this.preset === 'wind-kalimba') {
      this.noiseFilter.type = 'bandpass';
      this.noiseFilter.Q.setTargetAtTime(1.2, now, 0.2);
      this.noiseGain.gain.setTargetAtTime(0.28, now, 0.25);
      this.padGain.gain.setTargetAtTime(0.065, now, 0.25);
      const freqs = [146.83, 220.0, 293.66];
      this.padOscs.forEach((o, i) => o.frequency.setTargetAtTime(freqs[i] ?? 220, now, 0.3));
    } else if (this.preset === 'rain-harp') {
      this.noiseFilter.type = 'bandpass';
      this.noiseFilter.Q.setTargetAtTime(0.55, now, 0.2);
      this.noiseGain.gain.setTargetAtTime(0.22, now, 0.25);
      this.padGain.gain.setTargetAtTime(0.055, now, 0.25);
      const freqs = [130.81, 196.0, 261.63];
      this.padOscs.forEach((o, i) => o.frequency.setTargetAtTime(freqs[i] ?? 196, now, 0.3));
    } else {
      // celestial-hum: whisper-soft air, rich warm breathing chord pad
      this.noiseFilter.type = 'lowpass';
      this.noiseFilter.Q.setTargetAtTime(0.7, now, 0.2);
      this.noiseGain.gain.setTargetAtTime(0.08, now, 0.25);
      this.padGain.gain.setTargetAtTime(0.115, now, 0.25);
      const freqs = [130.81, 196.0, 293.66];
      this.padOscs.forEach((o, i) => o.frequency.setTargetAtTime(freqs[i] ?? 196, now, 0.3));
    }
  }

  start(): void {
    if (this.started) {
      if (this.ctx && this.masterGain) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
        this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.42, this.ctx.currentTime, 0.12);
      }
      this.applyPresetTuning();
      return;
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0.0001 : 0.42;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. Pink-noise buffer (3s looped)
    const bufferSize = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
      b6 = white * 0.115926;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 380;
    noiseFilter.Q.value = 1.2;
    this.noiseFilter = noiseFilter;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.28;
    this.noiseGain = noiseGain;

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    noiseSrc.start();

    // 2. Warm breathing harmonic chord pad
    const padGain = ctx.createGain();
    padGain.gain.value = 0.065;
    padGain.connect(master);
    this.padGain = padGain;

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 420;
    padFilter.connect(padGain);
    this.padFilter = padFilter;

    this.padOscs = [];
    for (const freq of [146.83, 220.0, 293.66]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(padFilter);
      osc.start();
      this.padOscs.push(osc);
    }

    this.started = true;
    this.applyPresetTuning();
  }

  updateFlight(altitudeNorm: number, liftVelocity: number, bank: number): void {
    if (!this.ctx || !this.noiseFilter || !this.noiseGain || !this.padFilter || !this.padGain) return;
    const now = this.ctx.currentTime;
    const clampedAlt = Math.max(0, Math.min(1, altitudeNorm));
    const bankSpeed = Math.abs(bank) * 110;

    if (this.preset === 'rain-harp') {
      const rainFreq = 1100 + clampedAlt * 1200 + Math.max(0, liftVelocity) * 260;
      this.noiseFilter.frequency.setTargetAtTime(rainFreq, now, 0.2);
      this.padFilter.frequency.setTargetAtTime(300 + clampedAlt * 380, now, 0.25);
    } else if (this.preset === 'celestial-hum') {
      this.noiseFilter.frequency.setTargetAtTime(220 + clampedAlt * 280, now, 0.22);
      this.padFilter.frequency.setTargetAtTime(240 + clampedAlt * 540 + Math.max(0, liftVelocity) * 120, now, 0.2);
    } else {
      const targetFreq = 260 + clampedAlt * 520 + Math.max(0, liftVelocity) * 140 + bankSpeed;
      this.noiseFilter.frequency.setTargetAtTime(targetFreq, now, 0.18);
      this.padFilter.frequency.setTargetAtTime(340 + clampedAlt * 280, now, 0.25);
    }
  }

  playChime(lanternsLitCount = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const scale = this.chimeScales[this.preset];
    const noteCount = Math.min(3, Math.max(1, lanternsLitCount));

    for (let i = 0; i < noteCount; i++) {
      const freq = scale[(this.chimeIndex + i) % scale.length];
      const startAt = now + i * (this.preset === 'rain-harp' ? 0.065 : 0.09);

      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const env = this.ctx.createGain();

      osc.type = this.preset === 'celestial-hum' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, startAt);

      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, startAt);

      const overGain = this.ctx.createGain();
      overGain.gain.value = this.preset === 'celestial-hum' ? 0.25 : 0.16;

      const decaySec = this.preset === 'celestial-hum' ? 2.4 : 1.7;
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.linearRampToValueAtTime(0.22, startAt + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, startAt + decaySec);

      osc.connect(env);
      overtone.connect(overGain);
      overGain.connect(env);
      env.connect(this.masterGain);

      osc.start(startAt);
      overtone.start(startAt);
      osc.stop(startAt + decaySec + 0.05);
      overtone.stop(startAt + decaySec + 0.05);
    }
    this.chimeIndex = (this.chimeIndex + 1) % scale.length;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.42, this.ctx.currentTime, 0.08);
    }
  }

  private previewInterval: number | null = null;

  /** Starts continuous live preview of a soundscape (with gentle chime every 4s) until pause() is called */
  startPreview(preset: SoundscapePreset): void {
    this.stopPreviewLoop();
    this.setPreset(preset);
    this.start();
    this.updateFlight(0.58, 0.25, 0);
    window.setTimeout(() => this.playChime(2), 160);
    this.previewInterval = window.setInterval(() => {
      this.playChime(1);
    }, 4200);
  }

  private stopPreviewLoop(): void {
    if (this.previewInterval !== null) {
      window.clearInterval(this.previewInterval);
      this.previewInterval = null;
    }
  }

  pause(): void {
    this.stopPreviewLoop();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.06);
    window.setTimeout(() => {
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    }, 240);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.started = false;
  }
}
