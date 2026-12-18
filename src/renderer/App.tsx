import React, { useState } from 'react';
import { FlightExperience } from './components/FlightExperience';
import { ProbeLab } from './components/ProbeLab';
import { CursorWindTrail } from './components/CursorWindTrail';

export const App: React.FC = () => {
  const [view, setView] = useState<'flight' | 'probe'>('flight');

  if (typeof window !== 'undefined' && !window.paperWing) {
    return (
      <div className="welcome-overlay" data-ui-theme="midnight" style={{ position: 'fixed', inset: 0 }}>
        <div className="welcome-card browser-notice-card">
          <div className="brand-mark" style={{ marginBottom: 14 }} aria-label="Paper Wing">
            <svg className="brand-orbit-back" viewBox="0 0 198 44" fill="none" aria-hidden="true">
              <path
                d="M12 23 C 24 4, 104 2, 138 14"
                stroke="var(--accent-amber-deep)"
                strokeWidth="1.25"
                strokeDasharray="3.5 4.5"
                strokeLinecap="round"
                opacity="0.48"
              />
            </svg>
            <span className="brand-title">Paper Wing</span>
            <svg className="brand-orbit-front" viewBox="0 0 198 44" fill="none" aria-hidden="true">
              <path
                d="M12 23 C 3 34, 52 41, 118 33 C 142 30, 154 23, 163 16"
                stroke="var(--accent-amber-deep)"
                strokeWidth="1.45"
                strokeDasharray="5 4"
                strokeLinecap="round"
                opacity="0.88"
              />
              <g transform="translate(158, 3) rotate(-14)">
                <path d="M32 6 L0 11 L12 15 Z" fill="#fff8ee" />
                <path d="M32 6 L12 15 L17 22 Z" fill="var(--accent-amber)" />
                <path d="M12 15 L10 21.5 L15.5 18.8 Z" fill="#fff8ee" fillOpacity="0.62" />
              </g>
            </svg>
          </div>
          <span className="eyebrow-dark">ELECTRON DESKTOP APP</span>
          <h1 style={{ fontSize: 28, marginTop: 6 }}>Open Paper Wing in its Desktop Window</h1>
          <p className="welcome-lead" style={{ marginBottom: 0, fontSize: 15, color: 'var(--ink-primary)', opacity: 0.9 }}>
            Paper Wing runs on the native C++ Presage SmartSpectra SDK via Electron&apos;s secure preload bridge, which
            is not available in a standard browser tab. Launch the desktop app either by running{' '}
            <code className="inline-code-pill">npm run dev</code> inside the project folder, or by opening the
            standalone <code className="inline-code-pill">Paper Wing.exe</code> desktop executable.
          </p>
        </div>
      </div>
    );
  }

  if (view === 'probe') {
    return (
      <div>
        <CursorWindTrail />
        <div className="view-switch-bar">
          <button type="button" className="btn-primary" onClick={() => setView('flight')}>
            ← Return to Paper Wing Flight Studio
          </button>
        </div>
        <ProbeLab />
      </div>
    );
  }

  return (
    <>
      <CursorWindTrail />
      <FlightExperience onOpenProbeLab={() => setView('probe')} />
    </>
  );
};

export default App;
