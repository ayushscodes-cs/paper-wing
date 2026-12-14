import React, { useEffect, useRef, useState } from 'react';
import type {
  ApiKeyStatus,
  FlightPreferences,
  PaperColorId,
  SkyTheme,
  SoundscapePreset,
} from '../../shared/types';

interface SettingsModalProps {
  keyStatus: ApiKeyStatus;
  prefs: FlightPreferences;
  focusApiKey?: boolean;
  onChangePrefs: (next: FlightPreferences) => void;
  onStartPreviewSound: (preset: SoundscapePreset) => void;
  onStopPreviewSound: () => void;
  onUpdatedKey: () => Promise<void>;
  onClose: () => void;
}

const SKY_OPTIONS: Array<{ id: SkyTheme; label: string; desc: string; swatch: string }> = [
  { id: 'day', label: 'Sunlit Day', desc: 'Bright sun & clear canyon sky', swatch: 'linear-gradient(180deg, #3874b4, #f6e6c4)' },
  { id: 'dusk', label: 'Amber Dusk', desc: 'Orange sunset & twilight haze', swatch: 'linear-gradient(180deg, #181834, #ea8f52)' },
  { id: 'night', label: 'Moonlit Night', desc: 'Silver moon, stars & low glare', swatch: 'linear-gradient(180deg, #060918, #2c4368)' },
];

const PAPER_OPTIONS: Array<{ id: PaperColorId; label: string; hex: string }> = [
  { id: 'ivory', label: 'Ivory', hex: '#fef6ea' },
  { id: 'sakura', label: 'Sakura', hex: '#f9d5dc' },
  { id: 'seafoam', label: 'Seafoam', hex: '#d2efe6' },
  { id: 'ochre', label: 'Ochre', hex: '#f5cf87' },
  { id: 'indigo', label: 'Indigo', hex: '#9cb3e2' },
];

const SOUND_OPTIONS: Array<{ id: SoundscapePreset; label: string; desc: string }> = [
  { id: 'wind-kalimba', label: 'Canyon Wind & Kalimba', desc: 'Breath-coupled wind rush & pentatonic chimes' },
  { id: 'rain-harp', label: 'Evening Rain & Soft Harp', desc: 'Gentle twilight rain shimmer & glassy harp' },
  { id: 'celestial-hum', label: 'Deep Twilight Hum', desc: 'Warm meditative chord pad & crystal bells' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  keyStatus,
  prefs,
  focusApiKey = false,
  onChangePrefs,
  onStartPreviewSound,
  onStopPreviewSound,
  onUpdatedKey,
  onClose,
}) => {
  const [inputKey, setInputKey] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [playingPreset, setPlayingPreset] = useState<SoundscapePreset | null>(null);
  const apiKeyInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (focusApiKey && apiKeyInputRef.current) {
      apiKeyInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      apiKeyInputRef.current.focus();
    }
  }, [focusApiKey]);

  const handleToggleSound = (id: SoundscapePreset) => {
    onChangePrefs({ ...prefs, soundscape: id });
    if (playingPreset === id) {
      onStopPreviewSound();
      setPlayingPreset(null);
    } else {
      onStartPreviewSound(id);
      setPlayingPreset(id);
    }
  };

  const handleSave = async () => {
    setMsg(null);
    setErr(null);
    const res = await window.paperWing.saveApiKey(inputKey);
    if (res.ok) {
      setInputKey('');
      setMsg('API key encrypted locally via OS Keychain / Windows DPAPI.');
      await onUpdatedKey();
    } else {
      setErr(res.error ?? 'Could not save API key.');
    }
  };

  const handleClear = async () => {
    setMsg(null);
    setErr(null);
    await window.paperWing.clearApiKey();
    setMsg('Removed locally saved keychain key.');
    await onUpdatedKey();
  };

  return (
    <div className="settings-drawer-backdrop" onClick={onClose}>
      <aside className="settings-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="rack-head">
          <div>
            <span className="eyebrow-dark">LIVE STUDIO PREVIEW</span>
            <h2 style={{ fontSize: 21 }}>Settings</h2>
          </div>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Done
          </button>
        </div>

        {/* 1. Sky Atmosphere */}
        <div className="settings-section">
          <h3>Sky Atmosphere</h3>
          <div className="sky-grid">
            {SKY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`sky-card ${prefs.skyTheme === opt.id ? 'sky-card-active' : ''}`}
                onClick={() => onChangePrefs({ ...prefs, skyTheme: opt.id })}
              >
                <span className="sky-swatch" style={{ background: opt.swatch }} />
                <strong>{opt.label}</strong>
                <span className="sky-desc">{opt.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Origami Washi Paper Color */}
        <div className="settings-section">
          <h3>Origami Washi Paper</h3>
          <div className="paper-row">
            {PAPER_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`paper-chip ${prefs.paperColor === p.id ? 'paper-chip-active' : ''}`}
                onClick={() => onChangePrefs({ ...prefs, paperColor: p.id })}
              >
                <span className="paper-dot" style={{ background: p.hex }} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3. Bio-Adaptive Soundscape */}
        <div className="settings-section">
          <h3>Bio-Adaptive Soundscape</h3>
          <div className="sound-list">
            {SOUND_OPTIONS.map((s) => {
              const isPlaying = playingPreset === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`sound-card ${prefs.soundscape === s.id ? 'sound-card-active' : ''}`}
                  onClick={() => handleToggleSound(s.id)}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <strong>{s.label}</strong>
                    <span>{s.desc}</span>
                  </div>
                  <span className={`preview-pill ${isPlaying ? 'preview-pill-playing' : ''}`}>
                    {isPlaying ? '⏸ Pause' : '▶ Listen'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. SmartSpectra API Key */}
        <div className="settings-section" style={{ borderTop: '1px solid #dfd2c0', paddingTop: 14 }}>
          <h3>Presage SmartSpectra API Key</h3>
          <p style={{ fontSize: 13, color: '#6e635c', margin: '0 0 10px' }}>
            Status:{' '}
            <strong>
              {keyStatus.configured
                ? keyStatus.source === 'env'
                  ? 'Configured via local .env file'
                  : 'Configured via encrypted OS Keychain (Windows DPAPI)'
                : 'Not configured — paste a free Presage SmartSpectra key below or use Replay Mode'}
            </strong>
          </p>

          {err && <div className="alert-error">{err}</div>}
          {msg && <div className="alert-ok">{msg}</div>}

          <div className="key-entry">
            <input
              ref={apiKeyInputRef}
              type="password"
              placeholder="Paste Presage SmartSpectra API key…"
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
            />
            <button type="button" className="btn-primary" disabled={!inputKey.trim()} onClick={handleSave}>
              Encrypt &amp; Save Key
            </button>
          </div>

          <p style={{ fontSize: 12, color: '#6e635c', lineHeight: 1.45, margin: '6px 0 10px' }}>
            Encrypted locally using Electron <code>safeStorage</code>. Sent only to Presage&apos;s API key validation
            endpoint. If you use a <code>.env</code> file during development, <code>.env</code> takes priority.
          </p>

          {keyStatus.source === 'keychain' && (
            <button type="button" className="btn-secondary" onClick={handleClear}>
              Remove Saved Keychain Key
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};
