import {
  SmartSpectraSDK,
  MetricType,
  ValidationCode,
  ProcessingStatus,
} from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';
import { extractLandmarkGeometry } from '../../core/landmarks';
import type {
  DecodedTelemetryPacket,
  DetectionSample,
  LandmarkGeometry,
  Point2D,
  ScalarSample,
  ValidationEvent,
} from '../../shared/types';

// ExpressionType.HAPPY === 5 per Presage SmartSpectra v3.5.0 protobuf spec
const EXPRESSION_HAPPY = 5;

export interface AdapterCallbacks {
  onStream?: (stream: MediaStream) => void;
  onPacket?: (packet: DecodedTelemetryPacket) => void;
  onValidation?: (event: ValidationEvent) => void;
  onProcessingStatus?: (status: number, label: string) => void;
  onError?: (code: number, message: string, retryable: boolean) => void;
}

export interface StartProbeOptions {
  apiKey: string;
  includeCardio: boolean;
  enableTelemetry: boolean;
  resolution?: '640x480' | '1280x720';
}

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

/**
 * Owns the single set of SmartSpectraSDK renderer event listeners,
 * deduplicates overlapping protobuf windows by monotonic microsecond timestamp,
 * and emits clean DecodedTelemetryPackets.
 */
export class SmartSpectraAdapter {
  private sdk: SmartSpectraSDK | null = null;
  private ownedStream: MediaStream | null = null;
  private callbacks: AdapterCallbacks;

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

  constructor(callbacks: AdapterCallbacks) {
    this.callbacks = callbacks;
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

  async start(options: StartProbeOptions): Promise<void> {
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

    const resolution = options.resolution ?? '640x480';
    const [targetW, targetH] = resolution === '1280x720' ? [1280, 720] : [640, 480];

    // Own the MediaStream explicitly at 640x480 @ 30fps so Windows webcams stay >= 25 fps
    // and renderer->main IPC copies 3x fewer bytes per frame than default 1280x720.
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: targetW },
        height: { ideal: targetH },
        frameRate: { ideal: 30, min: 24 },
      },
      audio: false,
    });
    this.ownedStream = stream;
    this.callbacks.onStream?.(stream);

    const sdk = new SmartSpectraSDK({
      apiKey: options.apiKey,
      requestedMetrics,
      enableTelemetry: options.enableTelemetry,
    });
    this.sdk = sdk;

    // Single listener per event (registering a second listener on the same event replaces the first in v3.5.0)
    sdk.on('streamAvailable', (s) => {
      this.callbacks.onStream?.(s);
    });

    sdk.on('processingStatus', (status) => {
      this.callbacks.onProcessingStatus?.(status, PROCESSING_LABELS[status] ?? `Status ${status}`);
    });

    sdk.on('validationStatus', (code, timestampUs, hint) => {
      this.callbacks.onValidation?.({
        code,
        label: VALIDATION_LABELS[code] ?? `Code ${code}`,
        hint: hint || '',
        timestampUs: toNumberTs(timestampUs),
        receivedAtMs: performance.now(),
      });
    });

    sdk.on('error', (code, message, retryable) => {
      this.callbacks.onError?.(code, message, retryable);
      // Immediately tear down so MediaStreamTrackProcessor stops pushing frames into an errored SDK
      void this.stop();
    });

    sdk.on('metrics', (buf) => {
      this.handleRawMetrics(buf);
    });

    sdk.useMediaStream(stream);
    await sdk.start();
  }

  private handleRawMetrics(buf: Uint8Array): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const decoded = decodeMetrics(buf) as any;
    if (!decoded || decoded instanceof Uint8Array) return;

    const nowMs = performance.now();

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
        const happyEntry = (latest.scores ?? []).find(
          (s: { type: number; confidence: number }) => s.type === EXPRESSION_HAPPY
        );
        if (happyEntry && Number.isFinite(happyEntry.confidence)) {
          happyScore = {
            value: happyEntry.confidence,
            stable: Boolean(latest.stable),
            confidence: happyEntry.confidence,
            timestampUs: ts,
          };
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
      this.callbacks.onPacket?.({
        receivedAtMs: nowMs,
        upperTrace,
        breathingRate,
        pulseRate,
        arterialTrace,
        blinking,
        talking,
        happyScore,
        landmarks,
      });
    }
  }

  async stop(): Promise<void> {
    if (this.sdk) {
      const current = this.sdk;
      this.sdk = null;
      try {
        await current.stop();
      } catch {
        // Ignore stop errors during teardown
      }
      try {
        current.destroy();
      } catch {
        // Ignore destroy errors
      }
    }
    if (this.ownedStream) {
      for (const track of this.ownedStream.getTracks()) {
        track.stop();
      }
      this.ownedStream = null;
    }
  }
}
