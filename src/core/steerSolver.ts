import type { LandmarkGeometry } from '../shared/types';

export type SteerMode = 'roll' | 'yaw';

export interface SteerCalibration {
  neutralRollDeg: number;
  neutralYaw: number;
  openEar: number;
  rollMaxDeg: number;
  yawMaxNorm: number;
  deadzoneDeg: number;
  mode: SteerMode;
}

export interface SteerState {
  /** Smoothed steering command in [-1 (left), +1 (right)] */
  bank: number;
  /** True when user has intentionally closed eyes >= 2.2s for Autopilot Rest */
  eyesResting: boolean;
  /** Progress 0..1 toward entering Autopilot Rest while eyes are closed */
  restCharge: number;
  /** Latest calibrated open-eye ratio */
  earRatio: number;
}

export const DEFAULT_STEER_CALIBRATION: SteerCalibration = {
  neutralRollDeg: 0,
  neutralYaw: 0,
  openEar: 0.26,
  rollMaxDeg: 16,
  yawMaxNorm: 0.35,
  deadzoneDeg: 4.0,
  mode: 'roll',
};

/**
 * Turns 478-landmark head roll/yaw and Eye Aspect Ratio into silky glider banking
 * plus an accessible eyes-closed Autopilot Rest mode.
 */
export class LandmarkSteerSolver {
  private cal: SteerCalibration;
  private bank = 0;
  private eyesClosedSinceMs: number | null = null;
  private eyesResting = false;
  private restCharge = 0;
  private earRatio = 1;
  private readonly restThresholdMs = 2200;

  constructor(calibration: Partial<SteerCalibration> = {}) {
    this.cal = { ...DEFAULT_STEER_CALIBRATION, ...calibration };
  }

  setCalibration(calibration: Partial<SteerCalibration>): void {
    this.cal = { ...this.cal, ...calibration };
  }

  getCalibration(): SteerCalibration {
    return { ...this.cal };
  }

  reset(): void {
    this.bank = 0;
    this.cal.neutralRollDeg = 0;
    this.cal.neutralYaw = 0;
    this.eyesClosedSinceMs = null;
    this.eyesResting = false;
    this.restCharge = 0;
    this.earRatio = 1;
  }

  /** Immediately snap neutral center to the user's current head pose and zero lateral bank */
  recenterTo(rollDeg: number, yawNorm: number): void {
    this.cal.neutralRollDeg = rollDeg;
    this.cal.neutralYaw = yawNorm;
    this.bank = 0;
  }

  push(geom: LandmarkGeometry, tMs: number): SteerState {
    let rawTarget = 0;

    if (this.cal.mode === 'roll') {
      // Mirrored webcam view: tilting head left raises rollDeg positively, so negate to bank left.
      // Never mutate neutralRollDeg during flight so slow tilts can never drag the center point sideways.
      const deltaDeg = geom.rollDeg - this.cal.neutralRollDeg;
      if (Math.abs(deltaDeg) > this.cal.deadzoneDeg) {
        const effective = Math.sign(deltaDeg) * (Math.abs(deltaDeg) - this.cal.deadzoneDeg);
        const denom = Math.max(4, this.cal.rollMaxDeg - this.cal.deadzoneDeg);
        rawTarget = Math.max(-1, Math.min(1, -effective / denom));
      }
    } else {
      const deltaYaw = geom.yawNorm - this.cal.neutralYaw;
      const deadYaw = 0.05;
      if (Math.abs(deltaYaw) > deadYaw) {
        const effective = Math.sign(deltaYaw) * (Math.abs(deltaYaw) - deadYaw);
        const denom = Math.max(0.12, this.cal.yawMaxNorm - deadYaw);
        rawTarget = Math.max(-1, Math.min(1, -effective / denom));
      }
    }

    // Smooth banking with gentle inertia, snapping cleanly to exact 0 inside deadzone
    this.bank = this.bank * 0.8 + rawTarget * 0.2;
    if (rawTarget === 0 && Math.abs(this.bank) < 0.015) {
      this.bank = 0;
    }

    // Eye Aspect Ratio vs personal open-eye baseline
    const baseEar = Math.max(0.15, this.cal.openEar);
    this.earRatio = geom.earAvg / baseEar;
    const isClosed = this.earRatio < 0.56;

    if (isClosed) {
      if (this.eyesClosedSinceMs === null) {
        this.eyesClosedSinceMs = tMs;
      }
      const held = tMs - this.eyesClosedSinceMs;
      this.restCharge = Math.min(1, held / this.restThresholdMs);
      if (held >= this.restThresholdMs) {
        this.eyesResting = true;
      }
    } else {
      this.eyesClosedSinceMs = null;
      this.restCharge = 0;
      this.eyesResting = false;
    }

    return this.getState();
  }

  getState(): SteerState {
    return {
      bank: this.bank,
      eyesResting: this.eyesResting,
      restCharge: this.restCharge,
      earRatio: this.earRatio,
    };
  }
}
