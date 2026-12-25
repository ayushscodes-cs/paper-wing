import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BreathThermalSolver } from '../src/core/breathThermal';
import { LandmarkSteerSolver } from '../src/core/steerSolver';
import { SmileChimeDetector } from '../src/core/smileChime';
import { SpeechGuard } from '../src/core/speechGuard';
import { HeartbeatPulseDetector } from '../src/core/heartbeatPulse';
import { PaperWingSignalEngine } from '../src/core/flightEngine';
import type { DecodedTelemetryPacket, ProbeRecordLine } from '../src/shared/types';

describe('BreathThermalSolver', () => {
  it('stays responsive to calm +/-4 breaths even after a +/-80 posture spike', () => {
    const solver = new BreathThermalSolver(14_000);
    // Feed 3 seconds of normal sinusoidal breaths (-4..+4)
    for (let i = 0; i < 90; i++) {
      const tMs = i * 50;
      const v = Math.sin((tMs / 4000) * Math.PI * 2) * 4;
      solver.push(v, tMs, false);
    }
    // Inject a massive posture spike (+80)
    solver.push(80, 4550, false);
    solver.push(-85, 4600, false);

    // Continue normal breathing and verify altitude still climbs high & dips low
    let maxAlt = 0;
    let minAlt = 1;
    for (let i = 93; i < 260; i++) {
      const tMs = i * 50;
      const v = Math.sin((tMs / 4000) * Math.PI * 2) * 4;
      const st = solver.push(v, tMs, false);
      maxAlt = Math.max(maxAlt, st.altitudeTarget);
      minAlt = Math.min(minAlt, st.altitudeTarget);
    }
    expect(maxAlt).toBeGreaterThan(0.75);
    expect(minAlt).toBeLessThan(0.25);
    expect(solver.getState().breathCount).toBeGreaterThanOrEqual(2);
  });

  it('holds altitude steady while speaking', () => {
    const solver = new BreathThermalSolver();
    for (let i = 0; i < 40; i++) {
      solver.push(Math.sin(i * 0.2) * 3, i * 50, false);
    }
    const before = solver.getState().altitudeTarget;
    const during = solver.push(15, 2100, true);
    expect(during.altitudeTarget).toBeCloseTo(before, 4);
    expect(during.phase).toBe('steady');
  });
});

describe('LandmarkSteerSolver', () => {
  it('respects deadzone and banks smoothly in roll and yaw modes', () => {
    const solver = new LandmarkSteerSolver({ neutralRollDeg: 0, deadzoneDeg: 2.5, rollMaxDeg: 14, mode: 'roll' });
    // Inside deadzone -> stays 0
    for (let i = 0; i < 10; i++) {
      solver.push({ rollDeg: 1.5, yawNorm: 0, earLeft: 0.28, earRight: 0.28, earAvg: 0.28, landmarkCount: 478, stable: true, timestampUs: i * 33000 }, i * 33);
    }
    expect(Math.abs(solver.getState().bank)).toBeLessThan(0.01);

    // Clear left tilt (+14 deg in mirrored webcam) -> banks left toward -1
    for (let i = 10; i < 40; i++) {
      solver.push({ rollDeg: 14, yawNorm: 0, earLeft: 0.28, earRight: 0.28, earAvg: 0.28, landmarkCount: 478, stable: true, timestampUs: i * 33000 }, i * 33);
    }
    expect(solver.getState().bank).toBeLessThan(-0.9);
  });

  it('enters eyes-closed Autopilot Rest after 2.2s of low EAR and exits immediately on open', () => {
    const solver = new LandmarkSteerSolver({ openEar: 0.26 });
    let st = solver.push({ rollDeg: 0, yawNorm: 0, earLeft: 0.05, earRight: 0.05, earAvg: 0.05, landmarkCount: 478, stable: true, timestampUs: 1000 }, 0);
    expect(st.eyesResting).toBe(false);

    st = solver.push({ rollDeg: 0, yawNorm: 0, earLeft: 0.05, earRight: 0.05, earAvg: 0.05, landmarkCount: 478, stable: true, timestampUs: 2_300_000 }, 2300);
    expect(st.eyesResting).toBe(true);

    st = solver.push({ rollDeg: 0, yawNorm: 0, earLeft: 0.27, earRight: 0.27, earAvg: 0.27, landmarkCount: 478, stable: true, timestampUs: 2_400_000 }, 2400);
    expect(st.eyesResting).toBe(false);
  });
});

describe('SmileChimeDetector', () => {
  it('fires once when smile is held >= 450ms and respects cooldown', () => {
    const det = new SmileChimeDetector(42, 450, 2200);
    let fired = 0;
    for (let t = 0; t <= 1200; t += 100) {
      const s = det.push(85, t);
      if (s.chimeFired) fired++;
    }
    expect(fired).toBe(1);
    expect(det.push(85, 1300).chimeFired).toBe(false);
  });
});

describe('SpeechGuard', () => {
  it('bridges brief mid-sentence gaps under 650ms', () => {
    const g = new SpeechGuard(250, 650);
    expect(g.push(true, 0)).toBe(false);
    expect(g.push(true, 300)).toBe(true);
    // 400ms silence gap stays speaking
    expect(g.push(false, 700)).toBe(true);
    // > 650ms silence gap releases
    expect(g.push(false, 1100)).toBe(false);
  });
});

describe('HeartbeatPulseDetector', () => {
  it('ignores unstable vitals and detects arterial peaks with refractory spacing', () => {
    const hb = new HeartbeatPulseDetector();
    hb.pushPulseRate(88, false, 1000);
    expect(hb.getState().pulseBpm).toBeNull();
    expect(hb.pushArterialSample(0.8, true, 1200)).toBe(false);
    hb.pushPulseRate(72, true, 2000);
    expect(hb.getState().pulseBpm).toBe(72);
    expect(hb.pushArterialSample(0.8, false, 2100)).toBe(false);

    // Feed 3 synthetic heartbeats at 60 bpm (1000ms apart)
    const wave = [0, 0.3, 0.8, 0.4, -0.2, -0.4, 0, 0.4, 0.9, 0.3, -0.3, 0, 0.5, 0.85, 0.2];
    wave.forEach((v, idx) => hb.pushArterialSample(v, true, 2200 + idx * 200));
    expect(hb.getState().beatCount).toBe(3);
  });
});

describe('PaperWingSignalEngine — Real 156s 30fps Webcam Replay', () => {
  it('replays real recorded SmartSpectra JSONL without NaNs and detects breaths, smiles, steering, and stable pulse', () => {
    const probePath = path.resolve(process.cwd(), 'tests/fixtures/real-156s-session.jsonl');
    expect(fs.existsSync(probePath)).toBe(true);
    const lines = fs
      .readFileSync(probePath, 'utf-8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as ProbeRecordLine);

    const engine = new PaperWingSignalEngine();
    let maxBank = 0;
    let minBank = 0;
    let lastSnap = engine.tick(0.016, 0);

    for (const line of lines) {
      if (line.kind !== 'metrics') continue;
      lastSnap = engine.ingestPacket(line.payload as DecodedTelemetryPacket, line.tMs);
      expect(Number.isFinite(lastSnap.breath.altitudeTarget)).toBe(true);
      expect(Number.isFinite(lastSnap.steer.bank)).toBe(true);
      maxBank = Math.max(maxBank, lastSnap.steer.bank);
      minBank = Math.min(minBank, lastSnap.steer.bank);
    }

    expect(lastSnap.breath.ready).toBe(true);
    expect(lastSnap.breath.breathCount).toBeGreaterThanOrEqual(4);
    expect(lastSnap.smile.chimeCount).toBeGreaterThanOrEqual(1);
    expect(lastSnap.vitals.pulseBpm).not.toBeNull();
    expect(lastSnap.vitals.beatCount).toBeGreaterThan(5);
    expect(maxBank - minBank).toBeGreaterThan(0.4);
    expect(engine.getFlightPath().length).toBeGreaterThan(100);
  });
});
