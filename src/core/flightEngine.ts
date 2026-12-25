import { BreathThermalSolver, type BreathThermalState } from './breathThermal';
import { LandmarkSteerSolver, type SteerCalibration, type SteerState } from './steerSolver';
import { SmileChimeDetector, type SmileChimeState } from './smileChime';
import { SpeechGuard } from './speechGuard';
import { HeartbeatPulseDetector, type VitalReadinessState } from './heartbeatPulse';
import type { DecodedTelemetryPacket } from '../shared/types';

export interface FlightPathPoint {
  tSec: number;
  altitude: number;
  bank: number;
  chimeFired: boolean;
}

export interface FlightControlSnapshot {
  tMs: number;
  breath: BreathThermalState;
  steer: SteerState;
  smile: SmileChimeState;
  speaking: boolean;
  vitals: VitalReadinessState;
  blinkCount: number;
}

/**
 * Pure, framework-free flight signal compositor.
 * Feeds the exact same code path for live webcam sessions, recorded JSONL replays,
 * and automated Vitest verification.
 */
export class PaperWingSignalEngine {
  readonly breathSolver = new BreathThermalSolver();
  readonly steerSolver = new LandmarkSteerSolver();
  readonly smileDetector = new SmileChimeDetector();
  readonly speechGuard = new SpeechGuard();
  readonly vitalDetector = new HeartbeatPulseDetector();

  private blinkCount = 0;
  private prevBlink = false;
  private latestSmile: SmileChimeState = {
    happyPct: 0,
    charge: 0,
    chimeFired: false,
    chimeCount: 0,
  };
  private pathPoints: FlightPathPoint[] = [];
  private lastPathRecordMs = -1000;
  private sessionStartMs: number | null = null;

  reset(): void {
    this.breathSolver.reset();
    this.steerSolver.reset();
    this.smileDetector.reset();
    this.speechGuard.reset();
    this.vitalDetector.reset();
    this.blinkCount = 0;
    this.prevBlink = false;
    this.latestSmile = { happyPct: 0, charge: 0, chimeFired: false, chimeCount: 0 };
    this.pathPoints = [];
    this.lastPathRecordMs = -1000;
    this.sessionStartMs = null;
  }

  setCalibration(cal: Partial<SteerCalibration>): void {
    this.steerSolver.setCalibration(cal);
  }

  ingestPacket(pkt: DecodedTelemetryPacket, tMs: number): FlightControlSnapshot {
    if (this.sessionStartMs === null) {
      this.sessionStartMs = tMs;
    }

    // 1. Talking guard first (so breath thermal holds steady while speaking)
    for (const t of pkt.talking) {
      this.speechGuard.push(t.detected, tMs);
    }
    const speaking = this.speechGuard.isSpeaking();

    // 2. Blinks
    for (const b of pkt.blinking) {
      if (b.detected && !this.prevBlink) {
        this.blinkCount++;
      }
      this.prevBlink = b.detected;
    }

    // 3. Chest breathing wave -> thermal lift
    for (const s of pkt.upperTrace) {
      this.breathSolver.push(s.value, tMs, speaking);
    }

    // 4. 478 Landmarks -> smooth banking & eyes-closed Autopilot Rest
    if (pkt.landmarks) {
      this.steerSolver.push(pkt.landmarks, tMs);
    }

    // 5. Smile -> golden lantern chime
    if (pkt.happyScore) {
      this.latestSmile = this.smileDetector.push(pkt.happyScore.value, tMs);
    } else {
      this.latestSmile = { ...this.latestSmile, chimeFired: false };
    }

    // 6. Honest vitals & real heartbeat firefly pulses
    for (const br of pkt.breathingRate) {
      this.vitalDetector.pushBreathingRate(br.value, br.stable, tMs);
    }
    for (const pr of pkt.pulseRate) {
      this.vitalDetector.pushPulseRate(pr.value, pr.stable, tMs);
    }
    for (const art of pkt.arterialTrace) {
      this.vitalDetector.pushArterialSample(art.value, art.stable, tMs);
    }

    const breath = this.breathSolver.getState();
    const steer = this.steerSolver.getState();
    const vitals = this.vitalDetector.getState();

    // Record compact flight path ribbon for the keepsake Flight Postcard (~4 Hz)
    if (tMs - this.lastPathRecordMs >= 250 || this.latestSmile.chimeFired) {
      this.lastPathRecordMs = tMs;
      this.pathPoints.push({
        tSec: (tMs - this.sessionStartMs) / 1000,
        altitude: breath.altitudeTarget,
        bank: steer.bank,
        chimeFired: this.latestSmile.chimeFired,
      });
    }

    return {
      tMs,
      breath,
      steer,
      smile: this.latestSmile,
      speaking,
      vitals,
      blinkCount: this.blinkCount,
    };
  }

  tick(dtSec: number, tMs: number): FlightControlSnapshot {
    const vitals = this.vitalDetector.tick(dtSec, tMs);
    return {
      tMs,
      breath: this.breathSolver.getState(),
      steer: this.steerSolver.getState(),
      smile: { ...this.latestSmile, chimeFired: false },
      speaking: this.speechGuard.isSpeaking(),
      vitals,
      blinkCount: this.blinkCount,
    };
  }

  getFlightPath(): FlightPathPoint[] {
    return this.pathPoints;
  }
}
