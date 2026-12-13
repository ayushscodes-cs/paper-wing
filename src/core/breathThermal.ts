export type BreathPhase = 'inhale' | 'exhale' | 'steady';

export interface BreathThermalState {
  /** Normalized altitude target in [0, 1] driven by real chest wave */
  altitudeTarget: number;
  /** Smoothly interpolated lift velocity in [-1, 1] */
  liftVelocity: number;
  /** Current respiratory phase */
  phase: BreathPhase;
  /** Total completed calm breath cycles detected */
  breathCount: number;
  /** True once enough chest wave samples exist to normalize reliably */
  ready: boolean;
  /** Latest raw chest displacement sample */
  rawValue: number;
}

interface TimedSample {
  tMs: number;
  v: number;
}

/**
 * Converts SmartSpectra `breathing.upperTrace` into silky, outlier-resistant
 * thermal lift for Paper Wing.
 *
 * Empirical tuning from 156s Windows 30fps probe:
 * - Normal calm breathing sits around p10=-4.8 to p90=+4.1
 * - Occasional posture shifts spike to +/-80
 * Using rolling p10..p90 bounds prevents posture spikes from crushing breath range.
 */
export class BreathThermalSolver {
  private windowMs: number;
  private samples: TimedSample[] = [];
  private smoothedRaw = 0;
  private hasSmoothed = false;
  private altitudeTarget = 0.45;
  private prevAltitude = 0.45;
  private liftVelocity = 0;
  private phase: BreathPhase = 'steady';
  private breathCount = 0;
  private wasHigh = false;
  private lastCycleMs = -10_000;

  constructor(windowMs = 14_000) {
    this.windowMs = windowMs;
  }

  reset(): void {
    this.samples = [];
    this.smoothedRaw = 0;
    this.hasSmoothed = false;
    this.altitudeTarget = 0.45;
    this.prevAltitude = 0.45;
    this.liftVelocity = 0;
    this.phase = 'steady';
    this.breathCount = 0;
    this.wasHigh = false;
    this.lastCycleMs = -10_000;
  }

  push(rawValue: number, tMs: number, holdSteady = false): BreathThermalState {
    if (!Number.isFinite(rawValue)) return this.getState();

    // Gentle exponential smoothing (suppresses high-frequency webcam jitter)
    if (!this.hasSmoothed) {
      this.smoothedRaw = rawValue;
      this.hasSmoothed = true;
    } else {
      this.smoothedRaw = this.smoothedRaw * 0.78 + rawValue * 0.22;
    }

    // Only feed normalization window when not speaking / not extreme outlier
    if (!holdSteady && Math.abs(this.smoothedRaw) < 40) {
      this.samples.push({ tMs, v: this.smoothedRaw });
    }

    const cutoff = tMs - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].tMs < cutoff) {
      this.samples.shift();
    }

    const ready = this.samples.length >= 25;
    if (!ready || holdSteady) {
      this.liftVelocity *= 0.85;
      this.phase = 'steady';
      return this.getState();
    }

    // Outlier-resistant rolling p10..p90 normalization
    const sorted = this.samples.map((s) => s.v).sort((a, b) => a - b);
    const p10 = sorted[Math.floor(0.1 * (sorted.length - 1))];
    const p90 = sorted[Math.floor(0.9 * (sorted.length - 1))];
    const span = Math.max(p90 - p10, 1.5);

    const clampedNorm = Math.max(0, Math.min(1, (this.smoothedRaw - p10) / span));
    this.prevAltitude = this.altitudeTarget;
    this.altitudeTarget = this.altitudeTarget * 0.82 + clampedNorm * 0.18;

    const delta = this.altitudeTarget - this.prevAltitude;
    this.liftVelocity = Math.max(-1, Math.min(1, this.liftVelocity * 0.7 + delta * 18));

    if (this.liftVelocity > 0.06) {
      this.phase = 'inhale';
    } else if (this.liftVelocity < -0.06) {
      this.phase = 'exhale';
    } else {
      this.phase = 'steady';
    }

    // Hysteresis cycle counter (counts full calm breaths with >= 2.2s spacing)
    if (!this.wasHigh && this.altitudeTarget >= 0.72) {
      this.wasHigh = true;
    } else if (this.wasHigh && this.altitudeTarget <= 0.30 && tMs - this.lastCycleMs >= 2200) {
      this.wasHigh = false;
      this.breathCount++;
      this.lastCycleMs = tMs;
    }

    return this.getState();
  }

  getState(): BreathThermalState {
    return {
      altitudeTarget: this.altitudeTarget,
      liftVelocity: this.liftVelocity,
      phase: this.phase,
      breathCount: this.breathCount,
      ready: this.samples.length >= 25,
      rawValue: this.smoothedRaw,
    };
  }
}
