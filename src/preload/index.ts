import { contextBridge, ipcRenderer } from 'electron';
import type {
  DecodedTelemetryPacket,
  NativePreviewFrame,
  NativeStartRequest,
  PaperWingBridge,
  SavedPostcard,
  ValidationEvent,
} from '../shared/types';

// Wire Presage SmartSpectra's official preload MessagePort bridge first
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('@smartspectra/node-sdk/preload');

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const paperWingBridge: PaperWingBridge = {
  getApiKeyStatus: () => ipcRenderer.invoke('paperwing:get-api-key-status'),
  getApiKey: () => ipcRenderer.invoke('paperwing:get-api-key'),
  saveApiKey: (key: string) => ipcRenderer.invoke('paperwing:save-api-key', key),
  clearApiKey: () => ipcRenderer.invoke('paperwing:clear-api-key'),
  getAppInfo: () => ipcRenderer.invoke('paperwing:get-app-info'),
  saveProbeRecording: (filename: string, jsonlContent: string) =>
    ipcRenderer.invoke('paperwing:save-probe-recording', filename, jsonlContent),
  listRecordings: () => ipcRenderer.invoke('paperwing:list-recordings'),
  loadRecording: (filename: string) => ipcRenderer.invoke('paperwing:load-recording', filename),
  listNativeCameras: () => ipcRenderer.invoke('paperwing:list-native-cameras'),
  startNativeCapture: (req: NativeStartRequest) => ipcRenderer.invoke('paperwing:start-native-capture', req),
  stopNativeCapture: () => ipcRenderer.invoke('paperwing:stop-native-capture'),
  onNativePacket: (cb) => subscribe<DecodedTelemetryPacket>('paperwing:native-packet', cb),
  onNativeValidation: (cb) => subscribe<ValidationEvent>('paperwing:native-validation', cb),
  onNativeStatus: (cb) => subscribe<{ status: number; label: string }>('paperwing:native-status', cb),
  onNativeError: (cb) => subscribe<{ code: number; message: string; retryable: boolean }>('paperwing:native-error', cb),
  onNativeFps: (cb) => subscribe<number>('paperwing:native-fps', cb),
  onNativePreview: (cb) => subscribe<NativePreviewFrame>('paperwing:native-preview', cb),
  savePostcard: (card: SavedPostcard) => ipcRenderer.invoke('paperwing:save-postcard', card),
  listPostcards: () => ipcRenderer.invoke('paperwing:list-postcards'),
  deletePostcard: (id: string) => ipcRenderer.invoke('paperwing:delete-postcard', id),
  deleteAllLocalData: () => ipcRenderer.invoke('paperwing:delete-all-local-data'),
};

contextBridge.exposeInMainWorld('paperWing', paperWingBridge);
