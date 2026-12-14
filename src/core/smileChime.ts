export interface SmileChimeState {
  /** Smoothed HAPPY confidence in [0, 100] */
  happyPct: number;
  /** Charge progress [0, 1] while holding a smile */
  charge: number;
  /** True on the exact tick a golden chime wave should fire */
  chimeFired: boolean;
  /** Total chimes emitted this flight */
  chimeCount: number;
}

/**
 * Turns SmartSpectra `face.expression` (ExpressionType.HAPPY === 5, 0..100)
 * into deliberate golden lantern chimes without false triggers from micro-expressions.
 */
export class SmileChimeDetector {
  private smoothedPct = 0;
  private smileStartMs: number | null = null;
  private lastFireMs = -10_000;
  private chimeCount = 0;
  private charge = 0;

  private readonly thresholdPct: number;
  private readonly holdMs: number;
  private readonly cooldownMs: number;

  constructor(thresholdPct = 32, holdMs = 300, cooldownMs = 1600) {
    this.thresholdPct = thresholdPct;
    this.holdMs = holdMs;
    this.cooldownMs = cooldownMs;
  }

  reset(): void {
    this.smoothedPct = 0;
    this.smileStartMs = null;
    this.lastFireMs = -10_000;
    this.chimeCount = 0;
    this.charge = 0;
  }

  push(rawHappy: number, tMs: number): SmileChimeState {
    if (!Number.isFinite(rawHappy)) {
      return { happyPct: this.smoothedPct, charge: this.charge, chimeFired: false, chimeCount: this.chimeCount };
    }

    // Accept either 0..100 (confirmed v3.5.0 scale) or 0..1 defensively
    const pct = Math.max(0, Math.min(100, rawHappy <= 1 && rawHappy > 0 ? rawHappy : rawHappy));
    this.smoothedPct = this.smoothedPct * 0.65 + pct * 0.35;

    let chimeFired = false;
    const inCooldown = tMs - this.lastFireMs < this.cooldownMs;

    if (!inCooldown && this.smoothedPct >= this.thresholdPct) {
      if (this.smileStartMs === null) {
        this.smileStartMs = tMs;
      }
      const held = tMs - this.smileStartMs;
      this.charge = Math.min(1, held / this.holdMs);
      if (held >= this.holdMs) {
        chimeFired = true;
        this.chimeCount++;
        this.lastFireMs = tMs;
        this.smileStartMs = null;
        this.charge = 0;
      }
    } else {
      this.smileStartMs = null;
      this.charge = Math.max(0, this.charge - 0.15);
    }

    return {
      happyPct: this.smoothedPct,
      charge: this.charge,
      chimeFired,
      chimeCount: this.chimeCount,
    };
  }
}
