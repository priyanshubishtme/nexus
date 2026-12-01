/**
 * Global command palette = NEXUS Intelligence console.
 * Type or speak a command; the deterministic engine executes it locally.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, MicOff, CornerDownLeft, Search, Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useApp, MODULES, navigate } from '../lib/store.ts';
import { run, type Reply } from '../lib/assistant/execute.ts';
import { listen, micAnalyser, speechSupported, speak, type Listening } from '../lib/speech.ts';
import { sfx } from '../lib/sound.ts';
import { MODULE_ICONS } from './Shell.tsx';
import { CoreFallback } from './Core3D.tsx';
import { cx } from './ui.tsx';

const SUGGESTIONS = ["open today's journal", 'brief me', 'show my weekly progress', 'create a new mission', 'activate focus mode', 'start focus 25 minutes', 'system status', 'help'];
const VOICE_CONSENT = 'nexus.voiceConsent';

function Waveform({ analyser, active }: { analyser: AnalyserNode | null; active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const data = new Uint8Array(128);
    let raf = 0;
    let t = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      t += 0.05;
      const w = (c.width = c.clientWidth * 2);
      const h = (c.height = c.clientHeight * 2);
      ctx.clearRect(0, 0, w, h);
      if (analyser) analyser.getByteFrequencyData(data);
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--nx-accent').trim() || '#22d3ee';
      const bars = 48;
      for (let i = 0; i < bars; i++) {
        const v = analyser ? data[Math.floor((i / bars) * 64)] / 255 : active ? 0.15 + 0.1 * Math.sin(t + i * 0.4) : 0.04 + 0.03 * Math.sin(t * 0.6 + i * 0.3);
        const bh = Math.max(2, v * h * 0.9);
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.35 + v * 0.65;
        ctx.fillRect((i / bars) * w + 2, (h - bh) / 2, w / bars - 4, bh);
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [analyser, active]);
  return <canvas ref={ref} className="w-full h-10" aria-hidden />;
}

export function CommandPalette() {
  const open = useApp((s) => s.paletteOpen);
  const seed = useApp((s) => s.paletteSeed);
  const [input, setInput] = useState('');
  const [log, setLog] = useState<{ q: string; r: Reply }[]>([]);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const [listening, setListening] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [consentAsk, setConsentAsk] = useState(false);
  const rec = useRef<Listening | null>(null);
  const mic = useRef<{ stop: () => void } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const matches = input.trim()
    ? [
        ...MODULES.filter((m) => m.label.toLowerCase().includes(input.toLowerCase().replace(/^(open|go to) /, ''))).map((m) => ({ kind: 'module' as const, label: m.label, value: `open ${m.label}`, id: m.id })),
        ...SUGGESTIONS.filter((s) => s.includes(input.toLowerCase()) && s !== input.toLowerCase()).map((s) => ({ kind: 'cmd' as const, label: s, value: s, id: s })),
      ].slice(0, 6)
    : SUGGESTIONS.slice(0, 6).map((s) => ({ kind: 'cmd' as const, label: s, value: s, id: s }));

  useEffect(() => {
    if (!open) {
      stopVoice();
      return;
    }
    sfx.open();
    if (seed === '\u0000voice') {
      setInput('');
      setTimeout(() => void startVoice(), 50);
    } else setInput(seed);
    setTimeout(() => inputRef.current?.focus(), 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, seed]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [log]);

  async function submit(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setInput('');
    try {
      const r = await run(q);
      setLog((l) => [...l.slice(-20), { q, r }]);
      (r.ok ? sfx.success : sfx.error)();
      speak(r.text);
      if (r.intent.type === 'navigate' || r.intent.type === 'journal.open' || r.intent.type === 'lock' || (r.intent.type === 'focus.mode' && r.intent.on)) {
        setTimeout(() => useApp.getState().closePalette(), 650);
      }
    } catch (e) {
      setLog((l) => [...l, { q, r: { intent: { type: 'unknown', text: q }, text: `Command failed: ${(e as Error).message}`, ok: false } }]);
      sfx.error();
    } finally {
      setBusy(false);
    }
  }

  async function startVoice() {
    if (!speechSupported()) {
      useApp.getState().toast('Voice commands are not supported in this browser. Use Chrome, Edge or Safari.', 'error');
      return;
    }
    if (localStorage.getItem(VOICE_CONSENT) !== '1') {
      setConsentAsk(true);
      return;
    }
    setListening(true);
    sfx.open();
    const m = await micAnalyser();
    mic.current = m;
    setAnalyser(m?.analyser ?? null);
    const level = () => {
      if (!m) return;
      const d = new Uint8Array(64);
      m.analyser.getByteFrequencyData(d);
      useApp.setState({ coreActivity: Math.min(3, (d.reduce((a, b) => a + b, 0) / d.length / 255) * 6) });
      if (mic.current === m) requestAnimationFrame(level);
    };
    level();
    rec.current = listen({
      onText: (t, final) => {
        setInput(t);
        if (final) {
          stopVoice();
          void submit(t);
        }
      },
      onEnd: () => stopVoice(),
      onError: (msg) => {
        useApp.getState().toast(msg, 'error');
        stopVoice();
      },
    });
  }

  function stopVoice() {
    rec.current?.stop();
    rec.current = null;
    mic.current?.stop();
    mic.current = null;
    setAnalyser(null);
    setListening(false);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[55] flex items-start justify-center pt-[8vh] px-3 bg-void/60 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && useApp.getState().closePalette()}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="NEXUS Intelligence command palette"
            initial={{ y: -20, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -10, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="w-full max-w-2xl glass holo-edge pod bg-obsidian/85 overflow-hidden"
            onKeyDown={(e) => {
              if (e.key === 'Escape') useApp.getState().closePalette();
            }}
          >
            <div className="flex items-center gap-3 px-5 pt-4">
              <div className="relative size-10 shrink-0">
                <div className="absolute inset-0 scale-[0.45] origin-top-left">
                  <CoreFallback size={88} />
                </div>
              </div>
              <div className="flex-1">
                <div className="font-display text-xs tracking-[0.3em] text-white">NEXUS INTELLIGENCE</div>
                <div className="text-[11px] text-dim">Local deterministic command engine · no AI model · nothing leaves this device</div>
              </div>
              <button onClick={() => void submit('help')} className="text-mist hover:text-white p-1" aria-label="Show commands">
                <Info size={16} />
              </button>
            </div>

            {log.length > 0 && (
              <div ref={scroller} className="max-h-[42vh] overflow-y-auto px-5 pt-4 space-y-4">
                {log.map((entry, i) => (
                  <div key={i} className="space-y-2">
                    <div className="text-right">
                      <span className="inline-block rounded-2xl rounded-br-sm bg-white/6 px-3 py-1.5 text-sm text-silver">{entry.q}</span>
                    </div>
                    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cx('text-sm border-l-2 pl-3', entry.r.ok ? 'border-accent text-white' : 'border-warn text-silver')}>
                      {entry.r.text}
                      {entry.r.items && (
                        <ul className="mt-2 space-y-1">
                          {entry.r.items.map((it, j) => (
                            <li key={j}>
                              {it.go ? (
                                <button
                                  className="w-full text-left rounded-lg px-2 py-1.5 hover:bg-accent/10 focus:bg-accent/10"
                                  onClick={() => {
                                    it.go!();
                                    if (!it.label.startsWith('Search')) useApp.getState().closePalette();
                                  }}
                                >
                                  <span className="text-white">{it.label}</span>
                                  {it.sub && <span className="block text-xs text-mist truncate">{it.sub}</span>}
                                </button>
                              ) : (
                                <div className="px-2 py-1">
                                  <span className="text-accent text-xs uppercase tracking-wider">{it.label}</span>
                                  {it.sub && <span className="block text-xs text-mist">{it.sub}</span>}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </motion.div>
                  </div>
                ))}
              </div>
            )}

            <form
              className="p-4"
              onSubmit={(e) => {
                e.preventDefault();
                const pick = matches[sel];
                void submit(sel > 0 && pick ? pick.value : input || pick?.value || '');
              }}
            >
              <div className="flex items-center gap-2 rounded-2xl bg-void/60 border border-white/8 focus-within:border-accent/50 px-3">
                <Search size={16} className="text-dim" />
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    setSel(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setSel((s) => Math.min(matches.length - 1, s + 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setSel((s) => Math.max(0, s - 1));
                    } else if (e.key === 'Tab' && matches[sel]) {
                      e.preventDefault();
                      setInput(matches[sel].value);
                    }
                  }}
                  placeholder={listening ? 'Listening…' : 'Type a command or search — e.g. “create a mission ship v1 by friday”'}
                  aria-label="Command"
                  className="flex-1 bg-transparent py-3.5 outline-none text-white placeholder:text-dim"
                  autoComplete="off"
                  spellCheck={false}
                />
                <button type="button" onClick={() => (listening ? stopVoice() : void startVoice())} aria-label={listening ? 'Stop listening' : 'Voice command'} className={cx('p-2 rounded-full', listening ? 'text-accent bg-accent/15' : 'text-mist hover:text-white')}>
                  {listening ? <MicOff size={16} /> : <Mic size={16} />}
                </button>
                <button type="submit" aria-label="Run" className="p-2 text-mist hover:text-white" disabled={busy}>
                  <CornerDownLeft size={16} />
                </button>
              </div>
              {(listening || busy) && <Waveform analyser={analyser} active={busy} />}
              {consentAsk && (
                <div className="mt-3 rounded-xl border border-warn/40 bg-warn/5 p-3 text-xs text-silver">
                  <p>
                    Voice uses your browser's built-in speech recognition. In Chrome and Edge, audio is sent to Google/Microsoft servers to be transcribed; Safari may process it on-device. NEXUS itself never stores or uploads audio. Only the transcript is interpreted, locally.
                  </p>
                  <div className="flex gap-2 mt-2">
                    <button
                      type="button"
                      className="px-3 py-1 rounded-full border border-accent/50 text-white"
                      onClick={() => {
                        localStorage.setItem(VOICE_CONSENT, '1');
                        setConsentAsk(false);
                        void startVoice();
                      }}
                    >
                      I understand, enable voice
                    </button>
                    <button type="button" className="px-3 py-1 text-mist" onClick={() => setConsentAsk(false)}>
                      Not now
                    </button>
                  </div>
                </div>
              )}
              <ul className="mt-2 space-y-0.5" role="listbox" aria-label="Suggestions">
                {matches.map((m, i) => {
                  const Icon = m.kind === 'module' ? MODULE_ICONS[m.id as keyof typeof MODULE_ICONS] : CornerDownLeft;
                  return (
                    <li key={m.kind + m.id} role="option" aria-selected={i === sel}>
                      <button
                        type="button"
                        onMouseEnter={() => setSel(i)}
                        onClick={() => {
                          if (m.kind === 'module') {
                            navigate(m.id as never);
                            useApp.getState().closePalette();
                          } else void submit(m.value);
                        }}
                        className={cx('w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-left', i === sel ? 'bg-accent/10 text-white' : 'text-mist')}
                      >
                        <Icon size={14} className="shrink-0" />
                        <span className="flex-1">{m.label}</span>
                        {m.kind === 'module' && <span className="text-[10px] font-mono text-dim">MODULE</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
