import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SmartSpectraAdapter } from '../sdk/SmartSpectraAdapter';
import type {
  ApiKeyStatus,
  DecodedTelemetryPacket,
  LandmarkGeometry,
  NativeCameraInfo,
  ProbeRecordLine,
  ScalarSample,
  ValidationEvent,
} from '../../shared/types';

interface FirstSampleTimings {
  upperTraceMs: number | null;
  landmarksMs: number | null;
  happyMs: number | null;
  pulseRateMs: number | null;
  breathingRateMs: number | null;
}

type CaptureEngine = 'native' | 'renderer';

export const ProbeLab: React.FC = () => {
  const [keyStatus, setKeyStatus] = useState<ApiKeyStatus>({ configured: false, source: 'none' });
  const [keyInput, setKeyInput] = useState('');
  const [keyMsg, setKeyMsg] = useState<string | null>(null);

  const [consentChecked, setConsentChecked] = useState(false);
  const [includeCardio, setIncludeCardio] = useState(true);
  const [enableTelemetry, setEnableTelemetry] = useState(false);
  const [blurPreview, setBlurPreview] = useState(true);
  const [captureEngine, setCaptureEngine] = useState<CaptureEngine>('native');
  const [resolution, setResolution] = useState<'640x480' | '1280x720'>('640x480');
  const [nativeCameras, setNativeCameras] = useState<NativeCameraInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [streamInfo, setStreamInfo] = useState<string>('—');

  const [running, setRunning] = useState(false);
  const [procStatus, setProcStatus] = useState('Idle');
  const [validation, setValidation] = useState<ValidationEvent | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [cameraFps, setCameraFps] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  // Live metrics state
  const [chestWave, setChestWave] = useState<number[]>([]);
  const [latestBreathRate, setLatestBreathRate] = useState<ScalarSample | null>(null);
  const [latestPulseRate, setLatestPulseRate] = useState<ScalarSample | null>(null);
  const [latestLandmarks, setLatestLandmarks] = useState<LandmarkGeometry | null>(null);
  const [latestHappy, setLatestHappy] = useState<ScalarSample | null>(null);
  const [blinkCount, setBlinkCount] = useState<number>(0);
  const [isTalking, setIsTalking] = useState<boolean>(false);
  const [timings, setTimings] = useState<FirstSampleTimings>({
    upperTraceMs: null,
    landmarksMs: null,
    happyMs: null,
    pulseRateMs: null,
    breathingRateMs: null,
  });

  const [recordCount, setRecordCount] = useState<number>(0);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const nativeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const adapterRef = useRef<SmartSpectraAdapter | null>(null);
  const startedAtMsRef = useRef<number>(0);
  const recordedLinesRef = useRef<ProbeRecordLine[]>([]);
  const prevBlinkRef = useRef<boolean>(false);
  const timingsRef = useRef<FirstSampleTimings>({
    upperTraceMs: null,
    landmarksMs: null,
    happyMs: null,
    pulseRateMs: null,
    breathingRateMs: null,
  });

  const processPacket = useCallback((pkt: DecodedTelemetryPacket) => {
    const relMs = Math.round(performance.now() - startedAtMsRef.current);
    recordedLinesRef.current.push({ kind: 'metrics', tMs: relMs, payload: pkt });
    setRecordCount(recordedLinesRef.current.length);

    let timingChanged = false;
    if (pkt.upperTrace.length > 0) {
      if (timingsRef.current.upperTraceMs === null) {
        timingsRef.current.upperTraceMs = relMs;
        timingChanged = true;
      }
      setChestWave((prev) => {
        const next = [...prev, ...pkt.upperTrace.map((s) => s.value)];
        return next.slice(-180);
      });
    }
    if (pkt.landmarks) {
      if (timingsRef.current.landmarksMs === null) {
        timingsRef.current.landmarksMs = relMs;
        timingChanged = true;
      }
      setLatestLandmarks(pkt.landmarks);
    }
    if (pkt.happyScore) {
      if (timingsRef.current.happyMs === null) {
        timingsRef.current.happyMs = relMs;
        timingChanged = true;
      }
      setLatestHappy(pkt.happyScore);
    }
    if (pkt.breathingRate.length > 0) {
      if (timingsRef.current.breathingRateMs === null) {
        timingsRef.current.breathingRateMs = relMs;
        timingChanged = true;
      }
      setLatestBreathRate(pkt.breathingRate[pkt.breathingRate.length - 1]);
    }
    if (pkt.pulseRate.length > 0) {
      if (timingsRef.current.pulseRateMs === null) {
        timingsRef.current.pulseRateMs = relMs;
        timingChanged = true;
      }
      setLatestPulseRate(pkt.pulseRate[pkt.pulseRate.length - 1]);
    }
    if (pkt.blinking.length > 0) {
      let added = 0;
      for (const b of pkt.blinking) {
        if (b.detected && !prevBlinkRef.current) added++;
        prevBlinkRef.current = b.detected;
      }
      if (added > 0) setBlinkCount((c) => c + added);
    }
    if (pkt.talking.length > 0) {
      setIsTalking(pkt.talking[pkt.talking.length - 1].detected);
    }

    if (timingChanged) {
      setTimings({ ...timingsRef.current });
    }
  }, []);

  useEffect(() => {
    window.paperWing.getApiKeyStatus().then(setKeyStatus);
    window.paperWing.listNativeCameras().then((cams) => {
      setNativeCameras(cams);
      if (cams.length > 0) setSelectedCameraId(cams[0].id);
    });

    const unsubs = [
      window.paperWing.onNativePacket(processPacket),
      window.paperWing.onNativeValidation((ev) => {
        setValidation(ev);
        recordedLinesRef.current.push({
          kind: 'validation',
          tMs: Math.round(performance.now() - startedAtMsRef.current),
          payload: { code: ev.code, label: ev.label, hint: ev.hint },
        });
      }),
      window.paperWing.onNativeStatus((s) => {
        setProcStatus(s.label);
        recordedLinesRef.current.push({
          kind: 'status',
          tMs: Math.round(performance.now() - startedAtMsRef.current),
          payload: s,
        });
      }),
      window.paperWing.onNativeError((e) => {
        setErrorBanner(`SDK Error ${e.code}: ${e.message} (${e.retryable ? 'retryable' : 'fatal'})`);
        setRunning(false);
        recordedLinesRef.current.push({
          kind: 'error',
          tMs: Math.round(performance.now() - startedAtMsRef.current),
          payload: e,
        });
      }),
      window.paperWing.onNativeFps((fps) => {
        setCameraFps(fps);
      }),
      window.paperWing.onNativePreview((frame) => {
        const canvas = nativeCanvasRef.current;
        if (!canvas) return;
        if (canvas.width !== frame.width || canvas.height !== frame.height) {
          canvas.width = frame.width;
          canvas.height = frame.height;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const clamped = new Uint8ClampedArray(frame.rgba);
        const imgData = new ImageData(clamped, frame.width, frame.height);
        ctx.putImageData(imgData, 0, 0);
      }),
    ];

    return () => {
      for (const u of unsubs) u();
      void adapterRef.current?.stop();
      void window.paperWing.stopNativeCapture();
    };
  }, [processPacket]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((performance.now() - startedAtMsRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [running]);

  const handleSaveKey = async () => {
    setKeyMsg(null);
    const res = await window.paperWing.saveApiKey(keyInput);
    if (res.ok) {
      setKeyInput('');
      setKeyMsg('API key encrypted and saved locally.');
      const st = await window.paperWing.getApiKeyStatus();
      setKeyStatus(st);
    } else {
      setKeyMsg(res.error ?? 'Failed to save key.');
    }
  };

  const attachFpsCounter = (video: HTMLVideoElement) => {
    let frames = 0;
    let lastWindow = performance.now();

    const tick = () => {
      if (!video.srcObject) return;
      frames++;
      const now = performance.now();
      if (now - lastWindow >= 1000) {
        setCameraFps(Math.round((frames * 1000) / (now - lastWindow)));
        frames = 0;
        lastWindow = now;
      }
      if ('requestVideoFrameCallback' in video) {
        (video as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => number }).requestVideoFrameCallback(tick);
      } else {
        requestAnimationFrame(tick);
      }
    };

    if ('requestVideoFrameCallback' in video) {
      (video as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => number }).requestVideoFrameCallback(tick);
    } else {
      requestAnimationFrame(tick);
    }
  };

  const handleStart = async () => {
    setErrorBanner(null);
    setSaveNotice(null);

    const apiKey = await window.paperWing.getApiKey();
    if (!apiKey) {
      setErrorBanner('No SmartSpectra API key found. Paste it in .env or save it below.');
      return;
    }

    startedAtMsRef.current = performance.now();
    recordedLinesRef.current = [
      {
        kind: 'meta',
        tMs: 0,
        payload: {
          startedIso: new Date().toISOString(),
          captureEngine,
          resolution,
          includeCardio,
          enableTelemetry,
          note: 'Paper Wing Phase 1 Probe Recording (metrics only, zero video frames)',
        },
      },
    ];
    prevBlinkRef.current = false;
    timingsRef.current = {
      upperTraceMs: null,
      landmarksMs: null,
      happyMs: null,
      pulseRateMs: null,
      breathingRateMs: null,
    };

    setTimings({ ...timingsRef.current });
    setChestWave([]);
    setLatestBreathRate(null);
    setLatestPulseRate(null);
    setLatestLandmarks(null);
    setLatestHappy(null);
    setBlinkCount(0);
    setIsTalking(false);
    setRecordCount(1);
    setElapsedSec(0);
    setCameraFps(0);

    const [w, h] = resolution === '1280x720' ? [1280, 720] : [640, 480];

    if (captureEngine === 'native') {
      setStreamInfo(`Native ${w}×${h} @ 30fps`);
      setRunning(true);
      const res = await window.paperWing.startNativeCapture({
        includeCardio,
        enableTelemetry,
        cameraId: selectedCameraId || undefined,
        width: w,
        height: h,
        fps: 30,
      });
      if (!res.ok) {
        setRunning(false);
        setErrorBanner(res.error ?? 'Failed to start native capture.');
      }
      return;
    }

    // Renderer MediaStream mode
    const adapter = new SmartSpectraAdapter({
      onStream: (stream) => {
        const track = stream.getVideoTracks()[0];
        if (track) {
          const s = track.getSettings();
          setStreamInfo(`${s.width ?? '?'}×${s.height ?? '?'} @ ${s.frameRate ? Math.round(s.frameRate) : '?'}fps`);
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
          attachFpsCounter(videoRef.current);
        }
      },
      onProcessingStatus: (status, label) => {
        setProcStatus(label);
        recordedLinesRef.current.push({
          kind: 'status',
          tMs: Math.round(performance.now() - startedAtMsRef.current),
          payload: { status, label },
        });
      },
      onValidation: (ev) => {
        setValidation(ev);
        recordedLinesRef.current.push({
          kind: 'validation',
          tMs: Math.round(performance.now() - startedAtMsRef.current),
          payload: { code: ev.code, label: ev.label, hint: ev.hint },
        });
      },
      onError: (code, message, retryable) => {
        setErrorBanner(`SDK Error ${code}: ${message} (${retryable ? 'retryable' : 'fatal'})`);
        setRunning(false);
        if (videoRef.current) videoRef.current.srcObject = null;
        recordedLinesRef.current.push({
          kind: 'error',
          tMs: Math.round(performance.now() - startedAtMsRef.current),
          payload: { code, message, retryable },
        });
      },
      onPacket: processPacket,
    });

    adapterRef.current = adapter;
    setRunning(true);
    try {
      await adapter.start({ apiKey, includeCardio, enableTelemetry, resolution });
    } catch (err) {
      setRunning(false);
      setErrorBanner(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStop = async () => {
    await adapterRef.current?.stop();
    adapterRef.current = null;
    await window.paperWing.stopNativeCapture();
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setRunning(false);
    setProcStatus('Stopped');
  };

  const handleSaveRecording = async () => {
    if (recordedLinesRef.current.length <= 1) {
      setSaveNotice('No metric samples recorded yet.');
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `probe-${stamp}.jsonl`;
    const jsonl = recordedLinesRef.current.map((line) => JSON.stringify(line)).join('\n') + '\n';
    const res = await window.paperWing.saveProbeRecording(filename, jsonl);
    if (res.ok) {
      setSaveNotice(`Saved ${recordedLinesRef.current.length} metric lines to ${res.path}`);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 3000);
    } else {
      setSaveNotice(`Save failed: ${res.error}`);
    }
  };

  const sparkPath = (() => {
    if (chestWave.length < 2) return '';
    const min = Math.min(...chestWave);
    const max = Math.max(...chestWave);
    const span = Math.max(max - min, 1e-4);
    return chestWave
      .map((v, i) => {
        const x = (i / (chestWave.length - 1)) * 360;
        const y = 72 - ((v - min) / span) * 64;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  const happyPct = latestHappy
    ? Math.min(100, Math.max(0, latestHappy.value <= 1 ? latestHappy.value * 100 : latestHappy.value))
    : 0;

  return (
    <div className="probe-shell">
      <header className="probe-header">
        <div>
          <span className="eyebrow">PHASE 1 · HARDWARE SIGNAL PROBE LAB</span>
          <h1>Paper Wing — SmartSpectra v3.5.0 Field Calibration</h1>
          <p className="subtitle">
            Measure real webcam FPS, breath wave amplitude, 478-landmark head tilt, smile score, and pulse warmup
            before tuning our dusk canyon flight physics.
          </p>
        </div>
        <div className="status-pill-group">
          <span className={`pill ${running ? 'pill-live' : 'pill-idle'}`}>
            {running ? `CAMERA LIVE · ${elapsedSec}s` : procStatus}
          </span>
          <span className="pill pill-neutral">FPS: {cameraFps || '—'} · {streamInfo}</span>
        </div>
      </header>

      {errorBanner && <div className="alert-error">{errorBanner}</div>}
      {saveNotice && <div className="alert-ok">{saveNotice}</div>}

      <div className="probe-grid">
        <section className="card">
          <h2>1. Consent & Camera Setup</h2>
          <div className="key-row">
            <span>
              API Key:{' '}
              <strong>
                {keyStatus.configured ? `Configured (${keyStatus.source})` : 'Not set yet'}
              </strong>
            </span>
          </div>

          {!keyStatus.configured && (
            <div style={{ marginBottom: 12 }}>
              <div className="alert-error" style={{ marginBottom: 8 }}>
                No SmartSpectra API key configured yet. Paste your free key below, add{' '}
                <code>SMARTSPECTRA_API_KEY</code> to <code>.env</code>, or configure it under{' '}
                <strong>Settings</strong> in the Flight Studio.
              </div>
              <div className="key-entry">
                <input
                  type="password"
                  placeholder="Paste Presage SmartSpectra API key…"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                />
                <button type="button" className="btn-secondary" onClick={handleSaveKey}>
                  Encrypt &amp; Save
                </button>
                {keyMsg && <p className="hint-text">{keyMsg}</p>}
              </div>
            </div>
          )}

          <div className="privacy-box">
            <label className="check-row">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                disabled={running}
              />
              <span>
                I consent to turn on my webcam locally. Video frames stay on this computer (never saved or uploaded);
                the SDK contacts Presage only to validate my API key. Not a medical device.
              </span>
            </label>

            <label className="check-row">
              <input
                type="checkbox"
                checked={includeCardio}
                onChange={(e) => setIncludeCardio(e.target.checked)}
                disabled={running}
              />
              <span>Include optional cardio signals (pulse rate & arterial heartbeat ripple)</span>
            </label>

            <label className="check-row">
              <input
                type="checkbox"
                checked={enableTelemetry}
                onChange={(e) => setEnableTelemetry(e.target.checked)}
                disabled={running}
              />
              <span>Opt in to SmartSpectra diagnostic session telemetry (off by default)</span>
            </label>

            <div className="check-row" style={{ alignItems: 'center', marginTop: 4 }}>
              <span>Capture Engine:</span>
              <select
                value={captureEngine}
                disabled={running}
                onChange={(e) => setCaptureEngine(e.target.value as CaptureEngine)}
                style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #dfd2c0' }}
              >
                <option value="native">Native DirectShow (Zero IPC Copy — Best FPS)</option>
                <option value="renderer">Renderer MediaStream (Live Video Preview)</option>
              </select>
            </div>

            <div className="check-row" style={{ alignItems: 'center' }}>
              <span>Resolution:</span>
              <select
                value={resolution}
                disabled={running}
                onChange={(e) => setResolution(e.target.value as '640x480' | '1280x720')}
                style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #dfd2c0' }}
              >
                <option value="640x480">640×480 @ 30fps (Fast)</option>
                <option value="1280x720">1280×720 @ 30fps (HD)</option>
              </select>
              {captureEngine === 'native' && nativeCameras.length > 0 && (
                <select
                  value={selectedCameraId}
                  disabled={running}
                  onChange={(e) => setSelectedCameraId(e.target.value)}
                  style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #dfd2c0', maxWidth: 180 }}
                >
                  {nativeCameras.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="action-row">
            {!running ? (
              <button
                type="button"
                className="btn-primary"
                disabled={!consentChecked || !keyStatus.configured}
                onClick={handleStart}
              >
                Start Live Webcam Probe
              </button>
            ) : (
              <button type="button" className="btn-stop" onClick={handleStop}>
                Stop Camera Immediately
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              disabled={recordCount <= 1}
              onClick={handleSaveRecording}
            >
              {justSaved ? '✓ Saved to probe-recordings/' : `Save Recorded Metrics (${recordCount} lines)`}
            </button>
          </div>

          <div className="video-frame">
            {captureEngine === 'native' ? (
              <canvas
                ref={nativeCanvasRef}
                className={blurPreview ? 'video-blurred' : 'video-clear'}
                style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', display: running ? 'block' : 'none' }}
              />
            ) : (
              <video
                ref={videoRef}
                muted
                playsInline
                className={blurPreview ? 'video-blurred' : 'video-clear'}
              />
            )}
            {!running && (
              <div className="video-placeholder">Camera is off until you consent and start.</div>
            )}
            <button
              type="button"
              className="blur-toggle"
              onClick={() => setBlurPreview((b) => !b)}
            >
              {blurPreview ? 'Peek Clear Framing' : 'Blur Preview'}
            </button>
          </div>

          <div className="validation-strip">
            <strong>SDK Framing Status:</strong>{' '}
            <span>{validation ? `${validation.label}${validation.hint ? ` — ${validation.hint}` : ''}` : 'Waiting…'}</span>
          </div>
        </section>

        <section className="card">
          <h2>2. Live Signals Driving Paper Wing</h2>

          <div className="signal-card">
            <div className="signal-head">
              <span>Breath Lift (`breathing.upperTrace`)</span>
              <span className="mono">
                {chestWave.length > 0 ? chestWave[chestWave.length - 1].toFixed(3) : 'Warming up…'}
              </span>
            </div>
            <svg viewBox="0 0 360 80" className="sparkline">
              {sparkPath ? (
                <path d={sparkPath} fill="none" stroke="var(--accent-amber)" strokeWidth="2.4" strokeLinecap="round" />
              ) : (
                <text x="12" y="44" fill="var(--ink-muted)" fontSize="12">
                  Breathe calmly with upper chest in view…
                </text>
              )}
            </svg>
          </div>

          <div className="metrics-grid">
            <div className="mini-card">
              <span className="mini-label">Head Tilt (Roll)</span>
              <strong className="mini-val">
                {latestLandmarks ? `${latestLandmarks.rollDeg.toFixed(1)}°` : '—'}
              </strong>
              <span className="mini-sub">
                Yaw: {latestLandmarks ? latestLandmarks.yawNorm.toFixed(2) : '—'}
              </span>
            </div>

            <div className="mini-card">
              <span className="mini-label">Eye Openness (EAR)</span>
              <strong className="mini-val">
                {latestLandmarks ? latestLandmarks.earAvg.toFixed(3) : '—'}
              </strong>
              <span className="mini-sub">Blinks: {blinkCount} · {isTalking ? 'Talking' : 'Quiet'}</span>
            </div>

            <div className="mini-card">
              <span className="mini-label">Smile Chime (HAPPY)</span>
              <strong className="mini-val">
                {latestHappy ? `${Math.round(happyPct)}%` : '—'}
              </strong>
              <span className="mini-sub">
                Raw: {latestHappy ? latestHappy.value.toFixed(3) : '—'}
              </span>
              <div className="meter-track">
                <div className="meter-fill" style={{ width: `${happyPct}%` }} />
              </div>
            </div>

            <div className="mini-card">
              <span className="mini-label">Breathing Pace</span>
              <strong className="mini-val">
                {latestBreathRate
                  ? `${latestBreathRate.value.toFixed(1)} /min`
                  : 'Warming up…'}
              </strong>
              <span className="mini-sub">
                {latestBreathRate
                  ? `${latestBreathRate.stable ? 'Stable' : 'Settling'} (${Math.round(latestBreathRate.confidence ?? 0)}%)`
                  : '~30s window'}
              </span>
            </div>

            <div className="mini-card">
              <span className="mini-label">Cardio Pulse</span>
              <strong className="mini-val">
                {latestPulseRate ? `${Math.round(latestPulseRate.value)} bpm` : includeCardio ? 'Warming up…' : 'Off'}
              </strong>
              <span className="mini-sub">
                {latestPulseRate
                  ? `${latestPulseRate.stable ? 'Stable' : 'Settling'} (${Math.round(latestPulseRate.confidence ?? 0)}%)`
                  : includeCardio
                  ? '~15–20s window'
                  : 'Opt-in disabled'}
              </span>
            </div>
          </div>

          <div className="timings-box">
            <h3>Empirical Time-to-First-Sample</h3>
            <div className="timings-row">
              <span>Landmarks: <strong>{timings.landmarksMs !== null ? `${(timings.landmarksMs / 1000).toFixed(1)}s` : '—'}</strong></span>
              <span>Breath Wave: <strong>{timings.upperTraceMs !== null ? `${(timings.upperTraceMs / 1000).toFixed(1)}s` : '—'}</strong></span>
              <span>Smile: <strong>{timings.happyMs !== null ? `${(timings.happyMs / 1000).toFixed(1)}s` : '—'}</strong></span>
              <span>Pulse: <strong>{timings.pulseRateMs !== null ? `${(timings.pulseRateMs / 1000).toFixed(1)}s` : '—'}</strong></span>
              <span>Breath Rate: <strong>{timings.breathingRateMs !== null ? `${(timings.breathingRateMs / 1000).toFixed(1)}s` : '—'}</strong></span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
