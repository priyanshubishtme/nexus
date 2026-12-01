/**
 * Dynamic background environments rendered on a single 2D canvas:
 *  - nebula: drifting particles linked into an animated neural network with energy pulses
 *  - grid:   a perspective holographic grid scrolling toward the horizon
 *  - aurora: slow flowing light ribbons
 *  - void:   near-black with sparse stars
 * Parallax depth follows the cursor. Pauses when the tab is hidden.
 */
import { useEffect, useRef } from 'react';
import { useApp, useMotion } from '../lib/store.ts';

interface P {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
}

export function Background() {
  const ref = useRef<HTMLCanvasElement>(null);
  const bg = useApp((s) => s.settings.background);
  const accent = useApp((s) => s.settings.accent);
  const accent2 = useApp((s) => s.settings.secondary);
  const mode = useApp((s) => s.settings.mode);
  const light = useApp((s) => s.settings.lighting);
  const motionLevel = useMotion();

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let w = 0;
    let h = 0;
    let raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    const density = mode === 'stealth' || mode === 'focus' ? 0.35 : mode === 'hologram' ? 1.4 : 1;
    let pts: P[] = [];
    const pulses: { a: number; b: number; t: number }[] = [];

    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(140, (w * h) / 14000) * density);
      pts = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, z: Math.random(), vx: (Math.random() - 0.5) * 0.15, vy: (Math.random() - 0.5) * 0.15 }));
    };
    resize();
    window.addEventListener('resize', resize);
    const onMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / w;
      mouse.ty = e.clientY / h;
      document.documentElement.style.setProperty('--nx-mx', `${e.clientX}px`);
      document.documentElement.style.setProperty('--nx-my', `${e.clientY}px`);
    };
    window.addEventListener('pointermove', onMove);

    const speed = motionLevel === 'off' ? 0 : motionLevel === 'subtle' ? 0.4 : 1;
    let t = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (document.hidden) return;
      t += 0.016 * speed;
      mouse.x += (mouse.tx - mouse.x) * 0.05;
      mouse.y += (mouse.ty - mouse.y) * 0.05;
      const px = (mouse.x - 0.5) * 30;
      const py = (mouse.y - 0.5) * 30;
      ctx.clearRect(0, 0, w, h);

      // Base atmosphere
      const g = ctx.createRadialGradient(w * 0.5 - px, h * 0.35 - py, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
      g.addColorStop(0, hexA(accent, 0.06 * light));
      g.addColorStop(0.5, hexA(accent2, 0.03 * light));
      g.addColorStop(1, 'rgba(3,4,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      if (bg === 'grid') {
        ctx.strokeStyle = hexA(accent, 0.12 * (0.5 + light));
        ctx.lineWidth = 1;
        const horizon = h * 0.55 + py;
        for (let i = -20; i <= 20; i++) {
          ctx.beginPath();
          ctx.moveTo(w / 2 + i * 12 + px, horizon);
          ctx.lineTo(w / 2 + i * w * 0.12 - px * 2, h);
          ctx.stroke();
        }
        for (let i = 0; i < 18; i++) {
          const k = ((i + (t * 0.6) % 1) / 18) ** 2;
          const y = horizon + (h - horizon) * k;
          ctx.globalAlpha = k;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      if (bg === 'aurora') {
        for (let r = 0; r < 3; r++) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 12) {
            const y = h * (0.3 + r * 0.12) + Math.sin(x * 0.004 + t * (0.6 + r * 0.2) + r) * 60 + Math.sin(x * 0.011 - t) * 20 + py;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = hexA(r % 2 ? accent2 : accent, 0.12 * (0.4 + light));
          ctx.lineWidth = 50 - r * 12;
          ctx.filter = 'blur(18px)';
          ctx.stroke();
          ctx.filter = 'none';
        }
      }

      // Particles + neural links (all modes; void uses sparse stars only)
      const linkDist = bg === 'nebula' ? 130 : 0;
      for (const p of pts) {
        p.x += p.vx * speed * (0.4 + p.z);
        p.y += p.vy * speed * (0.4 + p.z);
        if (p.x < -20) p.x = w + 20;
        if (p.x > w + 20) p.x = -20;
        if (p.y < -20) p.y = h + 20;
        if (p.y > h + 20) p.y = -20;
      }
      if (linkDist) {
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          for (let j = i + 1; j < pts.length; j++) {
            const b = pts[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const d = dx * dx + dy * dy;
            if (d < linkDist * linkDist) {
              const k = 1 - Math.sqrt(d) / linkDist;
              ctx.strokeStyle = hexA(accent, 0.12 * k * (0.4 + light));
              ctx.lineWidth = 0.6;
              ctx.beginPath();
              ctx.moveTo(a.x - px * a.z, a.y - py * a.z);
              ctx.lineTo(b.x - px * b.z, b.y - py * b.z);
              ctx.stroke();
              if (speed && pulses.length < 14 && Math.random() < 0.0004) pulses.push({ a: i, b: j, t: 0 });
            }
          }
        }
        // Energy flowing along synapses
        for (let k = pulses.length - 1; k >= 0; k--) {
          const pu = pulses[k];
          pu.t += 0.012 * speed;
          const a = pts[pu.a];
          const b = pts[pu.b];
          if (!a || !b || pu.t > 1) {
            pulses.splice(k, 1);
            continue;
          }
          const x = a.x + (b.x - a.x) * pu.t - px * a.z;
          const y = a.y + (b.y - a.y) * pu.t - py * a.z;
          ctx.fillStyle = hexA(accent, 0.9);
          ctx.shadowColor = accent;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(x, y, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
      const starCount = bg === 'void' ? Math.floor(pts.length / 2) : pts.length;
      for (let i = 0; i < starCount; i++) {
        const p = pts[i];
        const tw = 0.5 + 0.5 * Math.sin(t * 2 + i);
        ctx.fillStyle = hexA(i % 5 === 0 ? accent2 : i % 2 ? accent : '#c7d2e0', (0.25 + 0.5 * p.z) * (0.5 + 0.5 * tw));
        ctx.beginPath();
        ctx.arc(p.x - px * p.z, p.y - py * p.z, 0.6 + p.z * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!speed) cancelAnimationFrame(raf);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
    };
  }, [bg, accent, accent2, mode, light, motionLevel]);

  return (
    <>
      <canvas ref={ref} className="fixed inset-0 w-full h-full -z-10 pointer-events-none" aria-hidden />
      <div className="fixed inset-0 -z-10 pointer-events-none nx-cursor-light" aria-hidden />
      <div className="fixed inset-0 -z-10 pointer-events-none scanlines opacity-40" aria-hidden />
    </>
  );
}

export function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
