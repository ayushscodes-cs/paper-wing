import React, { useEffect, useRef, useState } from 'react';

interface FieldGuideModalProps {
  onClose: () => void;
}

/** Clearly visible yet calm gliding Paper Wing watermark on every interior page */
const PageWatermark: React.FC = () => (
  <svg className="book-watermark" viewBox="0 0 220 110" fill="none" aria-hidden="true">
    <path
      d="M8 84 C 54 96, 118 82, 162 46"
      stroke="var(--accent-amber)"
      strokeWidth="1.8"
      strokeDasharray="5 5"
      strokeLinecap="round"
    />
    <path
      d="M36 94 C 82 98, 128 84, 158 58"
      stroke="var(--ink-heading)"
      strokeWidth="1.2"
      strokeLinecap="round"
      opacity="0.55"
    />
    <g transform="translate(154, 14) rotate(-16)">
      <path d="M52 10 L0 20 L20 26 Z" fill="var(--accent-amber)" fillOpacity="0.58" />
      <path d="M52 10 L20 26 L28 38 Z" fill="var(--ink-heading)" fillOpacity="0.42" />
      <path d="M20 26 L17 36 L25 32 Z" fill="var(--accent-amber)" fillOpacity="0.35" />
    </g>
  </svg>
);

/** Small topic-matched editorial icon placed cleanly beside each chapter heading */
const ChapterIcon: React.FC<{
  kind: 'contents' | 'flight' | 'engine' | 'sensing' | 'privacy' | 'purpose' | 'controls' | 'colophon';
}> = ({ kind }) => {
  const common = {
    className: 'book-chapter-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'var(--accent-amber)',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (kind) {
    case 'contents':
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
          <path d="M4 5.5v16" />
          <line x1="8.5" y1="8" x2="16" y2="8" />
          <line x1="8.5" y1="12" x2="14.5" y2="12" />
        </svg>
      );
    case 'flight':
      return (
        <svg {...common}>
          <path d="M21 4L3 11l7 3 3 7 8-17z" fill="var(--accent-amber)" fillOpacity="0.16" />
          <path d="M10 14L21 4" />
        </svg>
      );
    case 'engine':
      return (
        <svg {...common}>
          <polygon points="12 3 21 8 12 13 3 8 12 3" fill="var(--accent-amber)" fillOpacity="0.15" />
          <polyline points="3 13 12 18 21 13" />
          <polyline points="3 17.5 12 22 21 17.5" />
        </svg>
      );
    case 'sensing':
      return (
        <svg {...common}>
          <path d="M2 12h3.5l2.2-5.5 3.6 11 2.7-7.5 2 2H22" />
        </svg>
      );
    case 'privacy':
      return (
        <svg {...common}>
          <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" fill="var(--accent-amber)" fillOpacity="0.14" />
          <rect x="9.5" y="11" width="5" height="4" rx="1" />
          <path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11" />
        </svg>
      );
    case 'purpose':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" fill="var(--accent-amber)" fillOpacity="0.18" />
          <path d="M3 16c3-2 6-2 9 0s6 2 9 0" />
          <line x1="12" y1="3" x2="12" y2="5.5" />
          <line x1="5.6" y1="5.6" x2="7.4" y2="7.4" />
          <line x1="18.4" y1="5.6" x2="16.6" y2="7.4" />
        </svg>
      );
    case 'controls':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <polygon points="16.2 7.8 14 14 7.8 16.2 10 10 16.2 7.8" fill="var(--accent-amber)" fillOpacity="0.2" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M21 5L3 12l7 2.5L13 21l8-16z" fill="var(--accent-amber)" fillOpacity="0.18" />
        </svg>
      );
  }
};

/** Mini folded origami glider bullet icon matching our custom cursor */
const OrigamiBullet: React.FC = () => (
  <svg className="book-bullet-plane" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M15 3 L1 7.2 L6.5 9.2 Z" fill="var(--ink-heading)" fillOpacity="0.88" />
    <path d="M15 3 L6.5 9.2 L9.2 14 Z" fill="var(--accent-amber)" />
    <path d="M6.5 9.2 L5.8 13 L8.4 11.4 Z" fill="var(--ink-heading)" fillOpacity="0.4" />
  </svg>
);

/** Matching Orbital Paper Wing Emblem for the Front Cover */
const CoverEmblem: React.FC = () => (
  <div className="book-cover-logo" aria-label="Paper Wing">
    <svg className="book-cover-orbit-back" viewBox="0 0 220 58" fill="none" aria-hidden="true">
      <path
        d="M14 31 C 30 6, 122 3, 162 19"
        stroke="var(--accent-amber)"
        strokeWidth="1.5"
        strokeDasharray="4 5"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
    <span className="book-cover-title">Paper Wing</span>
    <svg className="book-cover-orbit-front" viewBox="0 0 220 58" fill="none" aria-hidden="true">
      <path
        d="M14 31 C 4 45, 62 54, 138 43 C 166 39, 180 30, 190 21"
        stroke="var(--accent-amber)"
        strokeWidth="1.8"
        strokeDasharray="6 4.5"
        strokeLinecap="round"
        opacity="0.92"
      />
      <path
        d="M52 48 C 104 51, 150 44, 178 29"
        stroke="var(--ink-heading)"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.35"
      />
      <g transform="translate(182, 4) rotate(-14)">
        <path d="M36 7 L0 13 L14 18 Z" fill="var(--ink-heading)" fillOpacity="0.92" />
        <path d="M36 7 L14 18 L20 26 Z" fill="var(--accent-amber)" />
        <path d="M14 18 L12 25 L18 22 Z" fill="var(--ink-heading)" fillOpacity="0.42" />
      </g>
    </svg>
  </div>
);

/**
 * Tactile 3D Hardcover Field Guide & Technical Manual.
 * Closes only via the Close Guide button or Esc key (never accidental outside clicks).
 */
export const FieldGuideModal: React.FC<FieldGuideModalProps> = ({ onClose }) => {
  const [flipped, setFlipped] = useState<number>(0);
  const [turningLeaf, setTurningLeaf] = useState<number | null>(null);
  const turnTimerRef = useRef<number | null>(null);
  const cascadeTimersRef = useRef<number[]>([]);

  const totalLeaves = 5;

  const clearCascade = () => {
    for (const id of cascadeTimersRef.current) window.clearTimeout(id);
    cascadeTimersRef.current = [];
  };

  const turnTo = (target: number) => {
    clearCascade();
    const clamped = Math.max(0, Math.min(totalLeaves, target));
    if (clamped === flipped) return;

    // If jumping more than 1 leaf (e.g. Back Cover -> Front Cover or TOC jump), cascade smoothly!
    const dir = clamped > flipped ? 1 : -1;
    const steps = Math.abs(clamped - flipped);
    if (steps === 1) {
      const activeLeaf = dir > 0 ? flipped : clamped;
      setTurningLeaf(activeLeaf);
      setFlipped(clamped);
      if (turnTimerRef.current !== null) window.clearTimeout(turnTimerRef.current);
      turnTimerRef.current = window.setTimeout(() => setTurningLeaf(null), 860);
      return;
    }

    for (let s = 1; s <= steps; s++) {
      const nextVal = flipped + dir * s;
      const activeLeaf = dir > 0 ? nextVal - 1 : nextVal;
      const tid = window.setTimeout(() => {
        setTurningLeaf(activeLeaf);
        setFlipped(nextVal);
        if (s === steps) {
          if (turnTimerRef.current !== null) window.clearTimeout(turnTimerRef.current);
          turnTimerRef.current = window.setTimeout(() => setTurningLeaf(null), 860);
        }
      }, (s - 1) * 140);
      cascadeTimersRef.current.push(tid);
    }
  };

  const goNext = () => turnTo(flipped + 1);
  const goPrev = () => turnTo(flipped - 1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
      if (e.code === 'ArrowRight') goNext();
      if (e.code === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flipped, onClose]);

  useEffect(() => {
    return () => {
      clearCascade();
      if (turnTimerRef.current !== null) window.clearTimeout(turnTimerRef.current);
    };
  }, []);

  const getLeafStyle = (idx: number): React.CSSProperties => {
    const isFlipped = idx < flipped;
    // Active turning sheet stays cleanly on top of all other leaves so pages never clip mid-turn
    const zIndex = turningLeaf === idx ? 30 : isFlipped ? idx + 1 : totalLeaves - idx + 1;
    return { zIndex };
  };

  const spreadLabel =
    flipped === 0
      ? 'Front Cover'
      : flipped === totalLeaves
      ? 'Back Cover'
      : `Pages 0${flipped * 2 - 1} – 0${flipped * 2}`;

  return (
    <div className="welcome-overlay" style={{ zIndex: 28 }}>
      <div className="book-stage-wrap">
        <div className="book-topbar">
          <span className="book-header-label">
            ORIGAMI FIELD GUIDE · {spreadLabel.toUpperCase()}
          </span>
        </div>

        <div
          className={`book-3d ${
            flipped === 0 ? 'book-closed-front' : flipped === totalLeaves ? 'book-closed-back' : 'book-open'
          }`}
        >
          <div className="book-ribbon" aria-hidden="true" />

          {/* Leaf 0: Front Cover | Page 01 Contents */}
          <div
            className={`book-leaf ${0 < flipped ? 'book-leaf-flipped' : ''} ${turningLeaf === 0 ? 'book-leaf-turning' : ''}`}
            style={getLeafStyle(0)}
          >
            <div className="book-face book-face-front book-cover" onClick={goNext}>
              <div className="book-spine-band" aria-hidden="true" />
              <div className="book-cover-frame">
                <span className="book-corner tl" aria-hidden="true" />
                <span className="book-corner tr" aria-hidden="true" />
                <span className="book-corner bl" aria-hidden="true" />
                <span className="book-corner br" aria-hidden="true" />
                <span className="eyebrow-dark">HANDS-FREE FLIGHT MANUAL</span>
                <CoverEmblem />
                <p className="book-cover-sub">
                  Field Guide, Signal Architecture &amp; Privacy Notes
                </p>
                <div className="book-cover-rule" />
                <span className="book-cover-hint">Click cover or press → to open</span>
              </div>
            </div>

            <div className="book-face book-face-back book-page">
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CONTENTS</span>
                <span className="book-page-num">01</span>
              </div>
              <div className="book-title-row">
                <ChapterIcon kind="contents" />
                <h3 className="book-h3">Field Guide Index</h3>
              </div>
              <ol className="book-toc">
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => turnTo(1)}>
                    <span>How to Fly (Hands-Free Guide)</span>
                    <span>02</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => turnTo(2)}>
                    <span>How Paper Wing Works</span>
                    <span>03</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => turnTo(2)}>
                    <span>How SmartSpectra SDK Works</span>
                    <span>04</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => turnTo(3)}>
                    <span>Data Processing &amp; Local Storage</span>
                    <span>05</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => turnTo(3)}>
                    <span>Why Fly Hands-Free</span>
                    <span>06</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => turnTo(4)}>
                    <span>Modes, Shortcuts &amp; Lighting</span>
                    <span>07</span>
                  </button>
                </li>
              </ol>
              <p className="book-foot-note">Select any chapter above, or navigate with ← / → keys.</p>
            </div>
          </div>

          {/* Leaf 1: Page 02 How to Fly | Page 03 How Paper Wing Works */}
          <div
            className={`book-leaf ${1 < flipped ? 'book-leaf-flipped' : ''} ${turningLeaf === 1 ? 'book-leaf-turning' : ''}`}
            style={getLeafStyle(1)}
          >
            <div className="book-face book-face-front book-page">
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER I · FLIGHT</span>
                <span className="book-page-num">02</span>
              </div>
              <div className="book-title-row">
                <ChapterIcon kind="flight" />
                <h3 className="book-h3">How to Fly Hands-Free</h3>
              </div>
              <p className="book-p">
                Your origami glider cruises forward on its own — your body shapes altitude, steering, and light:
              </p>
              <ul className="book-list">
                <li><OrigamiBullet /><span><strong>Inhale Slowly:</strong> Rising chest motion lifts your glider upward and brightens the wind.</span></li>
                <li><OrigamiBullet /><span><strong>Exhale Gently:</strong> Smoothly glides your glider downward toward the river valley.</span></li>
                <li><OrigamiBullet /><span><strong>Head Tilt / Turn:</strong> Banks left or right across canyon ridges. Hold straight for 2s at launch to center.</span></li>
                <li><OrigamiBullet /><span><strong>Warm Smile:</strong> Hold for ~0.3s to release a golden chime wave that ignites floating sky lanterns.</span></li>
                <li><OrigamiBullet /><span><strong>Speak Naturally:</strong> Speech Guard holds altitude steady while you talk.</span></li>
                <li><OrigamiBullet /><span><strong>Close Eyes (2.2s):</strong> Engages gentle Autopilot Rest until you open your eyes.</span></li>
              </ul>
            </div>

            <div className="book-face book-face-back book-page">
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER II · ENGINE</span>
                <span className="book-page-num">03</span>
              </div>
              <div className="book-title-row">
                <ChapterIcon kind="engine" />
                <h3 className="book-h3">How Paper Wing Works</h3>
              </div>
              <p className="book-p">
                Paper Wing separates native camera sensing from 60 FPS 3D rendering so neither slows the other down:
              </p>
              <ul className="book-list">
                <li><OrigamiBullet /><span><strong>Native 30 FPS Capture:</strong> Main process captures DirectShow frames directly in C++ with zero renderer IPC copying.</span></li>
                <li><OrigamiBullet /><span><strong>Zero-GC Solvers:</strong> Rolling 14s <code>p10..p90</code> typed ring buffer filters posture spikes while keeping breaths silky.</span></li>
                <li><OrigamiBullet /><span><strong>Instanced 3D Canyon:</strong> Batched <code>InstancedMesh</code> mountains, exponential VSync damping, and 3-layer procedural Web Audio.</span></li>
                <li><OrigamiBullet /><span><strong>Keepsake Postcards:</strong> Your real optical breath curve is rendered locally as a PNG with Bézier-exact smile dots.</span></li>
              </ul>
            </div>
          </div>

          {/* Leaf 2: Page 04 SmartSpectra SDK | Page 05 Privacy & Storage */}
          <div
            className={`book-leaf ${2 < flipped ? 'book-leaf-flipped' : ''} ${turningLeaf === 2 ? 'book-leaf-turning' : ''}`}
            style={getLeafStyle(2)}
          >
            <div className="book-face book-face-front book-page">
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER III · SENSING</span>
                <span className="book-page-num">04</span>
              </div>
              <div className="book-title-row">
                <ChapterIcon kind="sensing" />
                <h3 className="book-h3">How SmartSpectra Works</h3>
              </div>
              <p className="book-p">
                Powered by <code>@smartspectra/node-sdk@3.5.0</code> loaded via pure FFI (<code>koffi</code>) against Presage&apos;s local C++ runtime:
              </p>
              <ul className="book-list">
                <li><OrigamiBullet /><span><strong>Optical Breathing:</strong> Tracks subtle vertical chest motion (<code>breathing.upperTrace</code>) and stabilized rate (<code>breathing.rate</code>).</span></li>
                <li><OrigamiBullet /><span><strong>Contactless Pulse (rPPG):</strong> Detects subtle skin-color blood-volume ripples (<code>arterialPressureTrace</code> &amp; <code>pulseRate</code>) after ~15–20s of front-lit framing to pulse fireflies.</span></li>
                <li><OrigamiBullet /><span><strong>478 Face Landmarks:</strong> Computes head roll, yaw, and 6-point Eye Aspect Ratio (EAR) for steering and Autopilot Rest.</span></li>
                <li><OrigamiBullet /><span><strong>Expressions &amp; Speech:</strong> Reads <code>HAPPY</code> (0–100 scale) and <code>face.talking</code> without recording audio.</span></li>
              </ul>
            </div>

            <div className="book-face book-face-back book-page">
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER IV · PRIVACY</span>
                <span className="book-page-num">05</span>
              </div>
              <div className="book-title-row">
                <ChapterIcon kind="privacy" />
                <h3 className="book-h3">Data, Consent &amp; Storage</h3>
              </div>
              <p className="book-p">
                Privacy is built into the architecture — not bolted on as an afterthought:
              </p>
              <ul className="book-list">
                <li><OrigamiBullet /><span><strong>On-Device Video:</strong> Camera frames are processed strictly in RAM by the local C++ SDK — never saved to disk or uploaded.</span></li>
                <li><OrigamiBullet /><span><strong>Telemetry Off by Default:</strong> Passes <code>enableTelemetry: false</code>. Live sessions contact Presage&apos;s API only to validate your API key and authorize usage.</span></li>
                <li><OrigamiBullet /><span><strong>Encrypted API Key:</strong> Saved in <code>&lt;userData&gt;/smartspectra-key.enc</code> via Electron <code>safeStorage</code> (Windows DPAPI / macOS Keychain).</span></li>
                <li><OrigamiBullet /><span><strong>Local Postcards &amp; Wipe:</strong> Stored in <code>&lt;userData&gt;/postcards.json</code>; preferences in <code>localStorage</code>. Erase anytime via <em>Postcard Rack → Delete All Local Data</em>.</span></li>
              </ul>
            </div>
          </div>

          {/* Leaf 3: Page 06 Why Play | Page 07 Modes & Shortcuts */}
          <div
            className={`book-leaf ${3 < flipped ? 'book-leaf-flipped' : ''} ${turningLeaf === 3 ? 'book-leaf-turning' : ''}`}
            style={getLeafStyle(3)}
          >
            <div className="book-face book-face-front book-page">
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER V · PURPOSE</span>
                <span className="book-page-num">06</span>
              </div>
              <div className="book-title-row">
                <ChapterIcon kind="purpose" />
                <h3 className="book-h3">Why Fly Hands-Free?</h3>
              </div>
              <p className="book-p">
                Most bio-sensing tools turn your body into a stressful spreadsheet of numbers. Paper Wing turns real human signals into a quiet, tactile break:
              </p>
              <ul className="book-list">
                <li><OrigamiBullet /><span><strong>Zero-Hand Accessibility:</strong> Built for tired wrists, RSI breaks, or anyone stepping back from the keyboard and mouse.</span></li>
                <li><OrigamiBullet /><span><strong>No Scores, No Streaks:</strong> Slowing your breath is its own reward — the sky deepens and wingtip trails warm into golden silk.</span></li>
                <li><OrigamiBullet /><span><strong>Honest Signal Craft:</strong> Unstable vitals are never faked during warmup, and the live <code>Hands-Free · Keys 0 · Clicks 0</code> pill proves genuine contactless flight.</span></li>
              </ul>
            </div>

            <div className="book-face book-face-back book-page">
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER VI · CONTROLS</span>
                <span className="book-page-num">07</span>
              </div>
              <div className="book-title-row">
                <ChapterIcon kind="controls" />
                <h3 className="book-h3">Modes &amp; Shortcuts</h3>
              </div>
              <p className="book-p">
                Three ways to experience the canyon, plus instant keyboard controls whenever you need them:
              </p>
              <ul className="book-list">
                <li><OrigamiBullet /><span><strong>Live Webcam Flight:</strong> Real 30 FPS SmartSpectra sensing. Best with front-facing light and upper chest visible.</span></li>
                <li><OrigamiBullet /><span><strong>Replay Real Recorded Flight:</strong> Replays a real 65.9s 30 FPS SDK recording — zero API key or camera needed.</span></li>
                <li><OrigamiBullet /><span><strong><code>P</code> / Window Switch:</strong> Pauses flight &amp; timer instantly while keeping calibration warm.</span></li>
                <li><OrigamiBullet /><span><strong><code>H</code>:</strong> Toggles the live optical breathing wave hairline.</span></li>
                <li><OrigamiBullet /><span><strong><code>Esc</code>:</strong> Lands gently on the river and releases the camera immediately.</span></li>
              </ul>
            </div>
          </div>

          {/* Leaf 4: Page 08 Colophon | Back Cover */}
          <div
            className={`book-leaf ${4 < flipped ? 'book-leaf-flipped' : ''} ${turningLeaf === 4 ? 'book-leaf-turning' : ''}`}
            style={getLeafStyle(4)}
          >
            <div className="book-face book-face-front book-page book-colophon">
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">COLOPHON</span>
                <span className="book-page-num">08</span>
              </div>
              <div className="book-colophon-body">
                <ChapterIcon kind="colophon" />
                <h3 className="book-h3" style={{ textAlign: 'center', fontSize: 23, marginTop: 10 }}>
                  Ready for Takeoff
                </h3>
                <p className="book-p" style={{ textAlign: 'center', maxWidth: 280 }}>
                  Sit back, let your shoulders drop, and take one slow breath. Your glider will meet you on the wind.
                </p>
                <div className="book-cover-rule" />
                <p className="book-foot-note" style={{ textAlign: 'center', marginTop: 10 }}>
                  Paper Wing v0.1.0 · Electron 34 · Three.js · Presage SmartSpectra SDK v3.5.0.<br />
                  An interactive calm experience — not a medical or diagnostic device.
                </p>
              </div>
            </div>

            <div className="book-face book-face-back book-cover" onClick={() => turnTo(0)}>
              <div className="book-spine-band book-spine-band-right" aria-hidden="true" />
              <div className="book-cover-frame">
                <span className="book-corner tl" aria-hidden="true" />
                <span className="book-corner tr" aria-hidden="true" />
                <span className="book-corner bl" aria-hidden="true" />
                <span className="book-corner br" aria-hidden="true" />
                <span className="eyebrow-dark">PAPER WING · EDITION 01</span>
                <p className="book-cover-sub" style={{ maxWidth: 230, marginTop: 8 }}>
                  Crafted for the Presage SmartSpectra SDK Challenge: Round Two.
                </p>
                <div className="book-cover-rule" />
                <span className="book-cover-hint">Click back cover to flip back to front ↺</span>
              </div>
            </div>
          </div>
        </div>

        {/* Clean Bottom Navigation Bar (Zero overlap with top-right app buttons!) */}
        <div className="book-nav">
          <button type="button" className="btn-secondary" disabled={flipped === 0} onClick={goPrev}>
            ← Previous Page
          </button>
          <button type="button" className="btn-secondary" disabled={flipped === 1} onClick={() => turnTo(1)}>
            Contents
          </button>
          {flipped === totalLeaves ? (
            <button type="button" className="btn-primary" onClick={() => turnTo(0)}>
              Flip to Front ↺
            </button>
          ) : (
            <button type="button" className="btn-primary" onClick={goNext}>
              {flipped === 0 ? 'Open Book →' : flipped === totalLeaves - 1 ? 'Close Book →' : 'Next Page →'}
            </button>
          )}
          <button type="button" className="hud-btn" onClick={onClose}>
            Close Guide (Esc)
          </button>
        </div>
      </div>
    </div>
  );
};
