export interface VitalReadinessState {
  /** Stable pulse rate in BPM, or null while warming up / unstable (never faked) */
  pulseBpm: number | null;
  /** Stable breathing rate in breaths/min, or null while warming up / unstable */
  breathingRatePerMin: number | null;
  /** Decaying 0..1 beat envelope for twilight fireflies, triggered by real arterial peaks */
  beatGlow: number;
  /** Total real arterial heartbeat peaks detected */
  beatCount: number;
}

/**
 * Tracks honest stable vitals (never faking readings during warmup) and extracts
 * real heartbeat rhythm pulses from `cardio.arterialPressureTrace`.
 */
export class HeartbeatPulseDetector {
  private pulseBpm: number | null = null;
  private pulseUpdatedMs = -1;
  private breathingRatePerMin: number | null = null;
  private breathRateUpdatedMs = -1;

  private prevArterial = 0;
  private prevSlope = 0;
  private lastPeakMs = -10_000;
  private beatCount = 0;
  private beatGlow = 0;

  private readonly staleAfterMs = 45_000;
  private readonly refractoryMs = 420;

  reset(): void {
    this.pulseBpm = null;
    this.pulseUpdatedMs = -1;
    this.breathingRatePerMin = null;
    this.breathRateUpdatedMs = -1;
    this.prevArterial = 0;
    this.prevSlope = 0;
    this.lastPeakMs = -10_000;
    this.beatCount = 0;
    this.beatGlow = 0;
  }

  pushPulseRate(value: number, stable: boolean, tMs: number): void {
    if (stable && Number.isFinite(value) && value >= 35 && value <= 210) {
      this.pulseBpm = value;
      this.pulseUpdatedMs = tMs;
    }
  }

  pushBreathingRate(value: number, stable: boolean, tMs: number): void {
    if (stable && Number.isFinite(value) && value >= 3 && value <= 40) {
      this.breathingRatePerMin = value;
      this.breathRateUpdatedMs = tMs;
    }
  }

  pushArterialSample(value: number, stable: boolean, tMs: number): boolean {
    if (!stable || this.pulseBpm === null || !Number.isFinite(value)) return false;
    const slope = value - this.prevArterial;
    let beat = false;

    // Local maximum above 0.25 with 420ms refractory window (<= 142 bpm)
    if (
      this.prevSlope > 0 &&
      slope <= 0 &&
      this.prevArterial > 0.22 &&
      tMs - this.lastPeakMs >= this.refractoryMs
    ) {
      beat = true;
      this.lastPeakMs = tMs;
      this.beatCount++;
      this.beatGlow = 1;
    }

    this.prevArterial = value;
    this.prevSlope = slope;
    return beat;
  }

  tick(dtSec: number, tMs: number): VitalReadinessState {
    // Smooth exponential decay of firefly glow between heartbeats
    this.beatGlow = Math.max(0, this.beatGlow * Math.exp(-dtSec * 4.5));

    if (this.pulseUpdatedMs >= 0 && tMs - this.pulseUpdatedMs > this.staleAfterMs) {
      this.pulseBpm = null;
    }
    if (this.breathRateUpdatedMs >= 0 && tMs - this.breathRateUpdatedMs > this.staleAfterMs) {
      this.breathingRatePerMin = null;
    }

    return this.getState();
  }

  getState(): VitalReadinessState {
    return {
      pulseBpm: this.pulseBpm,
      breathingRatePerMin: this.breathingRatePerMin,
      beatGlow: this.beatGlow,
      beatCount: this.beatCount,
    };
  }
}
