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
  handsFreeVerified: boolean;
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
  const [flightDuration, setFlightDuration] = useState<'free' | 'timed'>('free');
  const [timedMinutes, setTimedMinutes] = useState<number>(2);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [mirrorMode, setMirrorMode] = useState<MirrorMode>('blur');
  const [showSignalHairline, setShowSignalHairline] = useState(true);
  const [muted, setMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validation, setValidation] = useState<ValidationEvent | null>(null);
  const [nativeFps, setNativeFps] = useState(0);
  const [calibrating, setCalibrating] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [landingAnim, setLandingAnim] = useState(false);
  const [postcardSummary, setPostcardSummary] = useState<CompletedFlightSummary | null>(null);
  const [showRack, setShowRack] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [focusApiKeyInSettings, setFocusApiKeyInSettings] = useState(false);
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
    manualKeys: 0,
    manualClicks: 0,
    hairlinePts: [] as number[],
  });

  // Keyboard fallback & flight session refs
  const keysRef = useRef({ up: false, down: false, left: false, right: false });
  const kbAltRef = useRef(0.48);
  const kbBankRef = useRef(0);
  const kbChimeQueuedRef = useRef(false);
  const pendingSmileChimeRef = useRef(false);
  const retryCountRef = useRef(0);
  const includeCardioRef = useRef(true);
  includeCardioRef.current = includeCardio;
  const latestSnapRef = useRef<FlightControlSnapshot | null>(null);
  const modeRef = useRef<FlightMode>('idle');
  modeRef.current = mode;
  const flightDurationRef = useRef<'free' | 'timed'>('free');
  flightDurationRef.current = flightDuration;
  const timedMinutesRef = useRef<number>(2);
  timedMinutesRef.current = timedMinutes;
  const autoLandTriggeredRef = useRef(false);

  const flightStartMsRef = useRef<number>(0);
  const manualKeysRef = useRef<number>(0);
  const manualClicksRef = useRef<number>(0);
  const hairlineBufRef = useRef<number[]>([]);
  const latestLandmarksRef = useRef<{ rollDeg: number; yawNorm: number } | null>(null);
  const calSamplesRef = useRef<{ startedAtMs: number; roll: number[]; yaw: number[]; ear: number[]; done: boolean }>({
    startedAtMs: 0,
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
      const chimeFired = Boolean(pendingSmileChimeRef.current || kbChimeQueuedRef.current);
      pendingSmileChimeRef.current = false;
      kbChimeQueuedRef.current = false;
      // Hold glider rock-steady at dead-center while initial neutral head calibration is completing
      const activeBank = activeMode === 'live' && !calSamplesRef.current.done ? 0 : snap.steer.bank;

      world.setInput({
        altitudeTarget: snap.breath.altitudeTarget,
        liftVelocity: snap.breath.liftVelocity,
        bank: activeBank,
        smileCharge: snap.smile.charge,
        chimeFired,
        beatGlow: snap.vitals.beatGlow,
        breathingRatePerMin: snap.vitals.breathingRatePerMin,
        eyesResting: snap.steer.eyesResting,
      });
      audio.updateFlight(snap.breath.altitudeTarget, snap.breath.liftVelocity, activeBank);
      if (chimeFired) audio.playChime(2);
    }, 33);

    const hudId = window.setInterval(() => {
      const activeMode = modeRef.current;
      if (activeMode !== 'idle' && flightDurationRef.current === 'timed') {
        const totalTargetSec = timedMinutesRef.current * 60;
        const elapsed = (performance.now() - flightStartMsRef.current) / 1000;
        const left = Math.max(0, Math.ceil(totalTargetSec - elapsed));
        setRemainingSec(left);
        if (left <= 0 && !autoLandTriggeredRef.current) {
          autoLandTriggeredRef.current = true;
          void handleStopFlight();
          return;
        }
      } else {
        setRemainingSec(null);
      }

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
          manualKeys: manualKeysRef.current,
          manualClicks: manualClicksRef.current,
          hairlinePts: [...hairlineBufRef.current],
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

  // Keyboard fallback & honest hands-free input counter
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        keysRef.current.up = true;
        if (modeRef.current === 'live' && !e.repeat) manualKeysRef.current++;
      }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        keysRef.current.down = true;
        if (modeRef.current === 'live' && !e.repeat) manualKeysRef.current++;
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        keysRef.current.left = true;
        if (modeRef.current === 'live' && !e.repeat) manualKeysRef.current++;
      }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        keysRef.current.right = true;
        if (modeRef.current === 'live' && !e.repeat) manualKeysRef.current++;
      }
      if (e.code === 'Space' && modeRef.current !== 'idle') {
        e.preventDefault();
        kbChimeQueuedRef.current = true;
        if (modeRef.current === 'live' && !e.repeat) manualKeysRef.current++;
      }
      if (e.code === 'KeyH' && (modeRef.current === 'live' || modeRef.current === 'replay') && !e.repeat) {
        setShowSignalHairline((v) => !v);
      }
      if (e.code === 'KeyC' && modeRef.current === 'live' && !e.repeat) {
        if (latestLandmarksRef.current) {
          engineRef.current.steerSolver.recenterTo(
            latestLandmarksRef.current.rollDeg,
            latestLandmarksRef.current.yawNorm
          );
          calSamplesRef.current.done = true;
          setCalibrating(false);
        } else {
          calSamplesRef.current = { startedAtMs: performance.now(), roll: [], yaw: [], ear: [], done: false };
          setCalibrating(true);
        }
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
        const now = performance.now();

        if (pkt.landmarks && pkt.landmarks.stable) {
          latestLandmarksRef.current = {
            rollDeg: pkt.landmarks.rollDeg,
            yawNorm: pkt.landmarks.yawNorm,
          };
        }

        // Time-based 2.2-second neutral calibration:
        // Ignore the first 0.8s while your hand moves off the mouse, then take median over 0.8s..2.2s
        const cal = calSamplesRef.current;
        if (!cal.done && pkt.landmarks && pkt.landmarks.stable) {
          if (cal.startedAtMs === 0) cal.startedAtMs = now;
          const elapsed = now - cal.startedAtMs;
          if (elapsed >= 800) {
            cal.roll.push(pkt.landmarks.rollDeg);
            cal.yaw.push(pkt.landmarks.yawNorm);
            if (pkt.landmarks.earAvg > 0.14) cal.ear.push(pkt.landmarks.earAvg);
          }

          if (elapsed >= 2200 && cal.roll.length >= 12) {
            const med = (arr: number[]) => {
              const s = [...arr].sort((a, b) => a - b);
              return s[Math.floor(s.length / 2)] ?? 0;
            };
            // Clamp calibrated neutral to sane straight-head bounds so leaning while clicking Start can never skew steering
            const nRoll = Math.max(-4.0, Math.min(4.0, med(cal.roll)));
            const nYaw = Math.max(-0.08, Math.min(0.08, med(cal.yaw)));
            engineRef.current.setCalibration({
              neutralRollDeg: nRoll,
              neutralYaw: nYaw,
              openEar: cal.ear.length > 5 ? med(cal.ear) : 0.26,
            });
            engineRef.current.steerSolver.recenterTo(nRoll, nYaw);
            cal.done = true;
            setCalibrating(false);
          }
        }

        const snap = engineRef.current.ingestPacket(pkt, now);
        if (pkt.upperTrace.length > 0) {
          hairlineBufRef.current.push(snap.breath.altitudeTarget);
          if (hairlineBufRef.current.length > 48) hairlineBufRef.current.shift();
        }
        if (snap.smile.chimeFired) {
          // Latch chime immediately so subsequent non-expression packets can never swallow it!
          pendingSmileChimeRef.current = true;
        }
        latestSnapRef.current = snap;
        if (retryCountRef.current > 0) {
          retryCountRef.current = 0;
          setReconnecting(false);
        }
      }),
      window.paperWing.onNativeValidation((ev) => {
        if (modeRef.current === 'live') setValidation(ev);
      }),
      window.paperWing.onNativeFps((fps) => {
        if (modeRef.current === 'live') setNativeFps(fps);
      }),
      window.paperWing.onNativeError((err) => {
        if (modeRef.current !== 'live') return;
        // Auto-recover seamlessly on retryable transient errors (Error 14 low FPS / Error 5 network blip)
        if (err.retryable && retryCountRef.current < 2) {
          retryCountRef.current++;
          setReconnecting(true);
          window.setTimeout(async () => {
            if (modeRef.current !== 'live') return;
            const res = await window.paperWing.startNativeCapture({
              includeCardio: includeCardioRef.current,
              enableTelemetry: false,
              width: 640,
              height: 480,
              fps: 30,
            });
            if (!res.ok && modeRef.current === 'live') {
              audioRef.current?.pause();
              worldRef.current?.setActiveFlight(false);
              setReconnecting(false);
              setCalibrating(false);
              setMode('idle');
              setErrorMsg(`SmartSpectra Error ${err.code}: ${err.message}`);
            }
          }, 1800);
          return;
        }

        audioRef.current?.pause();
        worldRef.current?.setActiveFlight(false);
        setReconnecting(false);
        setErrorMsg(`SmartSpectra Error ${err.code}: ${err.message}`);
        setMode('idle');
        setCalibrating(false);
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
    manualKeysRef.current = 0;
    manualClicksRef.current = 0;
    hairlineBufRef.current = [];
    latestLandmarksRef.current = null;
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
      manualKeys: 0,
      manualClicks: 0,
      hairlinePts: [],
    });
    setPostcardSummary(null);
    autoLandTriggeredRef.current = false;
    setRemainingSec(flightDurationRef.current === 'timed' ? timedMinutesRef.current * 60 : null);
    flightStartMsRef.current = performance.now();
  };

  const handleStartLive = async () => {
    setErrorMsg(null);
    resetFlightUi();
    engineRef.current.reset();
    engineRef.current.setCalibration({ mode: steerMode });
    calSamplesRef.current = { startedAtMs: 0, roll: [], yaw: [], ear: [], done: false };
    retryCountRef.current = 0;
    pendingSmileChimeRef.current = false;
    setReconnecting(false);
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
        if (pkt.upperTrace.length > 0) {
          hairlineBufRef.current.push(snap.breath.altitudeTarget);
          if (hairlineBufRef.current.length > 48) hairlineBufRef.current.shift();
        }
        if (snap.smile.chimeFired) pendingSmileChimeRef.current = true;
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
    const pathSnapshot = [...engineRef.current.getFlightPath()];
    const breathSnapshot = engineRef.current.breathSolver.getState().breathCount;
    const lanternSnapshot = worldRef.current?.getLanternsLit() ?? 0;
    const handsFreeSnapshot = prevMode === 'live' && manualKeysRef.current === 0 && manualClicksRef.current === 0;

    // 1. Immediately release camera & fade out audio (zero privacy delay!)
    replayRef.current?.stop();
    replayRef.current = null;
    await window.paperWing.stopNativeCapture();
    audioRef.current?.pause();
    setCalibrating(false);
    setReconnecting(false);
    setRemainingSec(null);
    setValidation(null);
    setNativeFps(0);

    // 2. Gracefully glide the origami paper down to rest on the river surface (~1.35s)
    setLandingAnim(true);
    setMode('idle');
    worldRef.current?.triggerRiverLanding();

    window.setTimeout(() => {
      setLandingAnim(false);
      if ((prevMode === 'live' || prevMode === 'replay') && elapsedSec >= 8) {
        setPostcardSummary({
          pathPoints: pathSnapshot,
          durationSec: elapsedSec,
          breaths: breathSnapshot,
          lanternsLit: lanternSnapshot,
          handsFreeVerified: handsFreeSnapshot,
          modeLabel: prevMode === 'live' ? 'Live SmartSpectra SDK' : 'Recorded SDK Replay',
        });
      } else {
        worldRef.current?.resetToAttractFlight();
      }
    }, 1350);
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
    if (reconnecting) return 'Signal blip — gliding safely while reconnecting camera…';
    if (calibrating) return 'Finding your comfortable center (hold neutral head for 2s)…';
    if (hud.eyesResting) return 'Eyes resting — gliding gently on autopilot';
    if (hud.speaking) return 'Voice on the wind — altitude steadied';
    if (validation && validation.code !== 0) return `${validation.label} — ${validation.hint}`;
    if (!hud.breathReady) return 'Warming up breath wind — sit comfortably with upper chest in view…';
    if (hud.phase === 'inhale') return 'Rising on your inhale…';
    if (hud.phase === 'exhale') return 'Gliding forward on your exhale…';
    return 'Tilt gently to bank · Smile to light lanterns';
  })();

  const hairlineSvgPath = (() => {
    const pts = hud.hairlinePts;
    if (pts.length < 2) return '';
    return pts
      .map((v, i) => {
        const x = (i / (pts.length - 1)) * 96;
        const y = 18 - Math.max(0, Math.min(1, v)) * 16;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  return (
    <div className="flight-viewport">
      <div
        ref={mountRef}
        className="flight-canvas-mount"
        onMouseDown={() => {
          if (modeRef.current === 'live') manualClicksRef.current++;
        }}
      />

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
              {remainingSec !== null && (
                <span className="hud-stat">
                  {Math.floor(remainingSec / 60)}:{String(remainingSec % 60).padStart(2, '0')} left
                </span>
              )}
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
              <button
                type="button"
                className="hud-btn"
                onClick={() => {
                  setFocusApiKeyInSettings(false);
                  setShowSettings(true);
                }}
              >
                Settings
              </button>
              <button type="button" className="hud-btn" onClick={onOpenProbeLab}>
                Signal Probe Lab
              </button>
            </>
          )}
        </div>
      </div>

      {/* Welcome & Consent Overlay (hidden during graceful 1.35s river touchdown) */}
      {mode === 'idle' && !landingAnim && !postcardSummary && !showRack && !showSettings && (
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
                  saved or uploaded. SmartSpectra telemetry is <strong>off</strong> (<code>enableTelemetry: false</code>);
                  the SDK contacts Presage only to validate your API key. A calm toy, not a medical device.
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

              <div className="welcome-options-row">
                <span style={{ fontSize: 12.5, color: '#6e635c' }}>Session length:</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div className="duration-pills" role="group" aria-label="Flight duration mode">
                    <button
                      type="button"
                      className={`dur-pill ${flightDuration === 'free' ? 'dur-pill-active' : ''}`}
                      onClick={() => setFlightDuration('free')}
                    >
                      Free Flight
                    </button>
                    <button
                      type="button"
                      className={`dur-pill ${flightDuration === 'timed' ? 'dur-pill-active' : ''}`}
                      onClick={() => setFlightDuration('timed')}
                    >
                      Timed Reset
                    </button>
                  </div>

                  {flightDuration === 'timed' && (
                    <div className="minute-stepper" aria-label="Session duration in minutes">
                      <button
                        type="button"
                        className="step-btn"
                        aria-label="Decrease minutes"
                        disabled={timedMinutes <= 1}
                        onClick={() => setTimedMinutes((m) => Math.max(1, m - 1))}
                      >
                        −
                      </button>
                      <span className="step-val">{timedMinutes} min</span>
                      <button
                        type="button"
                        className="step-btn"
                        aria-label="Increase minutes"
                        disabled={timedMinutes >= 15}
                        onClick={() => setTimedMinutes((m) => Math.min(15, m + 1))}
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="welcome-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={!consentChecked && keyStatus.configured}
                onClick={
                  keyStatus.configured
                    ? handleStartLive
                    : () => {
                        setFocusApiKeyInSettings(true);
                        setShowSettings(true);
                      }
                }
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
          handsFreeVerified={postcardSummary.handsFreeVerified}
          modeLabel={postcardSummary.modeLabel}
          skyTheme={prefs.skyTheme}
          onKeep={handleKeepPostcard}
          onClose={() => {
            setPostcardSummary(null);
            worldRef.current?.resetToAttractFlight();
          }}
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
          focusApiKey={focusApiKeyInSettings}
          onChangePrefs={handleChangePrefs}
          onStartPreviewSound={(preset) => {
            setMuted(false);
            audioRef.current?.startPreview(preset);
          }}
          onStopPreviewSound={() => audioRef.current?.pause()}
          onUpdatedKey={refreshStatus}
          onClose={() => {
            audioRef.current?.pause();
            setShowSettings(false);
            setFocusApiKeyInSettings(false);
          }}
        />
      )}

      {/* Subtle Bottom Whisper Bar while Flying or Touching Down */}
      {(mode !== 'idle' || landingAnim) && (
        <div className="flight-whisper-bar">
          <div className="whisper-pill">
            <span className="breath-orb" style={{ transform: `scale(${0.75 + hud.altitude * 0.55})` }} />
            {showSignalHairline && hairlineSvgPath && !landingAnim && (
              <svg viewBox="0 0 96 20" className="breath-hairline" aria-label="Live breathing wave">
                <path d={hairlineSvgPath} fill="none" stroke="#ffd685" strokeWidth="2" strokeLinecap="round" />
              </svg>
            )}
            <span>{landingAnim ? 'Camera released — resting gently on the river…' : whisperText}</span>
            {!landingAnim && hud.smileCharge > 0.05 && (
              <span className="smile-badge">Smile Chime {Math.round(hud.smileCharge * 100)}%</span>
            )}
          </div>
        </div>
      )}

      {/* Optional Hands-Free Corner Mirror + Honest Zero-Input Proof Pill (Live) + Wave Toggle (Live & Replay) */}
      {(mode === 'live' || mode === 'replay') && (
        <div className="corner-mirror-wrap">
          {mode === 'live' && mirrorMode !== 'hidden' && (
            <canvas
              ref={mirrorCanvasRef}
              className={`corner-mirror-canvas ${mirrorMode === 'blur' ? 'video-blurred' : 'video-clear'}`}
            />
          )}
          {mode === 'live' && (
            <div
              className={`handsfree-proof-pill ${
                hud.manualKeys === 0 && hud.manualClicks === 0 ? '' : 'handsfree-proof-assisted'
              }`}
              title="Tracks any flight keypresses or canvas clicks during live flight"
            >
              {hud.manualKeys === 0 && hud.manualClicks === 0 ? 'Hands-Free' : 'Assisted'} · Keys {hud.manualKeys} ·
              Clicks {hud.manualClicks}
            </div>
          )}
          <div className="corner-mirror-controls">
            <button
              type="button"
              className="mirror-chip"
              onClick={() => setShowSignalHairline((v) => !v)}
              title="Toggle live chest-breathing wave hairline (H)"
            >
              Wave: {showSignalHairline ? 'On' : 'Off'}
            </button>
            {mode === 'live' && (
              <button
                type="button"
                className="mirror-chip"
                onClick={() =>
                  setMirrorMode((m) => (m === 'blur' ? 'clear' : m === 'clear' ? 'hidden' : 'blur'))
                }
              >
                Mirror: {mirrorMode === 'blur' ? 'Blurred' : mirrorMode === 'clear' ? 'Clear' : 'Hidden'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
