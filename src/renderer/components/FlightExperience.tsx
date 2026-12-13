import React, { useEffect, useRef, useState } from 'react';
import { DuskCanyonWorld } from '../../world/DuskCanyonWorld';
import { WindAudioEngine } from '../../world/windAudio';
import { PaperWingSignalEngine, type FlightControlSnapshot, type FlightPathPoint } from '../../core/flightEngine';
import { JsonlReplayPlayer } from '../../core/replayPlayer';
import { FlightPostcardModal } from './FlightPostcardModal';
import { PostcardRackModal } from './PostcardRackModal';
import { SettingsModal } from './SettingsModal';
import sampleFlightJsonl from '../../assets/sample-flight.jsonl?raw';
import type { ApiKeyStatus, FlightPreferences, SavedPostcard, ValidationEvent } from '../../shared/types';

const DEFAULT_PREFS: FlightPreferences = {
  skyTheme: 'dusk',
  soundscape: 'wind-kalimba',
  paperColor: 'ivory',
};

function loadSavedPrefs(): FlightPreferences {
  try {
    const raw = localStorage.getItem('paperwing:prefs');
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<FlightPreferences>) };
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_PREFS;
}

export type FlightMode = 'idle' | 'live' | 'replay' | 'keyboard';
type MirrorMode = 'blur' | 'clear' | 'hidden';

interface FlightExperienceProps {
  onOpenProbeLab: () => void;
}

interface CompletedFlightSummary {
  pathPoints: FlightPathPoint[];
  durationSec: number;
  breaths: number;
  lanternsLit: number;
  modeLabel: string;
}

export const FlightExperience: React.FC<FlightExperienceProps> = ({ onOpenProbeLab }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<DuskCanyonWorld | null>(null);
  const audioRef = useRef<WindAudioEngine | null>(null);
  const engineRef = useRef<PaperWingSignalEngine>(new PaperWingSignalEngine());
  const replayRef = useRef<JsonlReplayPlayer | null>(null);
  const mirrorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [mode, setMode] = useState<FlightMode>('idle');
  const [keyStatus, setKeyStatus] = useState<ApiKeyStatus>({ configured: false, source: 'none' });
  const [consentChecked, setConsentChecked] = useState(false);
  const [includeCardio, setIncludeCardio] = useState(true);
  const [steerMode, setSteerMode] = useState<'roll' | 'yaw'>('roll');
  const [mirrorMode, setMirrorMode] = useState<MirrorMode>('blur');
  const [muted, setMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validation, setValidation] = useState<ValidationEvent | null>(null);
  const [nativeFps, setNativeFps] = useState(0);
  const [calibrating, setCalibrating] = useState(false);
  const [postcardSummary, setPostcardSummary] = useState<CompletedFlightSummary | null>(null);
  const [showRack, setShowRack] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [rackCount, setRackCount] = useState(0);
  const [prefs, setPrefs] = useState<FlightPreferences>(() => loadSavedPrefs());

  // Throttled HUD state (~4 Hz) so React never touches 60 FPS WebGL loop
  const [hud, setHud] = useState({
    lanterns: 0,
    breaths: 0,
    phase: 'steady' as 'inhale' | 'exhale' | 'steady',
    altitude: 0.48,
    smileCharge: 0,
    speaking: false,
    eyesResting: false,
    pulseBpm: null as number | null,
    breathingRate: null as number | null,
    breathReady: false,
  });

  // Keyboard fallback & flight session refs
  const keysRef = useRef({ up: false, down: false, left: false, right: false });
  const kbAltRef = useRef(0.48);
  const kbBankRef = useRef(0);
  const kbChimeQueuedRef = useRef(false);
  const latestSnapRef = useRef<FlightControlSnapshot | null>(null);
  const modeRef = useRef<FlightMode>('idle');
  modeRef.current = mode;

  const flightStartMsRef = useRef<number>(0);
  const calSamplesRef = useRef<{ roll: number[]; yaw: number[]; ear: number[]; done: boolean }>({
    roll: [],
    yaw: [],
    ear: [],
    done: false,
  });

  const refreshStatus = async () => {
    const [ks, cards] = await Promise.all([
      window.paperWing.getApiKeyStatus(),
      window.paperWing.listPostcards(),
    ]);
    setKeyStatus(ks);
    setRackCount(cards.length);
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

  // Mount Three.js Dusk Canyon World + Web Audio once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const audio = new WindAudioEngine();
    audioRef.current = audio;

    const world = new DuskCanyonWorld(el, {
      onLanternLit: (total) => {
        audio.playChime(1);
        setHud((h) => ({ ...h, lanterns: total }));
      },
    });
    world.setAppearance(prefs.skyTheme, prefs.paperColor);
    audio.setPreset(prefs.soundscape);
    worldRef.current = world;
    world.start();

    let lastTickMs = performance.now();
    const tickId = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.005, (now - lastTickMs) / 1000));
      lastTickMs = now;

      const activeMode = modeRef.current;
      if (activeMode === 'keyboard' || activeMode === 'idle') {
        const k = keysRef.current;
        if (activeMode === 'keyboard') {
          if (k.up) kbAltRef.current = Math.min(1, kbAltRef.current + dt * 0.65);
          if (k.down) kbAltRef.current = Math.max(0, kbAltRef.current - dt * 0.65);
          const targetBank = (k.right ? 1 : 0) - (k.left ? 1 : 0);
          kbBankRef.current = kbBankRef.current * 0.85 + targetBank * 0.15;
        } else {
          kbAltRef.current = 0.5 + Math.sin(now * 0.0007) * 0.2;
          kbBankRef.current = Math.sin(now * 0.00045) * 0.25;
        }
        const chime = kbChimeQueuedRef.current;
        kbChimeQueuedRef.current = false;
        const lift = (k.up ? 0.6 : 0) - (k.down ? 0.6 : 0);

        world.setInput({
          altitudeTarget: kbAltRef.current,
          liftVelocity: lift,
          bank: kbBankRef.current,
          smileCharge: chime ? 1 : 0,
          chimeFired: chime,
          beatGlow: 0,
          breathingRatePerMin: 7.5,
          eyesResting: false,
        });
        if (activeMode === 'keyboard') {
          audio.updateFlight(kbAltRef.current, lift, kbBankRef.current);
          if (chime) audio.playChime(2);
        }
        return;
      }

      const snap = engineRef.current.tick(dt, now);
      const pending = latestSnapRef.current;
      const chimeFired = Boolean(pending?.smile.chimeFired || kbChimeQueuedRef.current);
      kbChimeQueuedRef.current = false;
      if (pending) {
        pending.smile.chimeFired = false;
      }

      world.setInput({
        altitudeTarget: snap.breath.altitudeTarget,
        liftVelocity: snap.breath.liftVelocity,
        bank: snap.steer.bank,
        smileCharge: snap.smile.charge,
        chimeFired,
        beatGlow: snap.vitals.beatGlow,
        breathingRatePerMin: snap.vitals.breathingRatePerMin,
        eyesResting: snap.steer.eyesResting,
      });
      audio.updateFlight(snap.breath.altitudeTarget, snap.breath.liftVelocity, snap.steer.bank);
      if (chimeFired) audio.playChime(2);
    }, 33);

    const hudId = window.setInterval(() => {
      const activeMode = modeRef.current;
      if (activeMode === 'live' || activeMode === 'replay') {
        const b = engineRef.current.breathSolver.getState();
        const s = engineRef.current.steerSolver.getState();
        const v = engineRef.current.vitalDetector.getState();
        const sm = latestSnapRef.current?.smile;
        setHud((prev) => ({
          ...prev,
          breaths: b.breathCount,
          phase: b.phase,
          altitude: b.altitudeTarget,
          smileCharge: sm?.charge ?? 0,
          speaking: engineRef.current.speechGuard.isSpeaking(),
          eyesResting: s.eyesResting,
          pulseBpm: v.pulseBpm,
          breathingRate: v.breathingRatePerMin,
          breathReady: b.ready,
        }));
      }
    }, 250);

    return () => {
      window.clearInterval(tickId);
      window.clearInterval(hudId);
      replayRef.current?.stop();
      void window.paperWing.stopNativeCapture();
      world.dispose();
      audio.dispose();
    };
  }, []);

  // Keyboard fallback & Esc stop shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keysRef.current.up = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keysRef.current.down = true;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = true;
      if (e.code === 'Space' && modeRef.current !== 'idle') {
        e.preventDefault();
        kbChimeQueuedRef.current = true;
      }
      if (e.code === 'KeyC' && modeRef.current === 'live') {
        calSamplesRef.current = { roll: [], yaw: [], ear: [], done: false };
        setCalibrating(true);
      }
      if (e.code === 'Escape' && modeRef.current !== 'idle') {
        void handleStopFlight();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') keysRef.current.up = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') keysRef.current.down = false;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Subscribe to native SmartSpectra IPC streams
  useEffect(() => {
    const unsubs = [
      window.paperWing.onNativePacket((pkt) => {
        if (modeRef.current !== 'live') return;

        // Silent 2.5-second personal neutral calibration (skip first 10 frames while settling after clicking)
        const cal = calSamplesRef.current;
        if (!cal.done && pkt.landmarks && pkt.landmarks.stable) {
          cal.roll.push(pkt.landmarks.rollDeg);
          cal.yaw.push(pkt.landmarks.yawNorm);
          if (pkt.landmarks.earAvg > 0.14) cal.ear.push(pkt.landmarks.earAvg);

          if (cal.roll.length >= 35) {
            const med = (arr: number[]) => {
              const s = [...arr].sort((a, b) => a - b);
              return s[Math.floor(s.length / 2)] ?? 0;
            };
            engineRef.current.setCalibration({
              neutralRollDeg: med(cal.roll.slice(10)),
              neutralYaw: med(cal.yaw.slice(10)),
              openEar: cal.ear.length > 5 ? med(cal.ear) : 0.26,
            });
            cal.done = true;
            setCalibrating(false);
          }
        }

        const snap = engineRef.current.ingestPacket(pkt, performance.now());
        latestSnapRef.current = snap;
      }),
      window.paperWing.onNativeValidation((ev) => {
        if (modeRef.current === 'live') setValidation(ev);
      }),
      window.paperWing.onNativeFps((fps) => {
        if (modeRef.current === 'live') setNativeFps(fps);
      }),
      window.paperWing.onNativeError((err) => {
        if (modeRef.current === 'live') {
          audioRef.current?.pause();
          worldRef.current?.setActiveFlight(false);
          setErrorMsg(`SmartSpectra Error ${err.code}: ${err.message}`);
          setMode('idle');
          setCalibrating(false);
        }
      }),
      window.paperWing.onNativePreview((frame) => {
        const canvas = mirrorCanvasRef.current;
        if (!canvas || modeRef.current !== 'live') return;
        if (canvas.width !== frame.width || canvas.height !== frame.height) {
          canvas.width = frame.width;
          canvas.height = frame.height;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const clamped = new Uint8ClampedArray(frame.rgba);
        ctx.putImageData(new ImageData(clamped, frame.width, frame.height), 0, 0);
      }),
    ];
    return () => {
      for (const u of unsubs) u();
    };
  }, []);

  const resetFlightUi = () => {
    setHud({
      lanterns: 0,
      breaths: 0,
      phase: 'steady',
      altitude: 0.48,
      smileCharge: 0,
      speaking: false,
      eyesResting: false,
      pulseBpm: null,
      breathingRate: null,
      breathReady: false,
    });
    setPostcardSummary(null);
    flightStartMsRef.current = performance.now();
  };

  const handleStartLive = async () => {
    setErrorMsg(null);
    resetFlightUi();
    engineRef.current.reset();
    engineRef.current.setCalibration({ mode: steerMode });
    calSamplesRef.current = { roll: [], yaw: [], ear: [], done: false };
    setCalibrating(true);
    latestSnapRef.current = null;
    worldRef.current?.setActiveFlight(true);
    audioRef.current?.start();
    setMode('live');

    const res = await window.paperWing.startNativeCapture({
      includeCardio,
      enableTelemetry: false,
      width: 640,
      height: 480,
      fps: 30,
    });
    if (!res.ok) {
      audioRef.current?.pause();
      worldRef.current?.setActiveFlight(false);
      setCalibrating(false);
      setMode('idle');
      setErrorMsg(res.error ?? 'Could not start SmartSpectra camera.');
    }
  };

  const handleStartReplay = async () => {
    setErrorMsg(null);
    resetFlightUi();
    // Use bundled real 50s SmartSpectra recording so judges need zero camera/key!
    const content = sampleFlightJsonl;

    engineRef.current.reset();
    engineRef.current.setCalibration({ mode: steerMode });
    latestSnapRef.current = null;
    worldRef.current?.setActiveFlight(true);
    audioRef.current?.start();
    setMode('replay');

    const player = new JsonlReplayPlayer(content, {
      onPacket: (pkt, tMs) => {
        const snap = engineRef.current.ingestPacket(pkt, tMs);
        latestSnapRef.current = snap;
      },
      onComplete: () => {
        void handleStopFlight();
      },
    });
    replayRef.current = player;
    player.start();
  };

  const handleStartKeyboard = () => {
    setErrorMsg(null);
    resetFlightUi();
    kbAltRef.current = 0.5;
    kbBankRef.current = 0;
    worldRef.current?.setActiveFlight(true);
    audioRef.current?.start();
    setMode('keyboard');
  };

  const handleStopFlight = async () => {
    const prevMode = modeRef.current;
    const elapsedSec = (performance.now() - flightStartMsRef.current) / 1000;

    replayRef.current?.stop();
    replayRef.current = null;
    await window.paperWing.stopNativeCapture();

    // Immediately fade out & suspend ambient audio so welcome screen is silent!
    audioRef.current?.pause();
    worldRef.current?.setActiveFlight(false);
    setCalibrating(false);
    setMode('idle');
    setValidation(null);
    setNativeFps(0);

    // Show Keepsake Flight Postcard if user flew at least 8 seconds in live/replay mode
    if ((prevMode === 'live' || prevMode === 'replay') && elapsedSec >= 8) {
      setPostcardSummary({
        pathPoints: [...engineRef.current.getFlightPath()],
        durationSec: elapsedSec,
        breaths: engineRef.current.breathSolver.getState().breathCount,
        lanternsLit: worldRef.current?.getLanternsLit() ?? 0,
        modeLabel: prevMode === 'live' ? 'Live SmartSpectra SDK' : 'Recorded SDK Replay',
      });
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
  };

  const handleChangePrefs = (next: FlightPreferences) => {
    setPrefs(next);
    try {
      localStorage.setItem('paperwing:prefs', JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    worldRef.current?.setAppearance(next.skyTheme, next.paperColor);
    audioRef.current?.setPreset(next.soundscape);
  };

  const handleKeepPostcard = async (card: SavedPostcard) => {
    await window.paperWing.savePostcard(card);
    await refreshStatus();
  };

  const whisperText = (() => {
    if (mode === 'keyboard') return 'Keyboard Flight · ↑↓ Altitude · ←→ Bank · Space Chime';
    if (calibrating) return 'Finding your comfortable center (hold neutral head for 2s)…';
    if (hud.eyesResting) return 'Eyes resting — gliding gently on autopilot';
    if (hud.speaking) return 'Voice on the wind — altitude steadied';
    if (validation && validation.code !== 0) return `${validation.label} — ${validation.hint}`;
    if (!hud.breathReady) return 'Warming up breath wind — sit comfortably with upper chest in view…';
    if (hud.phase === 'inhale') return 'Rising on your inhale…';
    if (hud.phase === 'exhale') return 'Gliding forward on your exhale…';
    return 'Tilt gently to bank · Smile to light lanterns';
  })();

  return (
    <div className="flight-viewport">
      <div ref={mountRef} className="flight-canvas-mount" />

      {/* Minimal Top HUD Bar */}
      <div className="flight-topbar">
        <div className="flight-brand">
          <span className="brand-title">Paper Wing</span>
          {mode === 'live' && <span className="badge-live">CAMERA ON · {nativeFps || '…'} FPS</span>}
          {mode === 'replay' && <span className="badge-replay">RECORDED SDK REPLAY (NOT LIVE)</span>}
          {mode === 'keyboard' && <span className="badge-replay">KEYBOARD FALLBACK</span>}
        </div>

        <div className="flight-controls">
          {mode !== 'idle' && (
            <>
              <span className="hud-stat">Lanterns {hud.lanterns}</span>
              {(mode === 'live' || mode === 'replay') && (
                <span className="hud-stat">Breaths {hud.breaths}</span>
              )}
              {hud.pulseBpm !== null && (
                <span className="hud-stat" title="Fireflies pulsing to real arterial heartbeat">
                  ♥ {Math.round(hud.pulseBpm)}
                </span>
              )}
              <button type="button" className="hud-btn" onClick={toggleMute}>
                {muted ? 'Sound Muted' : 'Sound On'}
              </button>
              <button type="button" className="hud-btn hud-btn-stop" onClick={handleStopFlight}>
                Land &amp; Release Camera (Esc)
              </button>
            </>
          )}
          {mode === 'idle' && (
            <>
              <button type="button" className="hud-btn" onClick={() => setShowRack(true)}>
                Postcard Rack ({rackCount})
              </button>
              <button type="button" className="hud-btn" onClick={() => setShowSettings(true)}>
                Settings
              </button>
              <button type="button" className="hud-btn" onClick={onOpenProbeLab}>
                Signal Probe Lab
              </button>
            </>
          )}
        </div>
      </div>

      {/* Welcome & Consent Overlay */}
      {mode === 'idle' && !postcardSummary && !showRack && !showSettings && (
        <div className="welcome-overlay">
          <div className="welcome-card">
            <span className="eyebrow-dark">HANDS-FREE DUSK FLIGHT · SMARTSPECTRA v3.5.0</span>
            <h1>Fly with your breath, gaze, and smile.</h1>
            <p className="welcome-lead">
              Sit back with your hands off the keyboard. Your slow breaths lift an origami glider through twilight
              canyons, gentle head tilts bank around mountain ridges, and a warm smile lights floating sky lanterns.
            </p>

            {errorMsg && <div className="alert-error">{errorMsg}</div>}

            <div className="welcome-privacy">
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                />
                <span>
                  <strong>Turn on my camera locally.</strong> Video frames are processed on this computer and never
                  saved or uploaded. SmartSpectra telemetry is <strong>off</strong> (`enableTelemetry: false`); the SDK
                  contacts Presage only to validate your API key. A calm toy, not a medical device.
                </span>
              </label>

              <div className="welcome-options-row">
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={includeCardio}
                    onChange={(e) => setIncludeCardio(e.target.checked)}
                  />
                  <span>Pulse fireflies to heartbeat</span>
                </label>

                <label className="check-row" style={{ alignItems: 'center' }}>
                  <span>Steer by:</span>
                  <select
                    value={steerMode}
                    onChange={(e) => setSteerMode(e.target.value as 'roll' | 'yaw')}
                    style={{ padding: '3px 7px', borderRadius: 6, border: '1px solid #dfd2c0' }}
                  >
                    <option value="roll">Head Tilt (Roll)</option>
                    <option value="yaw">Head Turn (Yaw)</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="welcome-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={!consentChecked && keyStatus.configured}
                onClick={keyStatus.configured ? handleStartLive : () => setShowSettings(true)}
              >
                {keyStatus.configured ? 'Begin Live Webcam Flight' : 'Add API Key in Settings'}
              </button>
              <button type="button" className="btn-secondary" onClick={handleStartReplay}>
                Replay Real Recorded Flight
              </button>
              <button type="button" className="btn-secondary" onClick={handleStartKeyboard}>
                Keyboard Flight
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Keepsake Postcard Modal after Landing */}
      {postcardSummary && (
        <FlightPostcardModal
          pathPoints={postcardSummary.pathPoints}
          durationSec={postcardSummary.durationSec}
          breaths={postcardSummary.breaths}
          lanternsLit={postcardSummary.lanternsLit}
          modeLabel={postcardSummary.modeLabel}
          skyTheme={prefs.skyTheme}
          onKeep={handleKeepPostcard}
          onClose={() => setPostcardSummary(null)}
        />
      )}

      {/* Local Keepsake Postcard Rack Modal */}
      {showRack && (
        <PostcardRackModal
          onClose={() => setShowRack(false)}
          onDataWiped={() => void refreshStatus()}
        />
      )}

      {/* Unified Settings Side Drawer (Live 3D Preview stays visible on the left!) */}
      {showSettings && (
        <SettingsModal
          keyStatus={keyStatus}
          prefs={prefs}
          onChangePrefs={handleChangePrefs}
          onStartPreviewSound={(preset) => audioRef.current?.startPreview(preset)}
          onStopPreviewSound={() => audioRef.current?.pause()}
          onUpdatedKey={refreshStatus}
          onClose={() => {
            audioRef.current?.pause();
            setShowSettings(false);
          }}
        />
      )}

      {/* Subtle Bottom Whisper Bar while Flying */}
      {mode !== 'idle' && (
        <div className="flight-whisper-bar">
          <div className="whisper-pill">
            <span className="breath-orb" style={{ transform: `scale(${0.75 + hud.altitude * 0.55})` }} />
            <span>{whisperText}</span>
            {hud.smileCharge > 0.05 && (
              <span className="smile-badge">Smile Chime {Math.round(hud.smileCharge * 100)}%</span>
            )}
          </div>
        </div>
      )}

      {/* Optional Hands-Free Corner Mirror (Live mode only) */}
      {mode === 'live' && (
        <div className="corner-mirror-wrap">
          {mirrorMode !== 'hidden' && (
            <canvas
              ref={mirrorCanvasRef}
              className={`corner-mirror-canvas ${mirrorMode === 'blur' ? 'video-blurred' : 'video-clear'}`}
            />
          )}
          <div className="corner-mirror-controls">
            <button
              type="button"
              className="mirror-chip"
              onClick={() =>
                setMirrorMode((m) => (m === 'blur' ? 'clear' : m === 'clear' ? 'hidden' : 'blur'))
              }
            >
              Mirror: {mirrorMode === 'blur' ? 'Blurred' : mirrorMode === 'clear' ? 'Clear' : 'Hidden'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
