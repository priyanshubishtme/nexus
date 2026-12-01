/** SM-2 style spaced repetition scheduling (simplified, deterministic). */
import { addDays, today } from './dates.ts';

export type Grade = 'again' | 'hard' | 'good' | 'easy';

export function schedule(card: { ease: number; intervalDays: number; reviews: number }, grade: Grade, ref = today()) {
  let { ease, intervalDays } = card;
  const q = { again: 1, hard: 3, good: 4, easy: 5 }[grade];
  if (q < 3) {
    intervalDays = 0;
  } else if (card.reviews === 0 || intervalDays === 0) {
    intervalDays = grade === 'easy' ? 4 : 1;
  } else if (intervalDays === 1) {
    intervalDays = grade === 'hard' ? 3 : 6;
  } else {
    intervalDays = Math.round(intervalDays * (grade === 'hard' ? 1.2 : ease) * (grade === 'easy' ? 1.3 : 1));
  }
  ease = Math.max(1.3, Math.min(3.5, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))));
  return {
    ease: Math.round(ease * 100) / 100,
    intervalDays: Math.min(3650, intervalDays),
    reviews: card.reviews + 1,
    dueDate: addDays(ref, intervalDays),
  };
}
