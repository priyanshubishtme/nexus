/**
 * Cinematic boot sequence → authentication → "Welcome back, Architect."
 * Diagnostics shown during boot are real environment checks, not decoration.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { Fingerprint, KeyRound, Lock, Terminal } from 'lucide-react';
import { Core3D } from '../components/Core3D.tsx';
import { Button } from '../components/ui.tsx';
import { post, get, setCsrf, ApiError } from '../lib/api.ts';
import { useApp, useMotion } from '../lib/store.ts';
import { sfx } from '../lib/sound.ts';

interface Check {
  label: string;
  run: () => Promise<boolean | string>;
}

const CHECKS: Check[] = [
  { label: 'Initializing NEXUS Core', run: async () => (await get<{ ok: boolean }>('/health')).ok },
  { label: 'Establishing Secure Environment', run: async () => (window.isSecureContext && !!crypto.subtle ? true : 'insecure context — Web Crypto unavailable') },
  { label: 'Verifying cryptographic engine', run: async () => !!(await crypto.subtle.digest('SHA-256', new Uint8Array([1]))) },
  {
    label: 'Probing graphics pipeline',
    run: async () => {
      const c = document.createElement('canvas');
      return c.getContext('webgl2') || c.getContext('webgl') ? true : 'WebGL unavailable — 2D fallback';
    },
  },
  { label: 'Loading Personal Systems', run: async () => typeof indexedDB !== 'undefined' || 'limited storage' },
];

function Scanner() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      <div className="nx-scan-beam absolute inset-x-0 h-40 bg-gradient-to-b from-transparent via-accent/10 to-transparent" />
      <div className="absolute inset-0 scanlines opacity-60" />
      {[...Array(4)].map((_, i) => (
        <div key={i} className="absolute size-6 border-accent/60" style={{ [i < 2 ? 'top' : 'bottom']: 24, [i % 2 ? 'right' : 'left']: 24, borderTopWidth: i < 2 ? 1 : 0, borderBottomWidth: i >= 2 ? 1 : 0, borderLeftWidth: i % 2 ? 0 : 1, borderRightWidth: i % 2 ? 1 : 0 }} />
      ))}
    </div>
  );
}

export function BootScreen({ onDone }: { onDone: () => void }) {
  const session = useApp((s) => s.session);
  const skipBoot = useApp((s) => s.settings.skipBoot);
  const m = useMotion();
  const [lines, setLines] = useState<{ label: string; result: boolean | string | null }[]>([]);
  const [phase, setPhase] = useState<'diag' | 'auth' | 'welcome'>(skipBoot ? 'auth' : 'diag');

  useEffect(() => {
    if (phase !== 'diag') return;
    let cancelled = false;
    sfx.boot();
    setLines([]);
    (async () => {
      for (const c of CHECKS) {
        if (cancelled) return;
        setLines((l) => [...l, { label: c.label, result: null }]);
        await new Promise((r) => setTimeout(r, m === 'off' ? 60 : 380));
        let result: boolean | string;
        try {
          result = await c.run();
        } catch {
          result = 'failed';
        }
        if (cancelled) return;
        setLines((l) => l.map((x) => (x.label === c.label ? { ...x, result } : x)));
      }
      await new Promise((r) => setTimeout(r, 300));
      if (!cancelled) setPhase('auth');
    })();
    const skip = (e: KeyboardEvent) => e.key === 'Escape' && setPhase('auth');
    window.addEventListener('keydown', skip);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', skip);
    };
  }, [phase, m]);

  // Already-authenticated reloads skip straight past the login form.
  useEffect(() => {
    if (phase === 'auth' && session === 'ready') setPhase('welcome');
  }, [phase, session]);

  useEffect(() => {
    if (phase !== 'welcome') return;
    sfx.success();
    const t = setTimeout(onDone, m === 'off' ? 600 : 2300);
    return () => clearTimeout(t);
  }, [phase, onDone, m]);

  return (
    <div className="fixed inset-0 z-[80] bg-void overflow-hidden">
      <Scanner />
      <div className="relative h-full grid lg:grid-cols-2 items-center gap-6 px-6 md:px-16">
        <motion.div className="relative" initial={{ opacity: 0, scale: 0.6, filter: 'blur(20px)' }} animate={phase === 'welcome' ? { opacity: 1, scale: 1.25, filter: 'blur(0px)' } : { opacity: 1, scale: 1, filter: 'blur(0px)' }} transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}>
          <Core3D size={Math.min(520, innerHeight * 0.55)} />
          <div className="absolute inset-x-0 bottom-0 text-center">
            <div className="font-display text-3xl md:text-5xl tracking-[0.45em] text-white text-glow">NEXUS</div>
            <div className="text-xs tracking-[0.4em] text-mist mt-2">MY MIND · MY WORLD · MY SYSTEM</div>
          </div>
        </motion.div>

        <div className="max-w-md w-full mx-auto lg:mx-0">
          <AnimatePresence mode="wait">
            {phase === 'diag' && (
              <motion.div key="diag" exit={{ opacity: 0, y: -10 }} className="font-mono text-sm space-y-2">
                {lines.map((l) => (
                  <motion.div key={l.label} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3">
                    <span className={l.result === null ? 'text-accent nx-pulse' : l.result === true ? 'text-ok' : 'text-warn'}>{l.result === null ? '◌' : l.result === true ? '●' : '▲'}</span>
                    <span className="text-silver">{l.label}…</span>
                    <span className="ml-auto text-xs text-dim">{l.result === null ? '' : l.result === true ? 'OK' : String(l.result)}</span>
                  </motion.div>
                ))}
                <button className="mt-6 text-xs text-dim hover:text-white" onClick={() => setPhase('auth')}>
                  Skip sequence (Esc)
                </button>
              </motion.div>
            )}
            {phase === 'auth' && (
              <motion.div key="auth" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, filter: 'blur(8px)' }}>
                <div className="font-mono text-xs tracking-[0.3em] text-accent mb-4 nx-pulse">AWAITING AUTHENTICATION…</div>
                {session === 'uninitialized' ? <SetupNotice /> : <LoginForm onSuccess={() => setPhase('welcome')} />}
              </motion.div>
            )}
            {phase === 'welcome' && (
              <motion.div key="welcome" initial={{ opacity: 0, y: 10, filter: 'blur(10px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 0.8 }}>
                <div className="font-mono text-xs tracking-[0.3em] text-ok mb-3">IDENTITY VERIFIED</div>
                <h1 className="font-display text-3xl md:text-4xl text-white text-glow tracking-wider">Welcome back, Architect.</h1>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      {phase === 'welcome' && m !== 'off' && <motion.div className="fixed inset-0 bg-accent/30 pointer-events-none" initial={{ opacity: 0 }} animate={{ opacity: [0, 0, 0.6, 0] }} transition={{ duration: 2.3, times: [0, 0.7, 0.85, 1] }} />}
    </div>
  );
}

function SetupNotice() {
  return (
    <div className="glass pod p-6 space-y-3 text-sm">
      <div className="flex items-center gap-2 text-white">
        <Terminal size={16} /> No Architect account exists yet
      </div>
      <p className="text-mist">NEXUS has no public registration. Create the single account from a terminal on this machine:</p>
      <pre className="font-mono text-xs bg-void/70 rounded-lg p-3 text-accent">npm run init</pre>
      <p className="text-mist">Then reload this page.</p>
    </div>
  );
}

function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="glass holo-edge pod p-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          const r = await post<{ csrfToken: string }>('/auth/login', { username, password });
          setCsrf(r.csrfToken);
          setPassword('');
          useApp.getState().setSession('ready', username);
          onSuccess();
        } catch (err) {
          sfx.error();
          setError(err instanceof ApiError ? err.message : 'Connection failed');
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block">
        <span className="text-[11px] uppercase tracking-[0.2em] text-mist">Identity</span>
        <div className="relative mt-1">
          <Fingerprint size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
          <input className="nx-input !pl-9" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
        </div>
      </label>
      <label className="block">
        <span className="text-[11px] uppercase tracking-[0.2em] text-mist">Passphrase</span>
        <div className="relative mt-1">
          <KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
          <input className="nx-input !pl-9" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
      </label>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy ? 'Verifying…' : 'Authenticate'}
      </Button>
      <SkipToggle />
    </form>
  );
}

function SkipToggle() {
  const skip = useApp((s) => s.settings.skipBoot);
  return (
    <label className="flex items-center gap-2 text-xs text-dim">
      <input
        type="checkbox"
        checked={skip}
        onChange={(e) => {
          localStorage.setItem('nexus.skipBoot', e.target.checked ? '1' : '0');
          useApp.setState((s) => ({ settings: { ...s.settings, skipBoot: e.target.checked } }));
        }}
      />
      Skip the boot sequence next time
    </label>
  );
}

/** Shown when the session is locked (manual, idle timer or server idle timeout). */
export function LockScreen() {
  const username = useApp((s) => s.username);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const time = useMemo(() => new Date(), []);
  return (
    <motion.div className="fixed inset-0 z-[90] bg-void/95 backdrop-blur-xl grid place-items-center p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <Scanner />
      <form
        className="relative glass holo-edge pod p-8 w-full max-w-sm text-center space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await post('/auth/unlock', { password });
            setPassword('');
            sfx.success();
            useApp.getState().setSession('ready');
          } catch (err) {
            sfx.error();
            const status = (err as ApiError).status;
            if (status === 401 && (err as ApiError).message === 'Authentication required') useApp.getState().setSession('login');
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="mx-auto size-14 rounded-full border border-accent/40 grid place-items-center text-accent">
          <Lock size={22} />
        </div>
        <div>
          <div className="font-display tracking-[0.3em] text-white">SYSTEM LOCKED</div>
          <div className="text-xs text-dim mt-1">Locked at {time.toLocaleTimeString()} · {username ?? 'Architect'}</div>
        </div>
        <input className="nx-input text-center" type="password" placeholder="Passphrase" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required aria-label="Passphrase" />
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>
          Unlock
        </Button>
        <button
          type="button"
          className="text-xs text-dim hover:text-white"
          onClick={async () => {
            await post('/auth/logout', {}).catch(() => {});
            setCsrf(null);
            location.reload();
          }}
        >
          Sign out instead
        </button>
      </form>
    </motion.div>
  );
}
