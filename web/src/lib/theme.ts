import type { Settings } from '@shared/schemas.ts';

const FONTS: Record<Settings['font'], string> = {
  space: "'Space Grotesk Variable'",
  inter: "'Inter Variable'",
  orbitron: "'Orbitron'",
  mono: "'JetBrains Mono Variable'",
};

/** Apply personalization settings as CSS variables / data attributes on <html>. */
export function applyTheme(s: Settings, focusMode: boolean) {
  const root = document.documentElement;
  const n = parseInt(s.accent.slice(1), 16);
  root.style.setProperty('--nx-accent', s.accent);
  root.style.setProperty('--nx-accent-2', s.secondary);
  root.style.setProperty('--nx-accent-rgb', `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`);
  root.style.setProperty('--nx-font', s.mode === 'zen' ? FONTS.inter : FONTS[s.font]);
  root.style.setProperty('--nx-light', String(s.mode === 'stealth' ? Math.min(0.2, s.lighting) : s.lighting));
  root.style.setProperty('--nx-scale', String(s.textScale));
  root.dataset.mode = focusMode ? 'focus' : s.mode;
  root.dataset.motion = s.animation;
}
