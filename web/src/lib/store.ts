import { create } from 'zustand';
import { settingsSchema, type Settings, type VisualMode } from '@shared/schemas.ts';
import { get, put } from './api.ts';

export type SessionState = 'loading' | 'uninitialized' | 'login' | 'locked' | 'ready';

export const MODULES = [
  { id: 'command', label: 'Command Centre', code: '00', key: '0' },
  { id: 'identity', label: 'Identity Core', code: '01', key: '1' },
  { id: 'mind', label: 'Mind Archive', code: '02', key: '2' },
  { id: 'vault', label: 'Secure Vault', code: '03', key: '3' },
  { id: 'missions', label: 'Mission Control', code: '04', key: '4' },
  { id: 'projects', label: 'Project Laboratory', code: '05', key: '5' },
  { id: 'knowledge', label: 'Knowledge Matrix', code: '06', key: '6' },
  { id: 'finance', label: 'Financial Intelligence', code: '07', key: '7' },
  { id: 'memories', label: 'Memory Universe', code: '08', key: '8' },
  { id: 'evolution', label: 'Evolution System', code: '09', key: '9' },
  { id: 'ideas', label: 'Idea Engine', code: '10', key: '-' },
  { id: 'settings', label: 'Personalization', code: 'SY', key: ',' },
  { id: 'system', label: 'System & Security', code: 'SC', key: '.' },
] as const;
export type ModuleId = (typeof MODULES)[number]['id'];

export interface Route {
  module: ModuleId;
  params: Record<string, string>;
}

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const id = (MODULES.find((m) => m.id === path)?.id ?? 'command') as ModuleId;
  return { module: id, params: Object.fromEntries(new URLSearchParams(query)) };
}

export function navigate(module: ModuleId, params: Record<string, string> = {}) {
  const q = new URLSearchParams(params).toString();
  const hash = `#/${module}${q ? '?' + q : ''}`;
  if (location.hash !== hash) location.hash = hash;
  else useApp.setState({ route: { module, params } });
}

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'ok' | 'error';
}

interface AppState {
  session: SessionState;
  username: string | null;
  settings: Settings;
  route: Route;
  paletteOpen: boolean;
  paletteSeed: string;
  radialOpen: boolean;
  focusMode: boolean;
  coreActivity: number;
  toasts: Toast[];
  welcomed: boolean;
  setSession: (s: SessionState, username?: string | null) => void;
  loadSettings: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  setMode: (m: VisualMode) => Promise<void>;
  openPalette: (seed?: string) => void;
  closePalette: () => void;
  setRadial: (open: boolean) => void;
  setFocusMode: (on: boolean) => void;
  pulse: (amount?: number) => void;
  toast: (text: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
}

const SKIP_KEY = 'nexus.skipBoot';

export const useApp = create<AppState>((set, getState) => ({
  session: 'loading',
  username: null,
  settings: settingsSchema.parse({ skipBoot: localStorage.getItem(SKIP_KEY) === '1' }),
  route: parseHash(location.hash),
  paletteOpen: false,
  paletteSeed: '',
  radialOpen: false,
  focusMode: false,
  coreActivity: 0,
  toasts: [],
  welcomed: false,
  setSession: (session, username) => set((s) => ({ session, username: username === undefined ? s.username : username })),
  loadSettings: async () => {
    const settings = await get<Settings>('/s/settings');
    // Only a non-sensitive UI preference is mirrored locally so the boot screen can honour it pre-login.
    localStorage.setItem(SKIP_KEY, settings.skipBoot ? '1' : '0');
    set({ settings });
  },
  updateSettings: async (p) => {
    const prev = getState().settings;
    set({ settings: { ...prev, ...p } });
    try {
      const saved = await put<Settings>('/s/settings', p);
      localStorage.setItem(SKIP_KEY, saved.skipBoot ? '1' : '0');
      set({ settings: saved });
    } catch (e) {
      set({ settings: prev });
      getState().toast((e as Error).message, 'error');
    }
  },
  setMode: async (mode) => {
    await getState().updateSettings({ mode });
    getState().toast(`${mode.toUpperCase()} mode engaged`, 'ok');
  },
  openPalette: (seed = '') => set({ paletteOpen: true, paletteSeed: seed, radialOpen: false }),
  closePalette: () => set({ paletteOpen: false, paletteSeed: '' }),
  setRadial: (radialOpen) => set({ radialOpen }),
  setFocusMode: (on) => {
    set({ focusMode: on });
    if (on && document.fullscreenElement == null) document.documentElement.requestFullscreen?.().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  },
  pulse: (amount = 1) => {
    set((s) => ({ coreActivity: Math.min(3, s.coreActivity + amount) }));
  },
  toast: (text, tone = 'info') => {
    const id = Date.now() + Math.random();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => getState().dismissToast(id), 4200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

window.addEventListener('hashchange', () => useApp.setState({ route: parseHash(location.hash) }));

/** Effective motion level considering OS reduced-motion preference. */
export function useMotion(): 'off' | 'subtle' | 'full' {
  const a = useApp((s) => s.settings.animation);
  const mode = useApp((s) => s.settings.mode);
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || a === 'off') return 'off';
  if (mode === 'focus' || mode === 'stealth') return 'subtle';
  return a;
}

/** Whether to render WebGL scenes. */
export function useLowPerf(): boolean {
  const p = useApp((s) => s.settings.performance);
  if (p === 'low') return true;
  if (p === 'high') return false;
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return cores <= 2 || mem <= 2 || !hasWebGL();
}

let webgl: boolean | null = null;
function hasWebGL() {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement('canvas');
    webgl = !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    webgl = false;
  }
  return webgl;
}
