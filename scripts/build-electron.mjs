import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function buildElectron() {
  // 0. Bootstrap entry (sets Windows unpacked DLL PATH + SMARTSPECTRA_CAPI_PATH before SDK loads)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/main/bootstrap.ts')],
    outfile: path.join(rootDir, 'dist-electron/main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron', './main-app.cjs'],
    sourcemap: false,
  });

  // 1. Main process bundle (keep electron & @smartspectra/node-sdk external so koffi loads native DLLs cleanly)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/main/index.ts')],
    outfile: path.join(rootDir, 'dist-electron/main-app.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron', '@smartspectra/node-sdk', '@smartspectra/node-sdk/main', '@smartspectra/node-sdk/messages'],
    sourcemap: true,
  });

  // 2. Sandboxed preload bundle (bundles @smartspectra/node-sdk/preload + paperWingBridge into one file)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src/preload/index.ts')],
    outfile: path.join(rootDir, 'dist-electron/preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
    sourcemap: true,
  });

  console.log('[build-electron] Built dist-electron/main.cjs and dist-electron/preload.cjs');
}

buildElectron().catch((err) => {
  console.error('[build-electron] Failed:', err);
  process.exit(1);
});
