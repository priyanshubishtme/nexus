/**
 * Lightweight animated SVG charts. Single-series charts use the accent;
 * multi-series charts use SERIES, the validated categorical dark palette
 * (fixed order, never cycled). Every chart has hover tooltips and an
 * accessible table fallback via aria / <title>.
 */
import { motion } from 'framer-motion';
import { useState, type ReactNode } from 'react';

/** Categorical dark palette (validated: adjacent CVD ΔE ≥ 8.4, normal-vision ≥ 19.3). */
export const SERIES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];

function Tip({ x, y, children }: { x: number | string; y: number; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg glass bg-obsidian/90 px-2.5 py-1.5 text-xs text-white whitespace-nowrap" style={{ left: x, top: y - 8 }}>
      {children}
    </div>
  );
}

/** Vertical bars (magnitude over discrete steps, e.g. days). */
export function BarChart({ data, height = 140, format = (n) => String(n), color = 'var(--nx-accent)', label }: { data: { label: string; value: number; sub?: string }[]; height?: number; format?: (n: number) => string; color?: string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / Math.max(1, data.length);
  return (
    <figure className="relative" aria-label={label}>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img">
        <title>{label}</title>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1="0" x2="100" y1={height * g} y2={height * g} stroke="rgb(255 255 255 / 0.05)" vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const h = (d.value / max) * (height - 4);
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={i * w} y={0} width={w} height={height} fill="transparent" />
              <motion.rect
                x={i * w + w * 0.18}
                width={w * 0.64}
                rx={1.2}
                initial={{ y: height, height: 0 }}
                animate={{ y: height - h, height: h }}
                transition={{ delay: i * 0.025, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                fill={color}
                opacity={hover === null || hover === i ? 0.85 : 0.35}
              />
            </g>
          );
        })}
      </svg>
      <div className="flex text-[10px] text-dim mt-1">
        {data.map((d, i) => (
          <span key={i} className="flex-1 text-center truncate">
            {data.length <= 14 || i % Math.ceil(data.length / 10) === 0 ? d.label : ''}
          </span>
        ))}
      </div>
      {hover !== null && (
        <Tip x={`${(hover + 0.5) * w}%`} y={height - (data[hover].value / max) * (height - 4)}>
          <span className="text-mist">{data[hover].sub ?? data[hover].label}</span> · {format(data[hover].value)}
        </Tip>
      )}
    </figure>
  );
}

/** Line/area chart with crosshair tooltip; optional nullable points (gaps). */
export function LineChart({ data, height = 140, min, max, format = (n) => n.toFixed(1), label }: { data: { label: string; value: number | null }[]; height?: number; min?: number; max?: number; format?: (n: number) => string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const vals = data.map((d) => d.value).filter((v): v is number => v !== null);
  const lo = min ?? Math.min(0, ...vals);
  const hi = max ?? Math.max(1, ...vals);
  const W = 300;
  const pts = data.map((d, i) => ({ x: data.length === 1 ? W / 2 : (i / (data.length - 1)) * W, y: d.value === null ? null : height - 6 - ((d.value - lo) / (hi - lo || 1)) * (height - 12) }));
  const segs: string[] = [];
  let cur = '';
  for (const p of pts) {
    if (p.y === null) {
      if (cur) segs.push(cur);
      cur = '';
    } else cur += `${cur ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }
  if (cur) segs.push(cur);
  return (
    <figure className="relative" aria-label={label}>
      <svg
        viewBox={`0 0 ${W} ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
        role="img"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover(Math.round(((e.clientX - r.left) / r.width) * (data.length - 1)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        <title>{label}</title>
        <defs>
          <linearGradient id="nx-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--nx-accent)" stopOpacity="0.3" />
            <stop offset="1" stopColor="var(--nx-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {segs.map((d, i) => (
          <g key={i}>
            <path d={`${d}L${d.split('L').pop()!.split(',')[0].replace('M', '')},${height}L${d.slice(1).split(',')[0]},${height}Z`} fill="url(#nx-area)" />
            <motion.path d={d} fill="none" stroke="var(--nx-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} />
          </g>
        ))}
        {hover !== null && pts[hover] && (
          <>
            <line x1={pts[hover].x} x2={pts[hover].x} y1={0} y2={height} stroke="rgb(255 255 255 / 0.2)" strokeDasharray="2 3" />
            {pts[hover].y !== null && <circle cx={pts[hover].x} cy={pts[hover].y!} r={4} fill="var(--nx-accent)" stroke="#070a12" strokeWidth={2} />}
          </>
        )}
      </svg>
      {hover !== null && data[hover] && (
        <Tip x={`${(pts[hover].x / W) * 100}%`} y={pts[hover].y ?? height / 2}>
          <span className="text-mist">{data[hover].label}</span> · {data[hover].value === null ? 'no data' : format(data[hover].value!)}
        </Tip>
      )}
    </figure>
  );
}

/** Donut for part-to-whole with a legend (identity never by color alone). */
export function Donut({ data, size = 150, format = (n) => String(n), label, center }: { data: { label: string; value: number }[]; size?: number; format?: (n: number) => string; label: string; center?: ReactNode }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((a, b) => a + b.value, 0) || 1;
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const gap = data.length > 1 ? 2 : 0;
  return (
    <figure className="flex flex-wrap items-center gap-5" aria-label={label}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" role="img">
          <title>{label}</title>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.05)" strokeWidth={12} />
          {data.map((d, i) => {
            const len = (d.value / total) * c;
            const off = acc;
            acc += len;
            return (
              <motion.circle
                key={d.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={SERIES[i % SERIES.length]}
                strokeWidth={hover === i ? 15 : 12}
                strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
                initial={{ strokeDashoffset: 0, opacity: 0 }}
                animate={{ strokeDashoffset: -off, opacity: 1 }}
                transition={{ duration: 0.9, delay: i * 0.06 }}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center text-sm pointer-events-none">
          {hover !== null ? (
            <div>
              <div className="text-mist text-[11px]">{data[hover].label}</div>
              <div className="text-white">{format(data[hover].value)}</div>
              <div className="text-dim text-[11px]">{Math.round((data[hover].value / total) * 100)}%</div>
            </div>
          ) : (
            center
          )}
        </div>
      </div>
      <ul className="space-y-1 text-xs min-w-32">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <span className="size-2.5 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} />
            <span className="text-silver flex-1">{d.label}</span>
            <span className="text-mist tabular-nums">{format(d.value)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** Two-series grouped bars (e.g. income vs expense per month), legend included. */
export function PairBars({ data, series, height = 160, format = (n) => String(n), label }: { data: { label: string; a: number; b: number }[]; series: [string, string]; height?: number; format?: (n: number) => string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  const w = 100 / Math.max(1, data.length);
  return (
    <figure className="relative" aria-label={label}>
      <div className="flex gap-4 text-xs text-mist mb-2">
        {series.map((s, i) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: SERIES[i] }} />
            {s}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img">
        <title>{label}</title>
        {data.map((d, i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <rect x={i * w} y={0} width={w} height={height} fill="transparent" />
            {[d.a, d.b].map((v, j) => {
              const h = (v / max) * (height - 4);
              return (
                <motion.rect
                  key={j}
                  x={i * w + w * 0.16 + j * (w * 0.34)}
                  width={w * 0.3}
                  rx={1}
                  fill={SERIES[j]}
                  opacity={hover === null || hover === i ? 0.9 : 0.4}
                  initial={{ y: height, height: 0 }}
                  animate={{ y: height - h, height: h }}
                  transition={{ duration: 0.7, delay: i * 0.04 }}
                />
              );
            })}
          </g>
        ))}
      </svg>
      <div className="flex text-[10px] text-dim mt-1">
        {data.map((d, i) => (
          <span key={i} className="flex-1 text-center">
            {d.label}
          </span>
        ))}
      </div>
      {hover !== null && (
        <Tip x={`${(hover + 0.5) * w}%`} y={20}>
          {data[hover].label} · {series[0]} {format(data[hover].a)} · {series[1]} {format(data[hover].b)}
        </Tip>
      )}
    </figure>
  );
}

/** GitHub-style activity strip for habits (one cell per day). */
export function HeatStrip({ days, color = 'var(--nx-accent)' }: { days: { date: string; done: boolean }[]; color?: string }) {
  return (
    <div className="flex gap-[3px]" role="img" aria-label={`${days.filter((d) => d.done).length} of ${days.length} days completed`}>
      {days.map((d) => (
        <span key={d.date} title={`${d.date}${d.done ? ' ✓' : ''}`} className="size-2.5 rounded-[3px]" style={{ background: d.done ? color : 'rgb(255 255 255 / 0.06)', boxShadow: d.done ? `0 0 6px ${color}` : undefined }} />
      ))}
    </div>
  );
}
