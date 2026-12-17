export type SkyTheme = 'day' | 'dusk' | 'night';
export type UiTheme =
  | 'paper'
  | 'sage'
  | 'porcelain'
  | 'sakura'
  | 'midnight'
  | 'twilight'
  | 'obsidian'
  | 'espresso';
export type SoundscapePreset = 'wind-kalimba' | 'rain-harp' | 'celestial-hum';
export type PaperColorId = 'ivory' | 'sakura' | 'seafoam' | 'ochre' | 'indigo';

export interface FlightPreferences {
  skyTheme: SkyTheme;
  uiTheme: UiTheme;
  soundscape: SoundscapePreset;
  paperColor: PaperColorId;
}

export interface ApiKeyStatus {
  configured: boolean;
  source: 'env' | 'keychain' | 'none';
}

export interface AppRuntimeInfo {
  appVersion: string;
  platform: string;
  arch: string;
  electronVersion: string;
  nodeVersion: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ScalarSample {
  value: number;
  stable: boolean;
  confidence?: number;
  timestampUs: number;
}

export interface DetectionSample {
  detected: boolean;
  stable: boolean;
  timestampUs: number;
}

export interface LandmarkGeometry {
  rollDeg: number;
  yawNorm: number;
  earLeft: number;
  earRight: number;
  earAvg: number;
  landmarkCount: number;
  stable: boolean;
  timestampUs: number;
}

export interface DecodedTelemetryPacket {
  receivedAtMs: number;
  upperTrace: ScalarSample[];
  breathingRate: ScalarSample[];
  pulseRate: ScalarSample[];
  arterialTrace: ScalarSample[];
  blinking: DetectionSample[];
  talking: DetectionSample[];
  happyScore: ScalarSample | null;
  landmarks: LandmarkGeometry | null;
}

export interface ValidationEvent {
  code: number;
  label: string;
  hint: string;
  timestampUs: number;
  receivedAtMs: number;
}

export interface ProbeRecordLine {
  kind: 'meta' | 'metrics' | 'validation' | 'status' | 'error';
  tMs: number;
  payload: unknown;
}

export interface SavedRecordingSummary {
  filename: string;
  sizeBytes: number;
  modifiedIso: string;
}

export interface NativeCameraInfo {
  id: string;
  name: string;
}

export interface NativeStartRequest {
  includeCardio: boolean;
  enableTelemetry: boolean;
  cameraId?: string;
  width?: number;
  height?: number;
  fps?: number;
}

export interface NativePreviewFrame {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface SavedPostcard {
  id: string;
  createdIso: string;
  modeLabel: string;
  durationSec: number;
  breaths: number;
  lanternsLit: number;
  handsFreeVerified?: boolean;
  pngDataUrl: string;
}

export interface PaperWingBridge {
  getApiKeyStatus(): Promise<ApiKeyStatus>;
  getApiKey(): Promise<string | null>;
  saveApiKey(key: string): Promise<{ ok: boolean; error?: string }>;
  clearApiKey(): Promise<{ ok: boolean }>;
  getAppInfo(): Promise<AppRuntimeInfo>;
  saveProbeRecording(filename: string, jsonlContent: string): Promise<{ ok: boolean; path?: string; error?: string }>;
  listRecordings(): Promise<SavedRecordingSummary[]>;
  loadRecording(filename: string): Promise<{ ok: boolean; content?: string; error?: string }>;
  // Native main-process capture (zero IPC frame copy)
  listNativeCameras(): Promise<NativeCameraInfo[]>;
  startNativeCapture(req: NativeStartRequest): Promise<{ ok: boolean; error?: string }>;
  stopNativeCapture(): Promise<{ ok: boolean }>;
  onNativePacket(cb: (pkt: DecodedTelemetryPacket) => void): () => void;
  onNativeValidation(cb: (ev: ValidationEvent) => void): () => void;
  onNativeStatus(cb: (s: { status: number; label: string }) => void): () => void;
  onNativeError(cb: (e: { code: number; message: string; retryable: boolean }) => void): () => void;
  onNativeFps(cb: (fps: number) => void): () => void;
  onNativePreview(cb: (frame: NativePreviewFrame) => void): () => void;
  // Local Keepsake Postcard Rack & Privacy Deletion
  savePostcard(card: SavedPostcard): Promise<{ ok: boolean }>;
  listPostcards(): Promise<SavedPostcard[]>;
  deletePostcard(id: string): Promise<{ ok: boolean }>;
  deleteAllLocalData(): Promise<{ ok: boolean }>;
}

declare global {
  interface Window {
    paperWing: PaperWingBridge;
  }
}
