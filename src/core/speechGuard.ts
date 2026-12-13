/**
 * Bridges brief gaps (< 600ms) in SmartSpectra `face.talking` so mid-sentence pauses
 * do not cause rapid state flickering, while requiring 250ms of speech to engage.
 */
export class SpeechGuard {
  private speaking = false;
  private firstDetectedMs: number | null = null;
  private lastDetectedMs = -10_000;
  private readonly engageMs: number;
  private readonly releaseGapMs: number;

  constructor(engageMs = 250, releaseGapMs = 650) {
    this.engageMs = engageMs;
    this.releaseGapMs = releaseGapMs;
  }

  reset(): void {
    this.speaking = false;
    this.firstDetectedMs = null;
    this.lastDetectedMs = -10_000;
  }

  push(detected: boolean, tMs: number): boolean {
    if (detected) {
      this.lastDetectedMs = tMs;
      if (this.firstDetectedMs === null) {
        this.firstDetectedMs = tMs;
      }
      if (tMs - this.firstDetectedMs >= this.engageMs) {
        this.speaking = true;
      }
    } else if (tMs - this.lastDetectedMs > this.releaseGapMs) {
      this.speaking = false;
      this.firstDetectedMs = null;
    }
    return this.speaking;
  }

  isSpeaking(): boolean {
    return this.speaking;
  }
}
