import React, { useEffect, useRef, useState } from 'react';
import type { FlightPathPoint } from '../../core/flightEngine';
import type { SavedPostcard, SkyTheme } from '../../shared/types';

interface FlightPostcardModalProps {
  pathPoints: FlightPathPoint[];
  durationSec: number;
  breaths: number;
  lanternsLit: number;
  handsFreeVerified: boolean;
  modeLabel: string;
  skyTheme: SkyTheme;
  onKeep: (card: SavedPostcard) => Promise<void>;
  onClose: () => void;
}

/**
 * Renders a tactile cream-paper Flight Postcard whose golden horizon ribbon
 * is literally your real breath-altitude path across the twilight canyon.
 * Intentionally omits pulse or medical numbers.
 */
export const FlightPostcardModal: React.FC<FlightPostcardModalProps> = ({
  pathPoints,
  durationSec,
  breaths,
  lanternsLit,
  handsFreeVerified,
  modeLabel,
  skyTheme,
  onKeep,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pngUrl, setPngUrl] = useState<string>('');
  const [kept, setKept] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const W = 1200;
    const H = 760;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Cream paper border
    ctx.fillStyle = '#f6efe4';
    ctx.fillRect(0, 0, W, H);

    const pad = 44;
    const artW = W - pad * 2;
    const artH = 510;

    // 2. Sky gradient matching the active Day / Dusk / Moonlit Night atmosphere
    const sky = ctx.createLinearGradient(0, pad, 0, pad + artH);
    if (skyTheme === 'day') {
      sky.addColorStop(0, '#3874b4');
      sky.addColorStop(0.5, '#8bb9dc');
      sky.addColorStop(1, '#f6e6c4');
    } else if (skyTheme === 'night') {
      sky.addColorStop(0, '#060918');
      sky.addColorStop(0.5, '#111c3a');
      sky.addColorStop(1, '#2c4368');
    } else {
      sky.addColorStop(0, '#191936');
      sky.addColorStop(0.45, '#543354');
      sky.addColorStop(0.84, '#d97b4a');
      sky.addColorStop(1, '#f4b577');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(pad, pad, artW, artH);

    // Sun or silver moon
    const sunX = W * 0.5;
    const sunY = pad + artH * (skyTheme === 'dusk' ? 0.72 : 0.42);
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 165);
    if (skyTheme === 'night') {
      sunGrad.addColorStop(0, 'rgba(240, 248, 255, 0.96)');
      sunGrad.addColorStop(0.32, 'rgba(170, 206, 255, 0.42)');
      sunGrad.addColorStop(1, 'rgba(120, 170, 240, 0)');
    } else {
      sunGrad.addColorStop(0, 'rgba(255, 246, 224, 0.96)');
      sunGrad.addColorStop(0.32, 'rgba(255, 206, 138, 0.52)');
      sunGrad.addColorStop(1, 'rgba(255, 170, 96, 0)');
    }
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 165, 0, Math.PI * 2);
    ctx.fill();

    // Subtle stars (hidden in sunlit Day)
    if (skyTheme !== 'day') {
      ctx.fillStyle = skyTheme === 'night' ? 'rgba(235, 245, 255, 0.85)' : 'rgba(255, 246, 228, 0.65)';
      for (let i = 0; i < (skyTheme === 'night' ? 75 : 42); i++) {
        const sx = pad + ((i * 197) % artW);
        const sy = pad + ((i * 89) % (artH * 0.5));
        const r = i % 3 === 0 ? 2 : 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Layered canyon ridge silhouettes
    const drawRidge = (color: string, baseY: number, amp: number, seed: number) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(pad, pad + artH);
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const x = pad + (i / steps) * artW;
        const valleyDip = Math.abs(i / steps - 0.5) * 1.4;
        const y = baseY - (Math.sin(i * 1.7 + seed) * 0.5 + 0.5) * amp * (0.45 + valleyDip);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(pad + artW, pad + artH);
      ctx.closePath();
      ctx.fill();
    };
    const ridge1 = skyTheme === 'day' ? '#7b5c58' : skyTheme === 'night' ? '#18233b' : '#39233c';
    const ridge2 = skyTheme === 'day' ? '#5c4b5c' : skyTheme === 'night' ? '#0e1629' : '#25172c';
    drawRidge(ridge1, pad + artH * 0.86, 115, 1.2);
    drawRidge(ridge2, pad + artH * 0.96, 90, 3.4);

    // 3. Downsample & draw a silky quadratic-Bezier breath-altitude silk ribbon
    const rawPts =
      pathPoints.length >= 2
        ? pathPoints
        : [
            { tSec: 0, altitude: 0.48, bank: 0, chimeFired: false },
            { tSec: 1, altitude: 0.52, bank: 0, chimeFired: false },
          ];

    const buckets = Math.min(54, Math.max(12, rawPts.length));
    const smoothPts: Array<{ x: number; y: number; chime: boolean }> = [];
    for (let b = 0; b < buckets; b++) {
      const start = Math.floor((b / buckets) * rawPts.length);
      const end = Math.max(start + 1, Math.floor(((b + 1) / buckets) * rawPts.length));
      let sumAlt = 0;
      let hasChime = false;
      for (let j = start; j < end; j++) {
        sumAlt += rawPts[j].altitude;
        if (rawPts[j].chimeFired) hasChime = true;
      }
      const avgAlt = sumAlt / (end - start);
      const x = pad + 40 + (b / Math.max(1, buckets - 1)) * (artW - 80);
      const y = pad + artH * 0.72 - avgAlt * (artH * 0.46);
      smoothPts.push({ x, y, chime: hasChime });
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 238, 204, 0.94)';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(255, 196, 110, 0.85)';
    ctx.shadowBlur = 14;

    ctx.beginPath();
    ctx.moveTo(smoothPts[0].x, smoothPts[0].y);
    for (let i = 1; i < smoothPts.length - 1; i++) {
      const midX = (smoothPts[i].x + smoothPts[i + 1].x) / 2;
      const midY = (smoothPts[i].y + smoothPts[i + 1].y) / 2;
      ctx.quadraticCurveTo(smoothPts[i].x, smoothPts[i].y, midX, midY);
    }
    const last = smoothPts[smoothPts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();

    // Golden lantern dots sitting EXACTLY on the quadratic Bezier curve midpoint B(0.5)
    for (let i = 0; i < smoothPts.length; i++) {
      const pt = smoothPts[i];
      if (!pt.chime) continue;
      let dotX = pt.x;
      let dotY = pt.y;
      if (i > 0 && i < smoothPts.length - 1) {
        const prevMidX = i === 1 ? smoothPts[0].x : (smoothPts[i - 1].x + pt.x) / 2;
        const prevMidY = i === 1 ? smoothPts[0].y : (smoothPts[i - 1].y + pt.y) / 2;
        const nextMidX = (pt.x + smoothPts[i + 1].x) / 2;
        const nextMidY = (pt.y + smoothPts[i + 1].y) / 2;
        // Exact point on quadratic Bezier Q(prevMid, pt, nextMid) at t = 0.5
        dotX = 0.25 * prevMidX + 0.5 * pt.x + 0.25 * nextMidX;
        dotY = 0.25 * prevMidY + 0.5 * pt.y + 0.25 * nextMidY;
      }
      ctx.fillStyle = '#ffd680';
      ctx.beginPath();
      ctx.arc(dotX, dotY, 6.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Subtle Paper Wing orbital origami emblem watermark on the top-left of the artwork
    ctx.save();
    ctx.translate(pad + 26, pad + 20);
    ctx.shadowColor = 'rgba(10, 8, 18, 0.42)';
    ctx.shadowBlur = 8;
    // Back wind arc
    ctx.strokeStyle = 'rgba(255, 224, 168, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(4, 24);
    ctx.bezierCurveTo(20, 2, 114, 0, 152, 14);
    ctx.stroke();
    // Wordmark
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 248, 238, 0.94)';
    ctx.font = '600 24px Georgia, "Times New Roman", serif';
    ctx.fillText('Paper Wing', 14, 29);
    // Front sweeping wind swirl
    ctx.strokeStyle = 'rgba(255, 214, 142, 0.88)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 4.5]);
    ctx.beginPath();
    ctx.moveTo(4, 24);
    ctx.bezierCurveTo(-4, 38, 56, 45, 134, 36);
    ctx.bezierCurveTo(160, 33, 174, 24, 184, 16);
    ctx.stroke();
    ctx.setLineDash([]);
    // Crisp 3-facet folded origami glider
    ctx.save();
    ctx.translate(182, 2);
    ctx.rotate(-0.24);
    ctx.fillStyle = '#fff8ee';
    ctx.beginPath();
    ctx.moveTo(34, 6);
    ctx.lineTo(0, 11);
    ctx.lineTo(13, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e6b86a';
    ctx.beginPath();
    ctx.moveTo(34, 6);
    ctx.lineTo(13, 16);
    ctx.lineTo(18, 23);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 248, 238, 0.65)';
    ctx.beginPath();
    ctx.moveTo(13, 16);
    ctx.lineTo(11, 22.5);
    ctx.lineTo(16.5, 19.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // 4. Editorial Postcard Footer (cream paper typography — zero health/pulse numbers)
    const footerY = pad + artH + 56;
    const skyLabel =
      skyTheme === 'day' ? 'Sunlit Day' : skyTheme === 'night' ? 'Moonlit Night' : 'Amber Dusk';
    ctx.fillStyle = '#262028';
    ctx.font = '600 34px Georgia, "Times New Roman", serif';
    ctx.fillText(`Paper Wing — ${skyLabel} Flight Postcard`, pad, footerY);

    const dateStr = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const mins = Math.floor(durationSec / 60);
    const secs = Math.round(durationSec % 60);
    const durText = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

    ctx.fillStyle = '#6e635c';
    ctx.font = '500 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      `${dateStr}  ·  ${durText} flight  ·  ${breaths} calm breaths  ·  ${lanternsLit} lanterns lit`,
      pad,
      footerY + 42
    );

    ctx.fillStyle = '#9a8c80';
    ctx.font = 'italic 17px Georgia, serif';
    ctx.fillText(
      `Ribbon sculpted live from optical breathing trace · Golden dots mark smile chimes (${modeLabel}).`,
      pad,
      footerY + 78
    );

    // Minimalist airmail postal seal aligned cleanly beside the title row (zero risk of overlapping stats)
    if (handsFreeVerified) {
      ctx.save();
      const sealX = W - pad - 96;
      const sealY = footerY - 11;
      ctx.strokeStyle = '#c46a2e';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(sealX - 94, sealY - 21, 188, 42, 21);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(196, 106, 46, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sealX - 89, sealY - 16, 178, 32, 16);
      ctx.stroke();
      ctx.fillStyle = '#b95e22';
      ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('100% HANDS-FREE', sealX, sealY + 5);
      ctx.restore();
    }

    setPngUrl(canvas.toDataURL('image/png'));
  }, [pathPoints, durationSec, breaths, lanternsLit, handsFreeVerified, modeLabel, skyTheme]);

  const handleKeep = async () => {
    if (!pngUrl || kept) return;
    await onKeep({
      id: `pw-${Date.now()}`,
      createdIso: new Date().toISOString(),
      modeLabel,
      durationSec: Math.round(durationSec),
      breaths,
      lanternsLit,
      handsFreeVerified,
      pngDataUrl: pngUrl,
    });
    setKept(true);
  };

  const handleDownload = () => {
    if (!pngUrl) return;
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `paper-wing-postcard-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
  };

  return (
    <div className="welcome-overlay" style={{ zIndex: 20 }}>
      <div className="postcard-modal">
        <canvas ref={canvasRef} className="postcard-canvas" />
        <div className="postcard-actions">
          <button type="button" className="btn-primary" disabled={kept || !pngUrl} onClick={handleKeep}>
            {kept ? '✓ Kept on Postcard Rack' : 'Keep on Postcard Rack'}
          </button>
          <button type="button" className="btn-secondary" disabled={!pngUrl} onClick={handleDownload}>
            Save PNG
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Return to Canyon
          </button>
        </div>
      </div>
    </div>
  );
};
