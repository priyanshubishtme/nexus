/**
 * Procedural interface sounds synthesised with Web Audio (no audio files).
 * Muted entirely when settings.sound is false.
 */
import { useApp } from './store.ts';

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  const { sound, volume } = useApp.getState().settings;
  if (!sound || volume <= 0) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0) {
  const a = ac();
  if (!a) return;
  const vol = useApp.getState().settings.volume;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 3200;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain * vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, gain: number) {
  const a = ac();
  if (!a) return;
  const vol = useApp.getState().settings.volume;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const src = a.createBufferSource();
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 2400;
  const g = a.createGain();
  g.gain.value = gain * vol;
  src.buffer = buf;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

export const sfx = {
  /** Soft mechanical click for buttons. */
  click: () => {
    noise(0.03, 0.25);
    tone(1800, 0.04, 'square', 0.03);
  },
  hover: () => tone(2400, 0.03, 'sine', 0.02),
  open: () => tone(420, 0.18, 'sine', 0.08, 880),
  close: () => tone(700, 0.16, 'sine', 0.06, 300),
  success: () => {
    tone(660, 0.12, 'triangle', 0.08);
    tone(990, 0.18, 'triangle', 0.07, undefined, 0.08);
  },
  error: () => tone(220, 0.25, 'sawtooth', 0.05, 140),
  boot: () => {
    tone(110, 1.2, 'sine', 0.12, 440);
    tone(220, 1.4, 'triangle', 0.04, 880, 0.3);
  },
  lock: () => {
    noise(0.06, 0.4);
    tone(300, 0.2, 'square', 0.04, 150);
  },
};
