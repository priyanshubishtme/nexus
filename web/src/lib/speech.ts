/**
 * Browser speech APIs. Recognition availability varies: Chromium-based browsers
 * may send audio to the vendor's cloud service for transcription. NEXUS tells
 * the user this before first use and never enables it silently.
 */
import { useApp } from './store.ts';

type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function Ctor(): (new () => Rec) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = () => Ctor() !== null;
export const synthesisSupported = () => typeof speechSynthesis !== 'undefined';

export interface Listening {
  stop: () => void;
}

export function listen(opts: {
  onText: (text: string, final: boolean) => void;
  onEnd: () => void;
  onError: (msg: string) => void;
  continuous?: boolean;
}): Listening | null {
  const C = Ctor();
  if (!C) return null;
  const r = new C();
  r.lang = navigator.language || 'en-US';
  r.interimResults = true;
  r.continuous = opts.continuous ?? false;
  r.onresult = (e) => {
    let text = '';
    let final = false;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      final ||= e.results[i].isFinal;
    }
    opts.onText(text, final);
  };
  r.onerror = (e) => opts.onError(e.error === 'not-allowed' ? 'Microphone permission denied' : `Speech recognition: ${e.error}`);
  r.onend = opts.onEnd;
  r.start();
  return { stop: () => r.stop() };
}

export function voices(): SpeechSynthesisVoice[] {
  return synthesisSupported() ? speechSynthesis.getVoices() : [];
}

export function speak(text: string) {
  const s = useApp.getState().settings;
  if (!s.voiceReplies || !synthesisSupported()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = voices().find((x) => x.name === s.voiceName);
  if (v) u.voice = v;
  u.rate = s.voiceRate;
  u.pitch = s.voicePitch;
  speechSynthesis.speak(u);
}

/** Microphone level analyser used to draw the assistant waveform while listening. */
export async function micAnalyser(): Promise<{ analyser: AnalyserNode; stop: () => void } | null> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    return {
      analyser,
      stop: () => {
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
      },
    };
  } catch {
    return null;
  }
}
