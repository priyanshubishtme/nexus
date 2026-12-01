/** Global focus timer. Survives navigation; logs a focus session when completed or stopped after ≥1 min. */
import { create } from 'zustand';
import { data } from './data.ts';
import { useApp } from './store.ts';
import { sfx } from './sound.ts';
import { speak } from './speech.ts';

interface FocusState {
  running: boolean;
  paused: boolean;
  startedAt: number;
  endsAt: number;
  remainingMs: number;
  minutes: number;
  label: string;
  taskId: string | null;
  start: (minutes: number, label?: string, taskId?: string | null) => void;
  pause: () => void;
  resume: () => void;
  stop: (log?: boolean) => Promise<void>;
}

let timer: ReturnType<typeof setInterval> | null = null;

export const useFocus = create<FocusState>((set, get) => ({
  running: false,
  paused: false,
  startedAt: 0,
  endsAt: 0,
  remainingMs: 0,
  minutes: 25,
  label: 'Focus',
  taskId: null,
  start: (minutes, label = 'Focus', taskId = null) => {
    const now = Date.now();
    set({ running: true, paused: false, startedAt: now, endsAt: now + minutes * 60_000, remainingMs: minutes * 60_000, minutes, label, taskId });
    sfx.open();
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      const s = get();
      if (!s.running || s.paused) return;
      const remaining = s.endsAt - Date.now();
      set({ remainingMs: Math.max(0, remaining) });
      if (remaining <= 0) void s.stop(true).then(() => complete(s.label, s.minutes));
    }, 250);
  },
  pause: () => set((s) => ({ paused: true, remainingMs: Math.max(0, s.endsAt - Date.now()) })),
  resume: () => set((s) => ({ paused: false, endsAt: Date.now() + s.remainingMs })),
  stop: async (log = true) => {
    const s = get();
    if (!s.running) return;
    if (timer) clearInterval(timer);
    timer = null;
    const elapsedMin = Math.round((s.minutes * 60_000 - (s.paused ? s.remainingMs : Math.max(0, s.endsAt - Date.now()))) / 60_000);
    set({ running: false, paused: false });
    if (log && elapsedMin >= 1) {
      await data.create('focusSessions', {
        startedAt: new Date(s.startedAt).toISOString(),
        minutes: Math.min(600, elapsedMin),
        label: s.label,
        taskId: s.taskId,
      });
    }
  },
}));

function complete(label: string, minutes: number) {
  sfx.success();
  useApp.getState().toast(`Focus session complete — ${minutes} min on ${label}`, 'ok');
  speak(`Focus session complete. ${minutes} minutes logged.`);
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('NEXUS', { body: `Focus session complete: ${label}` });
  }
}

export function fmtClock(ms: number) {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
