import type { LandmarkGeometry, Point2D } from '../shared/types';

// Standard MediaPipe 468/478 Face Mesh indices
const IDX_LEFT_EYE_OUTER = 33;
const IDX_RIGHT_EYE_OUTER = 263;
const IDX_NOSE_TIP = 1;
const IDX_LEFT_CHEEK = 234;
const IDX_RIGHT_CHEEK = 454;

// 6-point Eye Aspect Ratio (EAR) indices
const LEFT_EYE = [33, 160, 158, 133, 153, 144] as const;
const RIGHT_EYE = [362, 385, 387, 263, 373, 380] as const;

function dist(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function computeEar(points: Point2D[], idx: readonly [number, number, number, number, number, number]): number {
  const p1 = points[idx[0]];
  const p2 = points[idx[1]];
  const p3 = points[idx[2]];
  const p4 = points[idx[3]];
  const p5 = points[idx[4]];
  const p6 = points[idx[5]];
  if (!p1 || !p2 || !p3 || !p4 || !p5 || !p6) return 0;

  const horiz = dist(p1, p4);
  if (horiz < 1e-6) return 0;
  const vert1 = dist(p2, p6);
  const vert2 = dist(p3, p5);
  return (vert1 + vert2) / (2 * horiz);
}

/**
 * Extracts head roll (degrees), normalized horizontal yaw (-1..+1),
 * and Eye Aspect Ratio (EAR) from MediaPipe 468/478 2D face landmarks.
 */
export function extractLandmarkGeometry(
  points: Point2D[],
  stable: boolean,
  timestampUs: number
): LandmarkGeometry | null {
  if (!Array.isArray(points) || points.length < 468) {
    return null;
  }

  const leftEye = points[IDX_LEFT_EYE_OUTER];
  const rightEye = points[IDX_RIGHT_EYE_OUTER];
  const nose = points[IDX_NOSE_TIP];
  const leftCheek = points[IDX_LEFT_CHEEK];
  const rightCheek = points[IDX_RIGHT_CHEEK];

  if (!leftEye || !rightEye || !nose || !leftCheek || !rightCheek) {
    return null;
  }

  // Head Roll: angle of the line connecting outer eye corners
  // In standard mirrored webcam view, tilting head right raises leftEye relative to rightEye
  const dx = rightEye.x - leftEye.x;
  const dy = rightEye.y - leftEye.y;
  const rollDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

  // Head Yaw: relative horizontal position of nose tip between left and right cheeks
  const faceWidth = Math.abs(rightCheek.x - leftCheek.x);
  let yawNorm = 0;
  if (faceWidth > 1e-5) {
    const midX = (leftCheek.x + rightCheek.x) / 2;
    yawNorm = Math.max(-1, Math.min(1, ((nose.x - midX) / (faceWidth * 0.5)) * 1.4));
  }

  const earLeft = computeEar(points, LEFT_EYE);
  const earRight = computeEar(points, RIGHT_EYE);
  const earAvg = (earLeft + earRight) / 2;

  return {
    rollDeg,
    yawNorm,
    earLeft,
    earRight,
    earAvg,
    landmarkCount: points.length,
    stable,
    timestampUs,
  };
}
