/** Operating-system chrome: dock, radial menu, toasts, focus HUD, top status bar and keyboard shortcuts. */
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'framer-motion';
import {
  Hexagon,
  Fingerprint,
  BookOpen,
  ShieldCheck,
  Target,
  FlaskConical,
  Network,
  LineChart,
  Sparkles,
  TrendingUp,
  Lightbulb,
  SlidersHorizontal,
  Cpu,
  Lock,
  Command,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MODULES, navigate, useApp, useMotion, type ModuleId } from '../lib/store.ts';
import { useFocus, fmtClock } from '../lib/focus.ts';
import { sfx } from '../lib/sound.ts';
import { post } from '../lib/api.ts';
import { cx } from './ui.tsx';

export const MODULE_ICONS: Record<ModuleId, LucideIcon> = {
  command: Hexagon,
  identity: Fingerprint,
  mind: BookOpen,
  vault: ShieldCheck,
  missions: Target,
  projects: FlaskConical,
  knowledge: Network,
  finance: LineChart,
  memories: Sparkles,
  evolution: TrendingUp,
  ideas: Lightbulb,
  settings: SlidersHorizontal,
  system: Cpu,
};

export async function lockSystem() {
  sfx.lock();
  try {
    await post('/auth/lock', {});
  } finally {
    useApp.getState().setSession('locked');
  }
}

/* ------------------------------------------------------------ dock (magnifying, expandable) */

function DockItem({ id, label, mouseX, active, expanded }: { id: ModuleId; label: string; mouseX: MotionValue<number>; active: boolean; expanded: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const Icon = MODULE_ICONS[id];
  const dist = useTransform(mouseX, (x) => {
    const r = ref.current?.getBoundingClientRect();
    return r ? x - (r.left + r.width / 2) : 9999;
  });
  const sizeRaw = useTransform(dist, [-140, 0, 140], [40, 58, 40]);
  const size = useSpring(sizeRaw, { stiffness: 320, damping: 22 });
  return (
    <motion.button
      ref={ref}
      style={{ width: size, height: size }}
      onClick={() => {
        sfx.click();
        navigate(id);
      }}
      onMouseEnter={() => sfx.hover()}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={cx('relative grid place-items-center rounded-2xl shrink-0 transition-colors group', active ? 'text-white bg-accent/15' : 'text-mist hover:text-white hover:bg-white/5')}
    >
      <Icon size={18} strokeWidth={1.6} />
      {active && <motion.span layoutId="dock-dot" className="absolute -bottom-1 size-1 rounded-full bg-accent shadow-[0_0_8px_var(--nx-accent)]" />}
      <span className={cx('pointer-events-none absolute -top-9 whitespace-nowrap rounded-md glass bg-obsidian/90 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity', expanded ? 'group-hover:opacity-100 group-focus-visible:opacity-100' : 'group-hover:opacity-100')}>
        {label}
      </span>
    </motion.button>
  );
}

export function Dock() {
  const route = useApp((s) => s.route);
  const focusMode = useApp((s) => s.focusMode);
  const mouseX = useMotionValue(Infinity);
  const [expanded, setExpanded] = useState(true);
  if (focusMode) return null;
  return (
    <nav aria-label="Modules" className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1rem)]">
      <motion.div
        layout
        onMouseMove={(e) => mouseX.set(e.clientX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        className="glass holo-edge rounded-[22px] px-2 py-1.5 flex items-end gap-1 overflow-x-auto bg-obsidian/90"
      >
        <AnimatePresence initial={false}>
          {(expanded ? MODULES : MODULES.filter((m) => m.id === route.module || m.id === 'command')).map((m) => (
            <motion.div key={m.id} layout initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}>
              <DockItem id={m.id} label={`${m.label}  ·  Alt+${m.key}`} mouseX={mouseX} active={route.module === m.id} expanded={expanded} />
            </motion.div>
          ))}
        </AnimatePresence>
        <span className="w-px self-stretch bg-white/10 mx-1" />
        <button aria-label="Open command palette (Ctrl+K)" title="Command palette · Ctrl+K" onClick={() => useApp.getState().openPalette()} className="size-10 grid place-items-center rounded-2xl text-accent hover:bg-accent/10 shrink-0">
          <Command size={18} />
        </button>
        <button aria-label={expanded ? 'Collapse dock' : 'Expand dock'} onClick={() => setExpanded(!expanded)} className="size-10 grid place-items-center rounded-2xl text-mist hover:text-white shrink-0 font-mono text-xs">
          {expanded ? '‹›' : '···'}
        </button>
      </motion.div>
    </nav>
  );
}

/* ------------------------------------------------------------ radial command menu */

export function RadialMenu() {
  const open = useApp((s) => s.radialOpen);
  const [origin, setOrigin] = useState({ x: innerWidth / 2, y: innerHeight / 2 });
  const [hover, setHover] = useState<number | null>(null);
  const items = MODULES.filter((m) => m.id !== 'settings' && m.id !== 'system');
  useEffect(() => {
    if (open) setOrigin((o) => ({ x: Math.min(Math.max(o.x, 190), innerWidth - 190), y: Math.min(Math.max(o.y, 190), innerHeight - 190) }));
  }, [open]);
  useEffect(() => {
    const onCtx = (e: MouseEvent) => {
      // Shift + right-click opens the radial menu without hijacking the normal context menu.
      if (!e.shiftKey) return;
      e.preventDefault();
      setOrigin({ x: e.clientX, y: e.clientY });
      useApp.getState().setRadial(true);
    };
    window.addEventListener('contextmenu', onCtx);
    return () => window.removeEventListener('contextmenu', onCtx);
  }, []);
  const R = 150;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 bg-void/50 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => useApp.getState().setRadial(false)} role="menu" aria-label="Radial command menu">
          <div className="absolute" style={{ left: origin.x, top: origin.y }}>
            <motion.div className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/20" style={{ width: R * 2 + 70, height: R * 2 + 70 }} initial={{ scale: 0.3 }} animate={{ scale: 1 }} exit={{ scale: 0.3 }} />
            <div className="absolute -translate-x-1/2 -translate-y-1/2 size-24 rounded-full glass grid place-items-center text-center text-[10px] uppercase tracking-widest text-mist">
              {hover !== null ? items[hover].label : 'NEXUS'}
            </div>
            {items.map((m, i) => {
              const a = (i / items.length) * Math.PI * 2 - Math.PI / 2;
              const Icon = MODULE_ICONS[m.id];
              return (
                <motion.button
                  key={m.id}
                  role="menuitem"
                  aria-label={m.label}
                  autoFocus={i === 0}
                  className="absolute -translate-x-1/2 -translate-y-1/2 size-12 rounded-full glass holo-edge grid place-items-center text-silver hover:text-white hover:bg-accent/20 focus:bg-accent/20"
                  initial={{ x: 0, y: 0, opacity: 0 }}
                  animate={{ x: Math.cos(a) * R, y: Math.sin(a) * R, opacity: 1 }}
                  exit={{ x: 0, y: 0, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 26, delay: i * 0.015 }}
                  onMouseEnter={() => {
                    setHover(i);
                    sfx.hover();
                  }}
                  onFocus={() => setHover(i)}
                  onClick={(e) => {
                    e.stopPropagation();
                    sfx.click();
                    navigate(m.id);
                    useApp.getState().setRadial(false);
                  }}
                >
                  <Icon size={18} />
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------ status bar */

export function StatusBar() {
  const route = useApp((s) => s.route);
  const sound = useApp((s) => s.settings.sound);
  const focusMode = useApp((s) => s.focusMode);
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const mod = MODULES.find((m) => m.id === route.module)!;
  return (
    <header className={cx('fixed top-0 inset-x-0 z-40 flex items-center justify-between px-4 md:px-6 py-3 pointer-events-none', focusMode && 'opacity-30 hover:opacity-100 transition-opacity')}>
      <button onClick={() => navigate('command')} className="pointer-events-auto flex items-center gap-3 group" aria-label="Command Centre">
        <span className="relative size-7 grid place-items-center">
          <span className="absolute inset-0 rounded-full border border-accent/50 nx-spin-slow" style={{ borderStyle: 'dashed' }} />
          <span className="size-2.5 rounded-full bg-accent shadow-[0_0_12px_var(--nx-accent)]" />
        </span>
        <span className="font-display text-sm tracking-[0.35em] text-white">NEXUS</span>
        <span className="hidden md:inline font-mono text-[10px] tracking-widest text-dim">/ {mod.code} {mod.label.toUpperCase()}</span>
      </button>
      <div className="pointer-events-auto flex items-center gap-1">
        <FocusChip />
        <span className="hidden sm:inline font-mono text-xs text-mist tabular-nums mr-2">{now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
        <button aria-label={sound ? 'Mute interface sounds' : 'Enable interface sounds'} onClick={() => void useApp.getState().updateSettings({ sound: !sound })} className="size-8 grid place-items-center rounded-full text-mist hover:text-white">
          {sound ? <Volume2 size={15} /> : <VolumeX size={15} />}
        </button>
        <button aria-label={focusMode ? 'Exit focus mode' : 'Full-screen focus mode (Alt+F)'} title="Focus mode · Alt+F" onClick={() => useApp.getState().setFocusMode(!focusMode)} className="size-8 grid place-items-center rounded-full text-mist hover:text-white">
          {focusMode ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button aria-label="Lock system (Alt+L)" title="Lock · Alt+L" onClick={() => void lockSystem()} className="size-8 grid place-items-center rounded-full text-mist hover:text-white">
          <Lock size={15} />
        </button>
      </div>
    </header>
  );
}

function FocusChip() {
  const f = useFocus();
  if (!f.running) return null;
  return (
    <div className="flex items-center gap-1 rounded-full glass px-2 py-1 mr-2 text-xs">
      <span className="size-1.5 rounded-full bg-accent nx-pulse" />
      <span className="font-mono tabular-nums text-white">{fmtClock(f.remainingMs)}</span>
      <span className="text-mist hidden md:inline max-w-28 truncate">{f.label}</span>
      <button aria-label={f.paused ? 'Resume focus' : 'Pause focus'} onClick={() => (f.paused ? f.resume() : f.pause())} className="p-1 text-mist hover:text-white">
        {f.paused ? <Play size={12} /> : <Pause size={12} />}
      </button>
      <button aria-label="Stop and log focus" onClick={() => void f.stop(true)} className="p-1 text-mist hover:text-white">
        <Square size={12} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------ toasts */

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="fixed top-14 right-4 z-[70] space-y-2 w-80 max-w-[calc(100vw-2rem)]" role="status" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 40, filter: 'blur(6px)' }}
            animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, x: 40 }}
            onClick={() => useApp.getState().dismissToast(t.id)}
            className={cx('glass rounded-xl px-4 py-3 text-sm cursor-pointer border-l-2 bg-obsidian/80', t.tone === 'error' ? 'border-l-danger text-danger' : t.tone === 'ok' ? 'border-l-ok text-white' : 'border-l-accent text-white')}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------ page transition */

export function PageTransition({ id, children }: { id: string; children: React.ReactNode }) {
  const m = useMotion();
  return (
    <AnimatePresence mode="wait">
      <motion.main
        key={id}
        initial={m === 'off' ? false : { opacity: 0, y: 18, filter: 'blur(10px)', scale: 0.985 }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)', scale: 1 }}
        exit={m === 'off' ? undefined : { opacity: 0, y: -10, filter: 'blur(8px)' }}
        transition={{ duration: m === 'full' ? 0.45 : 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="relative"
      >
        {m === 'full' && <motion.div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 h-24 bg-gradient-to-b from-accent/15 to-transparent" initial={{ y: '-100%' }} animate={{ y: '110vh' }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />}
        {children}
      </motion.main>
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------ keyboard shortcuts */

export const SHORTCUTS: [string, string][] = [
  ['Ctrl/⌘ + K', 'Command palette & assistant'],
  ['/', 'Global search'],
  ['Alt + 0…9, -', 'Jump to module'],
  ['Alt + ,', 'Personalization'],
  ['Alt + .', 'System & Security'],
  ['Alt + R  ·  Shift + right-click', 'Radial command menu'],
  ['Alt + F', 'Full-screen focus mode'],
  ['Alt + L', 'Lock system'],
  ['Alt + V', 'Voice command (where supported)'],
  ['Esc', 'Close overlays / exit focus mode'],
];

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const app = useApp.getState();
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName));
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (app.paletteOpen) app.closePalette();
        else app.openPalette();
        return;
      }
      if (e.key === 'Escape') {
        if (app.radialOpen) app.setRadial(false);
        else if (app.focusMode && !app.paletteOpen) app.setFocusMode(false);
        return;
      }
      if (!typing && e.key === '/' && !app.paletteOpen) {
        e.preventDefault();
        app.openPalette('search ');
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const k = e.code.startsWith('Digit') ? e.code.slice(5) : e.code === 'Minus' ? '-' : e.code === 'Comma' ? ',' : e.code === 'Period' ? '.' : e.key.toLowerCase();
        const mod = MODULES.find((m) => m.key === k);
        if (mod) {
          e.preventDefault();
          navigate(mod.id);
          app.pulse(0.8);
          return;
        }
        if (e.code === 'KeyR') {
          e.preventDefault();
          app.setRadial(!app.radialOpen);
        } else if (e.code === 'KeyF') {
          e.preventDefault();
          app.setFocusMode(!app.focusMode);
        } else if (e.code === 'KeyL') {
          e.preventDefault();
          void lockSystem();
        } else if (e.code === 'KeyV') {
          e.preventDefault();
          app.openPalette('\u0000voice');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    const onFs = () => {
      if (!document.fullscreenElement && useApp.getState().focusMode) useApp.setState({ focusMode: false });
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, []);
}

/** Lock automatically after inactivity (settings.autoLockMinutes). */
export function useAutoLock() {
  const minutes = useApp((s) => s.settings.autoLockMinutes);
  useEffect(() => {
    let last = Date.now();
    const bump = () => (last = Date.now());
    const events = ['pointermove', 'keydown', 'pointerdown', 'wheel', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));
    const t = setInterval(() => {
      if (useApp.getState().session === 'ready' && Date.now() - last > minutes * 60_000) void lockSystem();
    }, 10_000);
    return () => {
      clearInterval(t);
      events.forEach((ev) => window.removeEventListener(ev, bump));
    };
  }, [minutes]);
}

/** Fires browser notifications / toasts for reminders that come due while NEXUS is open. */
export function useReminderWatcher(reminders: { id: string; text: string; dueAt: string | null; done: boolean }[]) {
  const fired = useRef(new Set<string>());
  useEffect(() => {
    const check = () => {
      const now = Date.now();
      for (const r of reminders) {
        if (r.done || !r.dueAt || fired.current.has(r.id)) continue;
        const due = Date.parse(r.dueAt);
        if (due <= now && now - due < 12 * 3600_000) {
          fired.current.add(r.id);
          useApp.getState().toast(`Reminder: ${r.text}`, 'info');
          sfx.open();
          if ('Notification' in window && Notification.permission === 'granted') new Notification('NEXUS reminder', { body: r.text });
        }
      }
    };
    check();
    const t = setInterval(check, 20_000);
    return () => clearInterval(t);
  }, [reminders]);
}
