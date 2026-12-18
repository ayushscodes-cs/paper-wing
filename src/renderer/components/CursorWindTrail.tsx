import React, { useEffect, useRef } from 'react';

const MAX_POINTS = 18;
const IDLE_SLEEP_MS = 1600;

/**
 * Lightweight, zero-allocation 2D canvas overlay that draws a delicate,
 * theme-matched wind silk ribbon behind the origami pointer cursor.
 * - Caches theme accent via MutationObserver (zero getComputedStyle inside rAF).
 * - Emits a gentle ambient breeze when recently moved, then fades out & sleeps at 0% CPU/GPU
 *   after 1.6s of inactivity so hands-free flight has zero 2D canvas compositing overhead.
 */
export const CursorWindTrail: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const px = new Float32Array(MAX_POINTS);
    const py = new Float32Array(MAX_POINTS);
    const age = new Float32Array(MAX_POINTS);
    let count = 0;
    let rafId: number | null = null;
    let lastMs = 0;
    let lastMoveMs = 0;
    let curX = -999;
    let curY = -999;
    let lastStampX = -999;
    let lastStampY = -999;
    let pointerInside = false;

    const readAccent = () =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent-amber-deep').trim() || '#e6b86a';
    let cachedAccent = readAccent();

    const themeObs = new MutationObserver(() => {
      cachedAccent = readAccent();
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ui-theme'] });

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();

    const draw = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let write = 0;
      for (let i = 0; i < count; i++) {
        const nextAge = age[i] + dt * 3.4;
        if (nextAge < 1) {
          px[write] = px[i];
          py[write] = py[i];
          age[write] = nextAge;
          write++;
        }
      }
      count = write;

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (count >= 2) {
        for (let i = 1; i < count; i++) {
          const life = 1 - age[i];
          const progress = i / (count - 1);
          const alpha = Math.max(0, life * progress * 0.72);
          if (alpha <= 0.01) continue;

          ctx.beginPath();
          ctx.moveTo(px[i - 1], py[i - 1]);
          ctx.lineTo(px[i], py[i]);
          ctx.strokeStyle = cachedAccent;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 0.6 + progress * 2.2;
          ctx.stroke();

          ctx.strokeStyle = '#fff8ee';
          ctx.globalAlpha = alpha * 0.55;
          ctx.lineWidth = 0.3 + progress * 0.85;
          ctx.stroke();
        }
      }

      const idleMs = nowMs - lastMoveMs;
      const idleFade = pointerInside && idleMs < IDLE_SLEEP_MS ? Math.max(0, 1 - Math.max(0, idleMs - 900) / 700) : 0;

      if (idleFade > 0.02 && curX > -100) {
        const t = nowMs * 0.0048;
        const segments = 6;
        let prevX = curX;
        let prevY = curY;

        for (let s = 1; s <= segments; s++) {
          const u = s / segments;
          const dist = u * 22;
          const wave = Math.sin(t - s * 0.85) * (1.2 + u * 2.1);
          const nx = curX + dist * 0.707 - wave * 0.707;
          const ny = curY + dist * 0.707 + wave * 0.707;
          const fade = (1 - u) * 0.48 * idleFade;

          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(nx, ny);
          ctx.strokeStyle = cachedAccent;
          ctx.globalAlpha = fade;
          ctx.lineWidth = (1 - u * 0.75) * 1.65;
          ctx.stroke();

          ctx.strokeStyle = '#fff8ee';
          ctx.globalAlpha = fade * 0.55;
          ctx.lineWidth = (1 - u * 0.75) * 0.65;
          ctx.stroke();

          prevX = nx;
          prevY = ny;
        }
      }

      ctx.globalAlpha = 1;

      if (idleFade > 0.02 || count > 0) {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = null;
      }
    };

    const ensureLoop = () => {
      if (rafId === null) {
        lastMs = performance.now();
        rafId = requestAnimationFrame(draw);
      }
    };

    const onMove = (e: PointerEvent) => {
      pointerInside = true;
      lastMoveMs = performance.now();
      const x = e.clientX + 12;
      const y = e.clientY + 12;
      curX = x;
      curY = y;

      const dist = Math.hypot(x - lastStampX, y - lastStampY);
      if (dist >= 2.2) {
        lastStampX = x;
        lastStampY = y;

        if (count === MAX_POINTS) {
          for (let i = 1; i < MAX_POINTS; i++) {
            px[i - 1] = px[i];
            py[i - 1] = py[i];
            age[i - 1] = age[i];
          }
          count = MAX_POINTS - 1;
        }
        px[count] = x;
        py[count] = y;
        age[count] = 0;
        count++;
      }

      ensureLoop();
    };

    const onLeave = () => {
      pointerInside = false;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    window.addEventListener('blur', onLeave);
    window.addEventListener('resize', resize);
    return () => {
      themeObs.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('resize', resize);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return <canvas ref={canvasRef} className="cursor-wind-canvas" aria-hidden="true" />;
};
