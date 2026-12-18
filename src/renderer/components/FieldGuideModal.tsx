import React, { useEffect, useRef, useState } from 'react';

interface FieldGuideModalProps {
  onClose: () => void;
}

/** Subtle low-opacity gliding origami paper-wing watermark placed softly on every interior page */
const PageWatermark: React.FC = () => (
  <svg className="book-watermark" viewBox="0 0 220 110" fill="none" aria-hidden="true">
    <path
      d="M8 84 C 54 96, 118 82, 162 46"
      stroke="var(--accent-amber)"
      strokeWidth="1.6"
      strokeDasharray="5 6"
      strokeLinecap="round"
    />
    <path
      d="M36 94 C 82 98, 128 84, 158 58"
      stroke="var(--ink-heading)"
      strokeWidth="1"
      strokeLinecap="round"
      opacity="0.5"
    />
    <g transform="translate(154, 14) rotate(-16)">
      <path d="M52 10 L0 20 L20 26 Z" fill="var(--accent-amber)" fillOpacity="0.45" />
      <path d="M52 10 L20 26 L28 38 Z" fill="var(--ink-heading)" fillOpacity="0.32" />
      <path d="M20 26 L17 36 L25 32 Z" fill="var(--accent-amber)" fillOpacity="0.25" />
    </g>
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
 * Supports clicking OR dragging the left/right pages, keyboard arrows, and Table of Contents jumps.
 * Leaf index `flipped`:
 *   0 = Closed Front Cover
 *   1 = Spread 1 (Page 01 Contents | Page 02 How to Fly)
 *   2 = Spread 2 (Page 03 How Paper Wing Works | Page 04 How SmartSpectra Works)
 *   3 = Spread 3 (Page 05 Data, Privacy & Storage | Page 06 Why Fly Hands-Free)
 *   4 = Spread 4 (Page 07 Modes & Shortcuts | Page 08 Colophon)
 *   5 = Closed Back Cover
 */
export const FieldGuideModal: React.FC<FieldGuideModalProps> = ({ onClose }) => {
  const [flipped, setFlipped] = useState<number>(0);
  const [dragState, setDragState] = useState<{ leafIdx: number; angleDeg: number } | null>(null);
  const dragRef = useRef<{
    side: 'left' | 'right';
    leafIdx: number;
    startX: number;
    moved: boolean;
  } | null>(null);

  const totalLeaves = 5;

  const goNext = () => setFlipped((f) => Math.min(totalLeaves, f + 1));
  const goPrev = () => setFlipped((f) => Math.max(0, f - 1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
      if (e.code === 'ArrowRight') goNext();
      if (e.code === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Interactive click-or-drag page curl handler
  const handlePagePointerDown = (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
    // Allow interactive buttons (like TOC chapter jumps) to handle their own clicks cleanly
    if ((e.target as HTMLElement).closest('button')) return;
    const leafIdx = side === 'right' ? flipped : flipped - 1;
    if (leafIdx < 0 || leafIdx >= totalLeaves) return;

    dragRef.current = { side, leafIdx, startX: e.clientX, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 6) d.moved = true;
    if (!d.moved) return;

    // Map horizontal drag distance (0..260px) into realistic 0..-180deg page angle
    if (d.side === 'right') {
      const progress = Math.max(0, Math.min(1, -dx / 260));
      setDragState({ leafIdx: d.leafIdx, angleDeg: -progress * 180 });
    } else {
      const progress = Math.max(0, Math.min(1, dx / 260));
      setDragState({ leafIdx: d.leafIdx, angleDeg: -180 + progress * 180 });
    }
  };

  const handlePagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    const dx = e.clientX - d.startX;
    setDragState(null);

    if (!d.moved) {
      // Clean click on right page flips next; click on left page flips previous
      if (d.side === 'right') goNext();
      else goPrev();
      return;
    }

    // Complete drag flip if pulled > 45px, otherwise settle smoothly back
    if (d.side === 'right' && dx < -45) goNext();
    else if (d.side === 'left' && dx > 45) goPrev();
  };

  const getLeafStyle = (idx: number): React.CSSProperties => {
    const isFlipped = idx < flipped;
    const isDraggingThis = dragState?.leafIdx === idx;
    const zIndex = isDraggingThis ? totalLeaves + 5 : isFlipped ? idx + 1 : totalLeaves - idx + 1;

    if (isDraggingThis && dragState) {
      const midBend = Math.sin((Math.abs(dragState.angleDeg) / 180) * Math.PI);
      return {
        zIndex,
        transition: 'none',
        transform: `rotateY(${dragState.angleDeg.toFixed(1)}deg) skewY(${(-midBend * 2.8).toFixed(2)}deg)`,
      };
    }
    return { zIndex };
  };

  const spreadLabel =
    flipped === 0
      ? 'Front Cover'
      : flipped === totalLeaves
      ? 'Back Cover'
      : `Pages 0${flipped * 2 - 1} – 0${flipped * 2}`;

  return (
    <div className="welcome-overlay" style={{ zIndex: 28 }} onClick={onClose}>
      <div className="book-stage-wrap" onClick={(e) => e.stopPropagation()}>
        <div className="book-topbar">
          <span className="eyebrow-dark" style={{ color: '#fff4e4', textShadow: '0 2px 8px rgba(0,0,0,0.6)' }}>
            ORIGAMI FIELD GUIDE · {spreadLabel.toUpperCase()}
          </span>
          <button type="button" className="hud-btn" onClick={onClose}>
            Close Guide (Esc)
          </button>
        </div>

        <div
          className={`book-3d ${
            flipped === 0 ? 'book-closed-front' : flipped === totalLeaves ? 'book-closed-back' : 'book-open'
          }`}
        >
          {/* Silk bookmark ribbon peeking out from the top spine */}
          <div className="book-ribbon" aria-hidden="true" />

          {/* Leaf 0: Front Cover (front) | Page 01 Contents (back) */}
          <div className={`book-leaf ${0 < flipped ? 'book-leaf-flipped' : ''}`} style={getLeafStyle(0)}>
            <div
              className="book-face book-face-front book-cover"
              onPointerDown={(e) => handlePagePointerDown('right', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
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
                <span className="book-cover-hint">Click or drag cover to open →</span>
              </div>
              <span className="book-curl-hint book-curl-right" aria-hidden="true" />
            </div>

            <div
              className="book-face book-face-back book-page"
              onPointerDown={(e) => handlePagePointerDown('left', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CONTENTS</span>
                <span className="book-page-num">01</span>
              </div>
              <h3 className="book-h3">Field Guide Index</h3>
              <ol className="book-toc">
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => setFlipped(1)}>
                    <span>How to Fly (Hands-Free Guide)</span>
                    <span>02</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => setFlipped(2)}>
                    <span>How Paper Wing Works</span>
                    <span>03</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => setFlipped(2)}>
                    <span>How SmartSpectra SDK Works</span>
                    <span>04</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => setFlipped(3)}>
                    <span>Data Processing &amp; Local Storage</span>
                    <span>05</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => setFlipped(3)}>
                    <span>Why Fly Hands-Free</span>
                    <span>06</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="book-toc-btn" onClick={() => setFlipped(4)}>
                    <span>Modes, Shortcuts &amp; Lighting</span>
                    <span>07</span>
                  </button>
                </li>
              </ol>
              <p className="book-foot-note">Click or drag any page edge to flip, or press ← / →.</p>
              <span className="book-curl-hint book-curl-left" aria-hidden="true" />
            </div>
          </div>

          {/* Leaf 1: Page 02 How to Fly (front) | Page 03 How Paper Wing Works (back) */}
          <div className={`book-leaf ${1 < flipped ? 'book-leaf-flipped' : ''}`} style={getLeafStyle(1)}>
            <div
              className="book-face book-face-front book-page"
              onPointerDown={(e) => handlePagePointerDown('right', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER I · FLIGHT</span>
                <span className="book-page-num">02</span>
              </div>
              <h3 className="book-h3">How to Fly Hands-Free</h3>
              <p className="book-p">
                Your origami glider cruises forward through the canyon on its own — your body shapes altitude, steering,
                and light:
              </p>
              <ul className="book-list">
                <li><strong>Inhale Slowly:</strong> Rising chest motion lifts your glider upward and brightens the wind.</li>
                <li><strong>Exhale Gently:</strong> Smoothly glides your glider downward toward the river valley.</li>
                <li><strong>Head Tilt / Turn:</strong> Banks left or right across canyon ridges. Hold straight for 2s at launch to center.</li>
                <li><strong>Warm Smile:</strong> Hold for ~0.3s to release a golden chime wave that ignites floating sky lanterns.</li>
                <li><strong>Speak Naturally:</strong> Speech Guard holds altitude steady while you talk.</li>
                <li><strong>Close Eyes (2.2s):</strong> Engages gentle Autopilot Rest until you open your eyes.</li>
              </ul>
              <span className="book-curl-hint book-curl-right" aria-hidden="true" />
            </div>

            <div
              className="book-face book-face-back book-page"
              onPointerDown={(e) => handlePagePointerDown('left', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER II · ENGINE</span>
                <span className="book-page-num">03</span>
              </div>
              <h3 className="book-h3">How Paper Wing Works</h3>
              <p className="book-p">
                Paper Wing separates native camera sensing from 60 FPS 3D rendering so neither slows the other down:
              </p>
              <ul className="book-list">
                <li><strong>Native 30 FPS Capture:</strong> Main process captures DirectShow frames directly in C++ with zero renderer IPC copying.</li>
                <li><strong>Zero-GC Solvers:</strong> Rolling 14s <code>p10..p90</code> typed ring buffer filters posture spikes while keeping breaths silky.</li>
                <li><strong>Instanced 3D Canyon:</strong> Batched <code>InstancedMesh</code> mountains, exponential VSync damping, and 3-layer procedural Web Audio.</li>
                <li><strong>Keepsake Postcards:</strong> Your real optical breath curve is rendered locally as a PNG with Bézier-exact smile dots.</li>
              </ul>
              <span className="book-curl-hint book-curl-left" aria-hidden="true" />
            </div>
          </div>

          {/* Leaf 2: Page 04 SmartSpectra SDK (front) | Page 05 Privacy & Storage (back) */}
          <div className={`book-leaf ${2 < flipped ? 'book-leaf-flipped' : ''}`} style={getLeafStyle(2)}>
            <div
              className="book-face book-face-front book-page"
              onPointerDown={(e) => handlePagePointerDown('right', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER III · SENSING</span>
                <span className="book-page-num">04</span>
              </div>
              <h3 className="book-h3">How SmartSpectra Works</h3>
              <p className="book-p">
                Powered by <code>@smartspectra/node-sdk@3.5.0</code> loaded via pure FFI (<code>koffi</code>) against Presage&apos;s local C++ runtime:
              </p>
              <ul className="book-list">
                <li><strong>Optical Breathing:</strong> Tracks subtle vertical chest motion (<code>breathing.upperTrace</code>) and stabilized rate (<code>breathing.rate</code>).</li>
                <li><strong>Contactless Pulse (rPPG):</strong> Detects subtle skin-color blood-volume ripples (<code>arterialPressureTrace</code> &amp; <code>pulseRate</code>) after ~15–20s of front-lit framing to pulse twilight fireflies.</li>
                <li><strong>478 Face Landmarks:</strong> Computes head roll, yaw, and 6-point Eye Aspect Ratio (EAR) for steering and Autopilot Rest.</li>
                <li><strong>Expressions &amp; Speech:</strong> Reads <code>HAPPY</code> (0–100 scale) and <code>face.talking</code> without recording audio.</li>
              </ul>
              <span className="book-curl-hint book-curl-right" aria-hidden="true" />
            </div>

            <div
              className="book-face book-face-back book-page"
              onPointerDown={(e) => handlePagePointerDown('left', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER IV · PRIVACY</span>
                <span className="book-page-num">05</span>
              </div>
              <h3 className="book-h3">Data, Consent &amp; Storage</h3>
              <p className="book-p">
                Privacy is built into the architecture — not bolted on as an afterthought:
              </p>
              <ul className="book-list">
                <li><strong>On-Device Video:</strong> Camera frames are processed strictly in RAM by the local C++ SDK — never saved to disk or uploaded.</li>
                <li><strong>Telemetry Off by Default:</strong> Passes <code>enableTelemetry: false</code>. Live sessions contact Presage&apos;s API only to validate your API key and authorize usage.</li>
                <li><strong>Encrypted API Key:</strong> Saved in <code>&lt;userData&gt;/smartspectra-key.enc</code> via Electron <code>safeStorage</code> (Windows DPAPI / macOS Keychain).</li>
                <li><strong>Local Postcards &amp; Wipe:</strong> Stored in <code>&lt;userData&gt;/postcards.json</code>; preferences in <code>localStorage</code>. Erase everything anytime via <em>Postcard Rack → Delete All Local Data</em>.</li>
              </ul>
              <span className="book-curl-hint book-curl-left" aria-hidden="true" />
            </div>
          </div>

          {/* Leaf 3: Page 06 Why Play (front) | Page 07 Modes & Shortcuts (back) */}
          <div className={`book-leaf ${3 < flipped ? 'book-leaf-flipped' : ''}`} style={getLeafStyle(3)}>
            <div
              className="book-face book-face-front book-page"
              onPointerDown={(e) => handlePagePointerDown('right', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER V · PURPOSE</span>
                <span className="book-page-num">06</span>
              </div>
              <h3 className="book-h3">Why Fly Hands-Free?</h3>
              <p className="book-p">
                Most bio-sensing tools turn your body into a stressful spreadsheet of numbers. Paper Wing turns real human signals into a quiet, tactile break:
              </p>
              <ul className="book-list">
                <li><strong>Zero-Hand Accessibility:</strong> Built for tired wrists, RSI breaks, or anyone who wants to step back from the keyboard and mouse.</li>
                <li><strong>No Scores, No Streaks:</strong> Slowing your breath is its own reward — the sky deepens and wingtip trails warm into golden silk.</li>
                <li><strong>Honest Signal Craft:</strong> Unstable vitals are never faked during warmup, and the live <code>Hands-Free · Keys 0 · Clicks 0</code> pill proves genuine contactless flight.</li>
              </ul>
              <span className="book-curl-hint book-curl-right" aria-hidden="true" />
            </div>

            <div
              className="book-face book-face-back book-page"
              onPointerDown={(e) => handlePagePointerDown('left', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER VI · CONTROLS</span>
                <span className="book-page-num">07</span>
              </div>
              <h3 className="book-h3">Modes &amp; Shortcuts</h3>
              <p className="book-p">
                Three ways to experience the canyon, plus instant keyboard controls whenever you need them:
              </p>
              <ul className="book-list">
                <li><strong>Live Webcam Flight:</strong> Real 30 FPS SmartSpectra sensing. Best with front-facing light and upper chest visible.</li>
                <li><strong>Replay Real Recorded Flight:</strong> Replays a real 65.9s 30 FPS SDK recording — zero API key or camera needed.</li>
                <li><strong><code>P</code> / Window Switch:</strong> Pauses flight &amp; timer instantly while keeping calibration warm.</li>
                <li><strong><code>H</code>:</strong> Toggles the live optical breathing wave hairline.</li>
                <li><strong><code>Esc</code>:</strong> Lands gently on the river and releases the camera immediately.</li>
              </ul>
              <span className="book-curl-hint book-curl-left" aria-hidden="true" />
            </div>
          </div>

          {/* Leaf 4: Page 08 Colophon (front) | Back Cover (back) */}
          <div className={`book-leaf ${4 < flipped ? 'book-leaf-flipped' : ''}`} style={getLeafStyle(4)}>
            <div
              className="book-face book-face-front book-page book-colophon"
              onPointerDown={(e) => handlePagePointerDown('right', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
              <PageWatermark />
              <div className="book-page-head">
                <span className="eyebrow-dark">COLOPHON</span>
                <span className="book-page-num">08</span>
              </div>
              <div className="book-colophon-body">
                <h3 className="book-h3" style={{ textAlign: 'center', fontSize: 23 }}>Ready for Takeoff</h3>
                <p className="book-p" style={{ textAlign: 'center', maxWidth: 280 }}>
                  Sit back, let your shoulders drop, and take one slow breath. Your glider will meet you on the wind.
                </p>
                <div className="book-cover-rule" />
                <p className="book-foot-note" style={{ textAlign: 'center', marginTop: 10 }}>
                  Paper Wing v0.1.0 · Electron 34 · Three.js · Presage SmartSpectra SDK v3.5.0.<br />
                  An interactive calm experience — not a medical or diagnostic device.
                </p>
              </div>
              <span className="book-curl-hint book-curl-right" aria-hidden="true" />
            </div>

            <div
              className="book-face book-face-back book-cover"
              onPointerDown={(e) => handlePagePointerDown('left', e)}
              onPointerMove={handlePagePointerMove}
              onPointerUp={handlePagePointerUp}
            >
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
                <span className="book-cover-hint">← Click or drag back cover to reopen</span>
              </div>
              <span className="book-curl-hint book-curl-left" aria-hidden="true" />
            </div>
          </div>
        </div>

        {/* Bottom Page Navigation Bar */}
        <div className="book-nav">
          <button type="button" className="btn-secondary" disabled={flipped === 0} onClick={goPrev}>
            ← Previous Page
          </button>
          <button type="button" className="btn-secondary" disabled={flipped === 1} onClick={() => setFlipped(1)}>
            Contents
          </button>
          <button type="button" className="btn-primary" disabled={flipped === totalLeaves} onClick={goNext}>
            {flipped === 0 ? 'Open Book →' : flipped === totalLeaves - 1 ? 'Close Book →' : 'Next Page →'}
          </button>
        </div>
      </div>
    </div>
  );
};
