# Paper Wing

**Fly a stylized 3D origami glider through twilight canyons using only your breath, head tilt, and smile — completely hands-free.**

Built for the **Presage SmartSpectra SDK Challenge: Round Two** using Electron 34, Three.js, TypeScript, React 19, Web Audio API, and `@smartspectra/node-sdk@3.5.0`.

<p align="center">
  <img src="docs/screenshots/01_breath_and_smile.gif" alt="Paper Wing Live Amber Dusk Flight" width="49%" />
  <img src="docs/screenshots/04_sunlit_day_flight.gif" alt="Paper Wing Sunlit Day Flight" width="49%" />
</p>
<p align="center">
  <img src="docs/screenshots/02_landing_postcard.gif" alt="River Touchdown into Keepsake Postcard" width="49%" />
  <img src="docs/screenshots/03_field_guide_and_themes.gif" alt="Interactive 3D Origami Field Guide" width="49%" />
</p>

| Amber Dusk (Live 30 FPS) | Sunlit Day (Live 26 FPS) | Moonlit Night (Zero-Key Replay) |
| :---: | :---: | :---: |
| ![Amber Dusk Live](docs/screenshots/shot_02_amber_dusk_live.png) | ![Sunlit Day Live](docs/screenshots/shot_03_sunlit_day_live.png) | ![Moonlit Night Replay](docs/screenshots/shot_04_moonlit_night_replay.png) |

| Privacy Consent Gate | Keepsake Breath Postcard (`100% HANDS-FREE`) | Live Studio Settings |
| :---: | :---: | :---: |
| ![Consent Welcome](docs/screenshots/shot_01_consent_welcome.png) | ![Keepsake Postcard](docs/screenshots/shot_05_keepsake_postcard.png) | ![Live Studio Settings](docs/screenshots/shot_07_live_studio_settings.png) |

---

## Try Paper Wing in 10 Seconds (No API Key or Webcam Required)

You can test the full 3D canyon flight driven by a **real 65.9-second 30 FPS recorded SmartSpectra SDK session** (`src/assets/sample-flight.jsonl`, captured on a Windows 11 laptop) without an API key or webcam:

1. **Prebuilt Windows Release (1-Click):** Download `Paper-Wing-0.1.0-win-x64.exe` from the [GitHub Release (`v0.1.0`)](https://github.com/ayushscodes-cs/paper-wing/releases/latest) and double-click it — no Node.js or installation required *(note: as an unsigned hackathon portable executable, Windows SmartScreen may show a standard "Unknown publisher" prompt — click **More info → Run anyway**; first launch unpacks the native SmartSpectra runtime in ~5–8 seconds)*.
2. **Or from source:**
   ```bash
   npm install
   npm run dev
   ```
3. On the Welcome screen, click **`Replay Real Recorded Flight`**.
   - Clearly labelled **`RECORDED SDK REPLAY (NOT LIVE)`** in the top bar.
   - Feeds the exact same [`PaperWingSignalEngine`](src/core/flightEngine.ts) pipeline used during live webcam flights.
   - A keyboard fallback (**`Keyboard Flight`**) is also included for accessibility.

---

## Live Webcam Flight Setup (SmartSpectra SDK v3.5.0)

1. Get a free Presage SmartSpectra API key at `https://physiology.presagetech.com`.
2. Provide your key using **either** method:
   - **In-app encrypted storage (recommended for `.exe`):** Open **Settings → Presage SmartSpectra API Key**, paste your key, and click **Encrypt & Save Key** (stored locally using Electron `safeStorage` / Windows DPAPI).
   - **Local `.env` (for development):** Copy `.env.example` to `.env` and set `SMARTSPECTRA_API_KEY=your_key`. (`.env` is gitignored and never bundled into packaged builds.)
3. Sit comfortably with front-facing light and your upper chest in view, check the explicit local-camera consent box, and click **`Begin Live Webcam Flight`**.

---

## How 6 Live SmartSpectra Signals Shape the World

Paper Wing intentionally avoids medical dashboards and numerical scores. Every signal becomes physical motion, light, sound, or keepsake art:

| SmartSpectra Signal | In-World Response | Engineering Safeguard |
| :--- | :--- | :--- |
| **`breathing.upperTrace`** | Smooth origami thermal lift, dynamic wing flex, wind pitch, and live whisper-pill hairline (`Wave: On/Off` or `H`) | Zero-GC typed ring buffer (`p10..p90` rolling window) + `<40` posture-spike gate |
| **`face.landmarks` (478 pts)** | Smooth left/right canyon banking (**Head Tilt / Roll** or **Head Turn / Yaw**) + **2.2s Eyes-Closed Autopilot Rest** (6-point EAR) | Time-based `0.8s–2.2s` settle calibration clamped to `[-4°, +4°]`, fixed non-drifting neutral, `±4.0°` deadzone |
| **`face.expression` (`HAPPY`)** | Expanding golden shockwave ring + pentatonic chime that lights floating sky lanterns | `32%` threshold held `300ms` (`1.6s` cooldown) + immediate packet latch so chimes are never dropped |
| **`face.talking`** | **Speech Guard** — holds glider altitude steady while you speak so talking never stalls your flight | Hysteresis guard prevents mouth-movement flicker |
| **`cardio.arterialPressureTrace` & `pulseRate`** | Twilight fireflies pulse in sync with each real arterial heartbeat peak (optional toggle) | Strictly gated on `stable === true`; never faked during warmup; expires after 45s if lost |
| **`breathing.rate`** | Calm breathing gently deepens zenith sky color and warms wingtip trails into golden silk | Strictly gated on `stable === true` (`3–40 breaths/min`) |

### Additional Polish & Accessibility
- **Hands-Free Proof:** Live `Hands-Free · Keys 0 · Clicks 0` counter (honestly flips to `Assisted` if a manual flight-override input such as `Space` chime trigger is used) and a `100% HANDS-FREE` airmail seal stamped onto your Keepsake Flight Postcard. Inert window-focus clicks never falsely disqualify a live flight.
- **Session Modes:** `Free Flight` or customizable `Timed Reset` (`1–15 min` stepper) with a graceful 1.35-second river touchdown animation.
- **Instant Pause & Auto-Pause (`P`):** Switching windows automatically pauses the canyon, soundscape, and countdown while keeping calibration warm for instant 0ms resume.
- **Studio Customization (Live Preview):** 3 Sky Atmospheres (*Sunlit Day*, *Amber Dusk*, *Moonlit Night*), 8 Color-Theory UI Themes (frosted glass light & dark), 5 Origami Washi Papers, and 3 distinct bio-adaptive Web Audio soundscapes (*Canyon Wind & Kalimba*, *Evening Rain & Soft Harp*, *Deep Twilight Hum*).
- **Local Keepsake Postcards:** Every completed flight sculpts your real optical breath waveform into a downloadable PNG postcard (with golden smile-chime dots placed mathematically on the exact Bézier midpoint `B(0.5)`) stored locally in your **Postcard Rack** with click-to-preview and one-click **Delete All Local Data**.

---

## Architecture

```
Windows DirectShow Webcam (640×480 @ 30 FPS)
        │  (zero renderer→main IPC frame copies)
        ▼
Main Process: src/main/nativeSmartSpectra.ts (@smartspectra/node-sdk@3.5.0 via koffi FFI)
        │  decoded protobuf telemetry + throttled 160×120 @ ~7 FPS mirror
        ▼  (contextIsolated preload bridge: src/preload/index.ts)
Renderer: src/core/flightEngine.ts (pure TS solvers — identical for Live, Replay & Vitest)
        ├── BreathThermalSolver  (typed ring buffer p10..p90)
        ├── LandmarkSteerSolver  (roll/yaw + 6-pt EAR Autopilot Rest)
        ├── SmileChimeDetector   (HAPPY 0..100 + latch)
        ├── SpeechGuard          (talking altitude hold)
        └── HeartbeatPulseDetector (honest stable vitals + arterial peaks)
        │
        ├──▶ src/world/DuskCanyonWorld.ts (60 FPS Three.js, InstancedMesh, zero-GC trails)
        └──▶ src/world/windAudio.ts       (3-layer procedural Web Audio synth)
```

---

## Consent, Privacy & Data Handling

- **Explicit Opt-In Consent:** The webcam stays off until you explicitly check the consent box and click *Begin Live Webcam Flight*. Pressing **`Esc`** or **`Land & Release Camera`** immediately stops and destroys the native SDK session (`stopAsync()` + `destroy()`).
- **Local Frame Processing & Default Privacy Mirror:** Raw video frames are processed in memory on your machine and are **never saved to disk or uploaded**. The corner camera mirror defaults to **`Mirror: Blurred`** for privacy (`Mirror: Clear` and `Mirror: Hidden` are available anytime locally).
- **Telemetry Off by Default:** `enableTelemetry: false` is passed to `SmartSpectraSDK` by default (opt-in only inside the developer Signal Probe Lab). Live SDK sessions still contact Presage's authenticated API to validate your API key, meter session usage credits, and fetch runtime models; `enableTelemetry: false` prevents diagnostic/session telemetry uploads.
- **Encrypted Key Storage & Local Wipe:** Keys entered in Settings are encrypted via Electron `safeStorage` (Windows DPAPI / macOS Keychain) and can be cleared anytime via **`Settings → Remove Saved Keychain Key`**. Postcards, preferences, and saved probe recordings live strictly under Electron's local `userData` folder and can all be erased via **`Postcard Rack → Delete All Local Data`** (leaves `.env` untouched).
- **License:** Released under the [MIT License](LICENSE).
- **Not a Medical Device:** Paper Wing is an interactive wellbeing/creative experience and makes zero diagnostic or clinical claims.

---

## Development, Testing & Packaging

```bash
npm install          # Install dependencies
npm run dev          # Launch Electron desktop app with Vite HMR
npm test             # Run all 33 Vitest unit & real-156s-replay tests
npm run build        # Typecheck (tsc --noEmit) + Electron & Vite production build
npm run package:win  # Build standalone portable Windows x64 .exe in release/
```

See [`docs/VALIDATION.md`](docs/VALIDATION.md) for the full empirical hardware measurements, raw signal tables, and real SDK findings from Windows 11 testing.
