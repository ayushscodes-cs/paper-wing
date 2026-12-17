import type { DecodedTelemetryPacket, ProbeRecordLine } from '../shared/types';

export interface ReplayCallbacks {
  onPacket: (pkt: DecodedTelemetryPacket, tMs: number) => void;
  onComplete?: () => void;
}

/**
 * Replays a real recorded SmartSpectra JSONL telemetry session at 1x wall-clock speed
 * through the exact same PaperWingSignalEngine used for live flights.
 */
export class JsonlReplayPlayer {
  private metricEvents: Array<{ tMs: number; pkt: DecodedTelemetryPacket }> = [];
  private timerId: number | null = null;
  private startWallMs = 0;
  private pausedAtMs: number | null = null;
  private cursor = 0;
  private callbacks: ReplayCallbacks;

  constructor(jsonlContent: string, callbacks: ReplayCallbacks) {
    this.callbacks = callbacks;
    const rawLines = jsonlContent.trim().split('\n');
    let firstTMs: number | null = null;

    for (const raw of rawLines) {
      if (!raw.trim()) continue;
      try {
        const parsed = JSON.parse(raw) as ProbeRecordLine;
        if (parsed.kind === 'metrics' && parsed.payload) {
          if (firstTMs === null) firstTMs = parsed.tMs;
          this.metricEvents.push({
            tMs: parsed.tMs - firstTMs,
            pkt: parsed.payload as DecodedTelemetryPacket,
          });
        }
      } catch {
        // Ignore malformed lines
      }
    }
  }

  getDurationSec(): number {
    if (this.metricEvents.length === 0) return 0;
    return this.metricEvents[this.metricEvents.length - 1].tMs / 1000;
  }

  start(): void {
    this.stop();
    if (this.metricEvents.length === 0) {
      this.callbacks.onComplete?.();
      return;
    }
    this.cursor = 0;
    this.pausedAtMs = null;
    this.startWallMs = performance.now();

    const tick = () => {
      if (this.pausedAtMs !== null) return;
      const elapsed = performance.now() - this.startWallMs;
      while (this.cursor < this.metricEvents.length && this.metricEvents[this.cursor].tMs <= elapsed) {
        const ev = this.metricEvents[this.cursor++];
        this.callbacks.onPacket(ev.pkt, ev.tMs);
      }
      if (this.cursor >= this.metricEvents.length) {
        this.stop();
        this.callbacks.onComplete?.();
      }
    };

    this.timerId = window.setInterval(tick, 25);
  }

  pause(): void {
    if (this.timerId !== null && this.pausedAtMs === null) {
      this.pausedAtMs = performance.now();
    }
  }

  resume(): void {
    if (this.pausedAtMs !== null) {
      this.startWallMs += performance.now() - this.pausedAtMs;
      this.pausedAtMs = null;
    }
  }

  stop(): void {
    this.pausedAtMs = null;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }
}
