import path from 'node:path';
import fs from 'node:fs';
import { app } from 'electron';

// CRITICAL FOR PACKAGED ELECTRON BUILDS:
// @smartspectra/node-sdk resolves smartspectra_capi.dll via require.resolve() at module import time.
// Inside a packaged .exe, require.resolve() points inside app.asar, which Windows LoadLibraryExW cannot load.
// Setting PATH + SMARTSPECTRA_CAPI_PATH to our unpacked extraResources/smartspectra/ directory BEFORE
// importing the SDK guarantees smartspectra_capi.dll and its adjacent DLLs (smartspectra.dll,
// opencv_world4100.dll, vulkan-1.dll) load cleanly on every Windows machine.
if (app.isPackaged && process.platform === 'win32') {
  const sdkDir = path.join(process.resourcesPath, 'smartspectra');
  const capiPath = path.join(sdkDir, 'smartspectra_capi.dll');
  if (fs.existsSync(capiPath)) {
    process.env.PATH = `${sdkDir}${path.delimiter}${process.env.PATH ?? ''}`;
    process.env.SMARTSPECTRA_CAPI_PATH = capiPath;
  }
}

// Now safely load the main Electron entry after native DLL search paths are configured
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('./main-app.cjs');
