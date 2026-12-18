import React, { useEffect, useState } from 'react';

interface FieldGuideModalProps {
  onClose: () => void;
}

/** Distinct minimal geometric origami SVG illustrations for each page */
const OrigamiArt: React.FC<{ variant: 'dart' | 'swallow' | 'nakamura' | 'delta' | 'crane' | 'lantern' | 'star' }> = ({
  variant,
}) => {
  if (variant === 'dart') {
    return (
      <svg className="book-origami-svg" viewBox="0 0 120 64" fill="none" aria-hidden="true">
        <path d="M108 12 L10 30 L48 38 Z" fill="var(--accent-amber)" fillOpacity="0.22" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M108 12 L48 38 L62 56 Z" fill="var(--accent-amber)" fillOpacity="0.45" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M48 38 L44 52 L56 46 Z" fill="var(--ink-heading)" fillOpacity="0.25" stroke="var(--accent-amber)" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M12 48 C 36 52, 68 48, 92 32" stroke="var(--ink-muted)" strokeWidth="1" strokeDasharray="3 4" opacity="0.6" />
      </svg>
    );
  }
  if (variant === 'swallow') {
    return (
      <svg className="book-origami-svg" viewBox="0 0 120 64" fill="none" aria-hidden="true">
        <path d="M104 16 L16 20 L42 36 L26 52 L58 42 L84 54 Z" fill="var(--accent-amber)" fillOpacity="0.2" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M104 16 L42 36 L58 42 Z" fill="var(--accent-amber)" fillOpacity="0.48" stroke="var(--accent-amber)" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M104 16 L58 42" stroke="var(--ink-heading)" strokeWidth="1" opacity="0.5" />
      </svg>
    );
  }
  if (variant === 'nakamura') {
    return (
      <svg className="book-origami-svg" viewBox="0 0 120 64" fill="none" aria-hidden="true">
        <polygon points="104,22 24,14 48,34 18,46 66,44" fill="var(--accent-amber)" fillOpacity="0.22" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="104,22 48,34 66,44" fill="var(--accent-amber)" fillOpacity="0.48" stroke="var(--accent-amber)" strokeWidth="1.4" strokeLinejoin="round" />
        <line x1="78" y1="26" x2="54" y2="38" stroke="var(--ink-heading)" strokeWidth="1.1" strokeDasharray="2.5 2.5" opacity="0.65" />
      </svg>
    );
  }
  if (variant === 'delta') {
    return (
      <svg className="book-origami-svg" viewBox="0 0 120 64" fill="none" aria-hidden="true">
        <polygon points="60,8 14,50 60,40" fill="var(--accent-amber)" fillOpacity="0.22" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="60,8 106,50 60,40" fill="var(--accent-amber)" fillOpacity="0.44" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinejoin="round" />
        <polygon points="60,40 48,54 60,48 72,54" fill="var(--ink-heading)" fillOpacity="0.22" stroke="var(--accent-amber)" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (variant === 'crane') {
    return (
      <svg className="book-origami-svg" viewBox="0 0 120 64" fill="none" aria-hidden="true">
        <polygon points="60,34 22,12 46,38" fill="var(--accent-amber)" fillOpacity="0.24" stroke="var(--accent-amber)" strokeWidth="1.4" strokeLinejoin="round" />
        <polygon points="60,34 98,14 74,38" fill="var(--accent-amber)" fillOpacity="0.42" stroke="var(--accent-amber)" strokeWidth="1.4" strokeLinejoin="round" />
        <polygon points="46,38 60,52 74,38 60,30" fill="var(--accent-amber)" fillOpacity="0.34" stroke="var(--accent-amber)" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M74 38 L94 26 L102 30" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M46 38 L26 24" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (variant === 'lantern') {
    return (
      <svg className="book-origami-svg" viewBox="0 0 120 64" fill="none" aria-hidden="true">
        <circle cx="60" cy="32" r="24" fill="var(--accent-amber)" fillOpacity="0.14" />
        <polygon points="46,16 74,16 70,48 50,48" fill="var(--accent-amber)" fillOpacity="0.4" stroke="var(--accent-amber)" strokeWidth="1.5" strokeLinejoin="round" />
        <line x1="60" y1="16" x2="60" y2="48" stroke="var(--ink-heading)" strokeWidth="1" opacity="0.45" />
        <circle cx="60" cy="34" r="5" fill="var(--ink-heading)" fillOpacity="0.55" />
      </svg>
    );
  }
  return (
    <svg className="book-origami-svg" viewBox="0 0 120 64" fill="none" aria-hidden="true">
      <polygon points="60,8 68,26 88,32 68,38 60,56 52,38 32,32 52,26" fill="var(--accent-amber)" fillOpacity="0.28" stroke="var(--accent-amber)" strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="60" cy="32" r="5" fill="var(--accent-amber)" fillOpacity="0.6" />
    </svg>
  );
};

/**
 * Tactile 3D Page-Flipping Origami Field Guide & Technical Manual.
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

  const sheetStyle = (idx: number): React.CSSProperties => {
    const isFlipped = idx < flipped;
    // Proper z-index stacking so flipping sheets always glide cleanly over the rest
    const zIndex = isFlipped ? idx + 1 : totalLeaves - idx + 1;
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

        <div className={`book-3d ${flipped === 0 ? 'book-closed-front' : flipped === totalLeaves ? 'book-closed-back' : ''}`}>
          {/* Leaf 0: Front Cover (front) | Page 01 Contents (back) */}
          <div className={`book-leaf ${0 < flipped ? 'book-leaf-flipped' : ''}`} style={sheetStyle(0)}>
            <div className="book-face book-face-front book-cover" onClick={goNext}>
              <div className="book-cover-frame">
                <span className="eyebrow-dark">HANDS-FREE FLIGHT MANUAL</span>
                <div className="book-cover-emblem">
                  <OrigamiArt variant="dart" />
                </div>
                <h2 className="book-cover-title">Paper Wing</h2>
                <p className="book-cover-sub">
                  Field Guide, Signal Architecture &amp; Privacy Notes
                </p>
                <div className="book-cover-rule" />
                <span className="book-cover-hint">Click cover or press → to open</span>
              </div>
            </div>

            <div className="book-face book-face-back book-page">
              <div className="book-page-head">
                <span className="eyebrow-dark">CONTENTS</span>
                <span className="book-page-num">01</span>
              </div>
              <h3 className="book-h3">Field Guide Index</h3>
              <OrigamiArt variant="dart" />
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
              <p className="book-foot-note">Jump to any chapter above, or use ← / → arrow keys.</p>
            </div>
          </div>

          {/* Leaf 1: Page 02 How to Fly (front) | Page 03 How Paper Wing Works (back) */}
          <div className={`book-leaf ${1 < flipped ? 'book-leaf-flipped' : ''}`} style={sheetStyle(1)}>
            <div className="book-face book-face-front book-page">
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER I · FLIGHT</span>
                <span className="book-page-num">02</span>
              </div>
              <h3 className="book-h3">How to Fly Hands-Free</h3>
              <OrigamiArt variant="swallow" />
              <ul className="book-list">
                <li><strong>Breathe In Slowly:</strong> Rising chest motion lifts your origami glider and swells the wind soundscape.</li>
                <li><strong>Exhale Gently:</strong> Smoothly glides forward along the river valley.</li>
                <li><strong>Head Tilt / Turn:</strong> Banks left or right across canyon ridges. Hold straight for 2s at launch to center.</li>
                <li><strong>Warm Smile:</strong> Hold for ~0.3s to release a golden chime wave that ignites floating sky lanterns.</li>
                <li><strong>Speak Naturally:</strong> Speech Guard steadies altitude automatically while you talk.</li>
                <li><strong>Close Eyes (2.2s):</strong> Engages gentle Autopilot Rest until you open your eyes again.</li>
              </ul>
            </div>

            <div className="book-face book-face-back book-page">
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER II · ENGINE</span>
                <span className="book-page-num">03</span>
              </div>
              <h3 className="book-h3">How Paper Wing Works</h3>
              <OrigamiArt variant="nakamura" />
              <p className="book-p">
                Paper Wing separates native camera sensing from 60 FPS 3D rendering so neither slows the other down:
              </p>
              <ul className="book-list">
                <li><strong>Native 30 FPS Capture:</strong> Main process captures DirectShow frames directly in C++ with zero renderer IPC copying.</li>
                <li><strong>Zero-GC Solvers:</strong> Rolling 14s <code>p10..p90</code> typed ring buffer filters posture spikes while keeping breaths silky.</li>
                <li><strong>Instanced 3D Canyon:</strong> Batched <code>InstancedMesh</code> mountains, exponential VSync damping, and 3-layer procedural Web Audio.</li>
                <li><strong>Keepsake Postcards:</strong> Your real optical breath curve is rendered locally as a PNG with Bézier-exact smile dots.</li>
              </ul>
            </div>
          </div>

          {/* Leaf 2: Page 04 SmartSpectra SDK (front) | Page 05 Privacy & Storage (back) */}
          <div className={`book-leaf ${2 < flipped ? 'book-leaf-flipped' : ''}`} style={sheetStyle(2)}>
            <div className="book-face book-face-front book-page">
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER III · SENSING</span>
                <span className="book-page-num">04</span>
              </div>
              <h3 className="book-h3">How SmartSpectra Works</h3>
              <OrigamiArt variant="delta" />
              <p className="book-p">
                Powered by <code>@smartspectra/node-sdk@3.5.0</code> loaded via pure FFI (<code>koffi</code>) against Presage&apos;s local C++ runtime:
              </p>
              <ul className="book-list">
                <li><strong>Optical Breathing:</strong> Tracks subtle vertical chest motion (<code>breathing.upperTrace</code>) and stabilized rate (<code>breathing.rate</code>).</li>
                <li><strong>Contactless Pulse (rPPG):</strong> Detects subtle skin-color blood-volume ripples (<code>arterialPressureTrace</code> &amp; <code>pulseRate</code>) after ~15–20s of front-lit framing to pulse twilight fireflies.</li>
                <li><strong>478 Face Landmarks:</strong> Computes head roll, yaw, and 6-point Eye Aspect Ratio (EAR) for steering and Autopilot Rest.</li>
                <li><strong>Expressions &amp; Speech:</strong> Reads <code>HAPPY</code> (0–100 scale) and <code>face.talking</code> without recording audio.</li>
              </ul>
            </div>

            <div className="book-face book-face-back book-page">
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER IV · PRIVACY</span>
                <span className="book-page-num">05</span>
              </div>
              <h3 className="book-h3">Data, Consent &amp; Storage</h3>
              <OrigamiArt variant="crane" />
              <ul className="book-list">
                <li><strong>On-Device Video:</strong> Camera frames are processed strictly in RAM by the local C++ SDK — never saved to disk or uploaded.</li>
                <li><strong>Telemetry Off by Default:</strong> Passes <code>enableTelemetry: false</code>. Live sessions contact Presage&apos;s API only to validate your API key and authorize usage.</li>
                <li><strong>Encrypted API Key:</strong> Saved in <code>&lt;userData&gt;/smartspectra-key.enc</code> via Electron <code>safeStorage</code> (Windows DPAPI / macOS Keychain).</li>
                <li><strong>Local Postcards &amp; Wipe:</strong> Stored in <code>&lt;userData&gt;/postcards.json</code>; preferences in <code>localStorage</code>. Erase everything anytime via <em>Postcard Rack → Delete All Local Data</em>.</li>
              </ul>
            </div>
          </div>

          {/* Leaf 3: Page 06 Why Play (front) | Page 07 Modes & Shortcuts (back) */}
          <div className={`book-leaf ${3 < flipped ? 'book-leaf-flipped' : ''}`} style={sheetStyle(3)}>
            <div className="book-face book-face-front book-page">
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER V · PURPOSE</span>
                <span className="book-page-num">06</span>
              </div>
              <h3 className="book-h3">Why Fly Hands-Free?</h3>
              <OrigamiArt variant="lantern" />
              <p className="book-p">
                Most bio-sensing tools turn your body into a stressful spreadsheet of numbers. Paper Wing turns real human signals into a quiet, tactile break:
              </p>
              <ul className="book-list">
                <li><strong>Zero-Hand Accessibility:</strong> Built for tired wrists, RSI breaks, or anyone who wants to step back from the keyboard and mouse.</li>
                <li><strong>No Scores, No Streaks:</strong> Slowing your breath is its own reward — the sky deepens and wingtip trails warm into golden silk.</li>
                <li><strong>Honest Signal Craft:</strong> Unstable vitals are never faked during warmup, and the live <code>Hands-Free · Keys 0 · Clicks 0</code> pill proves genuine contactless flight.</li>
              </ul>
            </div>

            <div className="book-face book-face-back book-page">
              <div className="book-page-head">
                <span className="eyebrow-dark">CHAPTER VI · CONTROLS</span>
                <span className="book-page-num">07</span>
              </div>
              <h3 className="book-h3">Modes &amp; Shortcuts</h3>
              <OrigamiArt variant="star" />
              <ul className="book-list">
                <li><strong>Live Webcam Flight:</strong> Real 30 FPS SmartSpectra sensing. Best with front-facing light and upper chest visible.</li>
                <li><strong>Replay Real Recorded Flight:</strong> Replays a real 65.9s 30 FPS SDK recording — zero API key or camera needed.</li>
                <li><strong><code>P</code> / Window Switch:</strong> Pauses flight &amp; timer instantly while keeping calibration warm.</li>
                <li><strong><code>H</code>:</strong> Toggles the live optical breathing wave hairline.</li>
                <li><strong><code>Esc</code>:</strong> Lands gently on the river and releases the camera immediately.</li>
              </ul>
            </div>
          </div>

          {/* Leaf 4: Page 08 Colophon (front) | Back Cover (back) */}
          <div className={`book-leaf ${4 < flipped ? 'book-leaf-flipped' : ''}`} style={sheetStyle(4)}>
            <div className="book-face book-face-front book-page book-colophon">
              <div className="book-page-head">
                <span className="eyebrow-dark">COLOPHON</span>
                <span className="book-page-num">08</span>
              </div>
              <div className="book-colophon-body">
                <OrigamiArt variant="crane" />
                <h3 className="book-h3" style={{ textAlign: 'center' }}>Ready for Takeoff</h3>
                <p className="book-p" style={{ textAlign: 'center' }}>
                  Sit back, let your shoulders drop, and take one slow breath. Your glider will meet you on the wind.
                </p>
                <p className="book-foot-note" style={{ textAlign: 'center', marginTop: 14 }}>
                  Paper Wing v0.1.0 · Electron 34 · Three.js · Presage SmartSpectra SDK v3.5.0.<br />
                  An interactive calm experience — not a medical or diagnostic device.
                </p>
              </div>
            </div>

            <div className="book-face book-face-back book-cover" onClick={() => setFlipped(0)}>
              <div className="book-cover-frame">
                <span className="eyebrow-dark">END OF FIELD GUIDE</span>
                <div className="book-cover-emblem">
                  <OrigamiArt variant="lantern" />
                </div>
                <p className="book-cover-sub" style={{ maxWidth: 220 }}>
                  Crafted for the Presage SmartSpectra SDK Challenge: Round Two.
                </p>
                <div className="book-cover-rule" />
                <span className="book-cover-hint">Click back cover to return to front</span>
              </div>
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
