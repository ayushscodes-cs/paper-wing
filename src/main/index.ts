import { app, BrowserWindow, ipcMain, safeStorage, session } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { bindSmartSpectraIpc } from '@smartspectra/node-sdk/main';
import { NativeSmartSpectraController } from './nativeSmartSpectra';
import type { ApiKeyStatus, AppRuntimeInfo, NativeStartRequest, SavedPostcard, SavedRecordingSummary } from '../shared/types';

let nativeController: NativeSmartSpectraController | null = null;

// Load .env from project root without failing if absent
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const isDev = !app.isPackaged;
const DEV_SERVER_URL = 'http://localhost:5173';

function getEncryptedKeyPath(): string {
  return path.join(app.getPath('userData'), 'smartspectra-key.enc');
}

function getPostcardsPath(): string {
  return path.join(app.getPath('userData'), 'postcards.json');
}

function readPostcards(): SavedPostcard[] {
  const file = getPostcardsPath();
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as SavedPostcard[];
  } catch {
    return [];
  }
}

function getRecordingsDir(): string {
  const dir = isDev
    ? path.resolve(process.cwd(), 'probe-recordings')
    : path.join(app.getPath('userData'), 'probe-recordings');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function readStoredApiKey(): { key: string | null; source: ApiKeyStatus['source'] } {
  const envKey = process.env.SMARTSPECTRA_API_KEY?.trim();
  if (envKey && envKey !== 'your_api_key_here') {
    return { key: envKey, source: 'env' };
  }

  const keyFile = getEncryptedKeyPath();
  if (fs.existsSync(keyFile) && safeStorage.isEncryptionAvailable()) {
    try {
      const encrypted = fs.readFileSync(keyFile);
      const decrypted = safeStorage.decryptString(encrypted).trim();
      if (decrypted) {
        return { key: decrypted, source: 'keychain' };
      }
    } catch {
      return { key: null, source: 'none' };
    }
  }
  return { key: null, source: 'none' };
}

function isAllowedAppOrigin(url: string): boolean {
  if (!url) return false;
  if (isDev && url.startsWith(DEV_SERVER_URL)) return true;
  if (url.startsWith('file://')) return true;
  return false;
}

function createWindow(): BrowserWindow {
  const iconPath = path.join(__dirname, '../build/icon.png');
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#1b1824',
    title: 'Paper Wing — Hands-Free Dusk Flight',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  win.maximize();

  // Official Presage SmartSpectra Electron IPC bridge (one per BrowserWindow)
  bindSmartSpectraIpc(win);
  nativeController = new NativeSmartSpectraController(win);

  win.on('closed', () => {
    void nativeController?.stop();
    nativeController = null;
  });

  if (isDev) {
    win.loadURL(DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle('paperwing:get-api-key-status', (): ApiKeyStatus => {
    const { key, source } = readStoredApiKey();
    return { configured: Boolean(key), source };
  });

  ipcMain.handle('paperwing:get-api-key', (): string | null => {
    return readStoredApiKey().key;
  });

  ipcMain.handle('paperwing:save-api-key', (_event, rawKey: string) => {
    const trimmed = (rawKey ?? '').trim();
    if (!trimmed) {
      return { ok: false, error: 'API key cannot be empty.' };
    }
    if (!safeStorage.isEncryptionAvailable()) {
      return { ok: false, error: 'System encryption (DPAPI/Keychain) is unavailable; please place SMARTSPECTRA_API_KEY in .env.' };
    }
    try {
      const encrypted = safeStorage.encryptString(trimmed);
      fs.writeFileSync(getEncryptedKeyPath(), encrypted);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('paperwing:clear-api-key', () => {
    const keyFile = getEncryptedKeyPath();
    if (fs.existsSync(keyFile)) {
      fs.unlinkSync(keyFile);
    }
    return { ok: true };
  });

  ipcMain.handle('paperwing:get-app-info', (): AppRuntimeInfo => ({
    appVersion: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
  }));

  ipcMain.handle('paperwing:save-probe-recording', (_event, filename: string, jsonlContent: string) => {
    try {
      const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const finalName = safeName.endsWith('.jsonl') ? safeName : `${safeName}.jsonl`;
      const fullPath = path.join(getRecordingsDir(), finalName);
      fs.writeFileSync(fullPath, jsonlContent, 'utf-8');
      return { ok: true, path: fullPath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('paperwing:list-recordings', (): SavedRecordingSummary[] => {
    const dir = getRecordingsDir();
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.jsonl'))
      .map((filename) => {
        const stat = fs.statSync(path.join(dir, filename));
        return {
          filename,
          sizeBytes: stat.size,
          modifiedIso: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.modifiedIso.localeCompare(a.modifiedIso));
  });

  ipcMain.handle('paperwing:load-recording', (_event, filename: string) => {
    try {
      const safeName = path.basename(filename);
      const fullPath = path.join(getRecordingsDir(), safeName);
      if (!fs.existsSync(fullPath)) {
        return { ok: false, error: 'Recording not found.' };
      }
      const content = fs.readFileSync(fullPath, 'utf-8');
      return { ok: true, content };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('paperwing:list-native-cameras', () => {
    return NativeSmartSpectraController.listCameras();
  });

  ipcMain.handle('paperwing:start-native-capture', async (_event, req: NativeStartRequest) => {
    const apiKey = readStoredApiKey().key;
    if (!apiKey) {
      return { ok: false, error: 'No SmartSpectra API key configured.' };
    }
    if (!nativeController) {
      return { ok: false, error: 'Main window is not ready.' };
    }
    try {
      await nativeController.start({
        apiKey,
        includeCardio: req.includeCardio,
        enableTelemetry: req.enableTelemetry,
        cameraId: req.cameraId,
        width: req.width ?? 640,
        height: req.height ?? 480,
        fps: req.fps ?? 30,
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('paperwing:stop-native-capture', async () => {
    await nativeController?.stop();
    return { ok: true };
  });

  ipcMain.handle('paperwing:list-postcards', (): SavedPostcard[] => {
    return readPostcards();
  });

  ipcMain.handle('paperwing:save-postcard', (_event, card: SavedPostcard) => {
    const existing = readPostcards().filter((c) => c.id !== card.id);
    const updated = [card, ...existing].slice(0, 24);
    fs.writeFileSync(getPostcardsPath(), JSON.stringify(updated, null, 2), 'utf-8');
    return { ok: true };
  });

  ipcMain.handle('paperwing:delete-postcard', (_event, id: string) => {
    const updated = readPostcards().filter((c) => c.id !== id);
    fs.writeFileSync(getPostcardsPath(), JSON.stringify(updated, null, 2), 'utf-8');
    return { ok: true };
  });

  ipcMain.handle('paperwing:delete-all-local-data', () => {
    const keyFile = getEncryptedKeyPath();
    if (fs.existsSync(keyFile)) fs.unlinkSync(keyFile);
    const postcardsFile = getPostcardsPath();
    if (fs.existsSync(postcardsFile)) fs.unlinkSync(postcardsFile);
    const userRecordingsDir = path.join(app.getPath('userData'), 'probe-recordings');
    if (fs.existsSync(userRecordingsDir)) {
      for (const entry of fs.readdirSync(userRecordingsDir)) {
        if (entry.endsWith('.jsonl')) {
          try {
            fs.unlinkSync(path.join(userRecordingsDir, entry));
          } catch {
            // Ignore missing/locked recording files
          }
        }
      }
    }
    return { ok: true };
  });
}

app.whenReady().then(() => {
  // Strictly allow ONLY video camera access for our own app page; never microphone, never remote URLs
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const reqUrl = details?.requestingUrl || webContents?.getURL() || '';
    if (permission === 'media' && isAllowedAppOrigin(reqUrl)) {
      const mediaTypes = (details as { mediaTypes?: string[] })?.mediaTypes;
      const requestsAudio = Array.isArray(mediaTypes) && mediaTypes.includes('audio');
      callback(!requestsAudio);
      return;
    }
    callback(false);
  });

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
