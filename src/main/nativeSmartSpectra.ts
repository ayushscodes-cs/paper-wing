import type { BrowserWindow } from 'electron';
import {
  SmartSpectraSDK,
  CameraSelection,
  MetricType,
  ValidationCode,
  ProcessingStatus,
  PixelFormat,
} from '@smartspectra/node-sdk';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';
import { extractLandmarkGeometry } from '../core/landmarks';
import type {
  DecodedTelemetryPacket,
  DetectionSample,
  LandmarkGeometry,
  Point2D,
  ScalarSample,
  ValidationEvent,
} from '../shared/types';

const EXPRESSION_HAPPY = 5;

const VALIDATION_LABELS: Record<number, string> = {
  [ValidationCode.kOk]: 'Signal OK',
  [ValidationCode.kNoFaceFound]: 'No Face Found',
  [ValidationCode.kMultipleFacesFound]: 'Multiple Faces',
  [ValidationCode.kFaceNotCentered]: 'Center Face',
  [ValidationCode.kFaceSizeOutOfRange]: 'Face Distance',
  [ValidationCode.kTooDark]: 'Too Dark',
  [ValidationCode.kTooBright]: 'Too Bright',
  [ValidationCode.kChestNotVisible]: 'Show Upper Chest',
  [ValidationCode.kCameraTuning]: 'Camera Tuning',
  [ValidationCode.kFrameRateTooLow]: 'Low Frame Rate',
  [ValidationCode.kExcessiveMotion]: 'Hold Steady',
  [ValidationCode.kFaceTooClose]: 'Move Back Slightly',
  [ValidationCode.kFaceTooFar]: 'Move Closer',
  [ValidationCode.kFaceTooHigh]: 'Face Too High',
  [ValidationCode.kFaceTooLow]: 'Face Too Low',
  [ValidationCode.kFaceNotForward]: 'Face Forward',
};

const PROCESSING_LABELS: Record<number, string> = {
  [ProcessingStatus.kUninitialized]: 'Uninitialized',
  [ProcessingStatus.kIdle]: 'Idle',
  [ProcessingStatus.kStarting]: 'Starting…',
  [ProcessingStatus.kRunning]: 'Running',
  [ProcessingStatus.kStopping]: 'Stopping…',
  [ProcessingStatus.kError]: 'Error',
};

function toNumberTs(ts: unknown): number {
  if (typeof ts === 'number') return ts;
  if (ts && typeof (ts as { toNumber?: () => number }).toNumber === 'function') {
    return (ts as { toNumber: () => number }).toNumber();
  }
  const n = Number(ts);
  return Number.isFinite(n) ? n : 0;
}

export interface NativeStartOptions {
  apiKey: string;
  includeCardio: boolean;
  enableTelemetry: boolean;
  cameraId?: string;
  width?: number;
  height?: number;
  fps?: number;
}

/**
 * Native main-process SmartSpectra controller.
 * Captures directly from Windows DirectShow / OS camera inside C++ with ZERO
 * renderer->main RGBA IPC copying (the exact optimization used by CrossRoads).
 */
export class NativeSmartSpectraController {
  private sdk: SmartSpectraSDK | null = null;
  private win: BrowserWindow;
  private framesThisSecond = 0;
  private fpsInterval: NodeJS.Timeout | null = null;
  private lastPreviewSentMs = 0;
  private previewRgbaBuf: Uint8Array | null = null;

  private lastTs = {
    upperTrace: -1,
    breathingRate: -1,
    pulseRate: -1,
    arterialTrace: -1,
    blinking: -1,
    talking: -1,
    landmarks: -1,
    expression: -1,
  };

  constructor(win: BrowserWindow) {
    this.win = win;
  }

  static listCameras(): Array<{ id: string; name: string }> {
    try {
      return SmartSpectraSDK.availableCameras().map((c, idx) => ({
        id: c.id,
        name: c.name || `Camera ${idx + 1}`,
      }));
    } catch {
      return [];
    }
  }

  private resetTimestamps(): void {
    this.lastTs = {
      upperTrace: -1,
      breathingRate: -1,
      pulseRate: -1,
      arterialTrace: -1,
      blinking: -1,
      talking: -1,
      landmarks: -1,
      expression: -1,
    };
  }

  private emit(channel: string, payload: unknown): void {
    if (!this.win.isDestroyed()) {
      this.win.webContents.send(channel, payload);
    }
  }

  async start(options: NativeStartOptions): Promise<void> {
    await this.stop();
    this.resetTimestamps();

    const requestedMetrics: number[] = [
      MetricType.CHEST_BREATHING,
      MetricType.BREATHING_RATE,
      MetricType.FACE_LANDMARKS,
      MetricType.BLINKING,
      MetricType.TALKING,
      MetricType.EXPRESSIONS,
    ];
    if (options.includeCardio) {
      requestedMetrics.push(MetricType.PULSE_RATE, MetricType.ARTERIAL_PRESSURE_TRACE);
    }

    const sdk = new SmartSpectraSDK({
      apiKey: options.apiKey,
      requestedMetrics,
      enableTelemetry: options.enableTelemetry,
    });
    this.sdk = sdk;

    this.framesThisSecond = 0;
    this.fpsInterval = setInterval(() => {
      const fps = this.framesThisSecond;
      this.framesThisSecond = 0;
      this.emit('paperwing:native-fps', fps);
    }, 1000);

    sdk.on('frameSentThrough', () => {
      this.framesThisSecond++;
    });

    sdk.on('processingStatus', (status) => {
      this.emit('paperwing:native-status', {
        status,
        label: PROCESSING_LABELS[status] ?? `Status ${status}`,
      });
    });

    sdk.on('validationStatus', (code, timestampUs, hint) => {
      const ev: ValidationEvent = {
        code,
        label: VALIDATION_LABELS[code] ?? `Code ${code}`,
        hint: hint || '',
        timestampUs: toNumberTs(timestampUs),
        receivedAtMs: Date.now(),
      };
      this.emit('paperwing:native-validation', ev);
    });

    sdk.on('error', (code, message, retryable) => {
      this.emit('paperwing:native-error', { code, message, retryable });
      // Stop cleanly so the native pipeline never spams dropped-frame warnings
      void this.stop();
    });

    sdk.on('metrics', (buf) => {
      this.handleRawMetrics(buf);
    });

    // Throttled ~7 FPS downsampled preview (160x120 RGBA) using a pre-allocated reusable buffer
    sdk.on('videoOutput', (buf, width, height, stride, pixelFormat) => {
      const now = Date.now();
      if (now - this.lastPreviewSentMs < 145) return;
      this.lastPreviewSentMs = now;
      if (width <= 0 || height <= 0 || !buf || buf.length === 0) return;

      const step = Math.max(1, Math.floor(width / 160));
      const outW = Math.floor(width / step);
      const outH = Math.floor(height / step);
      const needed = outW * outH * 4;
      if (!this.previewRgbaBuf || this.previewRgbaBuf.length !== needed) {
        this.previewRgbaBuf = new Uint8Array(needed);
      }
      const rgba = this.previewRgbaBuf;
      const isBgr = pixelFormat === PixelFormat.kBGR || pixelFormat === PixelFormat.kBGRA;
      const bpp =
        pixelFormat === PixelFormat.kRGBA || pixelFormat === PixelFormat.kBGRA ? 4 : 3;
      const maxSrc = buf.length - 3;

      let dst = 0;
      if (isBgr) {
        for (let y = 0; y < outH; y++) {
          const rowBase = y * step * stride;
          for (let x = 0; x < outW; x++) {
            const src = rowBase + x * step * bpp;
            if (src <= maxSrc) {
              rgba[dst] = buf[src + 2];
              rgba[dst + 1] = buf[src + 1];
              rgba[dst + 2] = buf[src];
              rgba[dst + 3] = 255;
            }
            dst += 4;
          }
        }
      } else {
        for (let y = 0; y < outH; y++) {
          const rowBase = y * step * stride;
          for (let x = 0; x < outW; x++) {
            const src = rowBase + x * step * bpp;
            if (src <= maxSrc) {
              rgba[dst] = buf[src];
              rgba[dst + 1] = buf[src + 1];
              rgba[dst + 2] = buf[src + 2];
              rgba[dst + 3] = 255;
            }
            dst += 4;
          }
        }
      }

      this.emit('paperwing:native-preview', { width: outW, height: outH, rgba });
    });

    const selection = options.cameraId
      ? CameraSelection.byId(options.cameraId)
      : CameraSelection.default;

    sdk.useCamera(selection, {
      width: options.width ?? 640,
      height: options.height ?? 480,
      fps: options.fps ?? 30,
    });

    sdk.start();
  }

  private handleRawMetrics(buf: Buffer): void {
    if (!buf || buf.length === 0) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const decoded = decodeMetrics(buf) as any;
    if (!decoded || Buffer.isBuffer(decoded)) return;

    const nowMs = Date.now();

    const upperTrace: ScalarSample[] = [];
    for (const item of decoded.breathing?.upperTrace ?? []) {
      const ts = toNumberTs(item.timestamp);
      if (ts > this.lastTs.upperTrace && Number.isFinite(item.value)) {
        this.lastTs.upperTrace = ts;
        upperTrace.push({ value: item.value, stable: Boolean(item.stable), timestampUs: ts });
      }
    }

    const breathingRate: ScalarSample[] = [];
    for (const item of decoded.breathing?.rate ?? []) {
      const ts = toNumberTs(item.timestamp);
      if (ts > this.lastTs.breathingRate && Number.isFinite(item.value)) {
        this.lastTs.breathingRate = ts;
        breathingRate.push({
          value: item.value,
          stable: Boolean(item.stable),
          confidence: typeof item.confidence === 'number' ? item.confidence : undefined,
          timestampUs: ts,
        });
      }
    }

    const pulseRate: ScalarSample[] = [];
    for (const item of decoded.cardio?.pulseRate ?? []) {
      const ts = toNumberTs(item.timestamp);
      if (ts > this.lastTs.pulseRate && Number.isFinite(item.value)) {
        this.lastTs.pulseRate = ts;
        pulseRate.push({
          value: item.value,
          stable: Boolean(item.stable),
          confidence: typeof item.confidence === 'number' ? item.confidence : undefined,
          timestampUs: ts,
        });
      }
    }

    const arterialTrace: ScalarSample[] = [];
    for (const item of decoded.cardio?.arterialPressureTrace ?? []) {
      const ts = toNumberTs(item.timestamp);
      if (ts > this.lastTs.arterialTrace && Number.isFinite(item.value)) {
        this.lastTs.arterialTrace = ts;
        arterialTrace.push({
          value: item.value,
          stable: Boolean(item.stable),
          confidence: typeof item.confidence === 'number' ? item.confidence : undefined,
          timestampUs: ts,
        });
      }
    }

    const blinking: DetectionSample[] = [];
    for (const item of decoded.face?.blinking ?? []) {
      const ts = toNumberTs(item.timestamp);
      if (ts > this.lastTs.blinking) {
        this.lastTs.blinking = ts;
        blinking.push({
          detected: Boolean(item.detected),
          stable: Boolean(item.stable),
          timestampUs: ts,
        });
      }
    }

    const talking: DetectionSample[] = [];
    for (const item of decoded.face?.talking ?? []) {
      const ts = toNumberTs(item.timestamp);
      if (ts > this.lastTs.talking) {
        this.lastTs.talking = ts;
        talking.push({
          detected: Boolean(item.detected),
          stable: Boolean(item.stable),
          timestampUs: ts,
        });
      }
    }

    let happyScore: ScalarSample | null = null;
    const expressions = decoded.face?.expression ?? [];
    if (expressions.length > 0) {
      const latest = expressions[expressions.length - 1];
      const ts = toNumberTs(latest.timestamp);
      if (ts > this.lastTs.expression) {
        this.lastTs.expression = ts;
        const scores = latest.scores ?? [];
        for (let i = 0; i < scores.length; i++) {
          const s = scores[i];
          if (s.type === EXPRESSION_HAPPY && Number.isFinite(s.confidence)) {
            happyScore = {
              value: s.confidence,
              stable: Boolean(latest.stable),
              confidence: s.confidence,
              timestampUs: ts,
            };
            break;
          }
        }
      }
    }

    let landmarks: LandmarkGeometry | null = null;
    const lmList = decoded.face?.landmarks ?? [];
    if (lmList.length > 0) {
      const latestLm = lmList[lmList.length - 1];
      const ts = toNumberTs(latestLm.timestamp);
      if (ts > this.lastTs.landmarks && Array.isArray(latestLm.value)) {
        this.lastTs.landmarks = ts;
        landmarks = extractLandmarkGeometry(
          latestLm.value as Point2D[],
          Boolean(latestLm.stable),
          ts
        );
      }
    }

    if (
      upperTrace.length > 0 ||
      breathingRate.length > 0 ||
      pulseRate.length > 0 ||
      arterialTrace.length > 0 ||
      blinking.length > 0 ||
      talking.length > 0 ||
      happyScore !== null ||
      landmarks !== null
    ) {
      const pkt: DecodedTelemetryPacket = {
        receivedAtMs: nowMs,
        upperTrace,
        breathingRate,
        pulseRate,
        arterialTrace,
        blinking,
        talking,
        happyScore,
        landmarks,
      };
      this.emit('paperwing:native-packet', pkt);
    }
  }

  async stop(): Promise<void> {
    if (this.fpsInterval) {
      clearInterval(this.fpsInterval);
      this.fpsInterval = null;
    }
    if (!this.sdk) return;
    const current = this.sdk;
    this.sdk = null;
    try {
      await current.stopAsync();
    } catch {
      // Ignore stop errors
    }
    try {
      await current.destroy();
    } catch {
      // Ignore destroy errors
    }
  }
}
