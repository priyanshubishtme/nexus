/** Pure, testable progress calculations. Every number shown in NEXUS comes from here or raw counts. */
import { addDays, today, startOfWeek, diffDays } from './dates.ts';

export interface HabitLike {
  id: string;
  targetPerWeek: number;
}
export interface LogLike {
  habitId: string;
  date: string;
}

/** Consecutive days (ending today or yesterday) that contain at least one date in `dates`. */
export function streak(dates: Iterable<string>, ref = today()): number {
  const set = new Set(dates);
  let d = set.has(ref) ? ref : addDays(ref, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Fraction of the weekly target achieved this week (0..1). */
export function weeklyCompletion(habit: HabitLike, logs: LogLike[], ref = today()): number {
  const start = startOfWeek(ref);
  const done = logs.filter((l) => l.habitId === habit.id && l.date >= start && l.date <= ref).length;
  return Math.min(1, done / habit.targetPerWeek);
}

/**
 * Consistency: of the last `days` days, the share of days a habit was logged,
 * scaled to its weekly target (a 4x/week habit done 4x/week is 100%).
 */
export function consistency(habit: HabitLike, logs: LogLike[], days = 28, ref = today()): number {
  const from = addDays(ref, -(days - 1));
  const count = logs.filter((l) => l.habitId === habit.id && l.date >= from && l.date <= ref).length;
  const expected = (habit.targetPerWeek / 7) * days;
  return Math.min(1, count / expected);
}

export function dailySeries(items: { date: string; value: number }[], days: number, ref = today()): { date: string; value: number }[] {
  const out: { date: string; value: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(ref, -i);
    out.push({ date: d, value: items.filter((x) => x.date === d).reduce((a, b) => a + b.value, 0) });
  }
  return out;
}

export interface TaskLike {
  status: string;
  dueDate: string | null;
  completedAt: string | null;
  kind: string;
  parentId: string | null;
}

/** Mission progress = done objectives / all objectives under the mission. */
export function missionProgress(missionId: string, tasks: (TaskLike & { id: string })[]): { done: number; total: number } {
  const children = tasks.filter((t) => t.parentId === missionId);
  return { done: children.filter((t) => t.status === 'done').length, total: children.length };
}

export function overdue(t: TaskLike, ref = today()): boolean {
  return t.status !== 'done' && !!t.dueDate && t.dueDate < ref;
}

export function weeklyProgress(tasks: TaskLike[], focus: { startedAt: string; minutes: number }[], ref = today()) {
  const start = startOfWeek(ref);
  const completed = tasks.filter((t) => t.completedAt && t.completedAt.slice(0, 10) >= start).length;
  const dueThisWeek = tasks.filter((t) => t.dueDate && t.dueDate >= start && t.dueDate <= addDays(start, 6));
  const dueDone = dueThisWeek.filter((t) => t.status === 'done').length;
  const focusMinutes = focus.filter((f) => f.startedAt.slice(0, 10) >= start).reduce((a, f) => a + f.minutes, 0);
  return { completed, dueThisWeek: dueThisWeek.length, dueDone, focusMinutes, dayOfWeek: diffDays(ref, start) + 1 };
}

export function moodAverage(entries: { mood: number | null }[]): number | null {
  const m = entries.map((e) => e.mood).filter((x): x is number => typeof x === 'number');
  return m.length ? m.reduce((a, b) => a + b, 0) / m.length : null;
}
