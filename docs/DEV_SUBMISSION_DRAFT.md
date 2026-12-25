---
title: "Paper Wing — Fly Through Twilight Canyons Using Only Your Breath, Head Tilt, and Smile"
published: false
description: "A 100% hands-free 3D origami flight world built with Electron 34, Three.js, and @smartspectra/node-sdk v3.5.0."
tags: presagechallenge, devchallenge, typescript, threejs
cover_image: https://dev-to-uploads.s3.us-east-2.amazonaws.com/uploads/articles/czx4zgmvunn687gx3cu2.png
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

## What I Built

After hours of typing, I wanted a break where I could sit back, take my hands off the desk, and watch a single slow breath lift folded paper across water instead of staring at a BPM chart.

So I built **Paper Wing**: a calm 3D origami flight desktop app powered by the native C++ Presage SmartSpectra SDK (`@smartspectra/node-sdk@3.5.0`). You inhale to rise on warm thermals, exhale to glide toward the river, tilt (or turn) your head to bank through canyon ridges, and hold a gentle smile to chime sky lanterns. No keyboard, no mouse, no dwell-clicks, and no fail state.

The app also includes three sky atmospheres, eight frosted-glass UI themes, five washi paper colors, three procedural Web Audio soundscapes, a hardcover 3D Field Guide, a developer Signal Probe Lab, and local keepsake flight postcards shaped from your real breathing curve.

---

## Demo

{% youtube FBYokPYu5gA %}

*The demo intentionally keeps `Mirror: Blurred` enabled for personal privacy while streaming live 28–31 FPS SmartSpectra metrics; judges running the app locally can switch to `Mirror: Clear` anytime.*

| Live Amber Dusk Flight | Sunlit Day Flight |
| :---: | :---: |
| ![Live Amber Dusk Flight](https://raw.githubusercontent.com/ayushscodes-cs/paper-wing/master/docs/screenshots/01_breath_and_smile.gif) | ![Sunlit Day Flight](https://raw.githubusercontent.com/ayushscodes-cs/paper-wing/master/docs/screenshots/04_sunlit_day_flight.gif) |

| River Touchdown into Keepsake Postcard | Interactive 3D Origami Field Guide |
| :---: | :---: |
| ![River Touchdown into Keepsake Postcard](https://raw.githubusercontent.com/ayushscodes-cs/paper-wing/master/docs/screenshots/02_landing_postcard.gif) | ![Interactive 3D Origami Field Guide](https://raw.githubusercontent.com/ayushscodes-cs/paper-wing/master/docs/screenshots/03_field_guide_and_themes.gif) |

![Keepsake Flight Postcard](https://raw.githubusercontent.com/ayushscodes-cs/paper-wing/master/docs/screenshots/shot_05_keepsake_postcard.png)

*Canyon lanterns ignite both when the glider flies through them and in a wider burst on smile chimes — which is why a single flight can light 11 lanterns while showing 2 golden smile-chime dots along the breath curve.*

### Try It in 10 Seconds (No API Key or Webcam Required)

1. Download `Paper-Wing-0.1.0-win-x64.exe` from the [GitHub Release (`v0.1.0`)](https://github.com/ayushscodes-cs/paper-wing/releases/latest) and double-click it — no Node.js or install needed. *(Note: as an unsigned hackathon executable, Windows SmartScreen may show a standard "Unknown publisher" dialog — click **More info → Run anyway**; first launch unpacks the native SmartSpectra runtime.)*
2. On the Welcome screen, click **`Replay Real Recorded Flight`**. It feeds a real 65.9-second 30 FPS recorded SmartSpectra session (`src/assets/sample-flight.jsonl`) through the exact same flight physics engine, clearly labelled **`RECORDED SDK REPLAY (NOT LIVE)`**.
3. A **`Keyboard Flight`** fallback is also available right alongside it.

---

## Code

{% github ayushscodes-cs/paper-wing %}

Paper Wing is released under the **MIT License**. Run `npm test` on any fresh clone to execute all **33 Vitest unit and replay tests**, including the committed 156-second 30 FPS real webcam session fixture at [`tests/fixtures/real-156s-session.jsonl`](https://github.com/ayushscodes-cs/paper-wing/blob/master/tests/fixtures/real-156s-session.jsonl).

---

## How It Responds to Human Signals

Early Chromium `getUserMedia` + IPC capture plateaued at 15–17 FPS on Windows and terminated with `Error 14 (kSustainedLowFrameRate)`. Moving capture into a native main-process DirectShow controller ([`src/main/nativeSmartSpectra.ts`](https://github.com/ayushscodes-cs/paper-wing/blob/master/src/main/nativeSmartSpectra.ts)) with unpacked native DLL path bootstrapping ([`src/main/bootstrap.ts`](https://github.com/ayushscodes-cs/paper-wing/blob/master/src/main/bootstrap.ts)) locked frame delivery at **29–31 FPS** with **0 Low Frame Rate events** over a continuous 156-second session.

Here is the core SDK initialization and monotonic microsecond deduplication inside [`src/main/nativeSmartSpectra.ts`](https://github.com/ayushscodes-cs/paper-wing/blob/master/src/main/nativeSmartSpectra.ts):

```ts
const sdk = new SmartSpectraSDK({
  apiKey: options.apiKey,
  requestedMetrics,
  enableTelemetry: options.enableTelemetry,
});
sdk.on('metrics', (buf) => this.handleRawMetrics(buf));
sdk.useCamera(selection, {
  width: options.width ?? 640,
  height: options.height ?? 480,
  fps: options.fps ?? 30,
});
sdk.start();

// Inside handleRawMetrics(buf): monotonic microsecond deduplication
const decoded = decodeMetrics(buf) as any;
for (const item of decoded.breathing?.upperTrace ?? []) {
  const ts = toNumberTs(item.timestamp);
  if (ts > this.lastTs.upperTrace && Number.isFinite(item.value)) {
    this.lastTs.upperTrace = ts;
    upperTrace.push({ value: item.value, stable: Boolean(item.stable), timestampUs: ts });
  }
}
```

Key deep-links:
- [`src/main/nativeSmartSpectra.ts`](https://github.com/ayushscodes-cs/paper-wing/blob/master/src/main/nativeSmartSpectra.ts) — native DirectShow capture, protobuf decoding, and throttled `160×120 @ ~7 FPS` mirror preview
- [`src/main/bootstrap.ts`](https://github.com/ayushscodes-cs/paper-wing/blob/master/src/main/bootstrap.ts) — packaged Windows DLL search path bootstrapping for `smartspectra_capi.dll`
- [`src/core/breathThermal.ts`](https://github.com/ayushscodes-cs/paper-wing/blob/master/src/core/breathThermal.ts) — zero-GC typed ring buffer (`p10..p90`) with `<40` posture-spike gating
- [`src/core/landmarks.ts`](https://github.com/ayushscodes-cs/paper-wing/blob/master/src/core/landmarks.ts) — 478-point roll, yaw, and 6-point Eye Aspect Ratio (EAR) geometry
- [`docs/VALIDATION.md`](https://github.com/ayushscodes-cs/paper-wing/blob/master/docs/VALIDATION.md) — 6 real hardware findings and raw `p10/median/p90` tables across `8,849` + `1,943` real SmartSpectra packets

| SmartSpectra Signal | In-World Response | Engineering Safeguard |
| :--- | :--- | :--- |
| **`breathing.upperTrace`** | Smooth thermal lift, wing flex, wind pitch, and live whisper-pill hairline | Zero-GC ring buffer (`p10..p90`, 14s window) + `<40` posture-spike gate |
| **`face.landmarks` (478 pts)** | Canyon banking (`Head Tilt` or `Head Turn`) + **2.2s Eyes-Closed Autopilot Rest** | Fixed non-drifting neutral calibrated over `0.8s–2.2s`, `±4.0°` deadzone |
| **`face.expression` (`HAPPY`)** | Expanding golden shockwave ring + pentatonic chime lighting nearby lanterns | `32%` threshold held `300ms` (`1.6s` cooldown) + immediate packet latch |
| **`face.talking`** | **Speech Guard** holds altitude steady while you speak | Hysteresis guard prevents mouth-movement flicker |
| **`cardio.arterialPressureTrace` & `pulseRate`** | Twilight fireflies pulse on real arterial heartbeat peaks | Strictly gated on `stable === true` and `pulseBpm !== null`; never faked |
| **`breathing.rate`** | Calm breathing gently warms zenith sky and wingtip trails | Strictly gated on `stable === true` (`3–40 breaths/min`) |

---

## Prize Categories

**Best Game or Interactive Experience:** Paper Wing treats six simultaneous live physiological channels — optical chest breathing, 478-point head steering, smile shockwave chimes, arterial heartbeat glow, eyes-closed autopilot rest, and speech guard — as physical inertia inside one cohesive 3D world with zero fail state. You do not press buttons to trigger gimmicks; inhaling gently builds lift and wind pitch, leaning banks the folded wings around canyon ridges, and holding a smile sends a visible ring across the river to ignite nearby lanterns. Because every flight saves its real optical breathing curve as a keepsake postcard with exact golden chime markers, the loop is tactile, calm, and genuinely replayable.

**Best Accessibility or Wellbeing Use:** Paper Wing is built for RSI and wrist-pain desk workers who need zero-hand micro-breaks, as well as motor-fatigued users who want a calm interactive space without gripping a mouse or holding keys. It offers selectable **`Head Tilt` vs `Head Turn`** steering, a **2.2-second EAR Autopilot Rest** that gently takes the wings if you close your eyes, a **Speech Guard** so talking never disrupts altitude, and a full **Keyboard Flight** fallback. *Honest boundary:* thresholds and calibration ranges were tuned on a single adult developer and have not yet been user-tested with clinical mobility-switch users.

---

## Consent and Data Handling

- **Explicit Opt-In Consent:** The camera stays off until you check the local-camera consent box and click *Begin Live Webcam Flight*. Pressing **`Esc`** or **`Land & Release Camera`** immediately calls `stopAsync()` and `destroy()` on the native SDK session.
- **Local Video Processing:** Raw video frames are processed strictly in RAM on your machine and are never saved to disk or uploaded. The corner mirror defaults to **`Mirror: Blurred`** for privacy.
- **Network & Telemetry Honesty:** `enableTelemetry: false` is passed to `SmartSpectraSDK` by default so diagnostic/session telemetry uploads are disabled. Live SDK sessions still contact Presage's authenticated API to validate your API key, meter session usage credits, and fetch runtime models.
- **Encrypted Key Storage & Verified Local Wipe:** API keys entered in Settings are encrypted via Electron `safeStorage` (Windows DPAPI / macOS Keychain) and can be cleared anytime with **`Settings → Remove Saved Keychain Key`**. Clicking **`Postcard Rack → Delete All Local Data`** erases saved postcards, `localStorage` preferences, the encrypted keychain key, and any saved `.jsonl` probe recordings under Electron's `userData` directory (your local `.env` file is untouched).
- **Not a Medical Device:** Paper Wing is an interactive wellbeing/creative experience and makes zero diagnostic or clinical claims.
