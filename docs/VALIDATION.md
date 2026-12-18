# Hardware Validation & What Testing the Real SmartSpectra SDK Taught Me

Every threshold, filter, and architectural choice in **Paper Wing** was tuned against real recordings from an integrated Windows 11 laptop webcam running `@smartspectra/node-sdk@3.5.0` — never synthetic sine waves.

This document records what actually broke on real hardware, the raw numbers measured from real sessions, and how each issue was fixed.

---

## 1. Test Environment

| Component | Measured Setup |
| :--- | :--- |
| **OS** | Windows 11 (x64) |
| **Runtime** | Electron `34.3.0`, Node `24.20.0`, TypeScript `5.8.2` |
| **SDK** | `@smartspectra/node-sdk@3.5.0` (`@smartspectra/node-sdk-win32-x64` via `koffi` pure FFI) |
| **Camera** | Integrated laptop webcam, `640×480 @ 30 fps` |
| **Telemetry** | `enableTelemetry: false` (off by default) |

---

## 2. Six Real Hardware Findings (And How Each One Changed the Code)

### Finding 1: Chromium `getUserMedia` + IPC Throttled to 15–17 FPS and Killed the SDK
- **What happened:** In the first prototype, frames were captured in the Electron renderer via `getUserMedia`, drawn to an offscreen `<canvas>`, copied as RGBA buffers across Electron IPC, and pushed into the SDK. On Windows, that pipeline plateaued at **15–17 FPS** and terminated after ~10 seconds with **`Error 14 (kSustainedLowFrameRate)`**.
- **Fix:** Built a native main-process DirectShow controller ([`src/main/nativeSmartSpectra.ts`](../src/main/nativeSmartSpectra.ts)) using `sdk.useCamera(CameraSelection.default, { width: 640, height: 480, fps: 30 })` so raw frames stay inside C++ with zero renderer→main IPC copying.
- **Measured result:** Locked at **29–31 FPS** with **0 `Low Frame Rate` validation events** across a continuous **156.0-second** session (`4,471` total validation packets). The optional corner mirror is downsampled from `videoOutput` to `160×120 @ ~7 FPS` using a single pre-allocated `Uint8Array`.

### Finding 2: Chest Breathing (`upperTrace`) Has Massive Posture Spikes
- **What happened:** During normal calm breathing, `breathing.upperTrace` sat cleanly between **`p10 = -4.86`** and **`p90 = +4.10`**. However, leaning forward or adjusting posture produced sudden transient spikes up to **`-85.58`** and **`+73.41`**. Standard min/max normalization crushed normal breaths into a tiny 5% sliver of screen height.
- **Fix:** [`BreathThermalSolver`](../src/core/breathThermal.ts) rejects outliers `|smoothedRaw| >= 40` from the normalization window and normalizes against rolling **`p10..p90`** bounds over a 14-second window stored in a zero-GC `1024`-slot typed ring buffer (`Float64Array`/`Float32Array`, recomputing percentiles via native `Float32Array.prototype.sort()` at 5 Hz).

### Finding 3: `face.expression (HAPPY)` Outputs on a `0..100` Scale — And Non-Expression Packets Can Swallow Chimes
- **What happened:** Two bugs showed up in real recordings:
  1. `ExpressionType.HAPPY` (`type === 5`) reports confidence in **`0..100`** (neutral median **`0.02%`**, `p90 = 0.51%`, genuine smile peak **`98.99%–99.52%`**).
  2. When a smile crossed the threshold on packet *N*, a subsequent breathing-only packet *N+1* arrived 10ms later with `happyScore: null` and overwrote `chimeFired: false` before the animation frame read it.
- **Fix:** Tuned [`SmileChimeDetector`](../src/core/smileChime.ts) to `thresholdPct = 32`, `holdMs = 300ms`, `cooldownMs = 1600ms`, and latched `pendingSmileChimeRef` immediately upon packet ingestion in [`FlightExperience.tsx`](../src/renderer/components/FlightExperience.tsx) so chimes are never dropped.

### Finding 4: Adaptive Neutral-Roll Chasing Caused Left/Right Steering Asymmetry
- **What happened:** An early version gently shifted `neutralRollDeg` toward `geom.rollDeg` whenever the head was inside the `±4°` deadzone. During real flights, tilting *slowly* to the right dragged `neutralRollDeg` sideways — making a straight head read as a tilt and breaking left/right symmetry.
- **Measured reality:** Across `1,385` stable frames in the bundled showcase flight (`src/assets/sample-flight.jsonl`), the user's natural straight-ahead median roll was **`+0.52°`** (`p10 = -4.68°`, `p90 = +4.72°`, intentional tilts reaching **`-45.77°..+47.15°`**).
- **Fix:** Removed live neutral mutation completely in [`LandmarkSteerSolver`](../src/core/steerSolver.ts). Neutral roll/yaw is now calibrated once over a time-based **0.8s–2.2s** settle window (ignoring the first 0.8s while your hand leaves the mouse), clamped to sane straight-head bounds (`[-4°, +4°]`), and held fixed with a clean `±4.0°` deadzone.

### Finding 5: Landmark Eye Aspect Ratio (EAR) Gives Clean 6× Separation for Eyes-Closed Autopilot
- **What happened:** `face.blinking` detects quick ~150ms blinks, not intentional multi-second eye closure.
- **Measured reality:** Computing 6-point Eye Aspect Ratio directly from the 478 `face.landmarks` points gave an open-eye median of **`0.26–0.27`** and closed-eye floor of **`0.01–0.045`** (a ~6× drop).
- **Fix:** [`LandmarkSteerSolver`](../src/core/steerSolver.ts) triggers gentle **Autopilot Rest** when `earAvg / openEar < 0.56` is held continuously for **`2.2 seconds`**, completely ignoring normal 150–300ms blinks.

### Finding 6: Lighting Directly Controls Cardio Lock Latency (Never Fake Vitals!)
- **What happened:** In a dim/backlit late-night test (light behind head), `cardio.pulseRate` did not lock while `Show Upper Chest` was active. Under normal front-facing room light (`src/assets/sample-flight.jsonl`), stable arterial pulse (`71.07–81.22 bpm`, median **`76.34 bpm`**) locked at **`22.36s`** and produced **`1,500`** arterial waveform samples.
- **Fix:** [`HeartbeatPulseDetector`](../src/core/heartbeatPulse.ts) strictly requires `stable === true` and physiologically valid bounds (`35–210 bpm`, `3–40 breaths/min`), expiring stale readings after 45s. While warming up or backlit, no pulse number is shown and fireflies remain at gentle ambient brightness instead of faking heartbeats.

---

## 3. Raw Empirical Session Tables

### Session A — Long Stability Run (`probe-2026-12-13T16-51-50.jsonl`)
- **Duration:** `156.0s` (`8,849` JSONL lines) · **Low Frame Rate Events:** `0`

| Signal | Samples | Min | p10 | Median | p90 | Max |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `breathing.upperTrace` | 4,246 | -85.58 | -4.86 | -0.67 | +4.10 | +73.41 |
| `breathing.rate` (stable) | 12 | 3.46 | 7.45 | 15.06 | 17.01 | 22.91 |
| `cardio.pulseRate` (stable) | 19 | 62.41 | 62.46 | 72.75 | 75.09 | 76.26 |
| `cardio.arterialPressureTrace` | 1,092 | -0.92 | -0.61 | -0.06 | +0.65 | +1.19 |
| `face.landmarks` Roll (°) | 2,325 | -38.59 | -4.05 | 0.00 | +3.23 | +38.81 |
| `face.landmarks` EAR | 2,325 | 0.01 | 0.17 | 0.26 | 0.31 | 0.38 |
| `face.expression` HAPPY (%) | 2,283 | 0.00 | 0.00 | 0.02 | 0.51 | 98.99 |

### Session B — Bundled Judge Replay (`src/assets/sample-flight.jsonl`)
- **Duration:** `65.9s` (`1,943` JSONL lines) · **First Cardio Lock:** `22.36s` · **First Landmarks/Breath:** `10.14s`

| Signal | Samples | Min | p10 | Median | p90 | Max |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `breathing.upperTrace` | 1,626 | -8.74 | -4.32 | -1.29 | +1.37 | +6.23 |
| `breathing.rate` (stable) | 3 | 8.45 | 8.45 | 19.13 | 19.13 | 19.20 |
| `cardio.pulseRate` (stable) | 38 | 71.07 | 73.03 | 76.34 | 79.51 | 81.22 |
| `cardio.arterialPressureTrace` | 1,500 | -0.82 | -0.53 | -0.06 | +0.61 | +1.00 |
| `face.landmarks` Roll (°) | 1,385 | -45.77 | -4.68 | +0.52 | +4.24 | +47.15 |
| `face.landmarks` EAR | 1,385 | 0.02 | 0.21 | 0.27 | 0.30 | 0.34 |
| `face.expression` HAPPY (%) | 1,319 | 0.00 | 0.02 | 0.08 | 0.76 | 99.52 |

---

## 4. Measured Performance & GPU Optimization Benchmarks

Running 60 FPS WebGL alongside 30 FPS C++ MediaPipe/SmartSpectra on an integrated Windows laptop GPU exposed specific bottlenecks that were measured and eliminated:

| Optimization | Before | After |
| :--- | :--- | :--- |
| Full 156s 30 FPS replay (`tests/signalEngine.test.ts`) | `818–1,115 ms` | **`343–388 ms`** (>2.3× faster via typed ring buffer + native `Float32Array.sort`) |
| Edge-case & bundled replay suite (`tests/replayAndEdgeCases.test.ts`) | `192–234 ms` | **`74–95 ms`** (~2.5× faster) |
| Canyon mountain WebGL draw calls | `96` separate `ConeGeometry` meshes | **`8`** `THREE.InstancedMesh` draw calls (12× reduction) |
| Canyon ridge fragment shader | Full PBR `MeshStandardMaterial` | Matte `MeshLambertMaterial` (~4× cheaper on integrated GPU) |
| In-flight HUD compositor blur passes | `8` live `backdrop-filter: blur()` pills | **`0`** during active flight (glass preserved on idle Welcome/Settings/Pause) |
| Wingtip trail & mirror preview allocations | `120` GPU buffer allocs/sec + `76.8 KB` RGBA copies 7×/sec | **0** per-frame heap allocations (pre-allocated `Float32Array` & cached `ImageData`) |

---

## 5. Automated Verification Suite (`npm test`)

Run `npm test` to execute all **33 Vitest unit and replay tests** across:
- [`tests/landmarks.test.ts`](../tests/landmarks.test.ts) — 478-landmark roll, yaw, and 6-point EAR geometry
- [`tests/signalEngine.test.ts`](../tests/signalEngine.test.ts) — breath normalization, outlier gating, speech guard, smile chime hold/cooldown, heartbeat readiness, and full 156s real webcam replay
- [`tests/replayAndEdgeCases.test.ts`](../tests/replayAndEdgeCases.test.ts) — NaN/Infinity resilience, ring-buffer window eviction, non-drifting roll/yaw symmetry, stale vital expiry, and bundled `sample-flight.jsonl` integrity
