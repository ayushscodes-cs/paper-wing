import { describe, expect, it } from 'vitest';
import { extractLandmarkGeometry } from '../src/core/landmarks';
import type { Point2D } from '../src/shared/types';

function makeNeutralMesh(): Point2D[] {
  const pts: Point2D[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  // Outer eye corners level at y = 0.4
  pts[33] = { x: 0.35, y: 0.4 };
  pts[263] = { x: 0.65, y: 0.4 };
  // Cheeks symmetric around x = 0.5
  pts[234] = { x: 0.25, y: 0.5 };
  pts[454] = { x: 0.75, y: 0.5 };
  // Nose centered
  pts[1] = { x: 0.5, y: 0.52 };
  // Open left eye (EAR ~ 0.30)
  pts[133] = { x: 0.45, y: 0.4 };
  pts[160] = { x: 0.38, y: 0.385 };
  pts[158] = { x: 0.42, y: 0.385 };
  pts[144] = { x: 0.38, y: 0.415 };
  pts[153] = { x: 0.42, y: 0.415 };
  // Open right eye (EAR ~ 0.30)
  pts[362] = { x: 0.55, y: 0.4 };
  pts[385] = { x: 0.58, y: 0.385 };
  pts[387] = { x: 0.62, y: 0.385 };
  pts[380] = { x: 0.58, y: 0.415 };
  pts[373] = { x: 0.62, y: 0.415 };
  return pts;
}

describe('extractLandmarkGeometry', () => {
  it('returns null when landmark array has fewer than 468 points', () => {
    expect(extractLandmarkGeometry([], true, 1000)).toBeNull();
  });

  it('computes ~0 deg roll, ~0 yaw, and ~0.30 EAR for a neutral open-eyed face', () => {
    const geom = extractLandmarkGeometry(makeNeutralMesh(), true, 123456);
    expect(geom).not.toBeNull();
    expect(geom!.rollDeg).toBeCloseTo(0, 3);
    expect(geom!.yawNorm).toBeCloseTo(0, 3);
    expect(geom!.earAvg).toBeCloseTo(0.3, 2);
  });

  it('detects head roll tilt and eye closure accurately', () => {
    const pts = makeNeutralMesh();
    // Tilt head so right eye drops relative to left eye
    pts[33] = { x: 0.35, y: 0.37 };
    pts[263] = { x: 0.65, y: 0.43 };
    // Close both eyes (top & bottom eyelids meet at y = 0.40)
    pts[160] = { x: 0.38, y: 0.399 };
    pts[158] = { x: 0.42, y: 0.399 };
    pts[144] = { x: 0.38, y: 0.401 };
    pts[153] = { x: 0.42, y: 0.401 };
    pts[385] = { x: 0.58, y: 0.399 };
    pts[387] = { x: 0.62, y: 0.399 };
    pts[380] = { x: 0.58, y: 0.401 };
    pts[373] = { x: 0.62, y: 0.401 };

    const geom = extractLandmarkGeometry(pts, true, 223456);
    expect(geom).not.toBeNull();
    expect(geom!.rollDeg).toBeGreaterThan(10);
    expect(geom!.earAvg).toBeLessThan(0.05);
  });
});
