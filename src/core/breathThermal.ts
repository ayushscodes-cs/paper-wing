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

const RING_CAPACITY = 1024;
const RING_MASK = RING_CAPACITY - 1;

/**
 * Converts SmartSpectra `breathing.upperTrace` into silky, outlier-resistant
 * thermal lift for Paper Wing.
 *
 * Zero-GC implementation:
 * - Fixed-capacity typed ring buffer (O(1) push & O(1) window eviction, zero Array.shift)
 * - Native Float32Array scratch sort throttled to 5 Hz (200ms) for rolling p10..p90 bounds
 */
export class BreathThermalSolver {
  private windowMs: number;
  private readonly tBuf = new Float64Array(RING_CAPACITY);
  private readonly vBuf = new Float32Array(RING_CAPACITY);
  private readonly sortScratch = new Float32Array(RING_CAPACITY);
  private head = 0;
  private count = 0;

  private cachedP10 = -4;
  private cachedSpan = 8;
  private lastBoundsMs = -10_000;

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
    this.head = 0;
    this.count = 0;
    this.cachedP10 = -4;
    this.cachedSpan = 8;
    this.lastBoundsMs = -10_000;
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

  private recomputeBounds(tMs: number): void {
    const n = this.count;
    if (n === 0) return;
    const scratch = this.sortScratch;
    for (let i = 0; i < n; i++) {
      scratch[i] = this.vBuf[(this.head + i) & RING_MASK];
    }
    // Native typed-array sort on subarray view: zero heap allocation, no JS comparator callback
    const view = scratch.subarray(0, n);
    view.sort();
    const p10 = view[Math.floor(0.1 * (n - 1))];
    const p90 = view[Math.floor(0.9 * (n - 1))];
    this.cachedP10 = p10;
    this.cachedSpan = Math.max(p90 - p10, 1.5);
    this.lastBoundsMs = tMs;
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

    // O(1) push into pre-allocated typed ring buffer when not speaking / not extreme outlier
    if (!holdSteady && Math.abs(this.smoothedRaw) < 40) {
      if (this.count === RING_CAPACITY) {
        this.head = (this.head + 1) & RING_MASK;
        this.count--;
      }
      const tail = (this.head + this.count) & RING_MASK;
      this.tBuf[tail] = tMs;
      this.vBuf[tail] = this.smoothedRaw;
      this.count++;
    }

    // O(1) amortized eviction of expired samples
    const cutoff = tMs - this.windowMs;
    while (this.count > 0 && this.tBuf[this.head] < cutoff) {
      this.head = (this.head + 1) & RING_MASK;
      this.count--;
    }

    const ready = this.count >= 25;
    if (!ready || holdSteady) {
      this.liftVelocity *= 0.85;
      this.phase = 'steady';
      return this.getState();
    }

    // Recompute rolling p10..p90 bounds at 5 Hz (every 200ms) instead of every 33ms packet
    if (this.lastBoundsMs < 0 || Math.abs(tMs - this.lastBoundsMs) >= 200) {
      this.recomputeBounds(tMs);
    }

    const clampedNorm = Math.max(0, Math.min(1, (this.smoothedRaw - this.cachedP10) / this.cachedSpan));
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
      ready: this.count >= 25,
      rawValue: this.smoothedRaw,
    };
  }
}
