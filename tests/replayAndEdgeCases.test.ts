import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BreathThermalSolver } from '../src/core/breathThermal';
import { LandmarkSteerSolver } from '../src/core/steerSolver';
import { SmileChimeDetector } from '../src/core/smileChime';
import { SpeechGuard } from '../src/core/speechGuard';
import { HeartbeatPulseDetector } from '../src/core/heartbeatPulse';
import { PaperWingSignalEngine } from '../src/core/flightEngine';
import { JsonlReplayPlayer } from '../src/core/replayPlayer';
import { extractLandmarkGeometry } from '../src/core/landmarks';
import type { DecodedTelemetryPacket, LandmarkGeometry, Point2D, ProbeRecordLine } from '../src/shared/types';

function makeGeom(overrides: Partial<LandmarkGeometry> = {}): LandmarkGeometry {
  return {
    rollDeg: 0,
    yawNorm: 0,
    earLeft: 0.27,
    earRight: 0.27,
    earAvg: 0.27,
    landmarkCount: 478,
    stable: true,
    timestampUs: 1_000_000,
    ...overrides,
  };
}

describe('BreathThermalSolver — Comprehensive Edge Cases', () => {
  it('ignores NaN and Infinity samples without corrupting altitude', () => {
    const s = new BreathThermalSolver();
    for (let i = 0; i < 35; i++) s.push(Math.sin(i * 0.2) * 3, i * 50, false);
    const before = s.getState().altitudeTarget;
    s.push(Number.NaN, 2000, false);
    s.push(Number.POSITIVE_INFINITY, 2050, false);
    s.push(Number.NEGATIVE_INFINITY, 2100, false);
    expect(s.getState().altitudeTarget).toBeCloseTo(before, 5);
    expect(Number.isFinite(s.getState().liftVelocity)).toBe(true);
  });

  it('reports ready=false until at least 25 valid samples are collected', () => {
    const s = new BreathThermalSolver();
    for (let i = 0; i < 24; i++) s.push(i * 0.1, i * 40, false);
    expect(s.getState().ready).toBe(false);
    s.push(2.5, 24 * 40, false);
    expect(s.getState().ready).toBe(true);
  });

  it('resets all counters, window samples, and altitude cleanly', () => {
    const s = new BreathThermalSolver();
    for (let i = 0; i < 120; i++) s.push(Math.sin(i * 0.2) * 4, i * 50, false);
    s.reset();
    expect(s.getState().ready).toBe(false);
    expect(s.getState().breathCount).toBe(0);
    expect(s.getState().altitudeTarget).toBeCloseTo(0.45, 3);
  });

  it('evicts old samples outside the rolling 14-second window', () => {
    const s = new BreathThermalSolver(5000);
    // Feed high-amplitude wave at t=0..3s
    for (let i = 0; i < 60; i++) s.push(Math.sin(i * 0.2) * 20, i * 50, false);
    // Jump ahead 10s and feed gentle +-2 wave; old +-20 samples must expire
    let maxAlt = 0;
    for (let i = 0; i < 80; i++) {
      const st = s.push(Math.sin(i * 0.2) * 2, 10_000 + i * 50, false);
      maxAlt = Math.max(maxAlt, st.altitudeTarget);
    }
    expect(maxAlt).toBeGreaterThan(0.75);
  });

  it('detects inhale and exhale phases cleanly on rising and falling slopes', () => {
    const s = new BreathThermalSolver();
    for (let i = 0; i < 40; i++) s.push(-3, i * 40, false);
    let sawInhale = false;
    for (let i = 40; i < 80; i++) {
      const st = s.push(-3 + (i - 40) * 0.25, i * 40, false);
      if (st.phase === 'inhale') sawInhale = true;
    }
    let sawExhale = false;
    for (let i = 80; i < 120; i++) {
      const st = s.push(7 - (i - 80) * 0.25, i * 40, false);
      if (st.phase === 'exhale') sawExhale = true;
    }
    expect(sawInhale).toBe(true);
    expect(sawExhale).toBe(true);
  });
});

describe('LandmarkSteerSolver — Roll, Yaw, Adaptive Neutral & Rest', () => {
  it('steers cleanly in yaw mode (head turn left/right)', () => {
    const s = new LandmarkSteerSolver({ mode: 'yaw', neutralYaw: 0, yawMaxNorm: 0.35 });
    for (let i = 0; i < 30; i++) {
      s.push(makeGeom({ yawNorm: -0.35 }), i * 33);
    }
    expect(s.getState().bank).toBeGreaterThan(0.85);
    for (let i = 30; i < 70; i++) {
      s.push(makeGeom({ yawNorm: 0.35 }), i * 33);
    }
    expect(s.getState().bank).toBeLessThan(-0.85);
  });

  it('holds bank at exact 0 inside the +-4 deg deadzone without dragging neutralRollDeg sideways', () => {
    const s = new LandmarkSteerSolver({ mode: 'roll', neutralRollDeg: 0, deadzoneDeg: 4.0 });
    for (let i = 0; i < 100; i++) {
      s.push(makeGeom({ rollDeg: 2.5 }), i * 33);
    }
    expect(s.getCalibration().neutralRollDeg).toBe(0);
    expect(s.getState().bank).toBe(0);
  });

  it('does not trigger Autopilot Rest on a brief 300ms natural blink', () => {
    const s = new LandmarkSteerSolver({ openEar: 0.26 });
    s.push(makeGeom({ earAvg: 0.05 }), 1000);
    const mid = s.push(makeGeom({ earAvg: 0.05 }), 1300);
    expect(mid.eyesResting).toBe(false);
    expect(mid.restCharge).toBeGreaterThan(0);
    expect(mid.restCharge).toBeLessThan(0.25);
    const after = s.push(makeGeom({ earAvg: 0.26 }), 1400);
    expect(after.eyesResting).toBe(false);
    expect(after.restCharge).toBe(0);
  });

  it('clamps extreme head tilts smoothly to [-1, +1]', () => {
    const s = new LandmarkSteerSolver({ mode: 'roll', neutralRollDeg: 0, rollMaxDeg: 16 });
    for (let i = 0; i < 40; i++) s.push(makeGeom({ rollDeg: -65 }), i * 33);
    expect(s.getState().bank).toBeLessThanOrEqual(1);
    expect(s.getState().bank).toBeGreaterThan(0.95);
  });
});

describe('SmileChimeDetector — Threshold, Hold, Cooldown & Reset', () => {
  it('ignores brief sub-threshold micro-expressions', () => {
    const det = new SmileChimeDetector(32, 300, 1600);
    for (let t = 0; t <= 1000; t += 50) {
      expect(det.push(15, t).chimeFired).toBe(false);
    }
    expect(det.push(15, 1050).chimeCount).toBe(0);
  });

  it('fires a second chime after cooldown elapses', () => {
    const det = new SmileChimeDetector(32, 300, 1600);
    let fires = 0;
    for (let t = 0; t <= 3500; t += 100) {
      if (det.push(85, t).chimeFired) fires++;
    }
    expect(fires).toBe(2);
  });

  it('handles NaN gracefully without resetting count', () => {
    const det = new SmileChimeDetector(32, 300, 1600);
    for (let t = 0; t <= 600; t += 100) det.push(90, t);
    const res = det.push(Number.NaN, 700);
    expect(res.chimeFired).toBe(false);
    expect(res.chimeCount).toBe(1);
  });
});

describe('SpeechGuard — Hysteresis & Reset', () => {
  it('does not engage on a single <250ms mouth flicker', () => {
    const g = new SpeechGuard(250, 650);
    expect(g.push(true, 0)).toBe(false);
    expect(g.push(true, 150)).toBe(false);
    expect(g.push(false, 900)).toBe(false);
  });

  it('resets speaking state cleanly', () => {
    const g = new SpeechGuard(250, 650);
    g.push(true, 0);
    expect(g.push(true, 300)).toBe(true);
    g.reset();
    expect(g.isSpeaking()).toBe(false);
  });
});

describe('HeartbeatPulseDetector — Stale Expiry, Bounds & Decay', () => {
  it('rejects physiologically out-of-bounds pulse and breathing rates', () => {
    const hb = new HeartbeatPulseDetector();
    hb.pushPulseRate(10, true, 1000);
    hb.pushPulseRate(300, true, 1100);
    hb.pushBreathingRate(1, true, 1200);
    hb.pushBreathingRate(80, true, 1300);
    expect(hb.getState().pulseBpm).toBeNull();
    expect(hb.getState().breathingRatePerMin).toBeNull();
  });

  it('expires stale vitals after 45 seconds without fresh stable updates', () => {
    const hb = new HeartbeatPulseDetector();
    hb.pushPulseRate(70, true, 1000);
    hb.pushBreathingRate(12, true, 1000);
    expect(hb.tick(0.033, 20_000).pulseBpm).toBe(70);
    const expired = hb.tick(0.033, 50_000);
    expect(expired.pulseBpm).toBeNull();
    expect(expired.breathingRatePerMin).toBeNull();
  });

  it('decays beatGlow smoothly toward 0 after a heartbeat peak', () => {
    const hb = new HeartbeatPulseDetector();
    hb.pushPulseRate(72, true, 0);
    hb.pushArterialSample(0.1, true, 0);
    hb.pushArterialSample(0.6, true, 100);
    expect(hb.pushArterialSample(0.3, true, 200)).toBe(true);
    expect(hb.getState().beatGlow).toBe(1);
    const afterHalfSec = hb.tick(0.5, 700);
    expect(afterHalfSec.beatGlow).toBeLessThan(0.2);
    expect(afterHalfSec.beatGlow).toBeGreaterThan(0);
  });
});

describe('extractLandmarkGeometry — Additional Robustness', () => {
  it('computes positive yawNorm when nose shifts right of cheek midpoint', () => {
    const pts: Point2D[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    pts[33] = { x: 0.35, y: 0.4 };
    pts[263] = { x: 0.65, y: 0.4 };
    pts[234] = { x: 0.25, y: 0.5 };
    pts[454] = { x: 0.75, y: 0.5 };
    pts[1] = { x: 0.62, y: 0.52 };
    const geom = extractLandmarkGeometry(pts, true, 5000);
    expect(geom).not.toBeNull();
    expect(geom!.yawNorm).toBeGreaterThan(0.5);
  });

  it('returns 0 EAR safely if eye corners collapse to zero width', () => {
    const pts: Point2D[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    const geom = extractLandmarkGeometry(pts, false, 9999);
    expect(geom).not.toBeNull();
    expect(geom!.earAvg).toBe(0);
    expect(Number.isFinite(geom!.rollDeg)).toBe(true);
  });
});

describe('JsonlReplayPlayer & Bundled Judge Sample Integrity', () => {
  it('ignores malformed JSON lines and computes accurate duration', () => {
    const jsonl = [
      JSON.stringify({ kind: 'meta', tMs: 0, payload: {} }),
      'NOT_VALID_JSON{{{',
      JSON.stringify({ kind: 'metrics', tMs: 1000, payload: { upperTrace: [] } }),
      JSON.stringify({ kind: 'metrics', tMs: 6500, payload: { upperTrace: [] } }),
    ].join('\n');
    const player = new JsonlReplayPlayer(jsonl, { onPacket: () => undefined });
    expect(player.getDurationSec()).toBeCloseTo(5.5, 2);
  });

  it('validates the bundled src/assets/sample-flight.jsonl for judge Replay Mode', () => {
    const samplePath = path.resolve(process.cwd(), 'src/assets/sample-flight.jsonl');
    expect(fs.existsSync(samplePath)).toBe(true);

    const raw = fs.readFileSync(samplePath, 'utf-8');
    const player = new JsonlReplayPlayer(raw, { onPacket: () => undefined });
    expect(player.getDurationSec()).toBeGreaterThanOrEqual(40);

    // Replay every packet through PaperWingSignalEngine and verify healthy flight dynamics
    const engine = new PaperWingSignalEngine();
    const lines = raw
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as ProbeRecordLine);
    let lastSnap = engine.tick(0.016, 0);
    for (const line of lines) {
      if (line.kind !== 'metrics') continue;
      lastSnap = engine.ingestPacket(line.payload as DecodedTelemetryPacket, line.tMs);
    }
    expect(lastSnap.breath.ready).toBe(true);
    expect(lastSnap.vitals.pulseBpm).not.toBeNull();
    expect(engine.getFlightPath().length).toBeGreaterThan(80);
  });

  it('never drifts neutral during slow tilts and returns symmetrically to center for both left and right', () => {
    const engine = new PaperWingSignalEngine();
    engine.steerSolver.recenterTo(0.5, 0);

    // Slowly tilt right through the deadzone (-1° .. -12°) — neutral must stay locked at 0.5°!
    for (let deg = 0; deg >= -12; deg -= 0.5) {
      engine.steerSolver.push(
        {
          rollDeg: deg,
          yawNorm: 0,
          earLeft: 0.26,
          earRight: 0.26,
          earAvg: 0.26,
          landmarkCount: 478,
          stable: true,
          timestampUs: Math.abs(deg) * 100000,
        },
        Math.abs(deg) * 100
      );
    }
    expect(engine.steerSolver.getCalibration().neutralRollDeg).toBe(0.5);
    expect(engine.steerSolver.getState().bank).toBeGreaterThan(0.25);

    // Return straight (0.5°) -> bank settles back to exact 0
    for (let i = 0; i < 40; i++) {
      engine.steerSolver.push(
        {
          rollDeg: 0.5,
          yawNorm: 0,
          earLeft: 0.26,
          earRight: 0.26,
          earAvg: 0.26,
          landmarkCount: 478,
          stable: true,
          timestampUs: 3000000 + i * 33000,
        },
        3000 + i * 33
      );
    }
    expect(engine.steerSolver.getState().bank).toBe(0);

    // Now tilt left (+12.5°) -> banks symmetrically left (< -0.25)
    for (let i = 0; i < 25; i++) {
      engine.steerSolver.push(
        {
          rollDeg: 12.5,
          yawNorm: 0,
          earLeft: 0.26,
          earRight: 0.26,
          earAvg: 0.26,
          landmarkCount: 478,
          stable: true,
          timestampUs: 5000000 + i * 33000,
        },
        5000 + i * 33
      );
    }
    expect(engine.steerSolver.getState().bank).toBeLessThan(-0.35);
  });
});
