import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react';
import { visualModes, type Settings as S, type VisualMode } from '@shared/schemas.ts';
import { useApp } from '../lib/store';
import { Button, Field, ModuleHeader, Panel, Select, cx } from '../components/ui';
import { SHORTCUTS } from '../components/Shell';
import { sfx } from '../lib/sound';
import { synthesisSupported, voices } from '../lib/speech';

const MODE_INFO: Record<VisualMode, string> = {
  nexus: 'Full cinematic interface: glow, depth, motion.',
  stealth: 'Dark, low-contrast, minimal light emission.',
  focus: 'Distraction-free, reduced chrome and motion.',
  hologram: 'Translucent holographic panels and scanlines.',
  zen: 'Calm, soft palette with slow ambient motion.',
};
const SWATCHES = ['#22d3ee', '#a78bfa', '#34d399', '#f472b6', '#fbbf24', '#f87171', '#60a5fa', '#e5e7eb'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CNY', 'CAD', 'AUD', 'CHF', 'SGD', 'AED', 'BRL', 'MXN', 'ZAR', 'KRW', 'SEK', 'NOK', 'NZD'];

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center justify-between py-1.5 text-sm text-silver">
      <span>{label}</span>
      <span className={cx('relative h-5 w-9 rounded-full border transition-colors', on ? 'border-accent/60 bg-accent/30' : 'border-white/15 bg-white/5')}>
        <span className={cx('absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-all', on ? 'left-[18px]' : 'left-0.5')} />
      </span>
    </button>
  );
}

function Range({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <Field label={`${label} · ${fmt ? fmt(value) : value}`}>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--nx-accent)]" />
    </Field>
  );
}

function Num({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return (
    <Field label={label} hint={`${min}–${max}`}>
      <input
        type="number"
        className="nx-input"
        min={min}
        max={max}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          const n = Math.round(Number(v));
          if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
          else setV(String(value));
        }}
      />
    </Field>
  );
}

function ColorPick({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex flex-wrap items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-white/10 bg-transparent" />
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            onClick={() => onChange(c)}
            className={cx('h-6 w-6 rounded-full border-2', value.toLowerCase() === c ? 'border-white' : 'border-transparent')}
            style={{ background: c }}
          />
        ))}
      </div>
    </Field>
  );
}

export default function Settings() {
  const { settings: s, updateSettings, setMode } = useApp();
  const set = (p: Partial<S>) => void updateSettings(p);
  const [vs, setVs] = useState<SpeechSynthesisVoice[]>(voices());
  useEffect(() => {
    if (!synthesisSupported()) return;
    const f = () => setVs(voices());
    f();
    speechSynthesis.addEventListener('voiceschanged', f);
    return () => speechSynthesis.removeEventListener('voiceschanged', f);
  }, []);

  // Debounce colour drags so we don't PUT on every pixel.
  const [colors, setColors] = useState({ accent: s.accent, secondary: s.secondary });
  useEffect(() => setColors({ accent: s.accent, secondary: s.secondary }), [s.accent, s.secondary]);
  useEffect(() => {
    if (colors.accent === s.accent && colors.secondary === s.secondary) return;
    const t = setTimeout(() => set(colors), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colors]);

  function testVoice() {
    if (!synthesisSupported()) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance('NEXUS voice systems online.');
    const v = vs.find((x) => x.name === s.voiceName);
    if (v) u.voice = v;
    u.rate = s.voiceRate;
    u.pitch = s.voicePitch;
    speechSynthesis.speak(u);
  }

  function moveWidget(i: number, d: -1 | 1) {
    const w = [...s.widgets];
    const j = i + d;
    if (j < 0 || j >= w.length) return;
    [w[i], w[j]] = [w[j], w[i]];
    set({ widgets: w });
  }

  return (
    <div className="space-y-5">
      <ModuleHeader code="SY" title="Personalization" subtitle="Tune the look, sound and behaviour of NEXUS. Changes save instantly." />

      <Panel title="Visual mode">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {visualModes.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => void setMode(m)}
              className={cx(
                'rounded-xl border p-4 text-left transition-colors',
                s.mode === m ? 'border-accent/70 bg-accent/10 shadow-[0_0_24px_-8px_var(--nx-accent)]' : 'border-white/10 hover:border-white/25',
              )}
            >
              <div className="font-display text-sm uppercase tracking-[0.2em] text-white">{m}</div>
              <div className="mt-1 text-xs text-mist">{MODE_INFO[m]}</div>
            </button>
          ))}
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Appearance">
          <div className="space-y-4">
            <ColorPick label="Accent" value={colors.accent} onChange={(accent) => setColors((c) => ({ ...c, accent }))} />
            <ColorPick label="Secondary" value={colors.secondary} onChange={(secondary) => setColors((c) => ({ ...c, secondary }))} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Animation"><Select options={['off', 'subtle', 'full']} value={s.animation} onChange={(e) => set({ animation: e.target.value as S['animation'] })} /></Field>
              <Field label="Performance"><Select options={['auto', 'high', 'low']} value={s.performance} onChange={(e) => set({ performance: e.target.value as S['performance'] })} /></Field>
              <Field label="Background"><Select options={['nebula', 'grid', 'void', 'aurora']} value={s.background} onChange={(e) => set({ background: e.target.value as S['background'] })} /></Field>
              <Field label="Font">
                <Select
                  options={[{ value: 'space', label: 'Space Grotesk' }, { value: 'inter', label: 'Inter' }, { value: 'orbitron', label: 'Orbitron' }, { value: 'mono', label: 'Monospace' }]}
                  value={s.font}
                  onChange={(e) => set({ font: e.target.value as S['font'] })}
                />
              </Field>
            </div>
            <Range label="Lighting" value={s.lighting} min={0} max={1} step={0.05} onChange={(lighting) => set({ lighting })} fmt={(v) => `${Math.round(v * 100)}%`} />
            <Range label="Text scale" value={s.textScale} min={0.85} max={1.3} step={0.05} onChange={(textScale) => set({ textScale })} fmt={(v) => `${Math.round(v * 100)}%`} />
          </div>
        </Panel>

        <div className="space-y-5">
          <Panel title="Sound">
            <Toggle label="Interface sounds" on={s.sound} onChange={(sound) => set({ sound })} />
            <Range label="Volume" value={s.volume} min={0} max={1} step={0.05} onChange={(volume) => set({ volume })} fmt={(v) => `${Math.round(v * 100)}%`} />
            <Button size="sm" onClick={() => sfx.success()}>Test sound</Button>
          </Panel>

          <Panel title="Assistant voice">
            {!synthesisSupported() && <p className="text-xs text-dim">Speech synthesis is not supported in this browser.</p>}
            <Toggle label="Spoken replies" on={s.voiceReplies} onChange={(voiceReplies) => set({ voiceReplies })} />
            <Field label="Voice">
              <Select
                options={[{ value: '', label: 'System default' }, ...vs.map((v) => ({ value: v.name, label: `${v.name} (${v.lang})` }))]}
                value={s.voiceName}
                onChange={(e) => set({ voiceName: e.target.value })}
              />
            </Field>
            <Range label="Rate" value={s.voiceRate} min={0.5} max={2} step={0.05} onChange={(voiceRate) => set({ voiceRate })} />
            <Range label="Pitch" value={s.voicePitch} min={0} max={2} step={0.05} onChange={(voicePitch) => set({ voicePitch })} />
            <Button size="sm" onClick={testVoice} disabled={!synthesisSupported()}>Test voice</Button>
          </Panel>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Behaviour & security">
          <Toggle label="Skip boot sequence" on={s.skipBoot} onChange={(skipBoot) => set({ skipBoot })} />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Num label="Auto-lock system (min)" value={s.autoLockMinutes} min={1} max={240} onChange={(autoLockMinutes) => set({ autoLockMinutes })} />
            <Num label="Vault lock (min)" value={s.vaultLockMinutes} min={1} max={60} onChange={(vaultLockMinutes) => set({ vaultLockMinutes })} />
            <Num label="Clipboard clear (s)" value={s.clipboardClearSeconds} min={5} max={300} onChange={(clipboardClearSeconds) => set({ clipboardClearSeconds })} />
            <Num label="Reading goal (books/yr)" value={s.readingGoal} min={0} max={1000} onChange={(readingGoal) => set({ readingGoal })} />
            <Field label="Currency">
              <Select options={CURRENCIES.includes(s.currency) ? CURRENCIES : [s.currency, ...CURRENCIES]} value={s.currency} onChange={(e) => set({ currency: e.target.value })} />
            </Field>
          </div>
        </Panel>

        <Panel title="Dashboard layout">
          <ul className="space-y-1.5">
            {s.widgets.map((w, i) => (
              <li key={w.id} className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-1.5">
                <span className={cx('flex-1 text-sm capitalize', w.visible ? 'text-white' : 'text-dim line-through')}>{w.id}</span>
                <Button size="sm" variant="subtle" aria-label={w.visible ? 'Hide' : 'Show'} onClick={() => set({ widgets: s.widgets.map((x) => (x.id === w.id ? { ...x, visible: !x.visible } : x)) })}>
                  {w.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </Button>
                <Button size="sm" variant="subtle" aria-label="Move up" disabled={i === 0} onClick={() => moveWidget(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                <Button size="sm" variant="subtle" aria-label="Move down" disabled={i === s.widgets.length - 1} onClick={() => moveWidget(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Keyboard shortcuts">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {SHORTCUTS.map(([k, d]) => (
            <div key={k} className="flex items-center justify-between gap-3 border-b border-white/5 py-1">
              <dt className="text-sm text-silver">{d}</dt>
              <dd><kbd className="rounded border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-xs text-white">{k}</kbd></dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}
