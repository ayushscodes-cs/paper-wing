import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const probeDir = path.join(rootDir, 'probe-recordings');
const targetFile = path.join(rootDir, 'src/assets/sample-flight.jsonl');

if (!fs.existsSync(probeDir)) {
  console.error('No probe-recordings/ directory found. Record a session in Signal Probe Lab first.');
  process.exit(1);
}

const files = fs
  .readdirSync(probeDir)
  .filter((f) => f.endsWith('.jsonl'))
  .map((f) => ({
    name: f,
    full: path.join(probeDir, f),
    mtime: fs.statSync(path.join(probeDir, f)).mtimeMs,
  }))
  .sort((a, b) => b.mtime - a.mtime);

if (files.length === 0) {
  console.error('No .jsonl files found in probe-recordings/. Record and save a session in Signal Probe Lab first.');
  process.exit(1);
}

const newest = files[0];
const rawLines = fs
  .readFileSync(newest.full, 'utf-8')
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l));

const metricLines = rawLines.filter((l) => l.kind === 'metrics' && l.payload);
if (metricLines.length < 30) {
  console.error(`Recording ${newest.name} only has ${metricLines.length} metric lines. Record at least ~45 seconds.`);
  process.exit(1);
}

// Keep up to the last 75 seconds so the bundled file stays compact (~1 MB) and showcases settled pulse + all actions
const maxT = metricLines[metricLines.length - 1].tMs;
const minT = Math.max(metricLines[0].tMs, maxT - 75_000);
const kept = metricLines.filter((l) => l.tMs >= minT);
const baseT = kept[0].tMs;

const outLines = [
  JSON.stringify({
    kind: 'meta',
    tMs: 0,
    payload: {
      note: 'Bundled real 30fps SmartSpectra SDK v3.5.0 recording excerpt (metrics only, zero video)',
    },
  }),
  ...kept.map((l) => JSON.stringify({ kind: 'metrics', tMs: l.tMs - baseT, payload: l.payload })),
];

fs.writeFileSync(targetFile, outLines.join('\n') + '\n', 'utf-8');

// Print showcase audit summary
let maxHappy = 0;
let minEar = 1;
let talkFrames = 0;
let stablePulses = 0;
let minRoll = 0;
let maxRoll = 0;
for (const l of kept) {
  const p = l.payload;
  if (p.happyScore?.value > maxHappy) maxHappy = p.happyScore.value;
  if (p.landmarks) {
    if (p.landmarks.earAvg < minEar) minEar = p.landmarks.earAvg;
    if (p.landmarks.rollDeg < minRoll) minRoll = p.landmarks.rollDeg;
    if (p.landmarks.rollDeg > maxRoll) maxRoll = p.landmarks.rollDeg;
  }
  for (const t of p.talking || []) if (t.detected) talkFrames++;
  for (const pr of p.pulseRate || []) if (pr.stable) stablePulses++;
}

const durSec = ((kept[kept.length - 1].tMs - baseT) / 1000).toFixed(1);
console.log(`\n✓ Updated src/assets/sample-flight.jsonl from ${newest.name}`);
console.log(`  Duration: ${durSec}s | Lines: ${outLines.length} | Size: ${(fs.statSync(targetFile).size / 1024).toFixed(0)} KB`);
console.log(`  Head Roll range: ${minRoll.toFixed(1)}° .. ${maxRoll.toFixed(1)}°`);
console.log(`  Peak Smile (HAPPY): ${maxHappy.toFixed(1)}%`);
console.log(`  Min Eye Openness (EAR): ${minEar.toFixed(3)} ${minEar < 0.14 ? '(eyes-closed captured!)' : '(keep eyes closed 3s to show autopilot)'}`);
console.log(`  Talking frames: ${talkFrames} | Stable pulse readings: ${stablePulses}\n`);
